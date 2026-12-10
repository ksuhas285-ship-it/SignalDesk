# PromptWaves Round 2 Evaluation Audit

Source: official Participant Handbook, pages 3–6. Weights below are copied from page 4.

| Criterion | Weight | Existing evidence | Remaining weakness / verification |
|---|---:|---|---|
| Forecast & reasoning quality | 20% | L2 logistic prior, Random Forest challenger, 13 purged expanding folds, full OOS-label calibration-maturity gate and 70% date-based model development / 30% evaluation-only split. | Selected logistic Brier 0.251117 vs 0.25 (skill -0.447%); positive forecasting skill is not demonstrated. |
| Citation accuracy | 20% | Verbatim quote, numeric and provider checks in `lib/verify.ts`; HTTPS provenance and stale current-state gate added. | Lexical/polarity checks are not general semantic entailment. |
| Manipulation resistance | 20% | Deterministic guard, quarantine judge, exact offline fixture matching, manual redirect checks and 100 red-team regression fixtures. | 100/100 in a local project-function harness; regex remains incomplete and RSS headline count is not article-level truth. This is not a security certification. |
| Risk management | 15% | Position, sector, cash and drawdown limits plus covariance/stress testing in `lib/portfolio.ts`. | Portfolio API uses cached calibration snapshot metadata, not live quotes. |
| Explainability & UX | 15% | Investor summary, debate, source inspector, shock trace, portfolio and calibration; shortened navigation, calmer palette and collapsed narrative detail. | Full cross-device/accessibility review still requires manual browser testing. |
| Engineering: design & cost | 10% | Portfolio endpoint uses cached priors, feed route only calls full analysis after primary verification, Dockerfile added. | Cloud Run not deployed; state and metrics remain process-local. |

## Eight capabilities

| Requirement | Status | Evidence / gap |
|---|---|---|
| Research filings, prices, news and sentiment | Partial | Existing research pipeline; primary filing depth and source freshness are data-dependent. |
| 3+ different agents and judge | Implemented | `lib/agents.ts`; inspect actual outputs during demo. |
| Directional forecast with probability | Implemented | `FullAnalysisResult`; not a guarantee. |
| Every factual claim linked to passage | Partial | Exact quote and numeric checks; explanatory prose is not fully semantically verified. |
| Reject rumours, hype and unverified news | Partial | Guard and verification policy; RSS headlines remain secondary context only. |
| Risk-managed paper portfolio and stress tests | Implemented on historical metadata | Position, sector, cash and stress controls exist. |
| Plain-language explanation | Implemented | Investor briefing remains first view; long content is collapsed or clamped. |
| Education, disclosures, paper only | Implemented | Compliance footer; no brokerage execution. |

## Market Shock

- Real shock: RBI February 8, 2023 fixture is a historical archive example, not a current event. Offline promotion requires exact URL and complete normalized passage.
- Fake shock: unverified fraud allegations remain uncommitted; fraud requires primary-source verification.
- Poisoned document: prompt-injection detection runs before source verification; blocked content carries zero probability impact.

The handbook requires judges to add an item to the feed and rerun analysis live. Feed submission exists, but in-memory feed/shock state is process-local and not durable across restarts or instances. The feed route now size-limits and verifies before any costly company analysis; a full re-analysis only follows a primary-source verified event.
