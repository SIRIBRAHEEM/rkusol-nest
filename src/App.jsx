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
  if (dir === 'up') return <span className="text-green-400" aria-label="up">▲</span>
  if (dir === 'down') return <span className="text-red-400" aria-label="down">▼</span>
  return null
}

function StatCard({ label, value, valueKey, dir = 'flat', sub, live, stale }) {
  return (
    <div className="rounded-2xl bg-deep text-paper border border-ink p-5 card-glow scale-pattern-dark">
      <div className="flex items-center justify-between">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-paper/70">{label}</p>
        {live && !stale && (
          <span className="font-mono text-[10px] uppercase tracking-widest text-deep bg-paper border border-paper rounded-full px-2 py-0.5">
            Live
          </span>
        )}
        {live && stale && (
          <span className="font-mono text-[10px] uppercase tracking-widest text-amber-900 bg-amber-200 border border-amber-200 rounded-full px-2 py-0.5">
            Stale
          </span>
        )}
      </div>
      <p className="mt-3 text-3xl font-semibold text-paper">
        <span
          key={valueKey}
          className={dir === 'up' ? 'price-up' : dir === 'down' ? 'price-down' : undefined}
        >
          {value}
        </span>{' '}
        <DirectionArrow dir={dir} />
      </p>
      <p className="mt-1 text-sm text-paper/60">{sub}</p>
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
      ctx.fillStyle = '#0F1D06'
      ctx.fillRect(0, 0, 1200, 675)
      ctx.strokeStyle = '#223D0E'
      ctx.lineWidth = 3
      ctx.strokeRect(24, 24, 1152, 627)
      ctx.fillStyle = '#EFEEE9'
      ctx.font = 'bold 54px sans-serif'
      ctx.fillText('rkuSOL Nest', 60, 110)
      ctx.font = '30px sans-serif'
      ctx.fillText('rkuSOL Holder Card', 60, 160)
      ctx.font = 'bold 72px sans-serif'
      ctx.fillText(`${formatNumber(holder.balance)} rkuSOL`, 60, 280)
      ctx.font = '34px sans-serif'
      ctx.fillText(`Tier: ${holder.tier ? holder.tier.name : 'Not a holder yet'}`, 60, 350)
      ctx.fillText(`Score (est.): ${holder.score === null ? 'Unknown' : formatNumber(holder.score, 0)}`, 60, 410)
      ctx.fillText(`Days held (est.): ${holder.daysHeld === null ? 'Unknown' : holder.daysHeld}`, 60, 470)
      ctx.fillText(`Rank: ${holder.rank ? '#' + holder.rank : 'Outside top 20'}`, 60, 530)
      ctx.font = '24px monospace'
      ctx.fillStyle = 'rgba(239,238,233,0.7)'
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
    <div className="min-h-screen bg-paper text-deep">
      {/* Header */}
      <header className="border-b border-ink/15 bg-paper">
        <div className="max-w-6xl mx-auto px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/assets/icon.svg" alt="Raiku mark" className="h-9 w-9 rounded-lg" />
            <div>
              <p className="font-bold text-lg leading-none text-deep">rkuSOL Nest</p>
              <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-ink/60">rkuSOL Holder Den</p>
            </div>
          </div>
          <a
            href="https://stake.raiku.com"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-block rounded-full bg-ink text-paper font-semibold text-sm px-4 py-2 hover:bg-deep"
          >
            Stake at Raiku
          </a>
        </div>
      </header>

      {/* Hero */}
      <section className="scale-pattern">
        <div className="max-w-6xl mx-auto px-5 pt-14 pb-10 text-center">
          <div className="inline-block rounded-2xl bg-deep px-7 py-4 card-glow">
            <img src="/assets/raiku-logo-full.svg" alt="Raiku" className="h-9" />
          </div>
          <h1 className="mt-6 text-4xl sm:text-5xl font-bold leading-tight text-deep">
            Every rkuSOL holder has a <span className="underline decoration-ink/50 underline-offset-4">dragon story</span>
          </h1>
          <p className="mt-4 max-w-2xl mx-auto text-ink/70">
            Paste any Solana wallet and see its rkuSOL balance, holder rank, dragon tier, score and days
            held, read live from the chain. A small place where your staking story lives.
          </p>
          <p className="mt-3 font-mono text-xs uppercase tracking-widest text-ink/60">
            Community made · Not official
          </p>
        </div>
      </section>

      <main className="max-w-6xl mx-auto px-5 pb-16">
        {/* Live stats */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          <StatCard
            label="rkuSOL supply"
            value={supply !== null ? formatNumber(supply, 0) : statsLoading ? loadingValue : unavailableValue}
            valueKey={supply ?? 'none'}
            dir={dirs.supply}
            sub="Tokens in circulation, from Solana RPC"
            live={supply !== null}
            stale={stale}
          />
          <StatCard
            label="Pool TVL"
            value={tvl !== null ? `$${formatNumber(tvl, 0)}` : statsLoading ? loadingValue : unavailableValue}
            valueKey={tvl ?? 'none'}
            dir={dirs.tvl}
            sub="Raiku Staked SOL, from DefiLlama"
            live={tvl !== null}
            stale={stale}
          />
          <StatCard
            label="SOL price"
            value={solPrice !== null ? `$${formatNumber(solPrice)}` : statsLoading ? loadingValue : unavailableValue}
            valueKey={solPrice ?? 'none'}
            dir={dirs.price}
            sub="From CoinGecko, refreshes every 20 seconds"
            live={solPrice !== null}
            stale={stale}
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
        <p className="mt-3 font-mono text-xs text-ink/60" aria-live="polite">
          {lastUpdated
            ? `Live data updated ${lastUpdated.toLocaleTimeString()}${stale ? ' · last refresh failed, showing last good values' : ''}`
            : statsLoading
              ? 'Loading live data...'
              : 'Live data not available right now'}
        </p>
        {statsError && (
          <p role="alert" className="mt-4 rounded-xl border border-amber-700/40 bg-amber-100 text-amber-900 px-4 py-3 text-sm">
            {statsError}
          </p>
        )}

        {/* Wallet checker */}
        <section className="mt-10 rounded-3xl bg-white text-deep border border-ink/15 p-6 sm:p-8 card-glow">
          <h2 className="text-2xl font-bold">Check a wallet</h2>
          <p className="mt-1 text-ink/70 text-sm">
            Balances are fetched live from a public Solana RPC the moment you check. Nothing is stored.
          </p>
          <div className="mt-4 rounded-xl border border-amber-600/50 bg-amber-100 text-amber-900 px-4 py-3 text-sm">
            <p className="font-bold">Stay safe</p>
            <p className="mt-1">
              Never share your seed phrase or private key. This site will never ask for them. We collect
              no data: your wallet address is only read from public Solana data and is not stored or sent
              to any server we control. Always verify links before connecting anything.
            </p>
          </div>
          <form onSubmit={checkWallet} className="mt-5 flex flex-col sm:flex-row gap-3">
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
              className="flex-1 rounded-xl bg-paper border border-ink/25 px-4 py-3 font-mono text-sm text-deep placeholder:text-ink/40 focus:outline-none focus:border-ink focus:ring-2 focus:ring-ink/30"
            />
            <button
              type="submit"
              disabled={checking}
              className="rounded-xl bg-ink text-paper font-semibold px-6 py-3 hover:bg-deep disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-ink/40"
            >
              {checking ? 'Reading chain...' : 'Check wallet'}
            </button>
          </form>
          {checkError && (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {checkError}
            </p>
          )}

          {holder && (
            <div ref={cardRef} className="mt-6 rounded-2xl bg-deep text-paper border border-ink p-6 scale-pattern-dark">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-paper/60">
                    {shortAddress(holder.address)}
                  </p>
                  <p className="mt-2 text-4xl font-bold">
                    {formatNumber(holder.balance)} <span className="text-paper/70 text-2xl">rkuSOL</span>
                  </p>
                  <p className="mt-1 text-paper/60 text-sm">
                    {holder.share === null ? 'Share of supply unknown' : `${formatNumber(holder.share, 4)}% of total supply`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-paper/60">Dragon tier</p>
                  <p className="mt-1 text-2xl font-bold text-paper">
                    {holder.tier ? holder.tier.name : 'Not a holder yet'}
                  </p>
                  {holder.balance <= 0 ? (
                    <p className="text-sm text-paper/60">Hold any amount of rkuSOL to become a Hatchling</p>
                  ) : (
                    holder.next &&
                    holder.next.needed > 0 && (
                      <p className="text-sm text-paper/60">
                        {formatNumber(holder.next.needed)} more to reach {holder.next.tier.name}
                      </p>
                    )
                  )}
                </div>
              </div>
              <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl bg-white/5 p-4">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-paper/60">Rank</p>
                  <p className="mt-1 text-xl font-semibold">{holder.rank ? `#${holder.rank}` : 'Outside top 20'}</p>
                  <p className="text-xs text-paper/60">Among largest accounts</p>
                </div>
                <div className="rounded-xl bg-white/5 p-4">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-paper/60">Score (est.)</p>
                  <p className="mt-1 text-xl font-semibold">{holder.score === null ? 'Unknown' : formatNumber(holder.score, 0)}</p>
                  <p className="text-xs text-paper/60">Balance × days held</p>
                </div>
                <div className="rounded-xl bg-white/5 p-4">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-paper/60">Days held (est.)</p>
                  <p className="mt-1 text-xl font-semibold">{holder.daysHeld === null ? 'Unknown' : holder.daysHeld}</p>
                  <p className="text-xs text-paper/60">{holder.daysNote}</p>
                </div>
                <div className="rounded-xl bg-white/5 p-4">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-paper/60">Share of supply</p>
                  <p className="mt-1 text-xl font-semibold">{holder.share === null ? 'Unknown' : `${formatNumber(holder.share, 4)}%`}</p>
                  <p className="text-xs text-paper/60">Of all rkuSOL</p>
                </div>
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  onClick={downloadCard}
                  className="rounded-xl bg-paper text-deep font-semibold px-5 py-2.5 hover:bg-white focus:outline-none focus:ring-2 focus:ring-paper/50"
                >
                  Download holder card (PNG)
                </button>
                <a
                  href={`https://solscan.io/account/${holder.address}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border border-paper/40 text-paper px-5 py-2.5 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-paper/50"
                >
                  View on Solscan
                </a>
              </div>
            </div>
          )}
        </section>

        {/* Tier ladder */}
        <section className="mt-10">
          <h2 className="text-2xl font-bold text-deep">The dragon ladder</h2>
          <p className="mt-1 text-ink/70 text-sm">
            Tiers are set by rkuSOL balance. Score is balance-days: 1 rkuSOL held for 1 day earns 1 point
            (estimated from first on-chain activity).
          </p>
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {[...TIERS].reverse().map((tier) => (
              <div key={tier.name} className="rounded-2xl bg-white text-deep border border-ink/15 p-5">
                <p className="text-lg font-bold text-ink">{tier.name}</p>
                <p className="font-mono text-xs text-ink/70 mt-1">
                  {tier.min === 0 ? 'Any balance' : `${formatNumber(tier.min, 0)}+ rkuSOL`}
                </p>
                <p className="text-sm text-ink/80 mt-2">{tier.blurb}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Leaderboard */}
        <section className="mt-10 rounded-3xl bg-white text-deep border border-ink/15 p-6 sm:p-8">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold">Largest rkuSOL accounts</h2>
            {largest.length > 0 && (
              <span className="font-mono text-[10px] uppercase tracking-widest text-paper bg-ink border border-ink rounded-full px-2 py-0.5">
                Live
              </span>
            )}
          </div>
          <p className="mt-1 text-ink/70 text-sm">
            Top token accounts by balance, straight from Solana RPC (getTokenLargestAccounts).
          </p>
          {largest.length === 0 ? (
            <p className="mt-5 text-ink/70">
              {statsLoading ? 'Loading leaderboard...' : 'Leaderboard data is not available right now.'}
            </p>
          ) : (
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left font-mono text-[11px] uppercase tracking-widest text-ink/60 border-b border-ink/15">
                    <th className="py-2 pr-4">Rank</th>
                    <th className="py-2 pr-4">Account</th>
                    <th className="py-2 pr-4">Balance</th>
                    <th className="py-2">Tier</th>
                  </tr>
                </thead>
                <tbody>
                  {largest.slice(0, 20).map((row, i) => (
                    <tr key={row.address} className="border-b border-ink/10">
                      <td className="py-2.5 pr-4 font-mono">#{i + 1}</td>
                      <td className="py-2.5 pr-4 font-mono">
                        <a
                          className="hover:text-ink hover:underline"
                          href={`https://solscan.io/account/${row.address}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {shortAddress(row.address)}
                        </a>
                      </td>
                      <td className="py-2.5 pr-4">{formatNumber(row.amount)} rkuSOL</td>
                      <td className="py-2.5 text-ink font-medium">{tierForBalance(row.amount)?.name ?? 'Not a holder'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* How it works */}
        <section className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-white text-deep border border-ink/15 p-6">
            <p className="font-mono text-ink text-sm">01</p>
            <h3 className="mt-2 font-bold text-lg">Stake SOL, receive rkuSOL</h3>
            <p className="mt-1 text-sm text-ink/80">
              At stake.raiku.com you stake SOL with Raiku's validator and receive rkuSOL, which keeps
              earning while it stays liquid across Solana DeFi.
            </p>
          </div>
          <div className="rounded-2xl bg-white text-deep border border-ink/15 p-6">
            <p className="font-mono text-ink text-sm">02</p>
            <h3 className="mt-2 font-bold text-lg">Hold, and your dragon grows</h3>
            <p className="mt-1 text-sm text-ink/80">
              Your balance sets your tier, from Hatchling to Elder Dragon. Time held builds your score,
              one point per rkuSOL per day.
            </p>
          </div>
          <div className="rounded-2xl bg-white text-deep border border-ink/15 p-6">
            <p className="font-mono text-ink text-sm">03</p>
            <h3 className="mt-2 font-bold text-lg">Check any wallet, any time</h3>
            <p className="mt-1 text-sm text-ink/80">
              rkuSOL Nest reads public chain data only. No wallet connection, no sign-up, nothing stored.
            </p>
          </div>
        </section>
      </main>

      <footer className="bg-deep text-paper/70">
        <div className="max-w-6xl mx-auto px-5 py-8 text-sm space-y-3">
          <p>
            rkuSOL Nest is a community-made dashboard for rkuSOL holders. It is not official and is not
            affiliated with Raiku. Data comes from public Solana RPC endpoints, DefiLlama and CoinGecko;
            figures marked live refresh automatically, and days held and score are estimates from
            first on-chain activity.
          </p>
          <p className="text-paper/80">
            Safety: never share your seed phrase or private key. This site never asks for them and
            collects no data.
          </p>
          <p>
            <a
              href="https://x.com/siribraheem33"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-paper text-deep font-semibold px-4 py-2 hover:bg-white transition-colors"
              aria-label="Follow @siribraheem33 on X"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
              @siribraheem33 on X
            </a>
          </p>
          <p className="font-mono text-xs break-all">
            rkuSOL mint: rkubjTrZYioRSeXwDnhwGQzvW3qkcin72JSxUt3WMVp
          </p>
        </div>
      </footer>
    </div>
  )
}
