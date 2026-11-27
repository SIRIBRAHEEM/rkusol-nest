# rkuSOL Nest · rkuSOL Holder Den

A community dashboard for rkuSOL holders. Paste any Solana wallet and see
its rkuSOL balance, holder rank, dragon tier, score and days held, read
live from the Solana chain. Community made, not official.

Follow on X: [@siribraheem33](https://x.com/siribraheem33)

## Run it

```bash
npm install
npm run dev      # local development
npm test         # unit tests (vitest)
npm run build    # production build into dist/
```

## How the numbers work

- Balance: Solana RPC `getTokenAccountsByOwner` for the rkuSOL mint
  (rkubjTrZYioRSeXwDnhwGQzvW3qkcin72JSxUt3WMVp).
- Tier: by balance. Hatchling (any), Whelp (10+), Drake (100+),
  Wyrm (1,000+), Elder Dragon (10,000+).
- Days held (estimate): first on-chain activity on the wallet's rkuSOL
  token account, from `getSignaturesForAddress`.
- Score (estimate): balance × days held (balance-days).
- Rank: position among the 20 largest rkuSOL token accounts
  (`getTokenLargestAccounts`). Outside that list, no rank is claimed.
- Pool stats: supply from Solana RPC, TVL from DefiLlama
  (raiku-staked-sol), SOL price from CoinGecko.

See SOURCES.md for the full source list and HANDOFF.md for build notes.
