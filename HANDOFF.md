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
endpoints fail, stat cards show "..." plus an error banner, and the wallet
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

## Update 27 Nov 2026 (live data fix: official RPC routing)

Ibrahim reported some live data not working on the deployed site and
asked for it to be fixed with the official RPC before public sharing.
Every endpoint and method was tested live from this machine with real
JSON-RPC calls for mint rkubjTrZYioRSeXwDnhwGQzvW3qkcin72JSxUt3WMVp,
with a browser Origin header (what a real browser sends) and without.

### What was broken and why
- The shipped endpoint list led with the Alchemy demo key, which now
  returns HTTP 429 with an empty body (shared demo quota exhausted).
- The official endpoint api.mainnet-beta.solana.com returns HTTP 403
  "Access forbidden" to any request carrying an Origin header, so no
  browser can use it at all. Without Origin it answers supply, owner
  scans and signatures, but getTokenLargestAccounts is turned off on
  the public endpoints (HTTP 429, confirmed in Solana's RPC docs).
- PublicNode blocks indexed methods (getTokenSupply,
  getTokenLargestAccounts, getTokenAccountsByOwner) without a personal
  token (HTTP 403 / -32602); it only serves plain reads such as
  getSignaturesForAddress and getAccountInfo.
- OnFinality public returns HTTP 429 (shared quota). Net effect: the
  supply card, leaderboard and wallet checker could all sit on
  "Unavailable" in a real browser.

### Endpoint test table (27 Nov 2026, Origin header sent unless noted)
| Endpoint | getTokenSupply | getTokenLargestAccounts | getTokenAccountsByOwner | getSignaturesForAddress | getAccountInfo |
|---|---|---|---|---|---|
| solana-mainnet.gateway.tatum.io (Tatum public gateway) | 200 OK | 200 OK (20 accounts) | 200 empty for non-holders; paid-plan error (-16401) for real holders | paid-plan error (-16401) | 200 OK |
| api.mainnet-beta.solana.com (official) | 403 with Origin; 200 without | 403 with Origin; 429 without (method off) | 403 with Origin; 200 without | 403 with Origin; 200 without | 403 with Origin (assumed same block) |
| solana-rpc.publicnode.com | 403 indexed (-32602) | 429 | 403 indexed (-32602) | 200 OK | 200 OK |
| solana-mainnet.g.alchemy.com/v2/demo | 429 empty body | 429 | 429 | 429 | not tested (removed) |
| solana.api.onfinality.io/public | 429 (-32029) | timeout / 429 | 429 | 429 | not tested (removed) |
| rpc.ankr.com/solana | 403 (key required) | 403 | 403 | 403 | not tested (removed) |
| solana.drpc.org | 400 paid plan | - | - | - | not tested (removed) |
| rpc.magicblock.app/mainnet | 403 Cloudflare | 403 | 403 | 403 | not tested (removed) |
| mainnet.helius-rpc.com/?api-key=demo | 401 invalid key | - | - | - | not tested (removed) |
| public.rpc.solanavibestation.com, solana-api.projectserum.com, extrnode, blastapi, nodies, allthatnode, syndica demo, triton, pocket, jito, chainstack demo, quicknode demo, plus 30+ guessed provider hosts | timeout / empty reply / 401 | - | - | - | not tested (removed) |
| api.coingecko.com (SOL price) | 200 OK, CORS * | | | | |
| api.llama.fi (Raiku TVL) | 200 OK, CORS * | | | | |

### What changed
- src/lib/rpc.js rewritten with per-method routing:
  - Token reads (supply, largest): Tatum gateway first, official
    mainnet-beta as last-resort fallback.
  - Account reads (ATA balance): Tatum, PublicNode, official.
  - Signature history: PublicNode first, official fallback.
  - Owner scan: supplementary only (official, Tatum, PublicNode);
    a failure never breaks the ATA balance read.
  - Alchemy demo and OnFinality removed. Transient failures
    (timeout/429/5xx) retry once per endpoint. Concurrent identical
    calls share one request; supply/price cached 15s, largest 45s,
    TVL 60s.
- src/lib/holders.js: local Associated Token Account derivation
  (base58 + PDA + ed25519 curve check, tested against the real
  largest holder: owner 7s1da8DduuBFqGra5bJBjpnvL5E9mGzCuMk1Qkh4or2Z
  -> ATA 8zEK5tSKQogXFTY2tUwDAzrptMgCQonQatsYr1U3LKR6) and
  parseTokenAccountInfo. The wallet checker now reads the balance
  from the ATA via getAccountInfo, which public endpoints serve in
  browsers, instead of depending on the blocked owner scan.
- index.html CSP connect-src updated to exactly the endpoints used:
  Tatum gateway, official mainnet-beta, PublicNode, CoinGecko,
  DefiLlama. Alchemy and OnFinality removed.
- Safety warnings, paper background, footer X link and the live
  ticker animation are unchanged. Refresh intervals unchanged
  (fast 20s, largest 60s) with the new cache/dedupe in front.

### Verification after the fix
- npm test: 49/49 passing (13 new tests in src/lib/rpc.test.js:
  ATA vector, base58 round-trip, routing table, 429 fallthrough,
  empty-largest rejection, ATA balance read, zero-balance path,
  PublicNode signature routing, in-flight dedupe).
- npm run lint: 0 warnings. npm run build: succeeds; the built
  bundle contains only the five connect-src hosts above.
- vite preview serves the built page locally.
- End-to-end live run of the app's own functions (Node, same code
  path as the browser): supply OK 177745.235932138; largest OK
  20 accounts, top 8zEK5tSKQogXFTY2tUwDAzrptMgCQonQatsYr1U3LKR6
  118453.575177705; wallet balance for the largest owner OK
  118453.575177705 via ATA; non-holder wallet OK 0; first activity
  for the ATA OK (unix 1795687792); SOL price OK $71.32; TVL OK
  $12,936,358.16. Browser-Origin behaviour for each endpoint was
  proven separately with curl (table above).

### Remaining honest risks
- Tatum's anonymous gateway is the only keyless endpoint found that
  serves indexed token reads to browsers. If Tatum tightens its
  anonymous tier, supply/leaderboard would fall back to the official
  endpoint, which browsers cannot use (403 with Origin). A free
  dedicated RPC key (Helius/Alchemy/Chainstack free tier) added to
  TOKEN_READ_ENDPOINTS in src/lib/rpc.js plus its host in the CSP
  connect-src would remove this single point of failure.
- Holders who keep rkuSOL only in a non-ATA token account rely on
  the supplementary owner scan, which keyless endpoints currently
  block in browsers; their ATA balance (the standard account every
  wallet creates) is still read correctly.
- Days held remains an estimate, labelled as such.

## Wallet checker false-zero fix (27 Nov 2026, urgent)

Ibrahim reported live: pasting a wallet that holds rkuSOL says it
"doesn't hold anything". Reproduced and diagnosed live against mint
rkubjTrZYioRSeXwDnhwGQzvW3qkcin72JSxUt3WMVp.

### Root causes (all verified live)
1. **Pasted token account addresses read as zero.** The checker only
   ever read the ATA derived from the pasted address. Users copy token
   account addresses from the leaderboard/explorers (e.g. the largest
   account 8zEK5tSKQogXFTY2tUwDAzrptMgCQonQatsYr1U3LKR6); deriving an
   ATA from a token account gives a different, empty address, so the
   balance came back 0 even though the account holds 118,453.58.
2. **Non-ATA token accounts are invisible to an ATA-only read.** The
   #2 largest account (6CsD9U2EUSZpfQbQxVPUvdxZ9gwDdkEu2wUZt1JXfyRv,
   24,009.09 rkuSOL, owner 2NhLJRL9AeooN1DYv5b2LrcyCqZZbvrPp16N4gAjQEWk,
   an off-curve PDA) is neither the classic nor the Token-2022 ATA of
   its owner. Only an owner scan finds it, and no keyless endpoint
   serves getTokenAccountsByOwner to browsers (re-tested 18 endpoints
   27 Nov: official 403 with Origin, Tatum paid-plan error, PublicNode
   403/429, rest key/paid/dead). The scan stays supplementary.
3. **Latent: wrong-program ATA derivation.** The mint is classic SPL
   Token (owner TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA, space 82,
   verified), so derivation was right for this mint, but the program
   was hard-coded. It is now read from the mint account at runtime.
4. **Latent: gateway error bodies could read as empty answers.**
   Tatum reports quota failures as { statusCode: 429, message } with
   no JSON-RPC result; rpcCall now treats a missing result / statusCode
   >= 400 as an error and falls through. Tatum's anonymous limit is
   5 requests/minute (verified live), so account reads now lead with
   PublicNode (CORS *, serves getAccountInfo/getMultipleAccounts) and
   the wallet check batches its reads into one getMultipleAccounts
   call, preserving Tatum quota for supply/leaderboard.

### Fix (src/lib/holders.js, src/lib/rpc.js)
- deriveAssociatedTokenAddress(owner, mint, tokenProgramId) takes the
  token program; fetchMintTokenProgram() reads it from the mint
  account once and caches it (fallback: classic SPL Token).
- fetchWalletBalance reads, in ONE getMultipleAccounts call: the
  pasted address itself (direct token-account paste), the ATA under
  the mint's program, and the ATA under the other program. Matches
  for this mint are merged (deduped) with the supplementary owner
  scan. Falls back to single getAccountInfo reads if the batch fails.
- parseTokenAccountValue also parses the raw base64 account layout
  (mint 0-32, owner 32-64, u64 LE amount at 64; same offsets in
  classic and Token-2022) for endpoints that return unparsed data.
- ACCOUNT_READ_ENDPOINTS reordered to [PublicNode, Tatum, official].

### Verification
- npm test: 55/55 passing (6 new: Token-2022 ATA vector
  Gtkw4StwZMT2ZqrwUyeneFMgwv1LAdUbRJRpBdLSPPjF, base64 layout vector
  from the real top-holder account, known-holder balance, direct
  token-account paste, runtime mint-program derivation, non-ATA scan
  merge, gateway statusCode fallthrough). Lint clean, build OK.
- Live end-to-end with the app's own functions (27 Nov 2026):
  mint program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA (classic);
  top owner 7s1da8DduuBFqGra5bJBjpnvL5E9mGzCuMk1Qkh4or2Z returned
  118453.575177705 = onchain; mid owner
  BFvJqKjuWT6CcvRKE4A4ZvbqZFmu1uxYJpcZ5ko8nkgR returned
  1007.127763896 = onchain; direct paste of token account
  8zEK5tSKQogXFTY2tUwDAzrptMgCQonQatsYr1U3LKR6 returned
  118453.575177705 (was 0 before the fix); non-ATA owner
  2NhLJRL9AeooN1DYv5b2LrcyCqZZbvrPp16N4gAjQEWk returned
  24009.086126213 via owner scan (works from non-browser clients;
  in a browser the scan remains best-effort on keyless endpoints, so
  a holder whose ONLY account is non-ATA can still read 0 in-browser
  until a dedicated RPC key is added); non-holder returned 0.
- CORS verified by curl: PublicNode ACAO *, Tatum reflects Origin;
  both serve getMultipleAccounts jsonParsed with a browser Origin.

## Wallet checker "no information" follow-up (27 Nov 2026, second report)

Ibrahim reported again that pasting a wallet "will not bring any
information about your hold", and gave his wallet
DGRkJe7KjpStG3vShPeHYyga5DaxtcriDEHFNrEY675i to check. Diagnosed
live, all numbers verified 27 Nov 2026:

### Onchain truth
- Ibrahim's wallet DGRkJe7KjpStG3vShPeHYyga5DaxtcriDEHFNrEY675i
  holds **0 rkuSOL**. getTokenAccountsByOwner for mint
  rkubjTrZYioRSeXwDnhwGQzvW3qkcin72JSxUt3WMVp returns an empty list
  (official RPC). The wallet exists (0.00178 SOL) and holds only two
  unrelated tokens. There is no rkuSOL balance to show for it.
- Top holder: token account 8zEK5tSKQogXFTY2tUwDAzrptMgCQonQatsYr1U3LKR6
  = 118,453.575177705 rkuSOL, owner
  7s1da8DduuBFqGra5bJBjpnvL5E9mGzCuMk1Qkh4or2Z.

### What the app returned (Node, same code path as browser)
- Ibrahim's wallet: total 0, accounts [] (correct).
- Top holder owner: 118453.575177705 via ATA (correct).
- Top token account pasted directly: 118453.575177705 (correct).
- Non-ATA owner 2NhLJRL9AeooN1DYv5b2LrcyCqZZbvrPp16N4gAjQEWk:
  24009.086126213 via owner scan (correct; scan is best-effort in
  browsers, see earlier note).

### Was the live bundle stale? No.
- Fetched https://rkusol-nest.vercel.app: JS asset
  index-4PpQit0L.js is byte-identical (md5 e20ea2ea...) to a local
  build of the pushed code. The earlier fix (getMultipleAccounts,
  Token-2022 program id, gateway statusCode handling) is deployed.
- CORS with Origin https://rkusol-nest.vercel.app re-tested live:
  PublicNode (ACAO *) and Tatum (reflects Origin) both serve
  getAccountInfo and getMultipleAccounts jsonParsed; official RPC
  still 403s with Origin; getTokenAccountsByOwner still blocked on
  all keyless endpoints (Tatum paid-only, PublicNode token-gated).
  The ATA read path carries real holders in a browser.

### Root cause of the report
The data path was already correct. Two presentation defects made a
correct zero look like "no information":
1. The result card renders below the checker and nothing scrolled
   to it (cardRef existed but was never used), so on a phone a
   completed check looked like nothing happened.
2. The zero state was just "0.00 rkuSOL / Not a holder yet /
   Outside top 20 / score 0 / days 0", with no statement that the
   check completed. For Ibrahim's wallet (true balance 0) that
   reads as broken.

### Fix (src/App.jsx, src/lib/rpc.test.js)
- Result card now scrolls into view when a result lands
  (useEffect on holder + cardRef.scrollIntoView).
- Zero balance shows an explicit banner: "Check complete: this
  wallet holds 0 rkuSOL. We read Solana mainnet live and found no
  rkuSOL balance for this address..." with a hint to paste the
  wallet that holds the rkuSOL and a Solscan verify path.
- Positive balances now list the rkuSOL token accounts found
  (short address linked to Solscan + amount), so holders see
  exactly where the balance sits.
- New test (56 total): live-shaped zero for Ibrahim's wallet
  (system account value with empty base64 data + null ATAs returns
  total 0, accounts []). Existing tests already cover the
  top-holder owner returning 118,453.58 from mocked live-shaped
  responses. npm test 56/56, lint clean, build green; rebuilt
  bundle contains the new zero banner, scroll and account list.
- Not pushed or deployed by this agent; main agent ships. After
  deploy, checking DGRkJe7KjpStG3vShPeHYyga5DaxtcriDEHFNrEY675i
  should show the "holds 0" banner (that is the true balance), and
  checking 7s1da8DduuBFqGra5bJBjpnvL5E9mGzCuMk1Qkh4or2Z should show
  118,453.58 rkuSOL.

## Design change: Field Notes (27 November 2026)

Design changed to "Field Notes" (Option 3 from design-options/) per
Ibrahim's choice on 27 November 2026. Notebook dot-grid paper, chunky
2px ink borders, hard offset shadows, slightly rotated cards, dotted
leader leaderboard, lime sticker tiers, Space Grotesk + Space Mono.
All live logic unchanged (rpc.js, holders.js, CSP connect-src
untouched; Google Fonts hosts added to CSP style/font only). Ink
logo raiku-logo-ink.svg copied into public/assets/. Final
screenshots: design-options/fieldnotes-final-desktop.png and
fieldnotes-final-mobile.png. Tests 49/49, lint clean, build OK.
Not pushed or deployed by the design agent; main agent ships.
