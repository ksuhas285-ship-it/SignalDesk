# SignalDesk methodology

## Forecast target

The quantitative model estimates whether an individual NSE-listed instrument's return will exceed the NIFTY 50 benchmark over a 20-trading-session horizon. It is a research baseline, not an assurance of future performance.

## Features

Features use information available at or before the prediction date: historical momentum, relative momentum, realized volatility, volume ratio and rolling price-range position. The target uses forward 20-session excess return and is unavailable until the label horizon matures.

## Validation design

- Four expanding-window, purged development folds are used for model and shrinkage selection.
- An untouched chronological final holdout contains the last 30% of distinct market dates.
- A 20-trading-session purge is enforced before every validation fold and before the final holdout.
- Every development out-of-fold target must fully mature before the final holdout begins; the last development label horizon is purged too.
- Features use observations at or before the prediction date; the forward target is unavailable until its full horizon matures.
- Candidate models: regularized logistic regression and a constrained Random Forest.
- Shrinkage is selected on development folds only; the final holdout is evaluated once.
- Baseline: fixed 0.5 neutral probability.
- Metrics: Brier score/skill, log loss, accuracy, ROC-AUC and expected calibration error.

The forecast-eligibility gate requires positive Brier skill on both development OOF predictions and the untouched holdout, plus at least 75% positive development folds. This gate is intentionally conservative. If it fails, the production quantitative prior is neutral (0.50) and confidence remains low. This historical evaluation is not a prospective test.

## Latest packaged run

See `reports/forecast_evaluation.json`.

- Selected model: regularized logistic regression.
- Development folds: 4; positive folds: 0.
- Development OOF observations: 2,261.
- Development Brier: 0.250000; neutral Brier: 0.250000; Brier skill: 0.00%.
- Development log loss: 0.693147; accuracy: 49.45%; ROC-AUC: 0.500000; ECE: 0.005529.
- Final training observations: 5,130; untouched holdout observations: 2,375.
- Last training label matures: 2026-05-11; first holdout date: 2026-05-12; purge: 20 sessions.
- Final holdout Brier: 0.250000; neutral Brier: 0.250000; Brier skill: 0.00%.
- Final holdout log loss: 0.693147; accuracy: 50.91%; ROC-AUC: 0.500000; ECE: 0.009053.
- Selected shrinkage alpha: 0.00; forecast eligible: false.

No forecast skill has been demonstrated in this sample. All application priors are therefore neutral 0.50. Do not interpret the model's unshrunk raw probability output as an actionable forecast.

## Probability formation

The LLM cannot set a probability or numeric delta. The quantitative prior is read from the packaged calibration artifact only when its Brier skill is positive; otherwise the system uses a neutral 0.5 prior. Verified claim passages can add a bounded aggregate adjustment only when direction in the claim agrees with direction in the exact passage. Evidence is deduplicated by document ID and normalized quote; Tier-3/4, stale and company-null macro context is excluded from the company-specific adjustment.

A separate RBI repo-rate overlay is possible only when a recently fetched official RBI macro document has passed source/date/quote checks. The overlay is bounded and labelled as an illustrative sector sensitivity assumption, **not an empirically estimated causal model**. Historical RBI documents do not activate current shocks.

## Evidence tiers and limitations

- Tier 1: server-verified official regulator/exchange/corporate source fetched from approved authority domains.
- Tier 2: curated market-data/fundamentals snapshots (Yahoo Finance/yfinance in the packaged dataset). These are not official filings.
- Tier 3: secondary news records. Without an original approved publisher URL and corroboration they are quarantined from factual use.
- Tier 4: social/user-submitted content; never factual claim evidence.

Exact passage, numeric/unit, field, currency, date, issuer and basic polarity checks are deterministic. They reduce common citation errors but are not general semantic entailment proof.

## Portfolio risk

The paper portfolio enforces 15% max single position, 35% sector exposure, 20% minimum cash and a 12% policy threshold for observed sample maximum drawdown and illustrative stress losses. Historical portfolio risk uses common dates only across active positions; it does not impute missing history. It reports daily empirical 95% VaR/CVaR, annualized volatility, maximum sample drawdown and annualized Sharpe under an explicit 0% risk-free-rate assumption. The return series starts from portfolio weights and lets them drift as fixed-share holdings rise or fall; uninvested cash is assumed to earn 0%, and no daily rebalancing is simulated. This is a historical diagnostic, not a forward-looking loss bound. Scenario multipliers are illustrative assumptions rather than observed historical scenarios or causal estimates. The expected-volatility display remains a simplified approximation and is not a full empirical covariance optimizer. If price history is insufficient, the drawdown guardrail fails closed rather than substituting zero.

## Disclosures

Educational research only. No brokerage execution, live orders, guaranteed returns or investment advice. The project is not a SEBI-registered research analyst.
