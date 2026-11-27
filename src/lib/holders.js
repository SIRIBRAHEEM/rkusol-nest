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
  // A numeric value of exactly 0 (the all-ones System Program address)
  // occupies no bytes; counting the seed byte would overcount by one.
  const valueBytes = bytes.length === 1 && bytes[0] === 0 ? 0 : bytes.length
  return valueBytes + leadingZeros === 32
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
// an estimate too and the UI labels it that way. If daysHeld is unknown
// (null/undefined, e.g. the RPC could not return history) the score is
// unknown too and this returns null, so the UI never shows a fake 0.
export function holderScore(balance, daysHeld) {
  const b = Number(balance)
  if (!Number.isFinite(b) || b < 0) return 0
  if (daysHeld === null || daysHeld === undefined) return null
  const d = Number(daysHeld)
  if (!Number.isFinite(d) || d < 0) return 0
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

// Exact 1-based rank of a token account inside a parsed largest-accounts
// list (descending). Returns null when the account is not in the list.
export function rankOfAccount(accountAddress, largestList) {
  if (typeof accountAddress !== 'string' || !Array.isArray(largestList)) return null
  const idx = largestList.findIndex((row) => row && row.address === accountAddress)
  return idx >= 0 ? idx + 1 : null
}

export function shareOfSupply(balance, supply) {
  const b = Number(balance)
  const s = Number(supply)
  if (!Number.isFinite(b) || !Number.isFinite(s) || s <= 0) return 0
  return (b / s) * 100
}

// Parse getTokenAccountsByOwner (jsonParsed) result into a total balance.
// uiAmount can be null for very large amounts, so fall back to the exact
// uiAmountString. Accounts without a usable pubkey are skipped.
export function parseOwnerTokenAccounts(result) {
  const accounts = result?.value
  if (!Array.isArray(accounts)) return { total: 0, accounts: [] }
  let total = 0
  const parsed = []
  for (const acc of accounts) {
    const info = acc?.account?.data?.parsed?.info
    const ta = info?.tokenAmount
    const raw = ta?.uiAmount ?? ta?.uiAmountString
    const ui = Number(raw)
    if (typeof acc?.pubkey === 'string' && acc.pubkey && Number.isFinite(ui) && ui >= 0) {
      total += ui
      parsed.push({ address: acc.pubkey, amount: ui })
    }
  }
  return { total, accounts: parsed }
}

// Parse getTokenLargestAccounts result into a sorted leaderboard.
// Addresses come from a remote RPC, so every one is validated as a real
// Solana address before it can reach a link or the page.
export function parseLargestAccounts(result) {
  const value = result?.value
  if (!Array.isArray(value)) return []
  return value
    .map((v) => ({ address: v.address, amount: Number(v.uiAmount ?? v.uiAmountString) }))
    .filter((v) => isValidSolanaAddress(v.address) && Number.isFinite(v.amount) && v.amount >= 0)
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

// Direction of a live value change, for the price ticker animation.
// Returns 'up', 'down' or 'flat'. Missing or invalid values are 'flat'
// so the UI never flashes a direction it cannot prove.
export function priceDirection(previous, next) {
  if (previous === null || previous === undefined || previous === '') return 'flat'
  if (next === null || next === undefined || next === '') return 'flat'
  const p = Number(previous)
  const n = Number(next)
  if (!Number.isFinite(p) || !Number.isFinite(n)) return 'flat'
  if (n > p) return 'up'
  if (n < p) return 'down'
  return 'flat'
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
