# SignalDesk Market Pulse & UI Upgrade

## Delivered

- Market-first monitor shown above every SignalDesk workspace.
- NIFTY 50, NIFTY BANK, SENSEX and selected NSE stock quote cards.
- IST session clock: pre-open, continuous market, closing-soon, post-close, closing session, weekends and listed 2026 holidays.
- Countdowns to continuous open, continuous close, closing session end and next pre-open.
- Intraday chart using Yahoo 1-minute history where available; Upstox quote snapshots are appended client-side during the session.
- Upstox Full Market Quotes integration with automatic selected-stock instrument resolution through the official Instrument Search API.
- Transparent provider attribution, last-trade age, retrieval timestamps, unavailable/error state and manual refresh.
- Unified lime/emerald visual system, wider layout, bundled typography, responsive market panels and chart-first hierarchy.

## Required configuration for fresher market snapshots

Set `UPSTOX_ACCESS_TOKEN` in `.env.local` or deployment server-side environment variables. Do not expose or commit the token. Default index instrument keys are included; the selected NSE stock is resolved through Upstox Instrument Search. Optional explicit overrides can be set with `UPSTOX_INSTRUMENT_KEYS`.

Without an Upstox token the app falls back to Yahoo Finance's unofficial 1-minute chart endpoint, which may be delayed. Yahoo polling is not exchange-real-time.

## Important technical boundary

The Upstox path in this build polls the official Full Market Quotes REST endpoint every 5 seconds during market sessions. It is not the Upstox Market Data Feed V3 WebSocket and must not be described as tick-by-tick streaming. The official WebSocket uses a separate Protobuf protocol and is not implemented here.

## Validation

- Targeted strict TypeScript check of market data, market clock, MarketPulse component and API route: PASS.
- Modified TypeScript/TSX syntax parse: PASS (6 files).
- NSE session clock smoke cases: PASS (8/8).
- Mocked Upstox integration with Yahoo unavailable: PASS (4 quote cards, selected-stock instrument lookup, one batched snapshot request).
- Python project scripts compile: PASS.
- Full `npm ci`, `npm test`, `npm run redteam`, `npm run build`, real provider connectivity and rendered browser screenshots were not run in this environment. Install dependencies and verify on the target machine.
