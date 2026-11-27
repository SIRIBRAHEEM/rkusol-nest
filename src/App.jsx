import { useEffect, useRef, useState } from 'react'
import {
  TIERS,
  isValidSolanaAddress,
  tierForBalance,
  nextTier,
  holderScore,
  daysBetween,
  rankInLargest,
  shareOfSupply,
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

function StatCard({ label, value, sub, live }) {
  return (
    <div className="rounded-2xl bg-paper text-deep border border-ink/15 p-5 card-glow">
      <div className="flex items-center justify-between">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink/70">{label}</p>
        {live && (
          <span className="font-mono text-[10px] uppercase tracking-widest text-paper bg-ink border border-ink rounded-full px-2 py-0.5">
            Live
          </span>
        )}
      </div>
      <p className="mt-3 text-3xl font-semibold text-deep">{value}</p>
      <p className="mt-1 text-sm text-ink/70">{sub}</p>
    </div>
  )
}

export default function App() {
  const [supply, setSupply] = useState(null)
  const [tvl, setTvl] = useState(null)
  const [solPrice, setSolPrice] = useState(null)
  const [largest, setLargest] = useState([])
  const [statsError, setStatsError] = useState('')

  const [address, setAddress] = useState('')
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState('')
  const [holder, setHolder] = useState(null)
  const cardRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [s, t, p, l] = await Promise.allSettled([
          fetchSupply(),
          fetchTvlUsd(),
          fetchSolPriceUsd(),
          fetchLargestAccounts(),
        ])
        if (cancelled) return
        if (s.status === 'fulfilled') setSupply(s.value)
        if (t.status === 'fulfilled') setTvl(t.value)
        if (p.status === 'fulfilled') setSolPrice(p.value)
        if (l.status === 'fulfilled') setLargest(l.value)
        if (s.status !== 'fulfilled' && l.status !== 'fulfilled') {
          setStatsError('Live chain data could not be loaded right now. Public RPC endpoints may be busy. Try again in a moment.')
        }
      } catch {
        if (!cancelled) setStatsError('Live chain data could not be loaded right now.')
      }
    }
    load()
    return () => {
      cancelled = true
    }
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
      let daysHeld = 0
      let daysNote = 'No rkuSOL token account found for this wallet.'
      if (accounts.length > 0) {
        const first = await fetchFirstActivity(accounts[0].address)
        if (first) {
          daysHeld = daysBetween(first, Math.floor(Date.now() / 1000))
          daysNote = 'Estimated from the first on-chain activity on this rkuSOL account.'
        } else {
          daysNote = 'First activity could not be read from the RPC, so days held is unknown.'
        }
      }
      const largestBalances = largest.map((x) => x.amount)
      setHolder({
        address: addr,
        balance: total,
        tier: tierForBalance(total),
        next: nextTier(total),
        daysHeld,
        daysNote,
        score: holderScore(total, daysHeld),
        rank: rankInLargest(total, largestBalances),
        share: supply ? shareOfSupply(total, supply) : 0,
      })
    } catch {
      setCheckError('The chain lookup failed. Public RPC endpoints may be busy. Try again in a moment.')
    } finally {
      setChecking(false)
    }
  }

  function downloadCard() {
    if (!holder) return
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 675
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#0F1D06'
    ctx.fillRect(0, 0, 1200, 675)
    ctx.strokeStyle = '#223D0E'
    ctx.lineWidth = 3
    ctx.strokeRect(24, 24, 1152, 627)
    ctx.fillStyle = '#EFEEE9'
    ctx.font = 'bold 54px sans-serif'
    ctx.fillText('rkuSOL Nest', 60, 110)
    ctx.fillStyle = '#EFEEE9'
    ctx.font = '30px sans-serif'
    ctx.fillText('rkuSOL Holder Card', 60, 160)
    ctx.font = 'bold 72px sans-serif'
    ctx.fillText(`${formatNumber(holder.balance)} rkuSOL`, 60, 280)
    ctx.font = '34px sans-serif'
    ctx.fillText(`Tier: ${holder.tier ? holder.tier.name : 'Not a holder yet'}`, 60, 350)
    ctx.fillText(`Score (est.): ${formatNumber(holder.score, 0)}`, 60, 410)
    ctx.fillText(`Days held (est.): ${holder.daysHeld}`, 60, 470)
    ctx.fillText(`Rank: ${holder.rank ? '#' + holder.rank : 'Outside top 20'}`, 60, 530)
    ctx.font = '24px monospace'
    ctx.fillStyle = 'rgba(239,238,233,0.7)'
    ctx.fillText(shortAddress(holder.address), 60, 600)
    ctx.fillText('Community made, not official.', 60, 635)
    const link = document.createElement('a')
    link.download = 'rkusol-nest-holder-card.png'
    link.href = canvas.toDataURL('image/png')
    link.click()
  }

  return (
    <div className="min-h-screen bg-deep text-paper">
      {/* Header */}
      <header className="border-b border-white/10 scale-pattern">
        <div className="max-w-6xl mx-auto px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/assets/icon.svg" alt="Raiku mark" className="h-9 w-9 rounded-lg" />
            <div>
              <p className="font-bold text-lg leading-none">rkuSOL Nest</p>
              <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-paper/60">rkuSOL Holder Den</p>
            </div>
          </div>
          <a
            href="https://stake.raiku.com"
            target="_blank"
            rel="noreferrer"
            className="hidden sm:inline-block rounded-full bg-paper text-deep font-semibold text-sm px-4 py-2 hover:bg-white"
          >
            Stake at Raiku
          </a>
        </div>
      </header>

      {/* Hero */}
      <section className="scale-pattern">
        <div className="max-w-6xl mx-auto px-5 pt-14 pb-10 text-center">
          <img src="/assets/raiku-logo-full.svg" alt="Raiku" className="h-10 mx-auto opacity-90" />
          <h1 className="mt-6 text-4xl sm:text-5xl font-bold leading-tight">
            Every rkuSOL holder has a <span className="underline decoration-paper/60 underline-offset-4">dragon story</span>
          </h1>
          <p className="mt-4 max-w-2xl mx-auto text-paper/70">
            Paste any Solana wallet and see its rkuSOL balance, holder rank, dragon tier, score and days
            held, read live from the chain. A small place where your staking story lives.
          </p>
          <p className="mt-3 font-mono text-xs uppercase tracking-widest text-paper/50">
            Community made · Not official
          </p>
        </div>
      </section>

      <main className="max-w-6xl mx-auto px-5 pb-16">
        {/* Live stats */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          <StatCard
            label="rkuSOL supply"
            value={supply !== null ? formatNumber(supply, 0) : '—'}
            sub="Tokens in circulation, from Solana RPC"
            live
          />
          <StatCard
            label="Pool TVL"
            value={tvl !== null ? `$${formatNumber(tvl, 0)}` : '—'}
            sub="Raiku Staked SOL, from DefiLlama"
            live
          />
          <StatCard
            label="SOL price"
            value={solPrice !== null ? `$${formatNumber(solPrice)}` : '—'}
            sub="From CoinGecko"
            live
          />
          <StatCard
            label="Largest holder"
            value={largest.length ? `${formatNumber(largest[0].amount, 0)} rkuSOL` : '—'}
            sub={largest.length ? shortAddress(largest[0].address) : 'Waiting for chain data'}
            live
          />
        </section>
        {statsError && (
          <p className="mt-4 rounded-xl border border-amber-400/40 bg-amber-400/10 text-amber-200 px-4 py-3 text-sm">
            {statsError}
          </p>
        )}

        {/* Wallet checker */}
        <section className="mt-10 rounded-3xl bg-paper text-deep border border-ink/15 p-6 sm:p-8 card-glow">
          <h2 className="text-2xl font-bold">Check a wallet</h2>
          <p className="mt-1 text-ink/70 text-sm">
            Balances are fetched live from a public Solana RPC the moment you check. Nothing is stored.
          </p>
          <form onSubmit={checkWallet} className="mt-5 flex flex-col sm:flex-row gap-3">
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Solana wallet address"
              className="flex-1 rounded-xl bg-white border border-ink/25 px-4 py-3 font-mono text-sm text-deep placeholder:text-ink/40 focus:outline-none focus:border-ink"
            />
            <button
              type="submit"
              disabled={checking}
              className="rounded-xl bg-ink text-paper font-semibold px-6 py-3 hover:bg-deep disabled:opacity-50"
            >
              {checking ? 'Reading chain…' : 'Check wallet'}
            </button>
          </form>
          {checkError && <p className="mt-3 text-sm text-red-700">{checkError}</p>}

          {holder && (
            <div ref={cardRef} className="mt-6 rounded-2xl bg-deep text-paper border border-ink p-6 scale-pattern">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-paper/60">
                    {shortAddress(holder.address)}
                  </p>
                  <p className="mt-2 text-4xl font-bold">
                    {formatNumber(holder.balance)} <span className="text-paper/70 text-2xl">rkuSOL</span>
                  </p>
                  <p className="mt-1 text-paper/60 text-sm">
                    {formatNumber(holder.share, 4)}% of total supply
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-paper/60">Dragon tier</p>
                  <p className="mt-1 text-2xl font-bold text-paper">
                    {holder.tier ? holder.tier.name : 'Not a holder yet'}
                  </p>
                  {holder.next && (
                    <p className="text-sm text-paper/60">
                      {formatNumber(holder.next.needed)} more to reach {holder.next.tier.name}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl bg-white/5 p-4">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-paper/50">Rank</p>
                  <p className="mt-1 text-xl font-semibold">{holder.rank ? `#${holder.rank}` : 'Outside top 20'}</p>
                  <p className="text-xs text-paper/50">Among largest accounts</p>
                </div>
                <div className="rounded-xl bg-white/5 p-4">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-paper/50">Score (est.)</p>
                  <p className="mt-1 text-xl font-semibold">{formatNumber(holder.score, 0)}</p>
                  <p className="text-xs text-paper/50">Balance × days held</p>
                </div>
                <div className="rounded-xl bg-white/5 p-4">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-paper/50">Days held (est.)</p>
                  <p className="mt-1 text-xl font-semibold">{holder.daysHeld}</p>
                  <p className="text-xs text-paper/50">{holder.daysNote}</p>
                </div>
                <div className="rounded-xl bg-white/5 p-4">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-paper/50">Share of supply</p>
                  <p className="mt-1 text-xl font-semibold">{formatNumber(holder.share, 4)}%</p>
                  <p className="text-xs text-paper/50">Of all rkuSOL</p>
                </div>
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  onClick={downloadCard}
                  className="rounded-xl bg-paper text-deep font-semibold px-5 py-2.5 hover:bg-white"
                >
                  Download holder card (PNG)
                </button>
                <a
                  href={`https://solscan.io/account/${holder.address}`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl border border-paper/40 text-paper px-5 py-2.5 hover:bg-white/10"
                >
                  View on Solscan
                </a>
              </div>
            </div>
          )}
        </section>

        {/* Tier ladder */}
        <section className="mt-10">
          <h2 className="text-2xl font-bold">The dragon ladder</h2>
          <p className="mt-1 text-paper/60 text-sm">
            Tiers are set by rkuSOL balance. Score is balance-days: 1 rkuSOL held for 1 day earns 1 point
            (estimated from first on-chain activity).
          </p>
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {[...TIERS].reverse().map((tier) => (
              <div key={tier.name} className="rounded-2xl bg-paper text-deep border border-ink/15 p-5">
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
        <section className="mt-10 rounded-3xl bg-paper text-deep border border-ink/15 p-6 sm:p-8">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold">Largest rkuSOL accounts</h2>
            <span className="font-mono text-[10px] uppercase tracking-widest text-paper bg-ink border border-ink rounded-full px-2 py-0.5">
              Live
            </span>
          </div>
          <p className="mt-1 text-ink/70 text-sm">
            Top token accounts by balance, straight from Solana RPC (getTokenLargestAccounts).
          </p>
          {largest.length === 0 ? (
            <p className="mt-5 text-ink/70">Leaderboard data is not available right now.</p>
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
                          rel="noreferrer"
                        >
                          {shortAddress(row.address)}
                        </a>
                      </td>
                      <td className="py-2.5 pr-4">{formatNumber(row.amount)} rkuSOL</td>
                      <td className="py-2.5 text-ink font-medium">{tierForBalance(row.amount)?.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* How it works */}
        <section className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-paper text-deep border border-ink/15 p-6">
            <p className="font-mono text-ink text-sm">01</p>
            <h3 className="mt-2 font-bold text-lg">Stake SOL, receive rkuSOL</h3>
            <p className="mt-1 text-sm text-ink/80">
              At stake.raiku.com you stake SOL with Raiku's validator and receive rkuSOL, which keeps
              earning while it stays liquid across Solana DeFi.
            </p>
          </div>
          <div className="rounded-2xl bg-paper text-deep border border-ink/15 p-6">
            <p className="font-mono text-ink text-sm">02</p>
            <h3 className="mt-2 font-bold text-lg">Hold, and your dragon grows</h3>
            <p className="mt-1 text-sm text-ink/80">
              Your balance sets your tier, from Hatchling to Elder Dragon. Time held builds your score,
              one point per rkuSOL per day.
            </p>
          </div>
          <div className="rounded-2xl bg-paper text-deep border border-ink/15 p-6">
            <p className="font-mono text-ink text-sm">03</p>
            <h3 className="mt-2 font-bold text-lg">Check any wallet, any time</h3>
            <p className="mt-1 text-sm text-ink/80">
              rkuSOL Nest reads public chain data only. No wallet connection, no sign-up, nothing stored.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10">
        <div className="max-w-6xl mx-auto px-5 py-8 text-sm text-paper/60 space-y-2">
          <p>
            rkuSOL Nest is a community-made dashboard for rkuSOL holders. It is not official and is not
            affiliated with Raiku. Data comes from public Solana RPC endpoints, DefiLlama and CoinGecko;
            figures marked live are fetched at page load, and days held and score are estimates from
            first on-chain activity.
          </p>
          <p>
            <a
              href="https://x.com/siribraheem33"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-paper text-deep font-semibold px-4 py-2 hover:bg-white transition-colors"
              aria-label="Follow @siribraheem33 on X"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
              @siribraheem33 on X
            </a>
          </p>
          <p className="font-mono text-xs">
            rkuSOL mint: rkubjTrZYioRSeXwDnhwGQzvW3qkcin72JSxUt3WMVp
          </p>
        </div>
      </footer>
    </div>
  )
}
