# Forecasting & Calibration Methodology

## 1. Problem Formulation

- **Target**: Binary indicator of whether an NSE constituent outperforms the NIFTY 50 index over a 4-week (`20` trading-session) horizon.
- **Universe**: 20 large-cap Indian equities (`RELIANCE`, `TCS`, `HDFCBANK`, `ICICIBANK`, `INFY`, `BHARTIARTL`, `SBIN`, `LICI`, `ITC`, `HINDUNILVR`, `LT`, `BAJFINANCE`, `HCLTECH`, `MARUTI`, `SUNPHARMA`, `ADANIENT`, `KOTAKBANK`, `TITAN`, `ULTRACEMCO`, `TATAMOTORS`).
- **Features (`scripts/quant.py`)**: `mom_20d`, `mom_60d`, `rel_mom_20d`, `vol_20d`, `vol_ratio`, `range_pos`.

## 2. Leakage-Resistant Validation Protocol

- **Purged Chronological Holdout**: `purged_chronological_split(frame, purge_sessions=20, train_fraction=0.70)` enforces a strict 20-session purge gap so every training label fully matures before the first test date (`max_label_end < test_start`).
- **Expanding Walk-Forward Development Folds**: `make_expanding_folds()` constructs 4 expanding chronological folds strictly inside the development window, preventing any overlap between fold test windows and the untouched final holdout.
- **Shrinkage Grid Selection**: Candidate models (`logistic_regression`, `random_forest`) are evaluated across shrinkage factor $\alpha \in \{0.0, 0.25, 0.5, 0.75, 1.0\}$ shrinking raw probabilities toward the neutral `0.50` prior: $p_{\text{shrunk}} = 0.5 + \alpha (p_{\text{raw}} - 0.5)$.

## 3. Observed Out-of-Sample Results & Honest Abstention

From `reports/forecast_evaluation.json` (`2,261` out-of-fold development observations):

| Shrinkage $\alpha$ | Brier Score | Neutral Baseline | Brier Skill vs 0.50 | ROC-AUC | ECE |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **`0.00` (Selected)** | **`0.2500`** | `0.2500` | **`0.00%`** | `0.5000` | **`0.0055`** |
| `0.25` (Logistic) | `0.2512` | `0.2500` | `-0.50%` | `0.4721` | `0.0264` |
| `0.50` (Logistic) | `0.2534` | `0.2500` | `-1.35%` | `0.4721` | `0.0495` |

- **Eligibility Rule**: Both development OOF and untouched final holdout must beat the `0.50` Brier baseline with at least 75% of development folds positive.
- **Outcome**: `forecast_eligible: false`, `selected_shrinkage_alpha: 0.0`, and all 20 company priors remain honestly anchored at **`0.50`**.
- **Bounded Evidence Adjustments**: Verified company-specific claims from admitted documents can apply small, bounded, attributable adjustments (each citing its exact `doc_id` in `adjustments` and `thesis`). Unverified social/rumour items produce **0.00pp** change.
- **Tier-1 Shock Gates (`lib/shock.ts`)**:
  - Verified Tier-1 RBI repo-rate hike/cut applies a separately labelled illustrative sector sensitivity overlay (`±0.4pp` to `±0.6pp` per 25 bps for rate-sensitive sectors) after trust-state, prompt-injection, negation, and cross-document contradiction gates.
  - Verified Tier-1 SEBI/exchange regulatory fraud/enforcement notice applies a bounded `-2.0pp` adjustment for the target company.
