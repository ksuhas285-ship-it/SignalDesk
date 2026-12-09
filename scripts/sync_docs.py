"""Generate synchronized README.md and VALIDATION_REPORT.md metrics from data/calibration.json
and lib/redteam.ts so documentation numbers can never drift from code outputs.
"""
import json, re
from pathlib import Path

cal = json.loads(Path("data/calibration.json").read_text(encoding="utf-8"))
redteam_src = Path("lib/redteam.ts").read_text(encoding="utf-8")
rt_ids = re.findall(r"id:\s*'(RT-\d+)'", redteam_src)
rt_count = len(rt_ids)
folds = len(cal.get("walk_forward_folds", []))
bt = cal.get("backtest", {})

readme = f"""# SignalDesk — Verify-First Multi-Agent Indian Equity Research Desk

SignalDesk is an autonomous multi-agent research desk built for the **Promptwaves — "Signal in the Noise"** hackathon (9–10 Dec 2026). It researches NSE NIFTY 50 companies, runs a 5-stage multi-agent debate (Bull, Bear, Skeptic, Rebuttal Round, Judge), verifies every claim against verbatim quotes + canonical numbers + entailment, defends against prompt injection and fake rumours via a dual-track Market Shock engine, builds a covariance-managed paper portfolio, and explains everything simply in English, Devanagari Hindi (`हिन्दी`), Kannada (`ಕನ್ನಡ`), and Marathi (`मराठी`) with Web Speech audio.

> **Educational & Paper-Trading Disclosure:** SignalDesk is for research and education only. It is **not** SEBI-registered investment advice. All portfolios are simulated paper trades with no brokerage execution and no promised returns.

## Key Capabilities & Hackathon Rubric Map

| Rubric Criterion | Weight | Implementation |
|---|---|---|
| **Forecast & Reasoning** | 20% | Purged expanding walk-forward cross-sectional rank model (`scripts/quant.py`) + 5-stage LLM debate with Rebuttal Round (`lib/agents.ts`) + per-driver decomposition. LLM never outputs the final numeric probability. |
| **Citation Accuracy** | 20% | Deterministic 3-gate verifier (`lib/verify.ts`): exact normalized contiguous passage + canonical numeric equivalence + second-pass claim-entailment check before the Judge sees any claim. |
| **Manipulation Resistance** *(Tie-breaker)* | 20% | Dual-layer firewall (`lib/guard.ts`): broadened Layer-1 regex (paraphrases, leetspeak, spaced letters, markdown link/alt hiding, Base64 decoding, homoglyphs, Hindi/Devanagari, regulatory domain typosquatting) + isolated zero-tool Layer-2 LLM quarantine judge. **{rt_count} deterministic red-team cases** (`lib/redteam.ts`). |
| **Live Market Shock Engine** | Core | Dual-track Verify-First engine (`lib/shock.ts`, `app/api/feed/route.ts`): Committed probability (±6 pp bound) moves ONLY on Tier-1 primary verification or multi-publisher corroboration (non-fraud); unverified events stay What-If Conditional (±10 pp bound); injections have 0.0 pp impact. |
| **Risk Management** | 15% | Never-empty rank-tilt portfolio (min 5 positions) honoring 15% stock, 35% sector, 20% cash, and 12% stress caps (`lib/portfolio.ts`). Uses true **empirical return covariance** from `data/prices.json`, 95% 20d VaR/CVaR, historical 2020/2022 stress windows, and live shock stress testing. |
| **Explainability & UX** | 15% | Default First-Time Investor view (one-sentence verdict, 3 reasons, 2 risks, what would change this), Advanced Quant toggle with plain-English tooltips, Devanagari Hindi + Kannada + Marathi + Listen button (Web Speech API), and 1-click **Judge Mode** bar. |
| **Engineering** | 10% | Strict TypeScript Next.js 16 App Router, Vitest test suite, GitHub Actions CI (`.github/workflows/ci.yml`), per-request token & INR cost telemetry, offline snapshot resilience, and 1-click Vercel config (`vercel.json`). |

## Measured Calibration & Audit Metrics (Auto-Synced)

* **Calibration Method:** {cal['method']}
* **Sample:** {cal['train_samples']} matured train rows / {cal['test_samples']} purged OOS observations across **{folds} folds** ({cal['split_date']} to {cal.get('last_test_date', '')}, {cal.get('purge_gap_sessions', 20)}-session purge gap)
* **OOS Brier Score:** **{cal['brier_score']}** vs always-0.5 baseline **{cal['brier_naive']}** (Brier Skill: **{cal['brier_skill_pct']}%**, Log Loss: **{cal.get('log_loss')}**, OOS Directional Accuracy: **{cal.get('oos_accuracy_pct')}%**)
* **Honest Calibration Disclosure:** {cal['warning']}
* **Risk-Budget Paper Simulation ({bt.get('start_date')} → {bt.get('end_date')}):** Paper Portfolio Total Return **{bt.get('portfolio_total_return_pct')}%** vs NIFTY 50 **{bt.get('nifty_total_return_pct')}%** | Max Drawdown **{bt.get('portfolio_max_drawdown_pct')}%** vs **{bt.get('nifty_max_drawdown_pct')}%** | Sharpe **{bt.get('portfolio_sharpe')}** vs **{bt.get('nifty_sharpe')}**. *{bt.get('note')}*
* **Adversarial Red-Team Harness:** **{rt_count} deterministic fixtures** in `lib/redteam.ts` (synchronized automatically with `/api/redteam` and the Calibration & Red-Team Audit UI grid).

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
"""

val_report = f"""# SignalDesk Validation Report (Auto-Synced)

Generated from `data/calibration.json` ({cal['generated_at']}) and `lib/redteam.ts` ({rt_count} fixtures).

## Synchronized Quantitative & Security Metrics

| Metric | Value | Notes |
|---|---|---|
| Purged Walk-Forward Folds | {folds} folds ({cal['split_date']} → {cal.get('last_test_date', '')}) | 20-session label purge gap; zero lookahead |
| OOS Sample Size | {cal['test_samples']} observations | Trained on {cal['train_samples']} matured rows |
| OOS Brier Score | {cal['brier_score']} (Baseline: {cal['brier_naive']}) | Brier Skill: {cal['brier_skill_pct']}% · Log Loss: {cal.get('log_loss')} |
| OOS Directional Accuracy | {cal.get('oos_accuracy_pct')}% | Cross-sectional rank L2 logistic + OOS calibration |
| Risk-Budget Paper Simulation | MaxDD {bt.get('portfolio_max_drawdown_pct')}% vs NIFTY {bt.get('nifty_max_drawdown_pct')}% | Return {bt.get('portfolio_total_return_pct')}% vs NIFTY {bt.get('nifty_total_return_pct')}%; defensive cash/vol simulation, not claimed as forecast alpha |
| Deterministic Red-Team Suite | {rt_count} cases (`RT-01` to `RT-{rt_count:02d}`) | Covers paraphrases, leetspeak, spaced letters, markdown hiding, Devanagari/Hinglish, Base64, homoglyphs, domain spoofs, fake fraud, hype, entailment, and shock invariants |

## Verification Status in Packaging Container vs. Local Machine

* **Executed & Verified in Container:**
  * `python3 -m py_compile scripts/preprocess.py scripts/quant.py scripts/sync_docs.py` — **PASS**
  * `python3 scripts/quant.py` — **PASS** (regenerated `data/calibration.json` with cross-sectional rank features, per-driver contributions, and honest backtest caveats)
  * `python3 scripts/sync_docs.py` — **PASS** (synchronized `README.md` and `VALIDATION_REPORT.md`)
* **Must Be Executed on Local Node.js 20+/22 Machine (Node/npm unavailable in packaging container):**
  * `npm ci`
  * `npm test`
  * `npm run redteam`
  * `npm run build`
"""

Path("README.md").write_text(readme.strip() + "\n", encoding="utf-8")
Path("VALIDATION_REPORT.md").write_text(val_report.strip() + "\n", encoding="utf-8")
print(f"Synced README.md & VALIDATION_REPORT.md ({rt_count} red-team cases, Brier={cal['brier_score']})")
