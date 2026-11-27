// Live Solana data access for rkuSOL Nest.
// Every call tries a short list of public RPC endpoints in order and uses
// the first one that answers with a usable result. Nothing here invents
// numbers: if every endpoint fails, callers get an error and the UI says so.
// All requests have a timeout so a hanging endpoint can never leave the
// page spinning forever.

import { RKUSOL_MINT, parseOwnerTokenAccounts, parseLargestAccounts, oldestBlockTime } from './holders.js'

const RPC_ENDPOINTS = [
  'https://solana-mainnet.g.alchemy.com/v2/demo',
  'https://api.mainnet-beta.solana.com',
  'https://solana-rpc.publicnode.com',
  'https://solana.api.onfinality.io/public',
]

const REQUEST_TIMEOUT_MS = 12000

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

// validate(result) may return false to reject an unusable answer (for
// example an empty largest-accounts list from an endpoint that does not
// serve that method) and move on to the next endpoint.
async function rpcCall(method, params, validate) {
  let lastError = null
  for (const endpoint of RPC_ENDPOINTS) {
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
    }
  }
  throw lastError || new Error('All RPC endpoints failed')
}

export async function fetchSupply() {
  const result = await rpcCall('getTokenSupply', [RKUSOL_MINT], (r) => {
    const v = r?.value
    return v && Number.isFinite(Number(v.uiAmount ?? v.uiAmountString))
  })
  const value = Number(result?.value?.uiAmount ?? result?.value?.uiAmountString)
  if (!Number.isFinite(value)) throw new Error('Supply unavailable')
  return value
}

export async function fetchLargestAccounts() {
  // A live mint with holders never has zero largest accounts, so an empty
  // list means this endpoint cannot serve the method: try the next one.
  const result = await rpcCall('getTokenLargestAccounts', [RKUSOL_MINT], (r) =>
    Array.isArray(r?.value) && r.value.length > 0,
  )
  const list = parseLargestAccounts(result)
  if (list.length === 0) throw new Error('Largest accounts unavailable')
  return list
}

export async function fetchWalletBalance(owner) {
  const result = await rpcCall('getTokenAccountsByOwner', [
    owner,
    { mint: RKUSOL_MINT },
    { encoding: 'jsonParsed' },
  ])
  return parseOwnerTokenAccounts(result)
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
    const sigs = await rpcCall('getSignaturesForAddress', [tokenAccount, params])
    if (!Array.isArray(sigs) || sigs.length === 0) break
    const pageOldest = oldestBlockTime(sigs)
    if (pageOldest !== null && (oldest === null || pageOldest < oldest)) oldest = pageOldest
    before = sigs[sigs.length - 1]?.signature
    if (!before || sigs.length < 1000) break
  }
  return oldest
}

export async function fetchSolPriceUsd() {
  const res = await fetchWithTimeout(
    'https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd',
  )
  if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`)
  const json = await res.json()
  const value = Number(json?.solana?.usd)
  if (!Number.isFinite(value) || value <= 0) throw new Error('SOL price unavailable')
  return value
}

export async function fetchTvlUsd() {
  const res = await fetchWithTimeout('https://api.llama.fi/protocol/raiku-staked-sol')
  if (!res.ok) throw new Error(`DefiLlama HTTP ${res.status}`)
  const json = await res.json()
  const value = Number(json?.currentChainTvls?.Solana)
  if (!Number.isFinite(value) || value < 0) throw new Error('TVL unavailable')
  return value
}
