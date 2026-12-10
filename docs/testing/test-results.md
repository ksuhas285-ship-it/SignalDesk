# SignalDesk Test & Verification Results

**Date:** 2026-12-10  
**Runtime:** Node.js v22.14.0 · Next.js 16.5.1 (Turbopack) · Vitest v5.1.2 · Python 3.11 (pandas 2.2.3, numpy 2.1.3)

## 1. Automated Command Suite (6/6 Passing)

| Command | Status | Observed Result |
| :--- | :---: | :--- |
| `npm ci` | **PASS** | 447 packages installed, 0 vulnerabilities |
| `npm test` | **PASS** | **19/19 test files, 213/213 tests passed** |
| `npm run lint` | **PASS** | **0 errors, 0 warnings** |
| `npm run redteam` | **PASS** | **38/38 adversarial attacks defended** (`RT-01`–`RT-38`) |
| `npm run build` | **PASS** | Clean Turbopack compile, TypeScript check, and all 12 static/dynamic routes built |
| `PYTHONPATH=scripts python3 -m unittest scripts/test_quant.py -v` | **PASS** | **4/4 purged walk-forward tests passed** |

## 2. Live Production Server E2E HTTP Smoke Suite (8/8 Passing)

Executed against `npx next start -H 127.0.0.1 -p 3100`:
- `GET /` → HTTP 200, SSR HTML contains `SIGNALDESK`.
- `GET /api/health` → `ok: true`, `docs: 144`, `companies: 20`, `llm_model: "openai/gpt-oss-120b"`, `mode: "safe"`, `llm_configured: false`, `llm_live_verified: false`.
- `POST /api/analyze` (`HDFCBANK`) → `p_prior: 0.5`, `p_final: 0.5`, 4 debate roles, `mode: "safe"`.
- `GET /api/docs/HDFCBANK-F-001` → `type: "market_snapshot"`, `trust_tier: 2` (not `filing`).
- `POST /api/feed` (prompt injection + fake fraud allegation) → `verdict.accepted: false`, `verdict.label: "injection"`, `probability_delta: 0`.
- `POST /api/feed` (client-supplied `trust_tier: 1` spoofing) → HTTP 400 rejected by strict Zod schema.
- `POST /api/portfolio` (`capital_inr: 1000000`) → `cash_pct: 100`, `positions: []`, `guardrails.all_passed: true`.
- `GET /api/calibration` → `forecast_eligible: false`, `selected_shrinkage_alpha: 0`, `walk_forward_folds: 4`.

## 3. Live External Primary-Source Verification (4/4 Verified)

Executed `verifySubmittedSourceQuote()` against live HTTPS endpoints:
- `https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64174` (exact verbatim passage) → `verified: true`, `tier: 1`, `publishedDate: "2026-12-10"`.
- `https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64174` (fabricated quote) → `verified: false`, `tier: 4`.
- `https://finance.yahoo.com/quote/RELIANCE.NS/` → `verified: false`, `tier: 4` (domain not in allowlist).
- `https://www.tcs.com/investor-relations` submitted for `HDFCBANK` → `verified: false`, `tier: 4` (cross-issuer mismatch).

## 4. Browser Screenshot Capture Note (Honest Limitation)

Headless Chromium inside the isolated build sandbox returned `"Your organization doesn't allow you to view this site"` for both `http://127.0.0.1:3100` and `http://localhost:3100` due to container Chromium URL policy. In accordance with strict non-fabrication rules, **no placeholder or simulated screenshots were created**. Run the app locally with `npm run dev` and follow `docs/screenshots/README.md` to capture genuine local screenshots before final demo presentation.
