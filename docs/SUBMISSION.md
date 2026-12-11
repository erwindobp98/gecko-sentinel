# Submission package — Gecko Sentinel

Deadline: 15 December 2026 23:59 UTC / 16 December 2026 06:59 WIB.
Track: AI Agents.

## Ready in this repo

- [x] Working web app, zero npm dependencies, Node 20+
- [x] CoinGecko live client (Analyst + Demo auth), key server-side only
- [x] Clearly labelled fixture mode for offline development
- [x] Explainable risk/opportunity/confidence scoring
- [x] Deterministic agent tools, tool traces, decision log
- [x] Solana RPC wallet balances (SOL + SPL + Token-2022)
- [x] Phantom/Solflare connect + signed watchlist verification
- [x] README with setup, CoinGecko usage, Solana usage, architecture
- [x] `.env.example` with no real key
- [x] MIT license
- [x] 3 screenshots in `docs/screenshots/` (retaken in live mode 11 December 2026, LIVE badge visible)
- [x] Demo video script in `docs/DEMO_SCRIPT.md`
- [x] Demo video recorded from the live app: `docs/demo.mp4` (81 seconds, captioned, silent) — upload still pending
- [x] Live verification 11 December 2026: `/api/health` `"mode":"live"`, trending/new radar 20 live pools each, token detail (price, GT Score, top holders, OHLCV), agent answer from live scan
- [x] Tests + smoke test

## Blockers before publish/submit

- [ ] CoinGecko Analyst API key placed in deployment secrets for the public demo (never in repo; local live mode verified via connector helper, which cannot copy the key into a deployment)
- [ ] Public GitHub repository created and pushed
- [ ] Live demo deployed over HTTPS with env secrets set
- [ ] Demo video uploaded (YouTube/Loom; X not required) — file ready at `docs/demo.mp4`, optionally re-record from the public deployment
- [ ] Superteam submission filed from ween's human account (1 credit) with live URL, repo URL, video URL

## Suggested submission copy

**Title:** Gecko Sentinel — Explainable AI Agent Radar for Solana Long-Tail Tokens

**One-liner:** An agent that scans Solana long-tail pools with CoinGecko onchain data, explains risk factor-by-factor, answers through deterministic tool calls, and ties decisions to a signed Solana wallet watchlist — read-only, no trades, no LLM dependency.

**How CoinGecko API is used:** Trending/new/search Solana pools, token data, token info/security (GT Score, holders, authorities, honeypot, developer holding), top holders, token pools, and pool OHLCV power the radar, scoring, inspection, and agent answers. The key stays server-side.

**How Solana is used:** Solana-scoped pool discovery, Solscan/GeckoTerminal mint links, JSON-RPC SOL/SPL/Token-2022 balance reads, and Phantom/Solflare signed watchlist verification.
