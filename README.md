# Gecko Sentinel

**Explainable AI agent radar for Solana long-tail tokens.**

Built for the Superteam × CoinGecko **Long Tail** hackathon, **AI Agents** track, starting 11 December 2026.

Gecko Sentinel scans Solana DEX pools, scores risk and opportunity with a transparent factor model, lets users interrogate the agent through deterministic tool calls, records every decision, and connects the result to a Solana wallet watchlist — without executing trades or asking for keys.

> **Data honesty:** when no live transport is configured, the app runs in clearly labelled **DEMO FIXTURE** mode with synthetic offline tokens. Fixture data is never presented as live. With a server-side CoinGecko key, the same UI and agent switch to live CoinGecko onchain data.
>
> **Live verified 11 December 2026:** `/api/health` returned `"mode":"live"`, trending/new radar each returned 20 live Solana pools, token inspection returned live price/GT Score/top holders/OHLCV, and the agent answered from the live scan. Screenshots below and `docs/demo.mp4` were captured in live mode (badge: **LIVE · CoinGecko API**).

## Screenshots

![Gecko Sentinel radar](docs/screenshots/01-radar.png)

![Gecko Sentinel agent and token inspection](docs/screenshots/02-agent-detail.png)

![Gecko Sentinel wallet and method](docs/screenshots/03-wallet-method.png)

Demo video (81 seconds, captioned screen recording of the live app): [`docs/demo.mp4`](docs/demo.mp4).

## Quick start

Requirements: Node.js 20+. No npm dependencies.

```bash
cp .env.example .env
# Put the complimentary Analyst key in .env as COINGECKO_API_KEY
npm start
```

Open <http://localhost:4173>.

Without a key, the app still starts in fixture mode so judges and contributors can inspect the full workflow offline.

Local-only alternative: set `COINGECKO_CONNECTOR_HELPER=/path/to/coingecko.py` to fetch live data through a connector helper script that performs authenticated CoinGecko GETs and prints `{"status": <http>, "data": <payload>}` JSON (invoked as `python3 <helper> get /api/v3/... --full`). The app never sees or stores the API key in this mode. This is for local development only — a public deployment must set `COINGECKO_API_KEY` in its secret manager. If both are set, the API key wins.

Run checks:

```bash
npm test
npm run smoke
```

## How CoinGecko API is used

CoinGecko is the market-data core, not a decorative integration. The backend keeps the API key server-side and calls the official onchain endpoints below. Analyst keys use `https://pro-api.coingecko.com/api/v3` with the `x-cg-pro-api-key` header. Demo keys are also supported through `COINGECKO_API_PLAN=demo`, which switches to `https://api.coingecko.com/api/v3` and `x-cg-demo-api-key`.

| Purpose | Endpoint |
| --- | --- |
| Trending Solana pools | `GET /onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&duration=24h` |
| New Solana pools | `GET /onchain/networks/solana/new_pools?include=base_token,quote_token,dex` |
| Search pools | `GET /onchain/search/pools?query=…&network=solana&include=base_token,quote_token,dex` |
| Token market data | `GET /onchain/networks/solana/tokens/{address}?include=top_pools` |
| Token info/security | `GET /onchain/networks/solana/tokens/{address}/info` |
| Top holders | `GET /onchain/networks/solana/tokens/{address}/top_holders?holders=10` |
| Token pools | `GET /onchain/networks/solana/tokens/{address}/pools?include=base_token,quote_token,dex` |
| Pool OHLCV | `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/minute?aggregate=5&limit=48&currency=usd&token=base` |

Token Info contributes GT Score, holder count/distribution, mint authority, freeze authority, honeypot status, developer holding, categories and launchpad details when CoinGecko returns them. Missing fields lower confidence and are shown as unavailable rather than invented.

Official references:

- Authentication: <https://docs.coingecko.com/reference/authentication>
- Token Info: <https://docs.coingecko.com/reference/token-info-contract-address>
- Top Holders: <https://docs.coingecko.com/reference/top-token-holders-token-address>
- Endpoint overview: <https://docs.coingecko.com/demo/reference/endpoint-overview>
- Onchain analytics guide: <https://docs.coingecko.com/docs/defi-onchain-analytics>

Data attribution is displayed in the app footer: **Data powered by CoinGecko API**.

## How Solana is used

- Pool discovery is scoped to CoinGecko network ID `solana`.
- Every live token links to its mint on Solscan and its GeckoTerminal token page.
- Users can paste any public Solana address; the server reads native SOL with JSON-RPC `getBalance` and SPL balances with `getTokenAccountsByOwner` for both the classic Token program and Token-2022.
- Phantom/Solflare users can connect and sign a human-readable watchlist message. The server verifies the Ed25519 signature against the wallet public key.
- No transaction is constructed or sent. No seed phrase or private key is requested. The agent is read-only by design.

`SOLANA_RPC_URL` can point to a dedicated RPC provider in production; the default is Solana mainnet-beta public RPC.

## Agent design

The core agent does not depend on a paid LLM. It routes English and Indonesian questions to deterministic tools:

- `scan_radar` — score the current trending/new/search universe.
- `inspect_token` — resolve a symbol/name/mint in the current scan.
- `explain_risk` — return the highest-impact risk factors with evidence.
- `get_watchlist` — review watched mints against the latest scan.

Every answer includes the tool trace and a decision such as watch, avoid, or insufficient data. Decisions are appended to an in-session decision log. An LLM could later phrase these grounded results, but it is optional and cannot override the risk gate.

## Scoring model

**Risk (0–100, higher is worse)** combines liquidity depth, 24h volume/liquidity turnover, pool age, volatility, buy/sell flow, FDV/liquidity, holder concentration, GT Score, mint/freeze authority, honeypot status, and developer holding.

**Opportunity (0–100)** combines momentum, flow, and liquidity quality, discounted by risk.

**Confidence** reflects how many underlying fields were actually present. Partial CoinGecko responses are surfaced as partial-data warnings.

This is research tooling, not financial advice.

## Architecture

```text
Browser UI (public/)
  ├─ Radar + token inspection + chart
  ├─ Agent chat + tool trace + decision log
  └─ Wallet connect/sign + watchlist
          │ same-origin JSON
Node server (server.mjs)
  ├─ CoinGecko client + parsers + 30s cache (src/coingecko.mjs)
  ├─ Explainable scoring (src/scoring.mjs)
  ├─ Deterministic agent tools (src/agent.mjs)
  ├─ Solana RPC + signature verification (src/solana.mjs)
  └─ Labelled synthetic fixtures (src/fixtures.mjs)
```

## Environment

See `.env.example`.

| Variable | Purpose |
| --- | --- |
| `COINGECKO_API_KEY` | Server-only CoinGecko key. Never commit it. |
| `COINGECKO_API_PLAN` | `analyst` for the hackathon Analyst key; `demo` for a Demo key. |
| `COINGECKO_CONNECTOR_HELPER` | Optional local-only connector helper path (see Quick start). Never use for public deployment. |
| `PORT` | Local port, default `4173`. |
| `SOLANA_RPC_URL` | Solana JSON-RPC endpoint. |

## Deployment notes

Deploy the Node server behind HTTPS and set the environment variables in the host's secret manager. The browser never receives the CoinGecko key. A dedicated Solana RPC URL is recommended for public traffic. After adding the Analyst key, verify `/api/health` returns `"mode":"live"` and the UI badge reads **LIVE · CoinGecko API** before recording the demo.

## License

MIT. See `LICENSE`.
