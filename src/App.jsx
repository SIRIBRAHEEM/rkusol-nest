import { useEffect, useRef, useState } from 'react'
import {
  TIERS,
  isValidSolanaAddress,
  tierForBalance,
  nextTier,
  holderScore,
  daysBetween,
  rankInLargest,
  rankOfAccount,
  shareOfSupply,
  priceDirection,
  formatNumber,
  shortAddress,
} from './lib/holders.js'
import {
  fetchSupply,
  fetchLargestAccounts,
  fetchWalletBalance,
  fetchFirstActivity,
  fetchSolPriceUsd,
  fetchTvlUsd,
} from './lib/rpc.js'

const FAST_REFRESH_MS = 20000
const SLOW_REFRESH_MS = 60000

function DirectionArrow({ dir }) {
  if (dir === 'up') return <span className="text-[#3f7a12]" aria-label="up">▲</span>
  if (dir === 'down') return <span className="text-red-700" aria-label="down">▼</span>
  return null
}

function StatCard({ label, value, valueKey, dir = 'flat', sub, live, stale, tilt = '' }) {
  return (
    <div className={`fn-card-sm p-5 ${tilt}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink">{label}</p>
        {live && !stale && (
          <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#3f7a12]">
            Live
          </span>
        )}
        {live && stale && (
          <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-amber-900 bg-amber-200 border-2 border-ink rounded-full px-2 py-0.5">
            Stale
          </span>
        )}
      </div>
      <p className="mt-3 text-3xl font-bold tracking-tight text-ink">
        <span
          key={valueKey}
          className={dir === 'up' ? 'price-up' : dir === 'down' ? 'price-down' : undefined}
        >
          {value}
        </span>{' '}
        <DirectionArrow dir={dir} />
      </p>
      <p className="mt-1.5 font-mono text-[11px] uppercase text-ink/60">{sub}</p>
    </div>
  )
}

export default function App() {
  const [supply, setSupply] = useState(null)
  const [tvl, setTvl] = useState(null)
  const [solPrice, setSolPrice] = useState(null)
  const [largest, setLargest] = useState([])
  const [dirs, setDirs] = useState({ supply: 'flat', tvl: 'flat', price: 'flat' })
  const [statsLoading, setStatsLoading] = useState(true)
  const [statsError, setStatsError] = useState('')
  const [stale, setStale] = useState(false)
  const [lastUpdated, setLastUpdated] = useState(null)
  const prevRef = useRef({ supply: null, tvl: null, price: null })

  const [address, setAddress] = useState('')
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState('')
  const [holder, setHolder] = useState(null)
  const cardRef = useRef(null)

  // The result card renders below the checker. Without scrolling to it,
  // a check on a phone looks like nothing happened, so bring it into
  // view as soon as a result lands.
  useEffect(() => {
    if (holder && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [holder])

  function applyLive(key, value, setter) {
    const dir = priceDirection(prevRef.current[key], value)
    prevRef.current[key] = value
    setter(value)
    setDirs((d) => ({ ...d, [key]: dir }))
  }

  useEffect(() => {
    let cancelled = false

    async function refreshFast(isFirst) {
      const [s, t, p] = await Promise.allSettled([fetchSupply(), fetchTvlUsd(), fetchSolPriceUsd()])
      if (cancelled) return
      let anyOk = false
      if (s.status === 'fulfilled') {
        applyLive('supply', s.value, setSupply)
        anyOk = true
      }
      if (t.status === 'fulfilled') {
        applyLive('tvl', t.value, setTvl)
        anyOk = true
      }
      if (p.status === 'fulfilled') {
        applyLive('price', p.value, setSolPrice)
        anyOk = true
      }
      if (anyOk) {
        setLastUpdated(new Date())
        setStale(s.status !== 'fulfilled' || t.status !== 'fulfilled' || p.status !== 'fulfilled')
      } else if (!isFirst) {
        // Keep the last good values on screen and mark them stale.
        setStale(true)
      }
      return { supplyOk: s.status === 'fulfilled' }
    }

    async function refreshLargest() {
      try {
        const list = await fetchLargestAccounts()
        if (!cancelled) setLargest(list)
        return true
      } catch {
        return false
      }
    }

    async function load() {
      const [fast, largestOk] = await Promise.all([refreshFast(true), refreshLargest()])
      if (cancelled) return
      setStatsLoading(false)
      if (!fast.supplyOk && !largestOk) {
        setStatsError('Live chain data could not be loaded right now. Public RPC endpoints may be busy. Try again in a moment.')
      }
    }
    load()

    const fastTimer = setInterval(() => refreshFast(false), FAST_REFRESH_MS)
    const slowTimer = setInterval(() => refreshLargest(), SLOW_REFRESH_MS)
    return () => {
      cancelled = true
      clearInterval(fastTimer)
      clearInterval(slowTimer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function checkWallet(e) {
    e.preventDefault()
    setCheckError('')
    setHolder(null)
    const addr = address.trim()
    if (!isValidSolanaAddress(addr)) {
      setCheckError('That does not look like a Solana wallet address. Check it and try again.')
      return
    }
    setChecking(true)
    try {
      const { total, accounts } = await fetchWalletBalance(addr)

      // Days held: oldest first activity across the wallet's rkuSOL token
      // accounts (bounded). A failure here must not hide the balance, so it
      // is caught separately and reported as unknown.
      let daysHeld = null
      let daysNote = 'First activity could not be read, so days held is unknown.'
      if (total <= 0) {
        daysHeld = 0
        daysNote = 'No rkuSOL balance in this wallet.'
      } else if (accounts.length > 0) {
        try {
          let oldest = null
          for (const acc of accounts.slice(0, 5)) {
            const first = await fetchFirstActivity(acc.address)
            if (first && (oldest === null || first < oldest)) oldest = first
          }
          if (oldest) {
            daysHeld = daysBetween(oldest, Math.floor(Date.now() / 1000))
            daysNote = 'Estimated from the oldest transaction on this rkuSOL token account. It is an estimate, not an exact start date.'
          }
        } catch {
          daysHeld = null
        }
      } else {
        daysNote = 'No rkuSOL token account found for this wallet.'
      }

      // Rank and share need the leaderboard and supply. If the page stats
      // have not landed yet, fetch them now instead of guessing.
      let largestList = largest
      if (largestList.length === 0) {
        try {
          largestList = await fetchLargestAccounts()
          setLargest(largestList)
        } catch {
          largestList = []
        }
      }
      let supplyValue = supply
      if (supplyValue === null) {
        try {
          supplyValue = await fetchSupply()
          applyLive('supply', supplyValue, setSupply)
        } catch {
          supplyValue = null
        }
      }

      const exactRank = accounts
        .map((a) => rankOfAccount(a.address, largestList))
        .find((r) => r !== null)
      const maxAccount = accounts.reduce((m, a) => Math.max(m, a.amount), 0)
      const rank = exactRank ?? rankInLargest(maxAccount, largestList.map((x) => x.amount))

      setHolder({
        address: addr,
        balance: total,
        accounts,
        tier: tierForBalance(total),
        next: nextTier(total),
        daysHeld,
        daysNote,
        score: holderScore(total, daysHeld),
        rank,
        share: supplyValue ? shareOfSupply(total, supplyValue) : null,
      })
    } catch {
      setCheckError('The chain lookup failed. Public RPC endpoints may be busy. Try again in a moment.')
    } finally {
      setChecking(false)
    }
  }

  function downloadCard() {
    if (!holder) return
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 1200
      canvas.height = 675
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas unavailable')
      ctx.fillStyle = '#EFEEE9'
      ctx.fillRect(0, 0, 1200, 675)
      ctx.fillStyle = '#fffdf4'
      ctx.fillRect(24, 24, 1152, 627)
      ctx.strokeStyle = '#223D0E'
      ctx.lineWidth = 6
      ctx.strokeRect(24, 24, 1152, 627)
      ctx.fillStyle = '#cde86a'
      ctx.fillRect(60, 120, 340, 46)
      ctx.strokeStyle = '#223D0E'
      ctx.lineWidth = 3
      ctx.strokeRect(60, 120, 340, 46)
      ctx.fillStyle = '#223D0E'
      ctx.font = 'bold 54px sans-serif'
      ctx.fillText('rkuSOL Nest', 60, 110)
      ctx.font = 'bold 28px sans-serif'
      ctx.fillText('rkuSOL Holder Card', 74, 153)
      ctx.font = 'bold 72px sans-serif'
      ctx.fillText(`${formatNumber(holder.balance)} rkuSOL`, 60, 280)
      ctx.font = '34px sans-serif'
      ctx.fillText(`Tier: ${holder.tier ? holder.tier.name : 'Not a holder yet'}`, 60, 350)
      ctx.fillText(`Score (est.): ${holder.score === null ? 'Unknown' : formatNumber(holder.score, 0)}`, 60, 410)
      ctx.fillText(`Days held (est.): ${holder.daysHeld === null ? 'Unknown' : holder.daysHeld}`, 60, 470)
      ctx.fillText(`Rank: ${holder.rank ? '#' + holder.rank : 'Outside top 20'}`, 60, 530)
      ctx.font = '24px monospace'
      ctx.fillStyle = 'rgba(34,61,14,0.7)'
      ctx.fillText(shortAddress(holder.address), 60, 600)
      ctx.fillText('Community made, not official.', 60, 635)
      const link = document.createElement('a')
      link.download = 'rkusol-nest-holder-card.png'
      link.href = canvas.toDataURL('image/png')
      link.click()
    } catch {
      setCheckError('The holder card could not be created in this browser. Your balance above is still correct.')
    }
  }

  const loadingValue = '...'
  const unavailableValue = 'Unavailable'

  return (
    <div className="min-h-screen text-ink" id="top">
      <div className="max-w-[1180px] mx-auto px-4 sm:px-6">
        {/* Top bar */}
        <header className="flex items-center justify-between py-5">
          <div className="flex items-center gap-3">
            <span className="fn-chip flex px-3 py-1.5">
              <img src="/assets/raiku-logo-ink.svg" alt="Raiku" className="h-[19px] block" />
            </span>
            <span className="font-bold text-[19px] tracking-tight">rkuSOL Nest</span>
          </div>
          <nav className="hidden md:flex gap-2.5" aria-label="Sections">
            <a href="#top" className="fn-pill fn-pill-on px-4 py-2 text-[13px] font-semibold">Home</a>
            <a href="#checker" className="fn-pill px-4 py-2 text-[13px] font-semibold">Checker</a>
            <a href="#holders" className="fn-pill px-4 py-2 text-[13px] font-semibold">Top holders</a>
            <a href="#tiers" className="fn-pill px-4 py-2 text-[13px] font-semibold">Tiers</a>
            <a
              href="https://stake.raiku.com"
              target="_blank"
              rel="noopener noreferrer"
              className="fn-pill px-4 py-2 text-[13px] font-semibold"
            >
              Stake at Raiku
            </a>
          </nav>
        </header>

        {/* Hero + checker */}
        <section className="grid grid-cols-1 lg:grid-cols-[1.25fr_0.9fr] gap-8 pt-6 pb-10 items-start">
          <div>
            <span className="fn-tag inline-block px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide">
              Community made · Not official
            </span>
            <h1 className="mt-5 text-[clamp(40px,5.6vw,74px)] leading-[1.02] font-bold tracking-tight">
              Notes from the <span className="fn-hl">dragon nest</span>.
            </h1>
            <p className="mt-4 text-[16.5px] leading-relaxed max-w-[50ch]">
              A friendly little field guide to your rkuSOL. Paste any Solana wallet and see its rkuSOL
              balance, holder rank, dragon tier, score and days held, read live from the chain. A small
              place where your staking story lives. Everything read live from Solana, nothing stored.
            </p>
          </div>

          <div id="checker" className="fn-card tilt-note p-6">
            <h2 className="text-[19px] font-bold">Check a wallet</h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed">
              Paste an address. We read its public rkuSOL balance and show tier, rank and days held.
              Balances are fetched live from a public Solana RPC the moment you check. Nothing is stored.
            </p>
            <form onSubmit={checkWallet} className="mt-4 flex flex-col sm:flex-row gap-2.5">
              <input
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value)
                  setHolder(null)
                  setCheckError('')
                }}
                placeholder="Solana wallet address"
                aria-label="Solana wallet address"
                autoComplete="off"
                spellCheck={false}
                className="fn-input flex-1 min-w-0 px-3.5 py-3 font-mono text-[12.5px] text-ink placeholder:text-ink/40"
              />
              <button
                type="submit"
                disabled={checking}
                className="fn-btn font-bold text-[13px] px-5 py-3 disabled:opacity-50"
              >
                {checking ? 'Reading chain...' : 'Check wallet'}
              </button>
            </form>
            {checkError && (
              <p role="alert" className="mt-3 text-sm font-semibold text-red-700">
                {checkError}
              </p>
            )}
            <div className="mt-4 border-t-2 border-dashed border-ink pt-3 text-xs leading-relaxed">
              <p className="font-bold">Stay safe</p>
              <p className="mt-1">
                Never share your seed phrase or private key. This site will never ask for them. We collect
                no data: your wallet address is only read from public Solana data and is not stored or sent
                to any server we control. Always verify links before connecting anything.
              </p>
            </div>
          </div>
        </section>

        {/* Holder result */}
        {holder && (
          <section ref={cardRef} className="mb-10 bg-deep text-paper border-2 border-ink rounded-[18px] shadow-[6px_6px_0_#223D0E] p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-paper/60">
                  {shortAddress(holder.address)}
                </p>
                <p className="mt-2 text-4xl font-bold tracking-tight">
                  {formatNumber(holder.balance)} <span className="text-paper/70 text-2xl">rkuSOL</span>
                </p>
                <p className="mt-1 text-paper/60 text-sm">
                  {holder.share === null ? 'Share of supply unknown' : `${formatNumber(holder.share, 4)}% of total supply`}
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-paper/60">Dragon tier</p>
                <p className="mt-2">
                  <span className="fn-sticker inline-block px-3 py-1 text-sm font-bold uppercase text-ink">
                    {holder.tier ? holder.tier.name : 'Not a holder yet'}
                  </span>
                </p>
                {holder.balance <= 0 ? (
                  <p className="mt-2 text-sm text-paper/60">Hold any amount of rkuSOL to become a Hatchling</p>
                ) : (
                  holder.next &&
                  holder.next.needed > 0 && (
                    <p className="mt-2 text-sm text-paper/60">
                      {formatNumber(holder.next.needed)} more to reach {holder.next.tier.name}
                    </p>
                  )
                )}
              </div>
            </div>
            {holder.balance <= 0 ? (
              <p role="status" className="mt-5 rounded-xl border-2 border-paper/40 bg-paper/10 px-4 py-3 text-sm leading-relaxed">
                <strong>Check complete: this wallet holds 0 rkuSOL.</strong> We read Solana mainnet
                live and found no rkuSOL balance for this address. If you expected a balance, make
                sure you pasted the wallet that holds the rkuSOL (not a different wallet), then check
                again. You can verify on Solscan with the button below.
              </p>
            ) : (
              holder.accounts?.length > 0 && (
                <div className="mt-5 rounded-xl border-2 border-paper/30 px-4 py-3">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-paper/60">
                    rkuSOL token accounts found
                  </p>
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {holder.accounts.map((a) => (
                      <li key={a.address} className="flex flex-wrap items-baseline justify-between gap-2">
                        <a
                          href={`https://solscan.io/account/${a.address}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-xs underline decoration-paper/40 underline-offset-2 hover:decoration-paper"
                        >
                          {shortAddress(a.address)}
                        </a>
                        <span className="font-semibold">{formatNumber(a.amount)} rkuSOL</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            )}
            <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border-2 border-paper/30 p-4">
                <p className="font-mono text-[10px] uppercase tracking-widest text-paper/60">Rank</p>
                <p className="mt-1 text-xl font-semibold">{holder.rank ? `#${holder.rank}` : 'Outside top 20'}</p>
                <p className="text-xs text-paper/60">Among largest accounts</p>
              </div>
              <div className="rounded-xl border-2 border-paper/30 p-4">
                <p className="font-mono text-[10px] uppercase tracking-widest text-paper/60">Score (est.)</p>
                <p className="mt-1 text-xl font-semibold">{holder.score === null ? 'Unknown' : formatNumber(holder.score, 0)}</p>
                <p className="text-xs text-paper/60">Balance × days held</p>
              </div>
              <div className="rounded-xl border-2 border-paper/30 p-4">
                <p className="font-mono text-[10px] uppercase tracking-widest text-paper/60">Days held (est.)</p>
                <p className="mt-1 text-xl font-semibold">{holder.daysHeld === null ? 'Unknown' : holder.daysHeld}</p>
                <p className="text-xs text-paper/60">{holder.daysNote}</p>
              </div>
              <div className="rounded-xl border-2 border-paper/30 p-4">
                <p className="font-mono text-[10px] uppercase tracking-widest text-paper/60">Share of supply</p>
                <p className="mt-1 text-xl font-semibold">{holder.share === null ? 'Unknown' : `${formatNumber(holder.share, 4)}%`}</p>
                <p className="text-xs text-paper/60">Of all rkuSOL</p>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                onClick={downloadCard}
                className="rounded-xl bg-lime text-ink border-2 border-ink font-bold px-5 py-2.5 shadow-[3px_3px_0_rgba(239,238,233,0.35)] focus:outline-none focus:ring-2 focus:ring-paper/50"
              >
                Download holder card (PNG)
              </button>
              <a
                href={`https://solscan.io/account/${holder.address}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl border-2 border-paper/50 text-paper px-5 py-2.5 font-semibold hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-paper/50"
              >
                View on Solscan
              </a>
            </div>
          </section>
        )}

        {/* Live stats */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[18px] mb-3">
          <StatCard
            label="rkuSOL supply"
            value={supply !== null ? formatNumber(supply, 0) : statsLoading ? loadingValue : unavailableValue}
            valueKey={supply ?? 'none'}
            dir={dirs.supply}
            sub="Tokens in circulation · Solana RPC"
            live={supply !== null}
            stale={stale}
          />
          <StatCard
            label="Pool TVL"
            value={tvl !== null ? `$${formatNumber(tvl, 0)}` : statsLoading ? loadingValue : unavailableValue}
            valueKey={tvl ?? 'none'}
            dir={dirs.tvl}
            sub="Raiku Staked SOL · DefiLlama"
            live={tvl !== null}
            stale={stale}
            tilt="tilt-l"
          />
          <StatCard
            label="SOL price"
            value={solPrice !== null ? `$${formatNumber(solPrice)}` : statsLoading ? loadingValue : unavailableValue}
            valueKey={solPrice ?? 'none'}
            dir={dirs.price}
            sub="CoinGecko · refreshes every 20s"
            live={solPrice !== null}
            stale={stale}
            tilt="tilt-r"
          />
          <StatCard
            label="Largest holder"
            value={largest.length ? `${formatNumber(largest[0].amount, 0)} rkuSOL` : statsLoading ? loadingValue : unavailableValue}
            valueKey={largest.length ? largest[0].amount : 'none'}
            sub={largest.length ? shortAddress(largest[0].address) : statsLoading ? 'Loading live data' : 'Chain data not available'}
            live={largest.length > 0}
            stale={stale}
          />
        </section>
        <p className="font-mono text-xs text-ink/60" aria-live="polite">
          {lastUpdated
            ? `Live data updated ${lastUpdated.toLocaleTimeString()}${stale ? ' · last refresh failed, showing last good values' : ''}`
            : statsLoading
              ? 'Loading live data...'
              : 'Live data not available right now'}
        </p>
        {statsError && (
          <p role="alert" className="mt-4 fn-card-sm bg-amber-100 text-amber-900 px-4 py-3 text-sm">
            {statsError}
          </p>
        )}

        {/* Leaderboard */}
        <section id="holders" className="pt-10 pb-11">
          <div className="flex items-center gap-3">
            <h2 className="text-[28px] font-bold tracking-tight">Top holders</h2>
            {largest.length > 0 && (
              <span className="fn-sticker px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest">
                Live
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-ink/70 mb-5">
            The biggest hoards in the nest, live from chain. Largest rkuSOL accounts by balance, straight
            from Solana RPC (getTokenLargestAccounts).
          </p>
          {largest.length === 0 ? (
            <div className="fn-card px-6 py-5 text-ink/70">
              {statsLoading ? 'Loading leaderboard...' : 'Leaderboard data is not available right now.'}
            </div>
          ) : (
            <div className="fn-card px-5 sm:px-6 py-2">
              {largest.slice(0, 20).map((row, i) => (
                <div key={row.address} className="fn-row flex items-baseline gap-3 py-3.5 text-[14.5px]">
                  <span className="font-bold w-[26px] shrink-0">{i + 1}</span>
                  <a
                    className="font-mono hover:underline shrink-0"
                    href={`https://solscan.io/account/${row.address}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {shortAddress(row.address)}
                  </a>
                  <span className="fn-sticker hidden sm:inline-block px-2.5 py-0.5 text-[11px] font-bold uppercase shrink-0">
                    {tierForBalance(row.amount)?.name ?? 'Not a holder'}
                  </span>
                  <span className="fn-dots" aria-hidden="true"></span>
                  <span className="font-mono shrink-0">{formatNumber(row.amount)} rkuSOL</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Dragon ladder */}
        <section id="tiers" className="pb-11">
          <h2 className="text-[28px] font-bold tracking-tight">Dragon ladder</h2>
          <p className="mt-1.5 text-sm text-ink/70 mb-5">
            Five tiers, by balance held. Score is balance-days: 1 rkuSOL held for 1 day earns 1 point
            (estimated from first on-chain activity).
          </p>
          <div className="flex gap-3.5 flex-wrap">
            {[...TIERS].reverse().map((tier, i) => {
              const hot = tier.name === 'Elder Dragon'
              const tilt = i % 2 === 0 ? 'tilt-l' : 'tilt-r'
              return (
                <div
                  key={tier.name}
                  className={`flex-1 min-w-[150px] rounded-2xl border-2 border-ink p-[18px] shadow-[4px_4px_0_#223D0E] ${tilt} ${
                    hot ? 'bg-ink text-paper' : 'bg-cream text-ink'
                  }`}
                >
                  <p className="font-bold text-base mb-1">{tier.name}</p>
                  <p className={`font-mono text-xs ${hot ? 'text-paper/70' : 'text-ink/70'}`}>
                    {tier.min === 0 ? 'Any balance' : `${formatNumber(tier.min, 0)}+ rkuSOL`}
                  </p>
                  <p className={`text-[13px] mt-2 leading-relaxed ${hot ? 'text-paper/85' : 'text-ink/80'}`}>
                    {tier.blurb}
                  </p>
                </div>
              )
            })}
          </div>
        </section>

        {/* How it works */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-[18px] pb-12">
          <div className="fn-card-sm tilt-l p-6">
            <p className="font-mono text-sm font-bold">01</p>
            <h3 className="mt-2 font-bold text-lg">Stake SOL, receive rkuSOL</h3>
            <p className="mt-1 text-sm leading-relaxed text-ink/80">
              At stake.raiku.com you stake SOL with Raiku's validator and receive rkuSOL, which keeps
              earning while it stays liquid across Solana DeFi.
            </p>
          </div>
          <div className="fn-card-sm p-6">
            <p className="font-mono text-sm font-bold">02</p>
            <h3 className="mt-2 font-bold text-lg">Hold, and your dragon grows</h3>
            <p className="mt-1 text-sm leading-relaxed text-ink/80">
              Your balance sets your tier, from Hatchling to Elder Dragon. Time held builds your score,
              one point per rkuSOL per day.
            </p>
          </div>
          <div className="fn-card-sm tilt-r p-6">
            <p className="font-mono text-sm font-bold">03</p>
            <h3 className="mt-2 font-bold text-lg">Check any wallet, any time</h3>
            <p className="mt-1 text-sm leading-relaxed text-ink/80">
              rkuSOL Nest reads public chain data only. No wallet connection, no sign-up, nothing stored.
            </p>
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t-2 border-ink pt-6 pb-10 text-xs leading-relaxed">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="max-w-xl space-y-2.5">
              <p>
                rkuSOL Nest is a community-made dashboard for rkuSOL holders. It is not official and is not
                affiliated with Raiku. Data comes from public Solana RPC endpoints, DefiLlama and CoinGecko;
                figures marked live refresh automatically, and days held and score are estimates from
                first on-chain activity.
              </p>
              <p>
                Safety: never share your seed phrase or private key. This site never asks for them and
                collects no data.
              </p>
              <p className="font-mono break-all">
                rkuSOL mint: rkubjTrZYioRSeXwDnhwGQzvW3qkcin72JSxUt3WMVp
              </p>
            </div>
            <a
              href="https://x.com/siribraheem33"
              target="_blank"
              rel="noopener noreferrer"
              className="fn-chip inline-flex items-center gap-2 px-4 py-2 font-bold text-[13px]"
              aria-label="Follow @siribraheem33 on X"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
              @siribraheem33 on X
            </a>
          </div>
        </footer>
      </div>
    </div>
  )
}
