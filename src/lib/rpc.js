// Live Solana data access for rkuSOL Nest.
// Every call tries a short list of public RPC endpoints in order and uses
// the first one that answers. Nothing here invents numbers: if every
// endpoint fails, callers get an error and the UI says so.

import { RKUSOL_MINT, parseOwnerTokenAccounts, parseLargestAccounts, oldestBlockTime } from './holders.js'

const RPC_ENDPOINTS = [
  'https://solana-mainnet.g.alchemy.com/v2/demo',
  'https://api.mainnet-beta.solana.com',
  'https://solana-rpc.publicnode.com',
  'https://solana.api.onfinality.io/public',
]

async function rpcCall(method, params) {
  let lastError = null
  for (const endpoint of RPC_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      if (json.error) throw new Error(json.error.message || 'RPC error')
      return json.result
    } catch (err) {
      lastError = err
    }
  }
  throw lastError || new Error('All RPC endpoints failed')
}

export async function fetchSupply() {
  const result = await rpcCall('getTokenSupply', [RKUSOL_MINT])
  return Number(result?.value?.uiAmount) || 0
}

export async function fetchLargestAccounts() {
  const result = await rpcCall('getTokenLargestAccounts', [RKUSOL_MINT])
  return parseLargestAccounts(result)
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
    if (sigs.length < 1000) break
  }
  return oldest
}

export async function fetchSolPriceUsd() {
  const res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd')
  if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`)
  const json = await res.json()
  return Number(json?.solana?.usd) || 0
}

export async function fetchTvlUsd() {
  const res = await fetch('https://api.llama.fi/protocol/raiku-staked-sol')
  if (!res.ok) throw new Error(`DefiLlama HTTP ${res.status}`)
  const json = await res.json()
  return Number(json?.currentChainTvls?.Solana) || 0
}
