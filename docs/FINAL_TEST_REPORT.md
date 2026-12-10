# SignalDesk — Final Engineering Test Report (`docs/FINAL_TEST_REPORT.md`)

**Report Date:** 2026-12-10  
**Scope:** Reconciled final competition-edition source tree (`SignalDesk-Final-Competition-Edition.zip`). Synchronized with root `FINAL_TEST_REPORT.md` and `docs/testing/test-results.md`.

## 1. Automated Validation Suite (6/6 Passing)

| Command Executed | Result | Observed Output |
| :--- | :---: | :--- |
| `npm ci` | **PASS** | 447 packages installed, 0 vulnerabilities |
| `npm test` | **PASS** | **19/19 test files, 213/213 tests passed** (4.05s) |
| `npm run lint` | **PASS** | **0 errors, 0 warnings** |
| `npm run redteam` | **PASS** | **38/38 adversarial attacks defended** (`RT-01`–`RT-38`) |
| `npm run build` | **PASS** | Next.js 16.5.1 Turbopack compile (844ms), TypeScript check (1949ms), 12/12 routes built |
| `PYTHONPATH=scripts python3 -m unittest scripts/test_quant.py -v` | **PASS** | **4/4 purged walk-forward tests passed** (0.011s) |

## 2. Live Production Server HTTP E2E Smoke Suite (8/8 Passing)

Executed against `npx next start -H 127.0.0.1 -p 3100`:
- `GET /` → HTTP 200, SSR HTML verified.
- `GET /api/health` → `ok: true`, `docs: 144`, `companies: 20`, `llm_model: "openai/gpt-oss-120b"`, `mode: "safe"`, `llm_configured: false`, `llm_live_verified: false`.
- `POST /api/analyze` (`HDFCBANK`) → `p_prior: 0.5`, `p_final: 0.5`, 4 debate roles, `mode: "safe"`.
- `GET /api/docs/HDFCBANK-F-001` → `type: "market_snapshot"`, `trust_tier: 2`.
- `POST /api/feed` (prompt injection + fake fraud) → `verdict.accepted: false`, `label: "injection"`, `probability_delta: 0`.
- `POST /api/feed` (client-supplied `trust_tier: 1`) → HTTP 400 rejected.
- `POST /api/portfolio` (`capital_inr: 1000000`) → `cash_pct: 100`, `positions: []`, `guardrails.all_passed: true`.
- `GET /api/calibration` → `forecast_eligible: false`, `selected_shrinkage_alpha: 0`, `walk_forward_folds: 4`.

## 3. Live External Primary-Source Checks (4/4 Verified)

- `https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64174` (exact verbatim passage) → `verified: true`, `tier: 1`, `publishedDate: "2026-12-10"`.
- `https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64174` (fabricated quote) → `verified: false`, `tier: 4`.
- `https://finance.yahoo.com/quote/RELIANCE.NS/` → `verified: false`, `tier: 4`.
- `https://www.tcs.com/investor-relations` submitted for `HDFCBANK` → `verified: false`, `tier: 4`.

## 4. Quantitative Calibration Summary (`reports/forecast_evaluation.json`)

| Metric | Development OOF (4 Purged Folds) | Untouched Final Holdout |
| :--- | :---: | :---: |
| Observations | 2,261 | 2,375 |
| Brier Score / Neutral Baseline | `0.250000` / `0.250000` | `0.250000` / `0.250000` |
| Brier Skill vs 0.50 | `0.00%` | `0.00%` |
| Selected Shrinkage Alpha | `0.0` (`forecast_eligible: false`) | `0.0` (`forecast_eligible: false`) |
| ECE | `0.005529` | `0.009053` |

## 5. Unverified in Automated Build Sandbox (Disclosed Honestly)

- **Live Groq API round-trip with a real `LLM_API_KEY`**: Tested with mocked HTTP 200/401/timeout/malformed JSON responses; real-key live check deferred to final deployment stage.
- **Headless Browser Visual Screenshots**: Sandbox Chromium blocks `localhost`/`127.0.0.1` via container enterprise URL policy; no fabricated placeholder screenshots were committed. See `docs/screenshots/README.md` for local capture steps.
- **Offline `sklearn` Retraining**: `scikit-learn` is not installed in the sandbox Python image; `scripts/test_quant.py` runs and passes (`4/4`) using `pandas` + `numpy`.
