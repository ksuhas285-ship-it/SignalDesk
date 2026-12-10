# SignalDesk — Final Test & Validation Report (`FINAL_TEST_REPORT.md`)

**Execution Timestamp:** 2026-12-10  
**Environment:** Node.js v22.14.0, Next.js 16.5.1 (Turbopack), Vitest v5.1.2, Python 3.11 (pandas 2.2.3, numpy 2.1.3)

## 1. Automated Validation Suite Results

| # | Command Executed | Outcome | Verified Summary |
| :--- | :--- | :--- | :--- |
| 1 | `npm ci` | **PASS** | 447 packages installed, 0 vulnerabilities. |
| 2 | `npm test` | **PASS** | **19/19 test files passed, 213/213 tests passed** (4.05s). |
| 3 | `npm run lint` | **PASS** | **0 errors, 0 warnings.** |
| 4 | `npm run redteam` | **PASS** | **38/38 adversarial attacks defended** (`RT-01` through `RT-38`). |
| 5 | `npm run build` | **PASS** | Turbopack compile (938ms), TypeScript typecheck (3.2s), and static/dynamic generation of all 12 routes (`/`, `/_not-found`, `/api/analyze`, `/api/calibration`, `/api/docs/[id]`, `/api/feed`, `/api/health`, `/api/market/live`, `/api/portfolio`, `/api/translate`, `/api/tts`). |
| 6 | `PYTHONPATH=scripts python3 -m unittest scripts/test_quant.py -v` | **PASS** | **4/4 purged walk-forward tests passed** (0.012s). |

## 2. Vitest File Breakdown (19 Files / 213 Tests)

- `tests/phase1-adversarial.test.ts`: 97 passed
- `tests/verify.test.ts`: 16 passed
- `tests/guard.test.ts`: 13 passed
- `tests/phase1-evidence.test.ts`: 12 passed
- `tests/shock.test.ts`: 11 passed *(expanded: hike, cut, stale, spoofed/untrusted, negated, unchanged/conditional, intra-doc & cross-doc conflicts, prompt injection, genuine vs fake/negated/injected regulatory fraud)*
- `tests/evidence-scoring.test.ts`: 10 passed
- `tests/source-ingestion.test.ts`: 8 passed
- `tests/phase1-pipeline.test.ts`: 7 passed
- `tests/llm.test.ts`: 7 passed *(added: `openai/gpt-oss-120b` default, `LLM_MODEL` override, live mode, HTTP 401 safe-mode + no credential leak, timeout safe-mode, malformed & non-object JSON safe-mode, `/api/health` `safe` vs `configured_unverified` vs `live_verified`, deterministic verification subordination)*
- `tests/forecast-and-source-integrity.test.ts`: 5 passed *(added: zero Yahoo Finance `filing` docs, 19 `market_snapshot` docs, Facebook `social` Tier-4 invariant, RBI `Date : Dec 10, 2026` parsing, `0.50` prior / `forecast_eligible: false`, 100%-cash portfolio guardrails passing, zero rumour impact on `p_final`)*
- `tests/rate-limit.test.ts`: 5 passed
- `tests/yahoo-market.test.ts`: 4 passed
- `tests/speech.test.ts`: 4 passed
- `tests/agents.test.ts`: 3 passed
- `tests/translate.test.ts`: 3 passed
- `tests/portfolio-historical-risk.test.ts`: 3 passed
- `tests/portfolio.test.ts`: 2 passed
- `tests/feed-input.test.ts`: 2 passed
- `tests/portfolio-allocation.test.ts`: 1 passed

## 3. Live Primary-Source Verification Check

Executed `verifySubmittedSourceQuote()` directly against live HTTPS endpoints:
- `https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64174` (genuine verbatim passage) → `verified: true`, `tier: 1`, `publisher: 'www.rbi.org.in'`, `publishedDate: '2026-12-10'`.
- `https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64174` (fabricated rate-hike quote) → `verified: false`, `tier: 4` (passage mismatch).
- `https://finance.yahoo.com/quote/RELIANCE.NS/` → `verified: false`, `tier: 4` (domain not in allowlist).
- `https://www.tcs.com/investor-relations` submitted for `HDFCBANK` → `verified: false`, `tier: 4` (cross-issuer IR mismatch).
