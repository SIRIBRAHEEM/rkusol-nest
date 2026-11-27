# rkuSOL Nest handoff

Built 27 November 2026 in ~/workspace/raiku-holder-site/.

## What was checked

- Reference site https://rkusolhodler.vercel.app (by @BrianSO7) fetched
  and studied: pool stats, wallet checker with rank/tier/score/days
  held and a downloadable holder card, TVL history, yield explainer,
  staking steps. rkuSOL Nest mirrors the concept with a different name,
  dark "den" design, layout and copy. Nothing was copied.
- Official Raiku brand from raiku.com/brand-assets: Paper #EFEEE9, Ink
  #223D0E, Deep ink #0F1D06, Geist/Geist Mono. Official logo files
  downloaded into public/assets/ (see SOURCES.md for URLs). The logo
  was never redrawn.
- Dragon artwork: Raiku's X name is "Raiku 🐉"; the reference site's
  chibi dragon (ryku.webp) is that site's own asset and was not copied.
  raiku.com publishes no dragon files, so the site uses original CSS
  dragon theming (scale pattern, lime glow, dragon tier names) plus the
  official logo. Details in SOURCES.md.
- Live data routes verified with curl on 27 Nov 2026 (details in
  SOURCES.md): rkuSOL mint
  rkubjTrZYioRSeXwDnhwGQzvW3qkcin72JSxUt3WMVp, supply 177,752 rkuSOL,
  DefiLlama TVL $12,936,358, SOL $71.21.

## What was built

React + Vite + Tailwind v4 single-page app, "rkuSOL Nest · rkuSOL
Holder Den":

- Live stat cards: rkuSOL supply, pool TVL, SOL price, largest holder
  (all labelled Live, fetched at load).
- Wallet checker: paste a Solana address, get balance, share of supply,
  dragon tier + next-tier progress, rank, estimated days held, estimated
  score, Solscan link, downloadable holder card PNG (canvas).
- Dragon ladder: Hatchling, Whelp, Drake, Wyrm, Elder Dragon with
  thresholds and plain-English blurbs.
- Leaderboard: top 20 largest rkuSOL token accounts, live.
- How-it-works trio, "community made, not official" disclaimer, footer X profile link to https://x.com/siribraheem33 (no name or
  location in the footer).
- No school mention, no AI/Muse mention anywhere (grep-verified).

## How rank, tier and score are computed

- Tier (src/lib/holders.js): balance thresholds, inclusive lower bounds:
  Hatchling >0, Whelp 10+, Drake 100+, Wyrm 1,000+, Elder Dragon 10,000+.
- Score = floor(balance × days held). Days held is estimated from the
  oldest signature blockTime on the wallet's first rkuSOL token account
  (getSignaturesForAddress, up to 5 pages of 1,000). UI labels both as
  estimates.
- Rank: 1-based position of the wallet's balance inside the
  getTokenLargestAccounts list (top 20). If the balance would place
  below the list, rank is null and the UI says "Outside top 20" instead
  of inventing a number.
- Share of supply: balance / live supply × 100.

## Live vs sample

Everything shown is live: Solana RPC (four public endpoints tried in
order: Alchemy demo, api.mainnet-beta, publicnode, onfinality),
DefiLlama, CoinGecko. There is no sample/fallback dataset. If all RPC
endpoints fail, stat cards show "—" plus an error banner, and the wallet
checker shows an error. Note: api.mainnet-beta returned an empty list
for getTokenLargestAccounts during checks, and publicnode rate-limits;
the Alchemy demo endpoint answered. For heavier traffic, swap in a
dedicated RPC key in src/lib/rpc.js (RPC_ENDPOINTS).

## Tests and build

- npm test: 21 tests, all passing (src/lib/holders.test.js: address
  validation incl. 32-byte base58 decode, tiers, next tier, score, days,
  rank, share, RPC parsers, formatting).
- npm run build: succeeds, dist/ produced (index.html + hashed assets +
  public/assets brand files).

## Next steps (for the main agent)

1. Create the GitHub repo (e.g. SIRIBRAHEEM/rkusol-nest) and push this
   folder. Do not commit node_modules or dist (add .gitignore if the
   scaffold one is missing).
2. Deploy on Vercel: import the repo, framework preset Vite, build
   command `npm run build`, output `dist`. No environment variables
   needed. The account owner signs in to GitHub/Vercel himself.
3. Optional hardening before sharing widely: replace the Alchemy demo
   RPC URL in src/lib/rpc.js with a dedicated free-tier key, since the
   demo endpoint is shared and can rate-limit.
4. Suggested X post angle: rkuSOL Nest is live, check your rkuSOL
   dragon tier (community made, not official).

## Update 27 Nov 2026 (footer + colour)

- Footer: name/location credit removed. Footer now shows an X profile
  link button (@siribraheem33 on X, X logo) linking directly to
  https://x.com/siribraheem33. "Community made, not official"
  disclaimer kept. Name/location also removed from README.md and
  this file (grep-verified: no matches in src/, index.html,
  README.md, HANDOFF.md, SOURCES.md).
- Colour: UI redesigned to the official Raiku rebrand palette
  (Paper #EFEEE9, Ink #223D0E, Deep ink #0F1D06). Deep green base,
  paper cards with ink text/accents, ink buttons. Lime accent
  removed (CSS token, scale pattern, card glow, canvas holder
  card all switched to ink/paper). Official logo files unchanged.
- Verified after the change: npm test 21/21 passing, npm run build
  succeeds.
