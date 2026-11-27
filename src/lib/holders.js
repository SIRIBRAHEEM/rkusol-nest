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

// --- Associated Token Account (ATA) derivation ---------------------------
// Most wallets hold SPL tokens in their Associated Token Account, whose
// address is a program-derived address (PDA) of [owner, tokenProgram, mint]
// under the ATA program. Deriving it locally lets the wallet checker read
// the balance with getAccountInfo, a plain (non-indexed) RPC method that
// public endpoints actually serve in a browser, instead of relying only on
// getTokenAccountsByOwner, which free endpoints block or paywall.

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
export const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const ATA_PROGRAM_ID = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'

export function base58Decode(str) {
  if (typeof str !== 'string' || !str) return null
  let bytes = [0]
  for (const ch of str) {
    let carry = BASE58_ALPHABET.indexOf(ch)
    if (carry < 0) return null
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
  for (const ch of str) {
    if (ch === '1') leadingZeros++
    else break
  }
  const valueBytes = bytes.length === 1 && bytes[0] === 0 ? [] : bytes.reverse()
  const out = new Uint8Array(leadingZeros + valueBytes.length)
  out.set(valueBytes, leadingZeros)
  return out
}

export function base58Encode(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) return ''
  let leadingZeros = 0
  for (const b of bytes) {
    if (b === 0) leadingZeros++
    else break
  }
  if (leadingZeros === bytes.length) return '1'.repeat(bytes.length)
  const digits = [0]
  for (const b of bytes) {
    let carry = b
    for (let i = 0; i < digits.length; i++) {
      carry += digits[i] << 8
      digits[i] = carry % 58
      carry = Math.floor(carry / 58)
    }
    while (carry > 0) {
      digits.push(carry % 58)
      carry = Math.floor(carry / 58)
    }
  }
  let out = '1'.repeat(leadingZeros)
  for (let i = digits.length - 1; i >= 0; i--) out += BASE58_ALPHABET[digits[i]]
  return out
}

// Ed25519 curve check (BigInt): a PDA must NOT be on the curve.
const ED_P = (1n << 255n) - 19n
const ED_D = ((-121665n * modInv(121666n, ED_P)) % ED_P + ED_P) % ED_P
function modPow(base, exp, mod) {
  let result = 1n
  let b = ((base % mod) + mod) % mod
  let e = exp
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod
    b = (b * b) % mod
    e >>= 1n
  }
  return result
}
function modInv(a, mod) {
  return modPow(a, mod - 2n, mod)
}
export function isOnCurve(bytes32) {
  if (!(bytes32 instanceof Uint8Array) || bytes32.length !== 32) return false
  let y = 0n
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(bytes32[i])
  const sign = Number((y >> 255n) & 1n)
  y &= (1n << 255n) - 1n
  if (y >= ED_P) return false
  const yy = (y * y) % ED_P
  const u = (yy - 1n + ED_P) % ED_P
  const v = (ED_D * yy + 1n) % ED_P
  const xx = (u * modInv(v, ED_P)) % ED_P
  let x = modPow(xx, (ED_P + 3n) / 8n, ED_P)
  if ((x * x - xx) % ED_P !== 0n) x = (x * modPow(2n, (ED_P - 1n) / 4n, ED_P)) % ED_P
  if (((x * x - xx) % ED_P + ED_P) % ED_P !== 0n) return false
  if (sign === 1 && x === 0n) return false
  return true
}

async function sha256(bytes) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return new Uint8Array(digest)
}

// Derive the Associated Token Account address for (owner, mint).
// The token program is part of the PDA seeds, so it must be the program
// that owns the mint: classic SPL Token or Token-2022. Deriving with the
// wrong program gives a different (empty) address and a false zero
// balance, so callers pass the mint's real program (read from chain in
// rpc.js). Returns the base58 address, or null if inputs are invalid.
export async function deriveAssociatedTokenAddress(
  owner,
  mint = RKUSOL_MINT,
  tokenProgramId = TOKEN_PROGRAM_ID,
) {
  const ownerBytes = base58Decode(owner)
  const mintBytes = base58Decode(mint)
  const tokenProgram = base58Decode(tokenProgramId)
  const ataProgram = base58Decode(ATA_PROGRAM_ID)
  if (!ownerBytes || ownerBytes.length !== 32 || !mintBytes || mintBytes.length !== 32) return null
  if (!tokenProgram || tokenProgram.length !== 32 || !ataProgram || ataProgram.length !== 32) return null
  const marker = new TextEncoder().encode('ProgramDerivedAddress')
  for (let bump = 255; bump >= 0; bump--) {
    const buf = new Uint8Array(ownerBytes.length + tokenProgram.length + mintBytes.length + 1 + ataProgram.length + marker.length)
    let off = 0
    for (const part of [ownerBytes, tokenProgram, mintBytes, new Uint8Array([bump]), ataProgram, marker]) {
      buf.set(part, off)
      off += part.length
    }
    const candidate = await sha256(buf)
    if (!isOnCurve(candidate)) return base58Encode(candidate)
  }
  return null
}

// Parse a getAccountInfo (jsonParsed) result for a token account.
// Returns { mint, owner, amount } or null when the account does not exist
// or is not a parsed token account.
export function parseTokenAccountInfo(result) {
  return parseTokenAccountValue(result?.value)
}

// Parse one account value from getAccountInfo / getMultipleAccounts.
// Handles jsonParsed data, and falls back to the raw base64 layout when
// an endpoint returns unparsed data (some RPCs do this for Token-2022
// accounts with extensions): mint bytes 0-32, owner 32-64, amount is a
// little-endian u64 at offset 64 in both the classic and Token-2022
// layouts. The raw path only trusts the amount when the mint is rkuSOL,
// whose decimals are known (9).
export function parseTokenAccountValue(value) {
  if (!value || typeof value !== 'object') return null
  const info = value.data?.parsed?.info
  if (info && typeof info.mint === 'string' && typeof info.owner === 'string') {
    const raw = info.tokenAmount?.uiAmount ?? info.tokenAmount?.uiAmountString
    const amount = Number(raw)
    if (!Number.isFinite(amount) || amount < 0) return null
    return { mint: info.mint, owner: info.owner, amount }
  }
  const data = value.data
  if (Array.isArray(data) && typeof data[0] === 'string' && data[1] === 'base64') {
    try {
      const bytes = Uint8Array.from(atob(data[0]), (c) => c.charCodeAt(0))
      if (bytes.length < 72) return null
      const mint = base58Encode(bytes.slice(0, 32))
      if (mint !== RKUSOL_MINT) return null
      const owner = base58Encode(bytes.slice(32, 64))
      let rawAmount = 0n
      for (let i = 7; i >= 0; i--) rawAmount = (rawAmount << 8n) | BigInt(bytes[64 + i])
      const amount = Number(rawAmount) / 10 ** RKUSOL_DECIMALS
      if (!Number.isFinite(amount) || amount < 0) return null
      return { mint, owner, amount }
    } catch {
      return null
    }
  }
  return null
}
