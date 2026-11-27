// Live Solana data access for rkuSOL Nest.
//
// Endpoint routing is per method, based on live tests on 27 Nov 2026
// (full table in HANDOFF.md). The short version:
// - The official Solana endpoint (api.mainnet-beta.solana.com) refuses
//   browser requests that carry an Origin header (HTTP 403), and its
//   getTokenLargestAccounts method is turned off entirely (HTTP 429,
//   per Solana's own RPC docs). It is kept as a last-resort fallback:
//   it answers fine from non-browser clients.
// - Tatum's public gateway serves getTokenSupply, getTokenLargestAccounts
//   and getAccountInfo to browsers with no key, so it leads for token
//   reads. Its getTokenAccountsByOwner and getSignaturesForAddress are
//   paywalled for anonymous access.
// - PublicNode serves getSignaturesForAddress and getAccountInfo to
//   browsers, but blocks indexed methods (supply / largest / by-owner)
//   without a personal token.
// - The wallet checker therefore reads the balance from the wallet's
//   Associated Token Account via getAccountInfo (derived locally in
//   holders.js), and only uses getTokenAccountsByOwner as a supplement
//   to catch non-ATA accounts when an endpoint will serve it.
// - Removed after live tests: Alchemy demo key (HTTP 429, empty body),
//   OnFinality public (HTTP 429 shared quota), Ankr (key now required),
//   dRPC (paid plan), MagicBlock (Cloudflare 403 from test egress).
//
// Nothing here invents numbers: if every endpoint fails, callers get an
// error and the UI says so. Requests have a timeout, transient failures
// are retried once, concurrent identical calls share one request, and
// supply / leaderboard / price / TVL answers are cached briefly so the
// public endpoints are not hammered.

import {
  RKUSOL_MINT,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  parseOwnerTokenAccounts,
  parseLargestAccounts,
  parseTokenAccountInfo,
  parseTokenAccountValue,
  deriveAssociatedTokenAddress,
  oldestBlockTime,
} from './holders.js'

const TATUM = 'https://solana-mainnet.gateway.tatum.io'
const OFFICIAL = 'https://api.mainnet-beta.solana.com'
const PUBLICNODE = 'https://solana-rpc.publicnode.com'

// Indexed token reads (supply, largest accounts): Tatum is the only
// keyless endpoint found that serves these to a browser.
const TOKEN_READ_ENDPOINTS = [TATUM, OFFICIAL]
// Plain account reads (ATA balance): PublicNode leads. It serves
// getAccountInfo / getMultipleAccounts to browsers, and leading with it
// preserves Tatum's anonymous quota (5 requests/minute, verified live)
// for the indexed reads only Tatum can serve.
const ACCOUNT_READ_ENDPOINTS = [PUBLICNODE, TATUM, OFFICIAL]
// Owner scans: supplementary only; every keyless endpoint currently
// blocks or paywalls this in a browser, so it is best-effort.
const OWNER_SCAN_ENDPOINTS = [OFFICIAL, TATUM, PUBLICNODE]
// Signature history: PublicNode leads; Tatum paywalls it anonymously.
const SIGNATURE_ENDPOINTS = [PUBLICNODE, OFFICIAL]

const REQUEST_TIMEOUT_MS = 12000
const RETRY_DELAY_MS = 600

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// validate(result) may return false to reject an unusable answer (for
// example an empty largest-accounts list from an endpoint that does not
// serve that method) and move on to the next endpoint. A transient
// failure (timeout, HTTP 429/5xx) is retried once per endpoint.
async function rpcCall(endpoints, method, params, validate) {
  let lastError = null
  for (const endpoint of endpoints) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetchWithTimeout(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const json = await res.json()
        if (json.error) throw new Error(json.error.message || 'RPC error')
        // Some gateways (Tatum) report failures as { statusCode, message }
        // with no JSON-RPC result. Never let that through as an empty
        // answer: a missing result is an error, not a zero balance.
        if (typeof json.statusCode === 'number' && json.statusCode >= 400) {
          throw new Error(`HTTP ${json.statusCode}`)
        }
        if (!('result' in json)) throw new Error('RPC response missing result')
        if (validate && !validate(json.result)) throw new Error('Unusable RPC result')
        return json.result
      } catch (err) {
        lastError = err
        const transient = /HTTP 429|HTTP 5\d\d|abort|fetch|network|timeout/i.test(String(err?.message || err))
        if (!transient || attempt === 1) break
        await sleep(RETRY_DELAY_MS)
      }
    }
  }
  throw lastError || new Error('All RPC endpoints failed')
}

// Short-lived cache + in-flight sharing, so the 20s ticker, the wallet
// checker and a double-click never fire duplicate identical requests.
const cache = new Map()
function cached(key, ttlMs, loader) {
  const now = Date.now()
  const hit = cache.get(key)
  if (hit && hit.expires > now) return hit.promise
  const promise = loader().catch((err) => {
    cache.delete(key)
    throw err
  })
  cache.set(key, { promise, expires: now + ttlMs })
  return promise
}

export function fetchSupply() {
  return cached('supply', 15000, async () => {
    const result = await rpcCall(TOKEN_READ_ENDPOINTS, 'getTokenSupply', [RKUSOL_MINT], (r) => {
      const v = r?.value
      return v && Number.isFinite(Number(v.uiAmount ?? v.uiAmountString))
    })
    const value = Number(result?.value?.uiAmount ?? result?.value?.uiAmountString)
    if (!Number.isFinite(value)) throw new Error('Supply unavailable')
    return value
  })
}

export function fetchLargestAccounts() {
  return cached('largest', 45000, async () => {
    // A live mint with holders never has zero largest accounts, so an empty
    // list means this endpoint cannot serve the method: try the next one.
    const result = await rpcCall(TOKEN_READ_ENDPOINTS, 'getTokenLargestAccounts', [RKUSOL_MINT], (r) =>
      Array.isArray(r?.value) && r.value.length > 0,
    )
    const list = parseLargestAccounts(result)
    if (list.length === 0) throw new Error('Largest accounts unavailable')
    return list
  })
}

// Read one token account by address. Returns the parsed account, or null
// when the account does not exist. Throws only when no endpoint answers.
async function fetchTokenAccount(address) {
  const result = await rpcCall(ACCOUNT_READ_ENDPOINTS, 'getAccountInfo', [
    address,
    { encoding: 'jsonParsed' },
  ])
  if (result?.value === null || result?.value === undefined) return null
  return parseTokenAccountInfo(result)
}

// Which token program owns the rkuSOL mint (classic SPL Token or
// Token-2022)? The ATA address depends on it, so it is read from chain
// once and cached for the session. Falls back to classic SPL Token when
// no endpoint answers; the wallet check also tries the other program's
// ATA, so a wrong fallback still cannot hide a real balance.
let mintProgramPromise = null
export function fetchMintTokenProgram() {
  if (!mintProgramPromise) {
    mintProgramPromise = (async () => {
      try {
        const result = await rpcCall(ACCOUNT_READ_ENDPOINTS, 'getAccountInfo', [
          RKUSOL_MINT,
          { encoding: 'jsonParsed' },
        ])
        const owner = result?.value?.owner
        if (owner === TOKEN_PROGRAM_ID || owner === TOKEN_2022_PROGRAM_ID) return owner
      } catch {
        // fall through to the default below
      }
      return TOKEN_PROGRAM_ID
    })()
  }
  return mintProgramPromise
}

// Read several token accounts in one request (the pasted address plus
// both possible ATAs). One batched call instead of three keeps the
// wallet check inside the free endpoints' rate limits. Returns a Map
// of address -> parsed account (only for accounts that exist and parse
// as token accounts). Throws only when no endpoint answers.
async function fetchMultipleTokenAccounts(addresses) {
  const result = await rpcCall(
    ACCOUNT_READ_ENDPOINTS,
    'getMultipleAccounts',
    [addresses, { encoding: 'jsonParsed' }],
    (r) => Array.isArray(r?.value),
  )
  const found = new Map()
  result.value.forEach((value, i) => {
    const parsed = parseTokenAccountValue(value)
    if (parsed) found.set(addresses[i], parsed)
  })
  return found
}

// Best-effort owner scan. Returns null when no endpoint will serve it,
// so callers can fall back to the ATA read instead of failing outright.
async function fetchOwnerScan(owner) {
  try {
    const result = await rpcCall(OWNER_SCAN_ENDPOINTS, 'getTokenAccountsByOwner', [
      owner,
      { mint: RKUSOL_MINT },
      { encoding: 'jsonParsed' },
    ])
    return parseOwnerTokenAccounts(result)
  } catch {
    return null
  }
}

export async function fetchWalletBalance(owner) {
  // The ATA depends on which token program owns the mint, so read that
  // from chain first (cached). Both programs' ATAs are checked anyway:
  // deriving with the wrong program was a real false-zero cause.
  const tokenProgram = await fetchMintTokenProgram()
  const otherProgram =
    tokenProgram === TOKEN_2022_PROGRAM_ID ? TOKEN_PROGRAM_ID : TOKEN_2022_PROGRAM_ID
  const ata = await deriveAssociatedTokenAddress(owner, RKUSOL_MINT, tokenProgram)
  const ataOther = await deriveAssociatedTokenAddress(owner, RKUSOL_MINT, otherProgram)

  // Primary route, one batched read: the pasted address itself (users
  // often paste a token account address copied from the leaderboard or
  // an explorer), plus both possible ATAs for the pasted wallet.
  const candidates = [...new Set([owner, ata, ataOther].filter(Boolean))]
  const byAddress = new Map()
  let batchAnswered = false
  if (candidates.length > 0) {
    try {
      const found = await fetchMultipleTokenAccounts(candidates)
      batchAnswered = true
      for (const [address, parsed] of found) {
        if (parsed.mint === RKUSOL_MINT) byAddress.set(address, { address, amount: parsed.amount })
      }
    } catch {
      // Fall back to single-account reads below.
    }
  }
  if (!batchAnswered && ata) {
    const ataAccount = await fetchTokenAccount(ata)
    if (ataAccount && ataAccount.mint === RKUSOL_MINT) {
      byAddress.set(ata, { address: ata, amount: ataAccount.amount })
    }
  }

  // Supplementary route: an owner scan catches any extra non-ATA token
  // accounts when an endpoint serves it. It merges with, and never
  // overrides, the direct reads above.
  const scan = await fetchOwnerScan(owner)
  if (scan) {
    for (const acc of scan.accounts) {
      if (!byAddress.has(acc.address)) byAddress.set(acc.address, acc)
    }
  }
  if (byAddress.size > 0) {
    const accounts = [...byAddress.values()]
    return { total: accounts.reduce((sum, a) => sum + a.amount, 0), accounts }
  }
  if (scan) return scan // scan answered and found nothing: a real zero.
  if (batchAnswered || ata) {
    // No ATA exists for this wallet and no endpoint would run an owner
    // scan. A wallet with no ATA holds no rkuSOL in the standard account
    // every wallet creates, so this is reported as a zero balance.
    return { total: 0, accounts: [] }
  }
  throw new Error('Wallet lookup unavailable')
}

// Estimated first-activity time for a token account: page backwards through
// its signatures (bounded, so a busy account cannot hang the page) and take
// the oldest blockTime seen. This is an estimate of when holding began.
export async function fetchFirstActivity(tokenAccount) {
  if (typeof tokenAccount !== 'string' || !tokenAccount) return null
  let before = undefined
  let oldest = null
  for (let page = 0; page < 5; page++) {
    const params = { limit: 1000 }
    if (before) params.before = before
    const sigs = await rpcCall(SIGNATURE_ENDPOINTS, 'getSignaturesForAddress', [tokenAccount, params])
    if (!Array.isArray(sigs) || sigs.length === 0) break
    const pageOldest = oldestBlockTime(sigs)
    if (pageOldest !== null && (oldest === null || pageOldest < oldest)) oldest = pageOldest
    before = sigs[sigs.length - 1]?.signature
    if (!before || sigs.length < 1000) break
  }
  return oldest
}

export function fetchSolPriceUsd() {
  return cached('solPrice', 15000, async () => {
    const res = await fetchWithTimeout(
      'https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd',
    )
    if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`)
    const json = await res.json()
    const value = Number(json?.solana?.usd)
    if (!Number.isFinite(value) || value <= 0) throw new Error('SOL price unavailable')
    return value
  })
}

export function fetchTvlUsd() {
  return cached('tvl', 60000, async () => {
    const res = await fetchWithTimeout('https://api.llama.fi/protocol/raiku-staked-sol')
    if (!res.ok) throw new Error(`DefiLlama HTTP ${res.status}`)
    const json = await res.json()
    const value = Number(json?.currentChainTvls?.Solana)
    if (!Number.isFinite(value) || value < 0) throw new Error('TVL unavailable')
    return value
  })
}

// Exported for tests: clear the short-lived response cache.
export function __resetCacheForTests() {
  cache.clear()
  mintProgramPromise = null
}

// Exported for tests: the endpoint routing table.
export const __ENDPOINTS__ = {
  TOKEN_READ_ENDPOINTS,
  ACCOUNT_READ_ENDPOINTS,
  OWNER_SCAN_ENDPOINTS,
  SIGNATURE_ENDPOINTS,
}
