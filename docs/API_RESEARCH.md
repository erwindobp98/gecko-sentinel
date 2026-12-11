# CoinGecko API research notes

Checked against official CoinGecko documentation on 11 December 2026.

## Authentication

- Paid/Analyst: base `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`.
- Demo: base `https://api.coingecko.com/api/v3`, header `x-cg-demo-api-key`.
- Header auth is preferred over query-string auth so keys do not land in URLs/logs.
- Source: https://docs.coingecko.com/reference/authentication

## Endpoints used

- `GET /onchain/networks/solana/trending_pools`
- `GET /onchain/networks/solana/new_pools`
- `GET /onchain/search/pools?network=solana`
- `GET /onchain/networks/solana/tokens/{address}`
- `GET /onchain/networks/solana/tokens/{address}/info`
- `GET /onchain/networks/solana/tokens/{address}/top_holders`
- `GET /onchain/networks/solana/tokens/{address}/pools`
- `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/minute`

The endpoint overview confirms the onchain search, pool, new/trending, token, and OHLCV families. Token Info documents GT Score/details, holders distribution (`top_10`, `11_20`, `21_40`, `rest` on Solana), mint/freeze authority, honeypot status, developer holding, and launchpad details. Top Holders is Analyst-and-above and capped at 40 holders on Solana; this app requests 10.

## Caveats

- Holder data is documented as beta.
- Token metadata is unvetted unless GT Verified or CoinGecko-reviewed.
- Unverified market cap may be null.
- The app therefore displays partial-data errors, lowers confidence for missing fields, and never fills gaps with invented values.
