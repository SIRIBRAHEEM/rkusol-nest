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

## QA pass 27 Nov 2026 (pre-public deep check + paper background + live ticker)

### Background change (Ibrahim request)
- Site background switched from deep green to Raiku paper #EFEEE9 with
  ink #223D0E text. Deep green #0F1D06 kept as accents: stat cards are
  deep panels, holder result stays a deep panel, footer is a deep panel.
- The official logo file raiku-logo-full.svg is the paper-on-ink
  variant (white fill), so in the hero it now sits unmodified on a deep
  green rounded panel (brand rule: ink on paper, or paper on ink).
  No ink-variant file exists at raiku.com/brand (checked, 404s), and
  the file was not recoloured or redrawn. Header icon.svg (ink + paper
  fills) reads fine on paper.

### Live ticker (Ibrahim request)
- SOL price, TVL and supply refresh every 20 seconds; largest accounts
  every 60 seconds. Values animate on change: green flash + up arrow
  when a value rises, red flash + down arrow when it falls
  (priceDirection in src/lib/holders.js, unit-tested incl. null input).
- "Live data updated HH:MM:SS" line under the stat cards. If a refresh
  fails, last good values stay on screen with a Stale badge and a note;
  values are never blanked or invented. Live badge only shows when
  data is actually present.

### Bugs found and fixed
1. holders.js isValidSolanaAddress rejected the all-ones System
   Program address (32 zero bytes) due to an off-by-one in the decode
   length check. Fixed; regression tests added.
2. holders.js parseOwnerTokenAccounts dropped balances when uiAmount
   was null (Number(null) is 0, so the account counted as 0). Now
   falls back to uiAmountString; accounts without a pubkey are skipped.
3. holders.js parseLargestAccounts passed RPC-supplied address strings
   straight into Solscan hrefs. Now every address must pass
   isValidSolanaAddress before it can reach the page.
4. holders.js holderScore showed 0 when days held was unknown. Now
   returns null for unknown days and the UI shows "Unknown".
5. holders.js priceDirection treated a missing previous value as 0
   (Number(null) === 0), flashing a fake "up". Missing values are now
   'flat'. Caught by its own new test.
6. rpc.js had no request timeout: a hanging endpoint meant an endless
   spinner. All fetches now abort after 12 seconds.
7. rpc.js treated an empty getTokenLargestAccounts list as success
   (api.mainnet-beta returns empty for this method), so the leaderboard
   stayed empty even when another endpoint could answer. Empty or
   unusable results now fall through to the next endpoint.
8. rpc.js fetchSupply/fetchSolPriceUsd/fetchTvlUsd returned 0 on a bad
   payload, showing a fake "$0 Live". They now throw, and the UI shows
   "Unavailable" (or keeps the last good value, marked Stale).
9. App.jsx checkWallet used only the first token account for days held
   and failed the whole check if that one RPC call failed. Now it reads
   up to 5 accounts, takes the oldest activity, and a history failure
   degrades to "Unknown" while the balance still shows.
10. App.jsx rank compared the wallet total against single token
    accounts and used leaderboard data that might not have loaded yet.
    Now: exact rank when the wallet's token account is in the top 20
    (rankOfAccount), else rank of its largest single account; the
    leaderboard and supply are fetched on demand if not loaded yet.
11. App.jsx share of supply showed 0.0000% when supply had not loaded.
    Now shows "Unknown" unless a real supply value exists.
12. App.jsx zero-balance wallets showed "10 more to reach Whelp" while
    labelled "Not a holder yet". Now shows "Hold any amount of rkuSOL
    to become a Hatchling".
13. App.jsx stat cards showed a Live badge over empty placeholders and
    had no loading state. Now: loading "...", failed "Unavailable",
    Live only with data, Stale when a refresh fails.
14. App.jsx em-dash placeholder characters replaced (house rule).
15. App.jsx footer mint address could overflow small screens; added
    break-all. Input gained aria-label, autocomplete off, spellcheck
    off; changing the address clears the old result; errors use
    role="alert"; all external links rel="noopener noreferrer";
    holder-card download is wrapped in try/catch with a plain error.
16. index.html gained a Content-Security-Policy meta tag (self plus
    the six data endpoints only) and theme-color updated to paper.

### Safety warnings added (Ibrahim request)
- "Stay safe" box inside the wallet checker, above the form: "Never
  share your seed phrase or private key. This site will never ask for
  them. We collect no data: your wallet address is only read from
  public Solana data and is not stored or sent to any server we
  control. Always verify links before connecting anything."
- Footer line: "Safety: never share your seed phrase or private key.
  This site never asks for them and collects no data."
- Verified by grep: no localStorage/sessionStorage/cookies/analytics
  anywhere; the only network calls are public RPC reads, CoinGecko
  price and DefiLlama TVL. The site never asks for a seed phrase,
  private key or wallet connection.

### Verification after QA
- npm test: 36/36 passing (15 new tests: address edge cases, tier
  boundaries at 100/10000, score unknown/huge, priceDirection,
  rankOfAccount, parser hardening).
- npm run lint: 0 warnings, 0 errors. npm run build: succeeds.
- Smoke test: vite preview serves the built page; live endpoints
  answered from this machine (mainnet-beta supply 177,748.24 rkuSOL,
  CoinGecko SOL $71.33, DefiLlama TVL $12,936,358). Publicnode
  rate-limited as expected; the app falls through endpoints.
- Greps clean: no em dashes, no AI/Muse mentions, no storage.

### Still risky / notes for public sharing
- The Alchemy demo RPC endpoint is first in the list and is a shared
  public demo key; it can rate-limit under real traffic (it returned
  an empty body from this machine during the smoke test, while
  mainnet-beta answered). The fallthrough works, but a dedicated free
  RPC key in src/lib/rpc.js (RPC_ENDPOINTS) is still recommended
  before heavy promotion. Also add any new endpoint host to the CSP
  connect-src in index.html or the browser will block it.
- CoinGecko's free API can rate-limit browser calls; the price card
  then shows Stale with the last good price, by design.
- Days held remains an estimate from the oldest transaction on the
  token account (account creation can predate the first rkuSOL
  received); the UI labels it as an estimate everywhere.
- public/assets PNGs (og.png, icon-192.png, apple-touch-icon.png) are
  not referenced by the site (only SVGs are), so the text-only GitHub
  push missing them causes no breakage. Add them to the repo only if
  og:image/social cards are wanted later.
