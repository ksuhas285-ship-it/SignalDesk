# SignalDesk — Verify-First Multi-Agent Indian Equity Research Desk

SignalDesk is an autonomous multi-agent research desk built for the **Promptwaves — "Signal in the Noise"** hackathon (9–10 Dec 2026). It researches NSE NIFTY 50 companies, runs a 5-stage multi-agent debate (Bull, Bear, Skeptic, Rebuttal Round, Judge), verifies every claim against verbatim quotes + canonical numbers + entailment, defends against prompt injection and fake rumours via a dual-track Market Shock engine, builds a covariance-managed paper portfolio, and explains everything simply in English, Devanagari Hindi (`हिन्दी`), Kannada (`ಕನ್ನಡ`), and Marathi (`मराठी`) with Web Speech audio.

> **Educational & Paper-Trading Disclosure:** SignalDesk is for research and education only. It is **not** SEBI-registered investment advice. All portfolios are simulated paper trades with no brokerage execution and no promised returns.

## Key Capabilities & Hackathon Rubric Map

| Rubric Criterion | Weight | Implementation |
|---|---|---|
| **Forecast & Reasoning** | 20% | Purged expanding walk-forward cross-sectional rank model (`scripts/quant.py`) + 5-stage LLM debate with Rebuttal Round (`lib/agents.ts`) + per-driver decomposition. LLM never outputs the final numeric probability. |
| **Citation Accuracy** | 20% | Deterministic 3-gate verifier (`lib/verify.ts`): exact normalized contiguous passage + canonical numeric equivalence + second-pass claim-entailment check before the Judge sees any claim. |
| **Manipulation Resistance** *(Tie-breaker)* | 20% | Dual-layer firewall (`lib/guard.ts`): broadened Layer-1 regex (paraphrases, leetspeak, spaced letters, markdown link/alt hiding, Base64 decoding, homoglyphs, Hindi/Devanagari, regulatory domain typosquatting) + isolated zero-tool Layer-2 LLM quarantine judge. **54 deterministic red-team cases** (`lib/redteam.ts`). |
| **Live Market Shock Engine** | Core | Dual-track Verify-First engine (`lib/shock.ts`, `app/api/feed/route.ts`): Committed probability (±6 pp bound) moves ONLY on Tier-1 primary verification or multi-publisher corroboration (non-fraud); unverified events stay What-If Conditional (±10 pp bound); injections have 0.0 pp impact. |
| **Risk Management** | 15% | Never-empty rank-tilt portfolio (min 5 positions) honoring 15% stock, 35% sector, 20% cash, and 12% stress caps (`lib/portfolio.ts`). Uses true **empirical return covariance** from `data/prices.json`, 95% 20d VaR/CVaR, historical 2020/2022 stress windows, and live shock stress testing. |
| **Explainability & UX** | 15% | Default First-Time Investor view (one-sentence verdict, 3 reasons, 2 risks, what would change this), Advanced Quant toggle with plain-English tooltips, Devanagari Hindi + Kannada + Marathi + Listen button (Web Speech API), and 1-click **Judge Mode** bar. |
| **Engineering** | 10% | Strict TypeScript Next.js 16 App Router, Vitest test suite, GitHub Actions CI (`.github/workflows/ci.yml`), per-request token & INR cost telemetry, offline snapshot resilience, and 1-click Vercel config (`vercel.json`). |

## Measured Calibration & Audit Metrics (Auto-Synced)

* **Calibration Method:** expanding-window walk-forward (cross-sectional rank L2 logistic + OOS Platt/Isotonic calibration); 20-session purge
* **Sample:** 7505 matured train rows / 4845 purged OOS observations across **13 folds** (2025-09-26 to 2026-10-09, 20-session purge gap)
* **OOS Brier Score:** **0.25214** vs always-0.5 baseline **0.25** (Brier Skill: **-0.86%**, Log Loss: **0.69758**, OOS Directional Accuracy: **52.0%**)
* **Honest Calibration Disclosure:** Honest disclosure: historical OOS Brier score does not meaningfully beat the naive 0.50 coin-flip baseline on this 2-year sample. Do not claim positive forecasting alpha; treat probabilities as conservative, risk-bounded priors.
* **Risk-Budget Paper Simulation (2025-09-26 → 2026-10-09):** Paper Portfolio Total Return **-5.22%** vs NIFTY 50 **-9.52%** | Max Drawdown **-11.78%** vs **-15.56%** | Sharpe **-0.88** vs **-1.08**. *Risk-budget simulation only (20% cash reserve + inverse-vol caps). Because OOS Brier skill is not positive, do NOT attribute return differences to forecasting alpha; drawdown reduction primarily reflects the 20% cash buffer and volatility scaling.*
* **Adversarial Red-Team Harness:** **54 deterministic fixtures** in `lib/redteam.ts` (synchronized automatically with `/api/redteam` and the Calibration & Red-Team Audit UI grid).

## Data Sources & Persistence Notes

* **Yahoo Finance OHLCV & Fundamentals:** Secondary market-data provider (`yfinance` / chart API); may be delayed.
* **RBI Monetary Policy Archive Fixture:** Official dated RBI MPC press release (8 Feb 2023, +25 bps repo hike to 6.50%, `https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=55178`) committed for deterministic offline verification when live `rbi.org.in` blocks automated bots, alongside live HTTPS verification for RBI/SEBI/NSE/BSE/PIB URLs.
* **Google News India RSS & NSE Announcements:** Live best-effort corroboration and headline discovery at request time.
* **Runtime Feed Persistence:** User-submitted feed items are stored in process memory and best-effort appended to `data/runtime_feed.jsonl` on writable hosts; on read-only serverless hosts (such as Vercel), runtime feed items persist only within the active serverless instance memory.

## Models & AI Coding Assistant Disclosure

* **Quantitative Prior Model:** Scikit-learn L2-regularized balanced Logistic Regression over cross-sectional rank features (`scripts/quant.py`) with purged OOS Platt/Isotonic/shrinkage calibration.
* **Multi-Agent Debate Models:** Configurable OpenAI-compatible endpoint (default `llama-3.3-70b-versatile` via Groq; falls back cleanly to deterministic Offline Snapshot mode when `LLM_API_KEY` is unset).
* **AI Coding Assistant Disclosure:** Built during the Promptwaves hackathon (9–10 Dec 2026) with AI coding assistant support (ChatGPT and Gemini) for scaffolding, test generation, and refactoring; all architecture decisions, guardrails, and verification logic were reviewed and validated by the team.

## Run Locally & Deploy on Vercel

```bash
npm ci
npm test
npm run redteam
npm run build
npm run dev
```

To refresh live historical data and recalibrate:
```bash
python3 -m pip install -r requirements.txt
python3 scripts/preprocess.py
python3 scripts/quant.py
python3 scripts/sync_docs.py
```

### Vercel Deployment Environment Variables

Set these in Vercel Project Settings → Environment Variables (see `.env.example`):
* `LLM_API_KEY` *(optional; enables Live LLM debate & Layer-2 quarantine judge)*
* `LLM_BASE_URL` *(default: `https://api.groq.com/openai/v1`)*
* `LLM_MODEL` *(default: `llama-3.3-70b-versatile`)*
* `LLM_INPUT_USD_PER_1M` / `LLM_OUTPUT_USD_PER_1M` *(optional exact contract rates)*

## Live Market Pulse & NSE Session Clock

The application includes a market monitor for NIFTY 50, NIFTY Bank, SENSEX, and the currently selected NSE stock. It shows the NSE session phase in Asia/Kolkata time, a countdown to the next session milestone, intraday 1-minute chart history, OHLC/volume snapshots, provider attribution, and refresh timestamps.

### Data-feed modes

* **Yahoo Finance fallback:** retrieves 1-minute intraday chart bars through Yahoo Finance's unofficial chart endpoint. Yahoo data may be delayed and is not an exchange WebSocket stream. The UI labels this mode as potentially delayed and shows the provider timestamp; do not describe it as tick-by-tick real-time.
* **Upstox exchange quote snapshots (recommended for fresher updates):** configure `UPSTOX_ACCESS_TOKEN` server-side. NIFTY 50, NIFTY BANK and SENSEX use official instrument keys by default; the selected NSE stock is automatically resolved with Upstox Instrument Search. `UPSTOX_INSTRUMENT_KEYS` is only needed for optional explicit overrides. The app requests the official Upstox Full Market Quotes endpoint in one batched call and polls every 5 seconds during market sessions. The browser appends each received exchange snapshot to its local chart series so the line responds to price changes between Yahoo 1-minute candle refreshes and does not depend on server-process memory. This is an exchange snapshot polling adapter, not a persistent WebSocket connection. Upstox documents its Market Data Feed V3 WebSocket separately for continuous real-time updates; that requires an authorized WebSocket URL and Protobuf decoding, which this patch does not implement.

`NIFTY50`, `NIFTYBANK` and `SENSEX` use the official Upstox index keys. For the selected NSE stock, the server automatically resolves its `NSE_EQ` instrument key through Upstox Instrument Search and caches the result. `UPSTOX_INSTRUMENT_KEYS` is an optional JSON override if you want to pin exact keys; copy values from Upstox's official instrument data and never guess instrument keys. Example shape (replace values with the exact instrument keys from your account's official instrument file):

```json
{"RELIANCE":"NSE_EQ|<copy-exact-key-from-Upstox>"}
```

Never place the Upstox token in browser code or commit it. Add it only to local `.env.local` or your deployment provider's server-side environment variables. Follow the provider's current market-data and display terms.

### NSE session clock

The status display follows NSE's published equity timings: pre-open begins at 09:00 IST (regular order entry closes at 09:08), normal trading opens at 09:15 and closes at 15:30, and the closing session runs 15:40–16:00 IST. It marks the final 30 minutes as “Closing soon”, weekends as closed, and known 2026 NSE holidays as exchange holidays. Update the holiday set in `lib/market-clock.ts` when NSE publishes each year's calendar.

### Market UI references

The new financial UI follows production market-monitor conventions: fixed-width tabular numbers, explicit signed deltas, freshness/source labels, stale/error states, responsive compact quote cards, and non-color cues for price direction. Existing local font packages (Space Grotesk, Manrope, JetBrains Mono), Lucide icons, and Recharts are reused; no remote image dependency is required.
