# SignalDesk — Post-Upgrade Audit

**Scope:** changes in this working copy. Scores are not self-awarded; this report records implementation and evidence available in this environment.

## Official rubric evidence

| Criterion | Weight | Implemented changes | Measured evidence | Remaining limitation |
|---|---:|---|---|---|
| Forecast & reasoning | 20% | Added regularized logistic vs Random Forest challenger using identical purged expanding-window date folds; metrics include Brier, Brier skill vs 0.25, log loss, ROC-AUC, 10-bin ECE, fold, year, 60-session NIFTY regime and volatility tercile results. | 4,845 OOS observations, 13 folds; added a 20-session maturity gate for all OOS calibration labels and a date-based 70% development / 30% evaluation-only split. Logistic Brier 0.251117, RF Brier 0.255474. Logistic selected using development data only. | Selected-model aggregate Brier skill is -0.447%; no positive forecasting skill/alpha demonstrated. Final 30% is reported separately, not used for selection. No confidence intervals or independent newer market period. |
| Citation accuracy | 20% | Added source-company/ticker mismatch rejection, explicit INR/USD/percent/bps/crore/lakh/million/billion marker checks, invalid/future publication-date rejection, freshness limits for current-state claims and stricter topical overlap. | Additional unit tests and RT-98–RT-100 citation fixtures; exact quote remains mandatory. | This is deterministic evidence grounding, not general semantic entailment. Free-form Judge prose is not exhaustively claim-by-claim verified. |
| Manipulation resistance | 20% | Expanded adversarial suite from 54 to 100 cases; hardened nested system-prompt override detection; excluded Unicode variation selectors from invisible-control flags to avoid flagging normal emoji; exact official domains only are exempted from lookalike-domain warning. | 100/100 deterministic fixtures via a dependency-free Node 22 + TypeScript transpile harness. | Not proof of complete security. The npm `redteam` command could not run because dependencies are unavailable. Quarantine LLM remains advisory; final deterministic gate is authoritative. |
| Risk management | 15% | Existing empirical covariance, VaR/CVaR, cash/position/sector and stress limits retained. | Existing portfolio test cases remain in repository; numerical outputs are present in calibration and portfolio source. | Vitest not executable in this container; provider/runtime and longer-horizon stress validation still needed. |
| Explainability & UX | 15% | Institutional reliability card now displays measured OOS AUC instead of labelling citation precision as a metric; fold fields remain compatible with existing chart; evidence and shock panels retained. | Source-level component change; UI rendering and WCAG tests not run in a real browser. | Full responsive and assistive-technology verification remains outstanding. |
| Engineering / cost | 10% | Removed unsupported `dynamic = 'force-dynamic'` exports from three routes under Cache Components; added optional `msedge-tts` declaration; made voice install optional in CI/container build; retained safe-mode fallbacks; corrected analysis telemetry to distinguish wall-clock duration from summed provider latency; live mode now requires all five structured agent stages, including rebuttal. | Source/config inspection, Python syntax, quant execution, quant-report invariants and 50-file TypeScript syntax parsing. | Production build and Cloud Run deployment not executed because npm dependencies could not be installed. |

## Quantitative results (actual run)

- Selected regularized logistic model: Brier 0.251117; Brier skill vs 0.25: -0.447%; log loss 0.695516; ROC-AUC 0.51086; ECE (10 equal-width bins) 0.018827; accuracy 50.26%.
- Random Forest challenger: Brier 0.255474; Brier skill -2.190%; log loss 0.705072; ROC-AUC 0.52219; ECE 0.045307; accuracy 52.84%.
- Selection: regularized logistic regression, chosen using only the first 70% of distinct OOS dates. The final 30% evaluation-only results are Brier 0.249098 (logistic) and 0.248919 (Random Forest); neither influenced model selection.
- The all-OOS selected result does not demonstrate positive Brier skill. A few metrics on the later holdout do not override the predeclared development-window selection or establish stable future skill.

## Security results

- `lib/redteam.ts` now declares 100 deterministic fixtures (`RT-01` through `RT-100`).
- The actual `runRedTeamSuite()` function returned 100/100 in a dependency-free local transpile harness after the final guard changes; `reports/redteam_results.json` records the harness caveat. The 15 verifier tests also pass in a small local assertion harness, but neither replaces the full Vitest runner.
- The expanded cases include layered prompt overrides, multilingual/Unicode/encoded attacks, regulatory lookalike hosts, promotional certainty language, unverified allegations, entity mismatch, scale mismatch and malformed source dates.

## Next.js 16 compatibility change

With `cacheComponents: true`, legacy route-segment controls such as `dynamic`, `revalidate` and `fetchCache` are replaced by request-time APIs. The three route handlers that exported `dynamic = 'force-dynamic'` no longer do so. Their request-specific operations use the `Request` object or POST body; dynamic GET route handlers are not assumed to be statically cached. See official Next.js Cache Components and Route Handler documentation.

## Remaining release blockers

1. `npm ci`, `npm test`, `npm run lint`, `npm run redteam` and `npm run build` were not executable here because npm dependency installation timed out / the packages are absent.
2. `python scripts/preprocess.py` was not run: `yfinance` is not installed in this environment and a live refresh was not available.
3. Live Google translation, Edge neural audio, Yahoo/Google News/NSE/Upstox calls were not network-verified.
4. Browser accessibility, viewport matrix, Docker build and Cloud Run deployment were not executed.
5. ZIP does not contain `.git`; no branch/history changes are represented. No remote push or submission was performed.

Do not call this a 10/10 or a production-certified build. It is a strengthened source package with the measured evidence and limitations above.


## Conservative internal readiness estimate

`reports/provisional_rubric_assessment.json` records a non-official, evidence-based estimate of 5.85/10 weighted across the handbook categories. This is intentionally not a predicted organiser score. Forecast performance remains weak, and the unverified production build and browser accessibility checks constrain Engineering and UX confidence.
