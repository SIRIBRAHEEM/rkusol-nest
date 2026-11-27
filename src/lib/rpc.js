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
  parseOwnerTokenAccounts,
  parseLargestAccounts,
  parseTokenAccountInfo,
  deriveAssociatedTokenAddress,
  oldestBlockTime,
} from './holders.js'

const TATUM = 'https://solana-mainnet.gateway.tatum.io'
const OFFICIAL = 'https://api.mainnet-beta.solana.com'
const PUBLICNODE = 'https://solana-rpc.publicnode.com'

// Indexed token reads (supply, largest accounts): Tatum is the only
// keyless endpoint found that serves these to a browser.
const TOKEN_READ_ENDPOINTS = [TATUM, OFFICIAL]
// Plain account reads (ATA balance): PublicNode serves these too.
const ACCOUNT_READ_ENDPOINTS = [TATUM, PUBLICNODE, OFFICIAL]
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
  // Primary route: the wallet's Associated Token Account, read with
  // getAccountInfo. This is where wallets and exchanges hold SPL tokens.
  const ata = await deriveAssociatedTokenAddress(owner)
  let ataAccount = null
  if (ata) {
    ataAccount = await fetchTokenAccount(ata)
    if (ataAccount && ataAccount.mint !== RKUSOL_MINT) ataAccount = null
  }
  // Supplementary route: an owner scan catches any extra non-ATA token
  // accounts when an endpoint serves it. It never overrides the ATA read.
  const scan = await fetchOwnerScan(owner)
  if (scan && scan.accounts.length > 0) {
    const byAddress = new Map(scan.accounts.map((a) => [a.address, a]))
    if (ata && ataAccount && !byAddress.has(ata)) {
      byAddress.set(ata, { address: ata, amount: ataAccount.amount })
    }
    const accounts = [...byAddress.values()]
    return { total: accounts.reduce((sum, a) => sum + a.amount, 0), accounts }
  }
  if (ataAccount) {
    return { total: ataAccount.amount, accounts: [{ address: ata, amount: ataAccount.amount }] }
  }
  if (scan) return scan // scan answered and found nothing: a real zero.
  if (ata) {
    // The ATA does not exist and no endpoint would run an owner scan.
    // A wallet with no ATA holds no rkuSOL in the standard account every
    // wallet creates, so this is reported as a zero balance.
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
}

// Exported for tests: the endpoint routing table.
export const __ENDPOINTS__ = {
  TOKEN_READ_ENDPOINTS,
  ACCOUNT_READ_ENDPOINTS,
  OWNER_SCAN_ENDPOINTS,
  SIGNATURE_ENDPOINTS,
}
