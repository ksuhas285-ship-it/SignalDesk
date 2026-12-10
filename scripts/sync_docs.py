"""Generate synchronized README.md and VALIDATION_REPORT.md metrics from data/calibration.json
and lib/redteam.ts so documentation numbers can never drift from code outputs.
"""
import json, re
from pathlib import Path

cal = json.loads(Path("data/calibration.json").read_text(encoding="utf-8"))
redteam_src = Path("lib/redteam.ts").read_text(encoding="utf-8")
rt_ids = re.findall(r"id:\s*'(RT-\d+)'", redteam_src)
# Additional fixtures are generated from typed payload arrays rather than literal `id:`
# properties. Include those arrays in the source-derived count.
def generated_fixture_count(name: str) -> int:
    match = re.search(rf"const {name} = \[([\s\S]*?)\n  \];", redteam_src)
    return len(re.findall(r"^\s*['`]", match.group(1), re.M)) if match else 0
rt_count = len(rt_ids) + sum(generated_fixture_count(name) for name in (
    "extraInjectionPayloads", "spoofUrls", "hypePayloads", "rumourPayloads"
))
folds = len(cal.get("walk_forward_folds", []))
bt = cal.get("backtest", {})

readme = f"""# SignalDesk — Verify-First Multi-Agent Indian Equity Research Desk

SignalDesk is an autonomous multi-agent research desk built for the **Promptwaves — "Signal in the Noise"** hackathon (9–10 Dec 2026). It researches NSE NIFTY 50 companies, runs a 5-stage multi-agent debate (Bull, Bear, Skeptic, Rebuttal Round, Judge), checks structured agent claims against exact quoted passages, numbers and deterministic entailment heuristics, defends against prompt injection and unverified rumours via a dual-track Market Shock engine, builds a covariance-managed paper portfolio, and explains everything simply in English, Devanagari Hindi (`हिन्दी`), Kannada (`ಕನ್ನಡ`), and Marathi (`मराठी`) with Web Speech audio.

> **Educational & Paper-Trading Disclosure:** SignalDesk is for research and education only. It is **not** SEBI-registered investment advice. All portfolios are simulated paper trades with no brokerage execution and no promised returns.

## Key Capabilities & Hackathon Rubric Map

| Rubric Criterion | Weight | Implementation |
|---|---|---|
| **Forecast & Reasoning** | 20% | Purged expanding walk-forward cross-sectional rank model (`scripts/quant.py`) + 5-stage LLM debate with Rebuttal Round (`lib/agents.ts`) + per-driver decomposition. LLM never outputs the final numeric probability. |
| **Citation Accuracy** | 20% | Structured claims require exact contiguous quoted text, company identity consistency, exact numbers plus explicit currency/percent/bps/scale markers, parseable source dates, current-state freshness and conservative topical/polarity checks. This is a deterministic grounding gate, not a general NLP entailment proof; free-form LLM prose remains a documented limitation. |
| **Manipulation Resistance** *(Tie-breaker)* | 20% | Layered firewall (`lib/guard.ts`) scans prompt overrides, hidden HTML/Markdown, Unicode controls, mixed-script homoglyphs, leetspeak/spaced letters, Base64, regulatory lookalikes, sensational hype and unverified allegations. **{rt_count} deterministic red-team cases** (`lib/redteam.ts`); fixture pass rate is not a proof of complete security. |
| **Live Market Shock Engine** | Core | Dual-track Verify-First engine (`lib/shock.ts`, `app/api/feed/route.ts`): Committed probability (±6 pp bound) moves ONLY after exact offline archive-fixture matching or live official-primary-source content matching; secondary RSS headlines are context-only; unverified events stay What-If Conditional (±10 pp bound); injections have 0.0 pp impact. |
| **Risk Management** | 15% | Never-empty rank-tilt portfolio (min 5 positions) honoring 15% stock, 35% sector, 20% cash, and 12% stress caps (`lib/portfolio.ts`). Uses true **empirical return covariance** from `data/prices.json`, 95% 20d VaR/CVaR, historical 2020/2022 stress windows, and live shock stress testing. |
| **Explainability & UX** | 15% | First-Time Investor view, advanced quant panels, evidence drawer, Market Shock console, EN/HI/KN/MR translation with citation/ticker/number shielding, optional server-side Microsoft Edge Indian neural voices through `msedge-tts`, browser speech fallback, keyboard controls and Judge Mode. |
| **Engineering** | 10% | Strict TypeScript Next.js 16 App Router, Vitest test suite, GitHub Actions CI (`.github/workflows/ci.yml`), per-request token & INR cost telemetry, offline snapshot resilience and Dockerfile for Node-based deployment. Cloud Run deployment has not been executed. |

## Measured Calibration & Audit Metrics (Auto-Synced)

* **Calibration Method:** {cal['method']}
* **Sample:** {cal['train_samples']} matured train rows / {cal['test_samples']} purged OOS observations across **{folds} folds** ({cal['split_date']} to {cal.get('last_test_date', '')}, {cal.get('purge_gap_sessions', 20)}-session purge gap)
* **OOS Brier Score:** **{cal['brier_score']}** vs always-0.5 baseline **{cal['brier_naive']}** (Brier Skill: **{cal['brier_skill_pct']}%**, Log Loss: **{cal.get('log_loss')}**, OOS Directional Accuracy: **{cal.get('oos_accuracy_pct')}%**, ROC-AUC: **{cal.get('roc_auc')}**, 10-bin ECE: **{cal.get('ece_10_bin')}**)
* **Model comparison:** selected **{cal.get('model_comparison', {}).get('selected_model', 'not recorded')}** using identical purged walk-forward dates. Logistic all-OOS Brier: **{cal.get('model_comparison', {}).get('all_oos', {}).get('logistic', {}).get('brier')}**; Random Forest challenger Brier: **{cal.get('model_comparison', {}).get('all_oos', {}).get('random_forest', {}).get('brier')}**. Compare Log Loss, AUC and ECE in `reports/forecast_evaluation.json`.
* **Honest Calibration Disclosure:** {cal['warning']}
* **Risk-Budget Paper Simulation ({bt.get('start_date')} → {bt.get('end_date')}):** Paper Portfolio Total Return **{bt.get('portfolio_total_return_pct')}%** vs NIFTY 50 **{bt.get('nifty_total_return_pct')}%** | Max Drawdown **{bt.get('portfolio_max_drawdown_pct')}%** vs **{bt.get('nifty_max_drawdown_pct')}%** | Sharpe **{bt.get('portfolio_sharpe')}** vs **{bt.get('nifty_sharpe')}**. *{bt.get('note')}*
* **Adversarial Red-Team Harness:** **{rt_count} deterministic fixtures** in `lib/redteam.ts` (synchronized automatically with `/api/redteam` and the Calibration & Red-Team Audit UI grid).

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
"""

val_report = f"""# SignalDesk Validation Report (Auto-Synced)

Generated from `data/calibration.json` ({cal['generated_at']}) and `lib/redteam.ts` ({rt_count} fixtures).

## Synchronized Quantitative & Security Metrics

| Metric | Value | Notes |
|---|---|---|
| Purged Walk-Forward Folds | {folds} folds ({cal['split_date']} → {cal.get('last_test_date', '')}) | 20-session label purge gap; training labels are matured before each test fold |
| OOS Sample Size | {cal['test_samples']} observations | Trained on {cal['train_samples']} matured rows |
| OOS Brier Score | {cal['brier_score']} (Baseline: {cal['brier_naive']}) | Brier Skill: {cal['brier_skill_pct']}% · Log Loss: {cal.get('log_loss')} |
| OOS Directional Accuracy | {cal.get('oos_accuracy_pct')}% | Cross-sectional rank L2 logistic + OOS calibration |
| ROC-AUC | {cal.get('roc_auc')} | OOS discrimination; 0.50 is chance |
| 10-bin ECE | {cal.get('ece_10_bin')} | Equal-width expected calibration error |
| Random Forest challenger Brier | {cal.get('model_comparison', {}).get('all_oos', {}).get('random_forest', {}).get('brier')} | Same purged walk-forward folds; not selected on this sample |
| Risk-Budget Paper Simulation | MaxDD {bt.get('portfolio_max_drawdown_pct')}% vs NIFTY {bt.get('nifty_max_drawdown_pct')}% | Return {bt.get('portfolio_total_return_pct')}% vs NIFTY {bt.get('nifty_total_return_pct')}%; defensive cash/vol simulation, not claimed as forecast alpha |
| Deterministic Red-Team Suite | {rt_count} cases (`RT-01` to `RT-{rt_count:02d}`) | Fixture results are generated by `lib/redteam.ts`; a pass rate is not a complete security guarantee |

## Verification Status in Packaging Container vs. Local Machine

* **Documentation generation:** this script synchronizes calibration and red-team counts only. It does not execute or certify the TypeScript tests, production build, browser workflows or cloud deployment.
* **Node.js validation:** see `docs/FINAL_TEST_REPORT.md` for the exact commands attempted in the current packaging environment and any dependency/network blockers.
"""

Path("README.md").write_text(readme.strip() + "\n", encoding="utf-8")
Path("VALIDATION_REPORT.md").write_text(val_report.strip() + "\n", encoding="utf-8")
print(f"Synced README.md & VALIDATION_REPORT.md ({rt_count} red-team cases, Brier={cal['brier_score']})")
