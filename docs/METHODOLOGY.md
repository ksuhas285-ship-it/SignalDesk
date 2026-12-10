# Forecasting and Risk Methodology

## Forecast target

For each NSE equity, the binary target is whether its forward 20-trading-session close-to-close return exceeds the NIFTY 50 return over the same 20 sessions. The probability is a research prior, not a guaranteed return or an investment recommendation.

## Data and features

The committed historical panel contains 19 Indian equity series and NIFTY 50, dated 2024-12-09 to 2026-12-09. Inputs are cached Yahoo Finance OHLCV bars. Features are:

- 60-session stock momentum.
- Cross-sectional rank of 60-session momentum on each date.
- Cross-sectional rank of 60-session NIFTY-relative momentum.
- 20-session downside volatility.

Cross-sectional ranks are computed within the same date. Forward returns are labels only and are not used as features.

## Walk-forward protocol and leakage controls

- Expanding training window.
- 20-session forward label horizon.
- The training data purge excludes any row whose 20-session forward label would overlap the test fold; the final training label endpoint must precede the test start.
- Test folds advance in 20-session increments.
- **OOS calibration maturity gate:** a historical OOS prediction may train a later calibrator only after its complete 20-session forward outcome is known before that later test fold begins. For a fold beginning at date index `t`, a prior OOS row with index `i` is eligible only when `i + 20 < t`.
- The model-selection split is made on distinct dates, not individual cross-sectional rows. The first 70% of OOS dates are the development window. The final 30% is evaluation-only and does not determine model selection.
- All candidates use identical features, folds and observations.

`reports/forecast_evaluation.json` includes each fold's training/test sizes, latest training feature date, final training label endpoint, calibration-history size, latest matured calibration label endpoint, purge invariants and metrics.

## Models compared

**Regularized logistic regression:** standard-scaled features, L2 regularization `C=0.05`, `max_iter=600`, balanced class weights.

**Random Forest challenger:** 100 trees, maximum depth 4, minimum leaf size 25, balanced-sub-sample class weights, fixed random seed 42 and single-job execution. It is trained and tested on the same date folds and feature set as logistic regression.

## Calibration and model selection

Predicted raw probabilities are mapped using candidates chosen only from *previous matured* OOS observations: Platt/logistic calibration, isotonic calibration with shrinkage, and fixed shrinkage toward 0.5. Until sufficient prior matured OOS history exists, the model shrinks raw scores toward 0.5.

Random Forest is selected only if it improves Brier by at least 0.001 versus logistic regression in the first 70% of distinct OOS dates, does not worsen development log loss by more than 0.002, and achieves development Brier below the 0.25 always-0.5 reference. The final 30% is reported as a temporal evaluation only; it is not used to select the model. On the current snapshot, logistic remains selected.

## Metrics

- Brier score and Brier skill vs constant 0.5 probability (Brier 0.25).
- Log loss.
- ROC-AUC.
- Directional accuracy at 0.5.
- Expected calibration error using 10 equal-width probability bins.
- Reliability bins, fold-level metrics, calendar-year metrics, 60-session NIFTY positive/negative regimes and low/medium/high volatility terciles.

## Current measured outcome

There are 4,845 OOS observations across 13 folds (2025-09-26 to 2026-10-09). The selected regularized logistic model has Brier 0.251117, Brier skill -0.447% versus 0.25, log loss 0.695516, ROC-AUC 0.51086, 10-bin ECE 0.018827 and accuracy 50.26%. The Random Forest challenger has all-OOS Brier 0.255474, log loss 0.705067, ROC-AUC 0.52219 and ECE 0.045307. In the final 30% time-only evaluation segment, logistic Brier is 0.249098 and Random Forest Brier is 0.248919; these holdout values are reported but are not used for model selection. The development segment did not justify choosing the more complex model.

The selected model's all-OOS Brier skill remains negative. The system does not demonstrate positive forecasting skill or alpha on this snapshot. Probabilities should remain conservative and uncertainty must be disclosed.

## Paper portfolio

The risk-budget simulation is a historical paper simulation, not live execution. It uses an empirical return covariance estimate where available, minimum 20% cash, maximum 15% single-name weight and 35% sector weight, plus deterministic market/sector stress assumptions. VaR/CVaR assumptions and all synthetic shock parameters must be labelled. No real orders are sent.

## Limitations

- Yahoo Finance is a secondary source and its data may be delayed or revised.
- The committed historical panel is finite and a small subset of the Indian market.
- The 20-session forward-label setup creates overlapping labels; the purge and calibration-maturity rules prevent the specific adjacent train/test and calibration-label overlap described above, but broader statistical dependence remains.
- ECE depends on the binning scheme and should not be interpreted independently of the reliability diagram and sample counts.
- A high AUC does not guarantee well-calibrated probabilities; Brier/log loss are therefore part of model selection.
- Feature decompositions are approximate and are not causal effects.
