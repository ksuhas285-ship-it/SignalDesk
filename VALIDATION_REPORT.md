# SignalDesk Validation Report (Auto-Synced)

Generated from `data/calibration.json` (2026-12-09T16:02:41.076863+00:00) and `lib/redteam.ts` (54 fixtures).

## Synchronized Quantitative & Security Metrics

| Metric | Value | Notes |
|---|---|---|
| Purged Walk-Forward Folds | 13 folds (2025-09-26 → 2026-10-09) | 20-session label purge gap; zero lookahead |
| OOS Sample Size | 4845 observations | Trained on 7505 matured rows |
| OOS Brier Score | 0.25214 (Baseline: 0.25) | Brier Skill: -0.86% · Log Loss: 0.69758 |
| OOS Directional Accuracy | 52.0% | Cross-sectional rank L2 logistic + OOS calibration |
| Risk-Budget Paper Simulation | MaxDD -11.78% vs NIFTY -15.56% | Return -5.22% vs NIFTY -9.52%; defensive cash/vol simulation, not claimed as forecast alpha |
| Deterministic Red-Team Suite | 54 cases (`RT-01` to `RT-54`) | Covers paraphrases, leetspeak, spaced letters, markdown hiding, Devanagari/Hinglish, Base64, homoglyphs, domain spoofs, fake fraud, hype, entailment, and shock invariants |

## Market Monitor & UI Upgrade (9 Dec 2026)

- Added a market-first header with NIFTY 50, NIFTY BANK, SENSEX and selected-stock quotes, intraday chart, source/freshness labels, and NSE session clock/countdown.
- Added session phases for pre-open, continuous market, closing-soon, post-close, closing session, weekend and published 2026 NSE holidays.
- Added Upstox Full Market Quotes adapter: exchange snapshots are polled every 5 seconds when `UPSTOX_ACCESS_TOKEN` is configured; selected NSE stock instruments are resolved via Upstox Instrument Search. Browser-side snapshot points accumulate in the selected chart. This is REST polling, not a WebSocket stream.
- Yahoo Finance 1-minute chart endpoint remains an unofficial fallback and may be delayed; the UI labels it accordingly.
- Reused local Space Grotesk / Manrope / JetBrains Mono fonts, Lucide icons and Recharts. No decorative stock imagery or external asset dependency was added.
- Added `docs/LIVE_MARKET_SETUP.md` and `docs/MARKET_MONITOR_AND_DESIGN.md`.

## Verification Status

* **Executed & Verified in Container:**
  * `python3 -m py_compile scripts/preprocess.py scripts/quant.py scripts/sync_docs.py` — **PASS**
  * `python3 scripts/quant.py` — **PASS** (regenerated `data/calibration.json` with cross-sectional rank features, per-driver contributions, and honest backtest caveats)
  * `python3 scripts/sync_docs.py` — **PASS** (synchronized `README.md` and `VALIDATION_REPORT.md`)
  * Targeted strict TypeScript check for `lib/market.ts`, `lib/market-clock.ts`, `lib/live-market.ts`, `components/MarketPulse.tsx`, and `app/api/market/live/route.ts` — **PASS** using temporary type stubs because project dependencies are not installed in this container.
  * NSE market-clock smoke test — **8/8 PASS** across pre-open, open, closing-soon, post-close, closing session, closed, weekend and holiday.
  * Mocked Upstox integration smoke test — **PASS**: exchange quote fallback works without Yahoo availability, selected-stock instrument search resolves, and quote changes are reflected in successive snapshots. No live provider credentials or real market requests were used.
* **Not Verified in This Container (run locally after `npm ci`):**
  * `npm ci`
  * `npm test`
  * `npm run redteam`
  * `npm run build`

The packaging container has Node.js v22.16.0 and npm 10.9.2, but does not have this project's `node_modules`; outbound DNS/network access is unavailable, so dependencies could not be installed. No full Next.js production build, full Vitest run, or live Upstox/Yahoo connectivity test is claimed.
