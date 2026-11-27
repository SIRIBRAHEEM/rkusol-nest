# rkuSOL Nest sources

Checked live on 27 November 2026.

## Reference site (inspiration only, nothing copied)

- https://rkusolhodler.vercel.app by @BrianSO7: a public rkuSOL dashboard
  with pool stats (SOL staked, TVL, holders, supply, APY, exchange rate),
  a wallet checker (balance, rank, tier, score, days held, holder card
  PNG), a TVL history chart, yield explainer and staking steps.
  rkuSOL Nest covers the same ground with a different name, layout,
  colours and copy. No design, text or code was copied.

## Official Raiku brand (raiku.com/brand-assets)

Brand values published by Raiku:

- Paper #EFEEE9 (the ground)
- Ink #223D0E (type and rules)
- Deep ink #0F1D06 (deepest shadow)
- Type: Geist, with Geist Mono for labels, dates and figures

Official files saved in `public/assets/` (downloaded from raiku.com,
never redrawn):

| File | Source URL |
| --- | --- |
| raiku-logo-full.svg | https://raiku.com/brand/raiku-logo-full.svg |
| rkusol.svg | https://raiku.com/brand/rkusol.svg |
| raiku-intersect.svg | https://raiku.com/brand/raiku-intersect.svg |
| icon.svg | https://raiku.com/icon.svg |
| icon-192.png | https://raiku.com/icon-192.png |
| apple-touch-icon.png | https://raiku.com/apple-touch-icon.png |
| og.png | https://raiku.com/og.png |

The Raiku mark is an angular geometric glyph (a faceted, forward-leaning
form) shown in paper on ink green.

## Dragon artwork

Raiku's X account is "Raiku 🐉" and the community uses a dragon mascot.
The reference site's mascot (ryku.webp) is a chibi black dragon with big
lime-green eyes, small green horns, tiny green wings and a curled tail,
sitting with its front paws raised. That file belongs to the reference
site, so it was NOT copied. raiku.com itself does not publish dragon
artwork as downloadable files (its brand page offers only the wordmark,
mark and colour/type rules; its X banner is a halftone green texture).
rkuSOL Nest therefore uses dragon theming through original CSS: a
scale-pattern texture, lime glow accents and dragon tier names
(Hatchling, Whelp, Drake, Wyrm, Elder Dragon), alongside the official
Raiku logo files above.

## Live data routes (verified working on 27 Nov 2026)

- rkuSOL mint: rkubjTrZYioRSeXwDnhwGQzvW3qkcin72JSxUt3WMVp (9 decimals)
- Solana RPC `getTokenSupply`: supply 177,752 rkuSOL at check time
- Solana RPC `getTokenLargestAccounts`: works via
  solana-mainnet.g.alchemy.com/v2/demo (api.mainnet-beta returned an
  empty list; publicnode rate-limited). The app tries four public
  endpoints in order.
- Solana RPC `getTokenAccountsByOwner` (jsonParsed): wallet balance
- Solana RPC `getSignaturesForAddress`: first-activity estimate for
  days held
- DefiLlama https://api.llama.fi/protocol/raiku-staked-sol: TVL
  $12,936,358 at check time
- CoinGecko simple price: SOL $71.21 at check time

## Honesty rules in the app

- Stats labelled "Live" are fetched at page load; if every RPC endpoint
  fails, the UI shows an error instead of numbers.
- Days held and score are labelled estimates (first on-chain activity on
  the wallet's rkuSOL account, paged up to 5,000 signatures).
- Rank is only claimed inside the top-20 largest accounts list; outside
  it, the UI says "Outside top 20".
- No sample or placeholder numbers are presented as live.
