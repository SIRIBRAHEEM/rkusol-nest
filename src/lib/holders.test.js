import { describe, it, expect } from 'vitest'
import {
  isValidSolanaAddress,
  tierForBalance,
  nextTier,
  holderScore,
  daysBetween,
  rankInLargest,
  shareOfSupply,
  parseOwnerTokenAccounts,
  parseLargestAccounts,
  oldestBlockTime,
  formatNumber,
  shortAddress,
} from './holders.js'

describe('isValidSolanaAddress', () => {
  it('accepts a real 32-byte base58 address', () => {
    expect(isValidSolanaAddress('rkubjTrZYioRSeXwDnhwGQzvW3qkcin72JSxUt3WMVp')).toBe(true)
    expect(isValidSolanaAddress('8zEK5tSKQogXFTY2tUwDAzrptMgCQonQatsYr1U3LKR6')).toBe(true)
  })
  it('rejects junk', () => {
    expect(isValidSolanaAddress('')).toBe(false)
    expect(isValidSolanaAddress('hello')).toBe(false)
    expect(isValidSolanaAddress('0OIl'.repeat(11))).toBe(false)
    expect(isValidSolanaAddress(null)).toBe(false)
    expect(isValidSolanaAddress(12345)).toBe(false)
  })
  it('trims whitespace', () => {
    expect(isValidSolanaAddress('  rkubjTrZYioRSeXwDnhwGQzvW3qkcin72JSxUt3WMVp  ')).toBe(true)
  })
})

describe('tierForBalance', () => {
  it('maps balances to dragon tiers', () => {
    expect(tierForBalance(0.5).name).toBe('Hatchling')
    expect(tierForBalance(9.99).name).toBe('Hatchling')
    expect(tierForBalance(10).name).toBe('Whelp')
    expect(tierForBalance(150).name).toBe('Drake')
    expect(tierForBalance(1000).name).toBe('Wyrm')
    expect(tierForBalance(50000).name).toBe('Elder Dragon')
  })
  it('returns null for zero or invalid', () => {
    expect(tierForBalance(0)).toBeNull()
    expect(tierForBalance(-5)).toBeNull()
    expect(tierForBalance('abc')).toBeNull()
  })
})

describe('nextTier', () => {
  it('reports the next tier and amount needed', () => {
    const n = nextTier(40)
    expect(n.tier.name).toBe('Drake')
    expect(n.needed).toBe(60)
  })
  it('returns null at the top tier', () => {
    expect(nextTier(20000)).toBeNull()
  })
})

describe('holderScore', () => {
  it('is balance times days, floored', () => {
    expect(holderScore(10, 30)).toBe(300)
    expect(holderScore(1.5, 10)).toBe(15)
    expect(holderScore(0, 100)).toBe(0)
  })
  it('guards invalid input', () => {
    expect(holderScore('x', 5)).toBe(0)
    expect(holderScore(5, -1)).toBe(0)
  })
})

describe('daysBetween', () => {
  it('counts whole days', () => {
    expect(daysBetween(1000000, 1000000 + 86400 * 10 + 500)).toBe(10)
  })
  it('returns 0 for bad input', () => {
    expect(daysBetween(0, 100)).toBe(0)
    expect(daysBetween(200, 100)).toBe(0)
  })
})

describe('rankInLargest', () => {
  const largest = [1000, 500, 100, 10]
  it('ranks inside the list', () => {
    expect(rankInLargest(2000, largest)).toBe(1)
    expect(rankInLargest(750, largest)).toBe(2)
    expect(rankInLargest(50, largest)).toBe(4)
  })
  it('returns null outside the list', () => {
    expect(rankInLargest(5, largest)).toBeNull()
    expect(rankInLargest(0, largest)).toBeNull()
  })
})

describe('shareOfSupply', () => {
  it('computes percent', () => {
    expect(shareOfSupply(50, 200)).toBe(25)
    expect(shareOfSupply(10, 0)).toBe(0)
  })
})

describe('parseOwnerTokenAccounts', () => {
  it('sums uiAmounts across accounts', () => {
    const result = {
      value: [
        { pubkey: 'A', account: { data: { parsed: { info: { tokenAmount: { uiAmount: 12.5 } } } } } },
        { pubkey: 'B', account: { data: { parsed: { info: { tokenAmount: { uiAmount: 2.5 } } } } } },
        { pubkey: 'C', account: { data: { parsed: { info: {} } } } },
      ],
    }
    const parsed = parseOwnerTokenAccounts(result)
    expect(parsed.total).toBe(15)
    expect(parsed.accounts).toHaveLength(2)
  })
  it('handles missing result', () => {
    expect(parseOwnerTokenAccounts(null).total).toBe(0)
    expect(parseOwnerTokenAccounts({}).total).toBe(0)
  })
})

describe('parseLargestAccounts', () => {
  it('parses and sorts descending', () => {
    const result = {
      value: [
        { address: 'B', uiAmount: 10 },
        { address: 'A', uiAmount: 100 },
        { address: 'C', uiAmount: 'x' },
      ],
    }
    const list = parseLargestAccounts(result)
    expect(list).toEqual([
      { address: 'A', amount: 100 },
      { address: 'B', amount: 10 },
    ])
  })
})

describe('oldestBlockTime', () => {
  it('finds the minimum blockTime', () => {
    expect(oldestBlockTime([{ blockTime: 300 }, { blockTime: 100 }, { blockTime: 200 }])).toBe(100)
  })
  it('returns null for empty', () => {
    expect(oldestBlockTime([])).toBeNull()
    expect(oldestBlockTime(null)).toBeNull()
  })
})

describe('formatNumber and shortAddress', () => {
  it('formats with separators', () => {
    expect(formatNumber(1234567.891)).toBe('1,234,567.89')
    expect(formatNumber('x')).toBe('0')
  })
  it('shortens addresses', () => {
    expect(shortAddress('rkubjTrZYioRSeXwDnhwGQzvW3qkcin72JSxUt3WMVp')).toBe('rkub…WMVp')
  })
})
