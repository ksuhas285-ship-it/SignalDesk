# SignalDesk — Engineering Upgrade Test Report

**Verification date:** 10 December 2026 (Asia/Kolkata)  
**Working source:** `SignalDesk-Institutional-Round2-Upgrade.zip` extracted into a clean working directory. The supplied archive did not contain `.git` metadata or `node_modules`.

## Executed checks

| Check | Result | Scope / limitation |
|---|---|---|
| Python syntax | PASS | `python -m py_compile scripts/*.py` completed. |
| Quantitative recalculation | PASS | `python scripts/quant.py` completed using the packaged historical price snapshot. 4,845 OOS observations across 13 folds. |
| Quant report invariants | PASS | `python scripts/test_quant.py` checks the 20-session train purge, full calibration-label maturity before each test fold, finite model metrics, identical challenger sample counts, reliability-bin counts and regime outputs. |
| Red-team fixture harness | PASS | Actual `runRedTeamSuite()` returned **100/100** using Node 22 + globally installed TypeScript transpilation. The harness stubs external Zod/LLM/market/portfolio dependencies that are not needed by the deterministic rules; guard, verifier, shock classification/transmission and 100 test fixture logic are project code. This is not the repository `npm run redteam` command. |
| Verifier regression harness | PASS | **15/15** assertions from `tests/verify.test.ts` executed through a small local Vitest-compatible assertion adapter. It tests the project verifier directly, but is not the full Vitest runner. |
| TypeScript/TSX syntax parse | PASS | All 49 `.ts` / `.tsx` source files were passed through the globally installed TypeScript parser with `createSourceFile`; zero syntax diagnostics. This is syntax-only, not a full type-check. |
| Research corpus | PASS | 140 non-empty JSONL records parse successfully. |
| Package and lock manifests | PASS | `package.json`, `package-lock.json` and `tsconfig.json` parse; root dependency declarations match lockfile root declarations. |
| Documentation generator | PASS | `python3 -m py_compile scripts/sync_docs.py` and `python3 scripts/sync_docs.py` completed. |
| Route-segment compatibility scan | PASS | No `export const dynamic = 'force-dynamic'` remains under `app/`; the affected API handlers use request-specific `Request` access. Source inspection only. |
| Agent live-mode and telemetry correctness | PASS | Live mode now requires all five structured stages, including Rebuttal; `latency_ms` is end-to-end analysis wall time and `provider_latency_ms` is summed provider-call time. TypeScript syntax parse passed; full type-check remains blocked. |
| Release archive integrity | PASS | Final ZIP created at 549 KB; `unzip -t` reports no errors. Archive excludes `.git`, `node_modules`, `.next`, Python caches/bytecode, logs and private `.env*` files; `.env.example` is retained. Source tree estimate is 2.53 MB, below the 10 MB limit. |

## Current quantitative result

The updated walk-forward code corrects a calibration-label maturity issue. A prior OOS label can enter a later calibrator only when its entire 20-session forward outcome is observable before the next test fold starts. The last 30% of distinct OOS dates is evaluation-only; it is not used to select the model.

| Model / metric | Regularized logistic | Random Forest challenger |
|---|---:|---:|
| OOS observations | 4,845 | 4,845 |
| Brier | 0.251117 | 0.255474 |
| Brier skill vs 0.25 | -0.447% | -2.190% |
| Log loss | 0.695516 | 0.705067 |
| ROC-AUC | 0.51086 | 0.52219 |
| 10-bin ECE | 0.018827 | 0.045307 |
| Accuracy | 50.26% | 52.84% |

The selected model is regularized logistic regression. Its aggregate Brier skill remains negative; positive forecasting skill / alpha has **not** been demonstrated.

The 70% development segment selected logistic. The 30% temporal evaluation-only segment has Brier 0.249098 (logistic) and 0.248919 (Random Forest). Those holdout figures are reported for transparency and do not influence model selection.

## Environment-blocked checks

The command below was attempted:

```bash
npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=12000
```

It failed because the environment could not resolve `registry.npmjs.org` (`EAI_AGAIN`). npm also emitted `ERESOLVE overriding peer dependency` warnings: the lock resolves ESLint 10.16.0 while the transitive `eslint-plugin-import@2.32.0` peer range in the resolver output ends at ESLint 9. Therefore, a zero-warning clean dependency installation is **not verified**.

Because `node_modules` is absent, these commands were not executable and are not marked passed:

- `npm run lint`
- `npm test`
- `npm run redteam` (the underlying function was run through the harness described above)
- `npm run build`
- `npm run install:voice` and actual `msedge-tts` provider calls
- `python scripts/preprocess.py` (the `yfinance` dependency is not installed and live data refresh was not run)
- Docker build / container startup
- Browser-based WCAG audit, screen-reader validation and responsive viewport test matrix
- Google Cloud Run deployment and public reachability checks
- Live Yahoo / NSE / BSE / RBI / SEBI / Google Translate / Microsoft Edge voice integration calls

A TypeScript syntax-only transpile is not a substitute for `tsc --noEmit` or Next.js production build. Full project type-check and build remain unverified until dependencies can be installed.

## Provisional internal rubric assessment

`reports/provisional_rubric_assessment.json` records a conservative weighted readiness estimate of **5.85/10**, with low-medium confidence. This is not an organiser score: forecast skill remains negative, and full browser/build/deployment evidence is missing. The component scores and their evidence are documented in that JSON.

## Remaining limitations

1. Feed items, active shocks, caches and metrics remain process-local. They are not durable across restarts or shared between Cloud Run instances.
2. The offline RBI fixture is an authentic **8 February 2023 historical archive fixture**, not a current market event. The demo must label it historical.
3. Live primary-source matching handles bounded HTML/plain-text responses; PDF filings are not parsed in the shock verification path.
4. Secondary Google News RSS headline overlap remains context-only and cannot promote an event or move committed forecast probabilities.
5. The verifier enforces exact quotes, issuer identifiers, date/freshness, number/unit equivalence and heuristic topical/polarity checks. It is not a general semantic-entailment proof.
6. Explanatory LLM prose is not yet exhaustively decomposed and verified claim-by-claim.
7. The deterministic 100-case pass rate is not proof of complete security, zero numeric leakage or resistance to all unknown attacks.
8. Browser-level accessibility and visual correctness have not been verified in this environment.
9. No `.git` directory was present in the supplied source ZIP; no branch, Git history or remote repository was changed. No code was pushed or submitted.

## Release gate

Before final submission, on a machine with working npm registry access, execute:

```bash
npm ci
npm run lint
npm test
npm run redteam
npm run build
npm run install:voice
```

Then build and run the Docker image, complete keyboard/screen-reader/viewport checks, and perform a live-provider / Cloud Run deployment test. Do not describe the build as production-certified until those checks pass.
