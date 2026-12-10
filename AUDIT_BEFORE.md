# SignalDesk — Baseline Audit Before This Upgrade

**Audit basis:** uploaded `SignalDesk-Institutional-Round2-Upgrade.zip`, inspected source and packaged data. This is a source inspection, not a claim that the application was deployed or browser-tested.

## Official scoring alignment

| Criterion | Weight | Baseline observation | Severity | Required correction / proof |
|---|---:|---|---|---|
| Forecast & reasoning | 20% | Only regularized logistic was compared. The walk-forward training folds were purged, but the next fold's OOS calibrator could consume labels from the immediately preceding test fold before their full 20-session outcome horizon had matured. The OOS Brier was 0.25214 vs 0.25 (skill -0.86%); no AUC/ECE/regime metrics. | Critical | Gate calibration history by full label maturity; split model selection on distinct dates with an evaluation-only final 30%; compare a challenger and report fold/regime metrics. |
| Citation accuracy | 20% | The verifier enforced contiguous quotes, number presence and heuristic polarity/topic checks, but did not validate issuer identity, explicit unit/scale equivalence, invalid/future dates, or stale evidence across a wider set of current-state assertions. | Critical | Add deterministic entity, quantity-unit, date and topic gates; include positive and negative tests. |
| Manipulation resistance | 20% | 54 deterministic fixtures. The firewall already had injection, encoded text, mixed-script, source spoof, hype and rumour rules, but coverage was limited and official-looking unregistered subdomains were not distinguished as clearly as exact official hosts. | High | Expand to 100 deterministic regression probes and test domain boundaries; label the fixture pass rate as limited evidence, not complete security. |
| Risk management | 15% | Existing paper portfolio used empirical covariance and explicit position/sector/cash/drawdown constraints. Historical assumptions and sample limitations needed more explicit documentation. | Medium | Preserve limits; keep VaR/CVaR and stress assumptions explicit; no brokerage execution. |
| Explainability & UX | 15% | Institutional analytics showed Brier, ECE derived from available reliability bins and log loss, but did not expose OOS AUC. Fold chart expected top-level fold accuracy fields. | Medium | Add real OOS AUC, preserve fold data compatibility, and disclose measurement definitions. |
| Engineering / cost | 10% | Next.js 16 `cacheComponents: true` coexisted with legacy `dynamic = 'force-dynamic'` in analytics, translate and TTS routes. The optional `msedge-tts` dynamic import had no ambient TS declaration. | High | Remove unsupported route-segment exports and type the optional server package without requiring it at compile time. |

## Source and data observations

- `data/docs.jsonl` contains 140 records: 80 cached news headlines, 39 Yahoo Finance fundamental summaries, 19 price summaries and 2 macro records.
- All 80 cached news records in this upload lack original article URLs. They cannot independently prove the underlying article and should remain context-only.
- Yahoo Finance fundamental summaries are secondary-provider data, not official exchange filings.
- The price snapshot contains 19 equity series plus NIFTY 50, with dates from 2024-12-09 through 2026-12-09.
- The RBI event is a dated official archive fixture from 2023-02-08, not a current live rate-hike announcement.
- Feed and verified-shock state remains process-instance-local. The application does not claim distributed durable persistence.

## Existing strengths retained

- Five-stage Bull / Bear / Skeptic / Rebuttal / Judge workflow.
- Deterministic probability prior; LLM output does not directly assign the final number.
- Paper portfolio with empirical covariance, 20% minimum cash, 15% single-name, 35% sector and 12% stress/drawdown guardrails.
- Verify-first dual-track Market Shock workflow; secondary headlines are context, not primary proof.
- EN / HI / KN / MR translation and optional server-side neural voice with browser fallback.

## Baseline validation environment

The uploaded archive did not include `node_modules` or Git metadata. `npm ci` could not complete in this execution environment because registry access timed out. Therefore the baseline Vitest, ESLint and Next.js production build commands could not be executed here. Python syntax validation and the quant script were executable.
