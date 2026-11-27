// rkuSOL Nest core holder logic.
// Pure functions only, so every rule here is unit-tested.

export const RKUSOL_MINT = 'rkubjTrZYioRSeXwDnhwGQzvW3qkcin72JSxUt3WMVp'
export const RKUSOL_DECIMALS = 9

// Dragon tiers, by rkuSOL balance held. Thresholds are inclusive lower bounds.
export const TIERS = [
  { name: 'Elder Dragon', min: 10000, blurb: 'The vault keepers. Ten thousand rkuSOL and up.' },
  { name: 'Wyrm', min: 1000, blurb: 'Ancient and patient. A thousand rkuSOL and up.' },
  { name: 'Drake', min: 100, blurb: 'Wings fully grown. A hundred rkuSOL and up.' },
  { name: 'Whelp', min: 10, blurb: 'Young but serious. Ten rkuSOL and up.' },
  { name: 'Hatchling', min: 0, blurb: 'First steps into the den. Any positive balance.' },
]

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export function isValidSolanaAddress(addr) {
  if (typeof addr !== 'string') return false
  const a = addr.trim()
  if (!BASE58_RE.test(a)) return false
  // Base58 decode length check: a Solana address decodes to exactly 32 bytes.
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  let bytes = [0]
  for (const ch of a) {
    let carry = alphabet.indexOf(ch)
    if (carry < 0) return false
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58
      bytes[i] = carry & 0xff
      carry >>= 8
    }
    while (carry > 0) {
      bytes.push(carry & 0xff)
      carry >>= 8
    }
  }
  let leadingZeros = 0
  for (const ch of a) {
    if (ch === '1') leadingZeros++
    else break
  }
  return bytes.length + leadingZeros === 32
}

export function tierForBalance(balance) {
  const b = Number(balance)
  if (!Number.isFinite(b) || b <= 0) return null
  for (const tier of TIERS) {
    if (b >= tier.min) return tier
  }
  return TIERS[TIERS.length - 1]
}

export function nextTier(balance) {
  const b = Number(balance)
  if (!Number.isFinite(b)) return null
  const ascending = [...TIERS].sort((x, y) => x.min - y.min)
  for (const tier of ascending) {
    if (b < tier.min) return { tier, needed: tier.min - b }
  }
  return null
}

// Holder score = balance-days: 1 rkuSOL held for 1 day = 1 point.
// daysHeld is an estimate (from first on-chain activity), so the score is
// an estimate too and the UI labels it that way.
export function holderScore(balance, daysHeld) {
  const b = Number(balance)
  const d = Number(daysHeld)
  if (!Number.isFinite(b) || !Number.isFinite(d) || b < 0 || d < 0) return 0
  return Math.floor(b * d)
}

export function daysBetween(firstUnixSeconds, nowUnixSeconds) {
  const first = Number(firstUnixSeconds)
  const now = Number(nowUnixSeconds)
  if (!Number.isFinite(first) || !Number.isFinite(now) || first <= 0 || now < first) return 0
  return Math.floor((now - first) / 86400)
}

// Rank of a balance inside a list of largest-account balances (descending).
// Returns 1-based rank if the balance would place inside the list, else null.
export function rankInLargest(balance, largestBalances) {
  const b = Number(balance)
  if (!Number.isFinite(b) || b <= 0 || !Array.isArray(largestBalances)) return null
  const sorted = [...largestBalances].map(Number).filter(Number.isFinite).sort((x, y) => y - x)
  let rank = 1
  for (const v of sorted) {
    if (b < v) rank++
    else break
  }
  return rank <= sorted.length ? rank : null
}

export function shareOfSupply(balance, supply) {
  const b = Number(balance)
  const s = Number(supply)
  if (!Number.isFinite(b) || !Number.isFinite(s) || s <= 0) return 0
  return (b / s) * 100
}

// Parse getTokenAccountsByOwner (jsonParsed) result into a total balance.
export function parseOwnerTokenAccounts(result) {
  const accounts = result?.value
  if (!Array.isArray(accounts)) return { total: 0, accounts: [] }
  let total = 0
  const parsed = []
  for (const acc of accounts) {
    const info = acc?.account?.data?.parsed?.info
    const ui = Number(info?.tokenAmount?.uiAmount)
    if (Number.isFinite(ui)) {
      total += ui
      parsed.push({ address: acc.pubkey, amount: ui })
    }
  }
  return { total, accounts: parsed }
}

// Parse getTokenLargestAccounts result into a sorted leaderboard.
export function parseLargestAccounts(result) {
  const value = result?.value
  if (!Array.isArray(value)) return []
  return value
    .map((v) => ({ address: v.address, amount: Number(v.uiAmount) }))
    .filter((v) => v.address && Number.isFinite(v.amount))
    .sort((a, b) => b.amount - a.amount)
}

// Oldest blockTime from a getSignaturesForAddress page (newest first).
export function oldestBlockTime(signatures) {
  if (!Array.isArray(signatures) || signatures.length === 0) return null
  let oldest = null
  for (const s of signatures) {
    const t = Number(s?.blockTime)
    if (Number.isFinite(t) && t > 0 && (oldest === null || t < oldest)) oldest = t
  }
  return oldest
}

export function formatNumber(n, digits = 2) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '0'
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function shortAddress(addr) {
  if (typeof addr !== 'string' || addr.length < 10) return addr || ''
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`
}
