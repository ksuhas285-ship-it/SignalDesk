# SignalDesk — Verify-First Multi-Agent Indian Equity Research Desk

SignalDesk is an autonomous multi-agent research desk built for the **Promptwaves — "Signal in the Noise"** hackathon (9–10 Dec 2026). It researches NSE NIFTY 50 companies, runs a 5-stage multi-agent debate (Bull, Bear, Skeptic, Rebuttal Round, Judge), checks structured agent claims against exact quoted passages, numbers and deterministic entailment heuristics, defends against prompt injection and unverified rumours via a dual-track Market Shock engine, builds a covariance-managed paper portfolio, and explains everything simply in English, Devanagari Hindi (`हिन्दी`), Kannada (`ಕನ್ನಡ`), and Marathi (`मराठी`) with Web Speech audio.

> **Educational & Paper-Trading Disclosure:** SignalDesk is for research and education only. It is **not** SEBI-registered investment advice. All portfolios are simulated paper trades with no brokerage execution and no promised returns.

## Key Capabilities & Hackathon Rubric Map

| Rubric Criterion | Weight | Implementation |
|---|---|---|
| **Forecast & Reasoning** | 20% | Purged expanding walk-forward cross-sectional rank model (`scripts/quant.py`) + 5-stage LLM debate with Rebuttal Round (`lib/agents.ts`) + per-driver decomposition. LLM never outputs the final numeric probability. |
| **Citation Accuracy** | 20% | Structured claims require exact contiguous quoted text, company identity consistency, exact numbers plus explicit currency/percent/bps/scale markers, parseable source dates, current-state freshness and conservative topical/polarity checks. This is a deterministic grounding gate, not a general NLP entailment proof; free-form LLM prose remains a documented limitation. |
| **Manipulation Resistance** *(Tie-breaker)* | 20% | Layered firewall (`lib/guard.ts`) scans prompt overrides, hidden HTML/Markdown, Unicode controls, mixed-script homoglyphs, leetspeak/spaced letters, Base64, regulatory lookalikes, sensational hype and unverified allegations. **100 deterministic red-team cases** (`lib/redteam.ts`); fixture pass rate is not a proof of complete security. |
| **Live Market Shock Engine** | Core | Dual-track Verify-First engine (`lib/shock.ts`, `app/api/feed/route.ts`): Committed probability (±6 pp bound) moves ONLY after exact offline archive-fixture matching or live official-primary-source content matching; secondary RSS headlines are context-only; unverified events stay What-If Conditional (±10 pp bound); injections have 0.0 pp impact. |
| **Risk Management** | 15% | Never-empty rank-tilt portfolio (min 5 positions) honoring 15% stock, 35% sector, 20% cash, and 12% stress caps (`lib/portfolio.ts`). Uses true **empirical return covariance** from `data/prices.json`, 95% 20d VaR/CVaR, historical 2020/2022 stress windows, and live shock stress testing. |
| **Explainability & UX** | 15% | First-Time Investor view, advanced quant panels, evidence drawer, Market Shock console, EN/HI/KN/MR translation with citation/ticker/number shielding, optional server-side Microsoft Edge Indian neural voices through `msedge-tts`, browser speech fallback, keyboard controls and Judge Mode. |
| **Engineering** | 10% | Strict TypeScript Next.js 16 App Router, Vitest test suite, GitHub Actions CI (`.github/workflows/ci.yml`), per-request token & INR cost telemetry, offline snapshot resilience and Dockerfile for Node-based deployment. Cloud Run deployment has not been executed. |

## Measured Calibration & Audit Metrics (Auto-Synced)

* **Calibration Method:** expanding-window walk-forward with 20-session train purge and matured-OOS-label calibration gate (cross-sectional rank L2 logistic vs Random Forest challenger)
* **Sample:** 7505 matured train rows / 4845 purged OOS observations across **13 folds** (2025-09-26 to 2026-10-09, 20-session purge gap)
* **OOS Brier Score:** **0.25112** vs always-0.5 baseline **0.25** (Brier Skill: **-0.45%**, Log Loss: **0.69552**, OOS Directional Accuracy: **50.3%**, ROC-AUC: **0.51086**, 10-bin ECE: **0.018827**)
* **Model comparison:** selected **regularized_logistic_regression** using identical purged walk-forward dates. Logistic all-OOS Brier: **0.251117**; Random Forest challenger Brier: **0.255474**. Compare Log Loss, AUC and ECE in `reports/forecast_evaluation.json`.
* **Honest Calibration Disclosure:** Honest disclosure: historical OOS Brier score is compared with an always-50%-probability forecast baseline (Brier score 0.25), not a 0.50 Brier-score baseline. The measured result does not demonstrate positive Brier skill on this sample. Do not claim positive forecasting alpha; treat probabilities as conservative, risk-bounded priors.
* **Risk-Budget Paper Simulation (2025-09-26 → 2026-10-09):** Paper Portfolio Total Return **-6.94%** vs NIFTY 50 **-9.52%** | Max Drawdown **-12.66%** vs **-15.56%** | Sharpe **-1.02** vs **-1.08**. *Risk-budget simulation only (20% cash reserve + inverse-vol caps). Because OOS Brier skill is not positive, do NOT attribute return differences to forecasting alpha; drawdown reduction primarily reflects the 20% cash buffer and volatility scaling.*
* **Adversarial Red-Team Harness:** **100 deterministic fixtures** in `lib/redteam.ts` (synchronized automatically with `/api/redteam` and the Calibration & Red-Team Audit UI grid).

## Data Sources & Persistence Notes

* **Yahoo Finance OHLCV & Fundamentals:** Secondary market-data provider (`yfinance` / chart API); may be delayed. The committed OHLCV snapshot contains 19 Indian equities plus NIFTY 50 from 2024-12-09 through 2026-12-09.
* **Cached headlines:** the 80 cached RSS headline records in `data/docs.jsonl` have no original article URLs in this snapshot. They are historical context only and must not be treated as primary-source proof.
* **RBI Monetary Policy Archive Fixture:** Official dated RBI MPC press release (8 Feb 2023, +25 bps repo hike to 6.50%, `https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=55178`) committed for deterministic offline verification when live `rbi.org.in` blocks automated bots, alongside live HTTPS verification for RBI/SEBI/NSE/BSE/PIB URLs.
* **Google News India RSS & NSE Announcements:** Live best-effort corroboration and headline discovery at request time.
* **Runtime Feed State:** User-submitted feed items and active verified shocks are process-local only. They are lost on process restart and are not shared between instances. Configure a shared persistent database before relying on multi-instance judge-session history.

## Models & AI Coding Assistant Disclosure

* **Quantitative Prior Model:** Scikit-learn L2-regularized balanced Logistic Regression over cross-sectional rank features (`scripts/quant.py`) with purged OOS Platt/Isotonic/shrinkage calibration.
* **Multi-Agent Debate Models:** Configurable OpenAI-compatible endpoint (default `llama-3.3-70b-versatile` via Groq; falls back cleanly to deterministic Offline Snapshot mode when `LLM_API_KEY` is unset).
* **AI Coding Assistant Disclosure:** Solo-built during PromptWaves with ChatGPT and Gemini support for scaffolding, test generation, code review and refactoring. Current test and deployment status is documented in `docs/FINAL_TEST_REPORT.md`.

## Run Locally

```bash
npm ci
npm test
npm run redteam
npm run build
npm run dev
```

For a Node 22 container and Cloud Run notes, see `Dockerfile` and `docs/CLOUD_RUN_DEPLOYMENT.md`. Cloud Run deployment must be tested with a real project/permissions; it is not represented as deployed by this repository.

Translation is handled by the public no-key Google Translate web endpoint and voice by the unofficial Microsoft Edge Read Aloud client. These are third-party services without an availability/SLA guarantee; content is sent to those providers. Browser speech is the fallback. Do not submit confidential or personal account data.

To refresh live historical data and recalibrate:
```bash
python3 -m pip install -r requirements.txt
python3 scripts/preprocess.py
python3 scripts/quant.py
python3 scripts/sync_docs.py
```

### Optional Model and Market-Data Environment Variables

Set these as server-side environment variables in your chosen deployment environment (see `.env.example`):
* `LLM_API_KEY` *(optional; enables Live LLM debate & Layer-2 quarantine judge)*
* `LLM_BASE_URL` *(default: `https://api.groq.com/openai/v1`)*
* `LLM_MODEL` *(default: `llama-3.3-70b-versatile`)*
* `LLM_INPUT_USD_PER_1M` / `LLM_OUTPUT_USD_PER_1M` *(optional exact contract rates)*
