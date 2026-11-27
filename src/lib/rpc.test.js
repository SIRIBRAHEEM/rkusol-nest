import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  base58Decode,
  base58Encode,
  deriveAssociatedTokenAddress,
  parseTokenAccountInfo,
  parseTokenAccountValue,
  RKUSOL_MINT,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
} from './holders.js'
import {
  fetchSupply,
  fetchLargestAccounts,
  fetchWalletBalance,
  fetchFirstActivity,
  fetchMintTokenProgram,
  __ENDPOINTS__,
  __resetCacheForTests,
} from './rpc.js'

const TATUM = 'https://solana-mainnet.gateway.tatum.io'
const OFFICIAL = 'https://api.mainnet-beta.solana.com'
const PUBLICNODE = 'https://solana-rpc.publicnode.com'
const OWNER = '7s1da8DduuBFqGra5bJBjpnvL5E9mGzCuMk1Qkh4or2Z'
const ATA = '8zEK5tSKQogXFTY2tUwDAzrptMgCQonQatsYr1U3LKR6'
// Same owner/mint derived with the Token-2022 program (verified against
// the local derivation; the mint itself is classic SPL Token on chain).
const ATA_2022 = 'Gtkw4StwZMT2ZqrwUyeneFMgwv1LAdUbRJRpBdLSPPjF'
// Real on-chain values for the largest holder, read live 27 Nov 2026.
const TOP_BALANCE = 118453.575177705

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

describe('ATA derivation', () => {
  it('derives the known ATA for the largest rkuSOL holder', async () => {
    expect(await deriveAssociatedTokenAddress(OWNER)).toBe(ATA)
  })
  it('derives a different ATA with the Token-2022 program', async () => {
    expect(await deriveAssociatedTokenAddress(OWNER, RKUSOL_MINT, TOKEN_2022_PROGRAM_ID)).toBe(ATA_2022)
    expect(ATA_2022).not.toBe(ATA)
  })
  it('round-trips base58', () => {
    const bytes = base58Decode(ATA)
    expect(bytes).toHaveLength(32)
    expect(base58Encode(bytes)).toBe(ATA)
    expect(base58Encode(base58Decode('11111111111111111111111111111111'))).toBe(
      '11111111111111111111111111111111',
    )
  })
  it('rejects invalid owners', async () => {
    expect(await deriveAssociatedTokenAddress('not-an-address')).toBeNull()
    expect(await deriveAssociatedTokenAddress('')).toBeNull()
  })
})

describe('parseTokenAccountInfo', () => {
  it('parses a jsonParsed token account', () => {
    const parsed = parseTokenAccountInfo({
      value: {
        data: {
          parsed: {
            info: {
              mint: RKUSOL_MINT,
              owner: OWNER,
              tokenAmount: { uiAmount: 12.5, uiAmountString: '12.5' },
            },
          },
        },
      },
    })
    expect(parsed).toEqual({ mint: RKUSOL_MINT, owner: OWNER, amount: 12.5 })
  })
  it('returns null for missing or malformed accounts', () => {
    expect(parseTokenAccountInfo({ value: null })).toBeNull()
    expect(parseTokenAccountInfo({})).toBeNull()
    expect(parseTokenAccountInfo(null)).toBeNull()
  })
  it('parses the raw base64 layout (real top-holder account bytes)', () => {
    // getAccountInfo base64 for 8zEK5tSKQogXFTY2tUwDAzrptMgCQonQatsYr1U3LKR6,
    // read live 27 Nov 2026: mint at 0, owner at 32, amount u64 LE at 64.
    const parsed = parseTokenAccountValue({
      data: [
        'DL8a9Xgp1dyVQo1XEZhfUVRBwa/t+KNhxDsaD0++Lh9l9d/9fISvdail973OoWIuKzq/h/xTqHG5CFYaOosb3ulVRZ+7awAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        'base64',
      ],
    })
    expect(parsed).toEqual({ mint: RKUSOL_MINT, owner: OWNER, amount: TOP_BALANCE })
  })
})

describe('endpoint routing', () => {
  it('routes token reads to Tatum first, account reads and signatures to PublicNode first', () => {
    expect(__ENDPOINTS__.TOKEN_READ_ENDPOINTS[0]).toBe(TATUM)
    expect(__ENDPOINTS__.SIGNATURE_ENDPOINTS[0]).toBe(PUBLICNODE)
    expect(__ENDPOINTS__.ACCOUNT_READ_ENDPOINTS[0]).toBe(PUBLICNODE)
    expect(__ENDPOINTS__.TOKEN_READ_ENDPOINTS).toContain(OFFICIAL)
  })
  it('no longer uses the dead Alchemy demo or OnFinality public endpoints', () => {
    const all = Object.values(__ENDPOINTS__).flat().join(' ')
    expect(all).not.toContain('alchemy')
    expect(all).not.toContain('onfinality')
  })
})

describe('rpc fallthrough (mocked fetch)', () => {
  let calls
  beforeEach(() => {
    calls = []
    __resetCacheForTests()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function mockFetch(handler) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, options) => {
        const body = JSON.parse(options.body)
        calls.push({ url, method: body.method })
        return handler(url, body.method, body.params)
      }),
    )
  }

  it('falls through to the next endpoint when the first returns 429', async () => {
    mockFetch((url) => {
      if (url === TATUM) return jsonResponse({}, 429)
      return jsonResponse({ result: { value: { uiAmount: 177745.23, uiAmountString: '177745.23' } } })
    })
    await expect(fetchSupply()).resolves.toBeCloseTo(177745.23)
    expect(calls.some((c) => c.url === OFFICIAL && c.method === 'getTokenSupply')).toBe(true)
  })

  it('rejects an empty largest-accounts list and tries the next endpoint', async () => {
    mockFetch((url) => {
      if (url === TATUM) return jsonResponse({ result: { value: [] } })
      return jsonResponse({
        result: { value: [{ address: ATA, uiAmount: 118453.57, uiAmountString: '118453.57' }] },
      })
    })
    const list = await fetchLargestAccounts()
    expect(list).toHaveLength(1)
    expect(list[0].address).toBe(ATA)
  })

  // A jsonParsed token-account value, as getMultipleAccounts returns it.
  function tokenAccountValue(owner, amount) {
    return {
      data: {
        parsed: {
          info: {
            mint: RKUSOL_MINT,
            owner,
            tokenAmount: { uiAmount: amount, uiAmountString: String(amount) },
          },
        },
      },
    }
  }

  // Standard wallet-check mock: mint is classic SPL Token, the batched
  // account read answers from `accountsByAddress`, owner scan paywalled.
  function mockWalletCheck(accountsByAddress, mintProgram = TOKEN_PROGRAM_ID) {
    mockFetch((url, method, params) => {
      if (method === 'getAccountInfo') {
        return jsonResponse({ result: { value: { owner: mintProgram, data: { parsed: { type: 'mint' } } } } })
      }
      if (method === 'getMultipleAccounts') {
        return jsonResponse({
          result: { value: params[0].map((a) => accountsByAddress[a] ?? null) },
        })
      }
      // Owner scan paywalled everywhere: must not break the direct reads.
      return jsonResponse({ error: { message: 'paid only' } })
    })
  }

  it('reads the known largest holder balance from its ATA (live vector)', async () => {
    mockWalletCheck({ [ATA]: tokenAccountValue(OWNER, TOP_BALANCE) })
    const { total, accounts } = await fetchWalletBalance(OWNER)
    expect(total).toBeCloseTo(TOP_BALANCE)
    expect(accounts).toEqual([{ address: ATA, amount: TOP_BALANCE }])
  })

  it('accepts a pasted token account address directly', async () => {
    // Users copy token account addresses from the leaderboard/explorers.
    // Pasting the ATA itself must return its balance, not a false zero.
    mockWalletCheck({ [ATA]: tokenAccountValue(OWNER, TOP_BALANCE) })
    const { total, accounts } = await fetchWalletBalance(ATA)
    expect(total).toBeCloseTo(TOP_BALANCE)
    expect(accounts).toEqual([{ address: ATA, amount: TOP_BALANCE }])
  })

  it('uses the mint token program read from chain for ATA derivation', async () => {
    // If the mint were Token-2022, the ATA is ATA_2022, not ATA. The
    // balance must be found there.
    mockWalletCheck({ [ATA_2022]: tokenAccountValue(OWNER, 42.5) }, TOKEN_2022_PROGRAM_ID)
    await expect(fetchMintTokenProgram()).resolves.toBe(TOKEN_2022_PROGRAM_ID)
    const { total, accounts } = await fetchWalletBalance(OWNER)
    expect(total).toBeCloseTo(42.5)
    expect(accounts).toEqual([{ address: ATA_2022, amount: 42.5 }])
  })

  it('merges a non-ATA account found by the owner scan', async () => {
    const extra = '6CsD9U2EUSZpfQbQxVPUvdxZ9gwDdkEu2wUZt1JXfyRv'
    mockFetch((url, method, params) => {
      if (method === 'getAccountInfo') {
        return jsonResponse({ result: { value: { owner: TOKEN_PROGRAM_ID, data: { parsed: { type: 'mint' } } } } })
      }
      if (method === 'getMultipleAccounts') {
        return jsonResponse({ result: { value: params[0].map(() => null) } })
      }
      if (method === 'getTokenAccountsByOwner') {
        return jsonResponse({
          result: {
            value: [
              {
                pubkey: extra,
                account: {
                  data: {
                    parsed: {
                      info: {
                        mint: RKUSOL_MINT,
                        owner: OWNER,
                        tokenAmount: { uiAmount: 24009.09, uiAmountString: '24009.09' },
                      },
                    },
                  },
                },
              },
            ],
          },
        })
      }
      return jsonResponse({ error: { message: 'nope' } })
    })
    const { total, accounts } = await fetchWalletBalance(OWNER)
    expect(total).toBeCloseTo(24009.09)
    expect(accounts).toEqual([{ address: extra, amount: 24009.09 }])
  })

  it('reports zero when no account exists and the owner scan is unavailable', async () => {
    mockWalletCheck({})
    const { total, accounts } = await fetchWalletBalance(OWNER)
    expect(total).toBe(0)
    expect(accounts).toEqual([])
  })

  it('returns a clean zero for a real wallet with no rkuSOL account (live-shaped)', async () => {
    // Live vector 27 Nov 2026: Ibrahim's wallet
    // DGRkJe7KjpStG3vShPeHYyga5DaxtcriDEHFNrEY675i exists on mainnet as
    // a system account (0.00178 SOL) but holds no rkuSOL token account.
    // getMultipleAccounts returns the wallet itself as a non-token
    // account (empty base64 data) and null for both ATAs. The checker
    // must report total 0 with no accounts, so the UI can show its
    // explicit "holds 0" state instead of looking broken.
    const wallet = 'DGRkJe7KjpStG3vShPeHYyga5DaxtcriDEHFNrEY675i'
    const systemAccountValue = {
      data: ['', 'base64'],
      executable: false,
      lamports: 1783152,
      owner: '11111111111111111111111111111111',
      space: 0,
    }
    mockWalletCheck({ [wallet]: systemAccountValue })
    const { total, accounts } = await fetchWalletBalance(wallet)
    expect(total).toBe(0)
    expect(accounts).toEqual([])
  })

  it('treats a gateway statusCode error body as a failure, not an empty answer', async () => {
    mockFetch((url, method) => {
      if (url === TATUM && method === 'getTokenSupply') {
        return jsonResponse({ statusCode: 429, message: 'You have exceeded your limit' })
      }
      return jsonResponse({ result: { value: { uiAmount: 177745.23, uiAmountString: '177745.23' } } })
    })
    await expect(fetchSupply()).resolves.toBeCloseTo(177745.23)
    expect(calls.some((c) => c.url === OFFICIAL && c.method === 'getTokenSupply')).toBe(true)
  })

  it('routes signature history to PublicNode first', async () => {
    mockFetch((url, method) => {
      if (method === 'getSignaturesForAddress') {
        return jsonResponse({ result: [{ blockTime: 1700000000, signature: 'sig1' }] })
      }
      return jsonResponse({ error: { message: 'nope' } })
    })
    const oldest = await fetchFirstActivity(ATA)
    expect(oldest).toBe(1700000000)
    expect(calls[0].url).toBe(PUBLICNODE)
  })

  it('shares one in-flight request for concurrent identical calls', async () => {
    let supplyCalls = 0
    mockFetch((url, method) => {
      if (method === 'getTokenSupply') {
        supplyCalls++
        return jsonResponse({ result: { value: { uiAmount: 5, uiAmountString: '5' } } })
      }
      return jsonResponse({ error: { message: 'nope' } })
    })
    const [a, b] = await Promise.all([fetchSupply(), fetchSupply()])
    expect(a).toBe(5)
    expect(b).toBe(5)
    expect(supplyCalls).toBe(1)
  })
})
