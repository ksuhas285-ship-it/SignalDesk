"""Leakage-aware NSE-vs-NIFTY forecasting validation and conservative prior generation.

The model target is four-week (20 trading-session) excess return versus NIFTY 50.
Model selection uses purged expanding-window development folds; a final chronological
holdout is evaluated once and is never used to choose the model or shrinkage factor.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

SECTOR_MAP = {
    "RELIANCE": "Energy & Telecom", "TCS": "IT", "HDFCBANK": "Banking",
    "ICICIBANK": "Banking", "INFY": "IT", "BHARTIARTL": "Telecom",
    "SBIN": "Banking", "LICI": "Insurance", "ITC": "FMCG",
    "HINDUNILVR": "FMCG", "LT": "Infrastructure", "BAJFINANCE": "Finance",
    "HCLTECH": "IT", "MARUTI": "Auto", "SUNPHARMA": "Pharma",
    "ADANIENT": "Conglomerate", "KOTAKBANK": "Banking", "TITAN": "Consumer",
    "ULTRACEMCO": "Materials", "TATAMOTORS": "Auto",
}
FEATURE_COLS = ["mom_20d", "mom_60d", "rel_mom_20d", "vol_20d", "vol_ratio", "range_pos"]
PURGE_SESSIONS = 20
TRAIN_RATIO = 0.70
DEVELOPMENT_FOLDS = 4
SHRINKAGE_GRID = (0.0, 0.25, 0.5, 0.75, 1.0)


def build_features_for_series(df: pd.DataFrame, bench_df: pd.DataFrame) -> pd.DataFrame:
    merged = pd.merge(
        df[["date", "close", "high", "low", "volume"]],
        bench_df[["date", "close"]].rename(columns={"close": "bench_close"}),
        on="date", how="inner",
    ).sort_values("date").reset_index(drop=True)
    merged["ret_1d"] = merged["close"].pct_change()
    merged["bench_ret_1d"] = merged["bench_close"].pct_change()

    # Every feature is computed with data at t or earlier.
    merged["mom_20d"] = merged["close"] / merged["close"].shift(20) - 1.0
    merged["mom_60d"] = merged["close"] / merged["close"].shift(60) - 1.0
    merged["rel_mom_20d"] = merged["mom_20d"] - (merged["bench_close"] / merged["bench_close"].shift(20) - 1.0)
    merged["vol_20d"] = merged["ret_1d"].rolling(20).std() * np.sqrt(252)
    merged["vol_ratio"] = merged["volume"] / (merged["volume"].rolling(20).mean() + 1e-9)
    roll_max = merged["high"].rolling(120, min_periods=20).max()
    roll_min = merged["low"].rolling(120, min_periods=20).min()
    merged["range_pos"] = (merged["close"] - roll_min) / (roll_max - roll_min + 1e-9)

    fwd_stock = merged["close"].shift(-PURGE_SESSIONS) / merged["close"] - 1.0
    fwd_bench = merged["bench_close"].shift(-PURGE_SESSIONS) / merged["bench_close"] - 1.0
    merged["fwd_excess_20d"] = fwd_stock - fwd_bench
    merged["target_beat"] = (merged["fwd_excess_20d"] > 0).astype(float)
    merged.loc[merged["fwd_excess_20d"].isna(), "target_beat"] = np.nan
    return merged


def purged_chronological_split(
    full_df: pd.DataFrame, purge_sessions: int = PURGE_SESSIONS, train_ratio: float = TRAIN_RATIO,
):
    """Final untouched holdout; training labels mature strictly before test starts."""
    unique_dates = sorted(full_df["date"].unique())
    split_idx = int(len(unique_dates) * train_ratio)
    if split_idx <= purge_sessions + 1 or split_idx >= len(unique_dates):
        raise RuntimeError("Insufficient distinct dates for the requested purged holdout")
    test_start_date = unique_dates[split_idx]
    train_end_idx = split_idx - purge_sessions - 1
    train_end_date = unique_dates[train_end_idx]
    train_df = full_df[full_df["date"] <= train_end_date].copy()
    test_df = full_df[full_df["date"] >= test_start_date].copy()
    max_train_label_end = unique_dates[train_end_idx + purge_sessions]
    if not max_train_label_end < test_start_date:
        raise AssertionError("Training label horizon overlaps the test period")
    if train_df.empty or test_df.empty:
        raise RuntimeError("Purged train/test split produced an empty partition")
    return train_df, test_df, train_end_date, test_start_date, max_train_label_end, split_idx


def make_expanding_folds(
    full_df: pd.DataFrame, development_dates: list[str], purge_sessions: int = PURGE_SESSIONS,
    n_folds: int = DEVELOPMENT_FOLDS,
) -> list[dict[str, Any]]:
    """Build consecutive expanding-window folds wholly inside development dates."""
    start_idx = max(80, int(len(development_dates) * 0.56))
    validation_dates = development_dates[start_idx:]
    blocks = [block.tolist() for block in np.array_split(np.array(validation_dates, dtype=object), n_folds) if len(block)]
    all_dates = sorted(full_df["date"].unique())
    date_index = {date: idx for idx, date in enumerate(all_dates)}
    folds: list[dict[str, Any]] = []
    for fold_number, block in enumerate(blocks, start=1):
        test_start = block[0]
        first_test_idx = date_index[test_start]
        train_end_idx = first_test_idx - purge_sessions - 1
        if train_end_idx < 60:
            continue
        train_end_date = all_dates[train_end_idx]
        max_label_idx = train_end_idx + purge_sessions
        max_label_end = all_dates[max_label_idx]
        if not max_label_end < test_start:
            raise AssertionError(f"Fold {fold_number}: training target maturity overlaps test start")
        train = full_df[full_df["date"] <= train_end_date].copy()
        test = full_df[full_df["date"].isin(block)].copy()
        if train.empty or test.empty:
            continue
        folds.append({
            "fold": fold_number, "train": train, "test": test,
            "train_end_date": train_end_date, "max_train_label_end_date": max_label_end,
            "test_start_date": test_start, "test_end_date": block[-1],
            "purge_sessions": purge_sessions,
        })
    if len(folds) < n_folds:
        raise RuntimeError(f"Only {len(folds)} expanding folds could be formed; {n_folds} required")
    return folds


def fit_model(name: str, x: np.ndarray, y: np.ndarray) -> dict[str, Any]:
    if name == "logistic_regression":
        scaler = StandardScaler()
        x_scaled = scaler.fit_transform(x)
        model = LogisticRegression(C=0.5, max_iter=800, solver="lbfgs", random_state=42)
        model.fit(x_scaled, y)
        return {"name": name, "model": model, "scaler": scaler}
    if name == "random_forest":
        model = RandomForestClassifier(
            n_estimators=120, max_depth=5, min_samples_leaf=35,
            max_features=1.0, class_weight="balanced_subsample",
            random_state=42, n_jobs=-1,
        )
        model.fit(x, y)
        return {"name": name, "model": model, "scaler": None}
    raise ValueError(f"Unsupported model: {name}")


def predict_model(fitted: dict[str, Any], x: np.ndarray) -> np.ndarray:
    if fitted["scaler"] is not None:
        x = fitted["scaler"].transform(x)
    return np.clip(fitted["model"].predict_proba(x)[:, 1], 0.01, 0.99)


def apply_shrinkage(probabilities: np.ndarray, alpha: float) -> np.ndarray:
    return np.clip(0.5 + alpha * (probabilities - 0.5), 0.01, 0.99)


def ece_score(y_true: np.ndarray, probabilities: np.ndarray, bins: int = 10) -> tuple[float, list[dict[str, Any]]]:
    edges = np.linspace(0.0, 1.0, bins + 1)
    records: list[dict[str, Any]] = []
    ece = 0.0
    for index in range(bins):
        low, high = edges[index], edges[index + 1]
        mask = (probabilities >= low) & ((probabilities < high) if index < bins - 1 else (probabilities <= high))
        count = int(mask.sum())
        if not count:
            continue
        predicted = float(probabilities[mask].mean())
        observed = float(y_true[mask].mean())
        ece += (count / len(probabilities)) * abs(predicted - observed)
        records.append({
            "bin": f"{int(low * 100)}-{int(high * 100)}%",
            "predicted": round(predicted, 4), "observed": round(observed, 4), "count": count,
        })
    return float(ece), records


def metric_bundle(y: np.ndarray, probabilities: np.ndarray) -> dict[str, Any]:
    neutral = np.full(len(probabilities), 0.5, dtype=float)
    from sklearn.metrics import accuracy_score, brier_score_loss, log_loss, roc_auc_score
    brier = float(brier_score_loss(y, probabilities))
    brier_neutral = float(brier_score_loss(y, neutral))
    try:
        auc = float(roc_auc_score(y, probabilities))
    except ValueError:
        auc = None
    ece, bins = ece_score(y, probabilities)
    return {
        "observations": int(len(y)),
        "brier_score": brier,
        "neutral_brier_0_5": brier_neutral,
        "brier_skill_vs_neutral_pct": float((1.0 - brier / brier_neutral) * 100.0) if brier_neutral > 0 else 0.0,
        "log_loss": float(log_loss(y, probabilities, labels=[0, 1])),
        "accuracy_pct": float(accuracy_score(y, probabilities >= 0.5) * 100.0),
        "roc_auc": auc,
        "ece": ece,
        "reliability_bins": bins,
    }


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    prices = json.loads((root / "data" / "prices.json").read_text(encoding="utf-8"))
    if "NIFTY50" not in prices:
        raise RuntimeError("NIFTY50 index missing in data/prices.json")

    bench_df = pd.DataFrame(prices["NIFTY50"])
    all_labeled: list[pd.DataFrame] = []
    latest_rows: dict[str, dict[str, Any]] = {}
    company_metrics: dict[str, dict[str, Any]] = {}

    for ticker, rows in prices.items():
        if ticker == "NIFTY50" or len(rows) < 80:
            continue
        df = pd.DataFrame(rows)
        features = build_features_for_series(df, bench_df)
        valid_returns = features.dropna(subset=["ret_1d", "bench_ret_1d"])
        if len(valid_returns) < 2:
            continue
        covariance = np.cov(valid_returns["ret_1d"], valid_returns["bench_ret_1d"])[0, 1]
        benchmark_variance = np.var(valid_returns["bench_ret_1d"]) + 1e-9
        beta = float(np.clip(covariance / benchmark_variance, 0.4, 2.2))
        annual_vol = float(valid_returns["ret_1d"].tail(60).std() * np.sqrt(252))
        last_close = float(df.iloc[-1]["close"])
        last_date = str(df.iloc[-1]["date"])
        clean_latest = features.dropna(subset=FEATURE_COLS)
        if not clean_latest.empty:
            last_feat = clean_latest.iloc[-1]
            latest_rows[ticker] = {
                "date": str(last_feat["date"]),
                "features": {column: round(float(last_feat[column]), 7) for column in FEATURE_COLS},
            }
        company_metrics[ticker] = {
            "company": ticker,
            "sector": SECTOR_MAP.get(ticker, "Diversified"),
            "last_close": round(last_close, 2), "last_date": last_date,
            "beta": round(beta, 3), "annual_vol": round(annual_vol, 4),
            "mom_20d_pct": round(float(clean_latest.iloc[-1]["mom_20d"] * 100), 2) if not clean_latest.empty else 0.0,
            "rel_mom_20d_pct": round(float(clean_latest.iloc[-1]["rel_mom_20d"] * 100), 2) if not clean_latest.empty else 0.0,
        }
        labeled = features.dropna(subset=FEATURE_COLS + ["target_beat"]).copy()
        labeled["company"] = ticker
        all_labeled.append(labeled)

    if not all_labeled:
        raise RuntimeError("No labelled company data available")
    full_df = pd.concat(all_labeled, ignore_index=True).sort_values(["date", "company"]).reset_index(drop=True)
    all_dates = sorted(full_df["date"].unique())
    train_df, final_test_df, train_end_date, test_start_date, train_label_end, split_idx = purged_chronological_split(full_df)
    # Exclude the final purge window from development evaluation too. Every
    # OOF development label must mature before the untouched holdout begins;
    # otherwise model selection would consume outcomes whose horizon overlaps it.
    development_end_exclusive = split_idx - PURGE_SESSIONS
    development_dates = all_dates[:development_end_exclusive]
    folds = make_expanding_folds(full_df, development_dates)

    candidate_names = ["logistic_regression", "random_forest"]
    candidate_results: dict[str, dict[str, Any]] = {}
    for name in candidate_names:
        y_oof_parts: list[np.ndarray] = []
        p_oof_parts: list[np.ndarray] = []
        fold_reports: list[dict[str, Any]] = []
        for fold in folds:
            fitted = fit_model(name, fold["train"][FEATURE_COLS].to_numpy(), fold["train"]["target_beat"].to_numpy(dtype=int))
            y_fold = fold["test"]["target_beat"].to_numpy(dtype=int)
            p_fold = predict_model(fitted, fold["test"][FEATURE_COLS].to_numpy())
            y_oof_parts.append(y_fold)
            p_oof_parts.append(p_fold)
            fold_reports.append({
                "fold": fold["fold"], "train_end_date": fold["train_end_date"],
                "max_train_label_end_date": fold["max_train_label_end_date"],
                "test_start_date": fold["test_start_date"], "test_end_date": fold["test_end_date"],
                "train_observations": int(len(fold["train"])), "test_observations": int(len(fold["test"])),
                **metric_bundle(y_fold, p_fold),
            })
        y_oof = np.concatenate(y_oof_parts)
        p_oof_raw = np.concatenate(p_oof_parts)
        alpha_results = []
        for alpha in SHRINKAGE_GRID:
            metrics = metric_bundle(y_oof, apply_shrinkage(p_oof_raw, alpha))
            alpha_results.append({"alpha": alpha, **metrics})
        best_alpha = min(alpha_results, key=lambda item: (item["brier_score"], item["log_loss"]))
        calibrated_oof = apply_shrinkage(p_oof_raw, float(best_alpha["alpha"]))
        development_metrics = metric_bundle(y_oof, calibrated_oof)
        positive_folds = sum(1 for report in fold_reports if report["brier_skill_vs_neutral_pct"] > 0)
        candidate_results[name] = {
            "development_metrics": development_metrics,
            "selected_shrinkage_alpha": float(best_alpha["alpha"]),
            "shrinkage_grid": alpha_results,
            "positive_folds": positive_folds,
            "fold_count": len(fold_reports),
            "folds": fold_reports,
        }

    selected_model = min(
        candidate_results,
        key=lambda name: (
            candidate_results[name]["development_metrics"]["brier_score"],
            candidate_results[name]["development_metrics"]["log_loss"],
        ),
    )
    selected = candidate_results[selected_model]
    shrinkage_alpha = selected["selected_shrinkage_alpha"]

    y_train = train_df["target_beat"].to_numpy(dtype=int)
    y_test = final_test_df["target_beat"].to_numpy(dtype=int)
    final_model = fit_model(selected_model, train_df[FEATURE_COLS].to_numpy(), y_train)
    test_raw_probabilities = predict_model(final_model, final_test_df[FEATURE_COLS].to_numpy())
    test_probabilities = apply_shrinkage(test_raw_probabilities, shrinkage_alpha)
    final_metrics = metric_bundle(y_test, test_probabilities)
    development_metrics = selected["development_metrics"]
    fold_consistency = selected["positive_folds"] / max(1, selected["fold_count"])
    forecast_eligible = (
        development_metrics["brier_skill_vs_neutral_pct"] > 0
        and final_metrics["brier_skill_vs_neutral_pct"] > 0
        and fold_consistency >= 0.75
    )

    base_rate = float(y_train.mean())
    fitted_latest: dict[str, float] = {}
    for ticker, item in latest_rows.items():
        raw = float(predict_model(final_model, np.array([[item["features"][column] for column in FEATURE_COLS]]))[0])
        fitted_latest[ticker] = float(apply_shrinkage(np.array([raw]), shrinkage_alpha)[0])
        company_metrics[ticker]["p_prior"] = round(fitted_latest[ticker] if forecast_eligible else 0.5, 3)
    if "TATAMOTORS" not in company_metrics:
        company_metrics["TATAMOTORS"] = {
            "company": "TATAMOTORS", "sector": "Auto", "last_close": 0.0,
            "last_date": all_dates[-1], "beta": 1.25, "annual_vol": 0.32,
            "mom_20d_pct": 0.0, "rel_mom_20d_pct": 0.0, "p_prior": 0.5,
        }
    fitted_latest.setdefault("TATAMOTORS", 0.5)

    if selected_model == "logistic_regression":
        feature_weights = {column: round(float(weight), 6) for column, weight in zip(FEATURE_COLS, final_model["model"].coef_[0])}
    else:
        feature_weights = {column: round(float(weight), 6) for column, weight in zip(FEATURE_COLS, final_model["model"].feature_importances_)}

    calibration_out = {
        "horizon_weeks": 4,
        "target": "beat_index",
        "validation_method": "purged_expanding_walk_forward_development_plus_untouched_final_holdout",
        "walk_forward_folds": len(folds),
        "prospective_test": False,
        "forecast_eligible": bool(forecast_eligible),
        "forecast_eligibility_rule": "Development OOF and untouched final holdout must both beat 0.5 Brier baseline, with at least 75% of development folds positive.",
        "selected_model": selected_model,
        "selected_shrinkage_alpha": shrinkage_alpha,
        "development_metrics": development_metrics,
        "development_positive_folds": selected["positive_folds"],
        "development_fold_consistency": round(fold_consistency, 4),
        "candidate_development_results": candidate_results,
        "train_samples": int(len(train_df)), "test_samples": int(len(final_test_df)),
        "split_date": train_end_date, "test_start_date": test_start_date,
        "purge_sessions": PURGE_SESSIONS, "train_max_label_end_date": train_label_end,
        "base_rate": round(base_rate, 5),
        "brier_score": round(final_metrics["brier_score"], 6),
        "brier_naive": round(final_metrics["neutral_brier_0_5"], 6),
        "brier_neutral_50": round(final_metrics["neutral_brier_0_5"], 6),
        "brier_train_base_rate": round(float(np.mean((np.full(len(y_test), base_rate) - y_test) ** 2)), 6),
        "brier_skill_pct": round(final_metrics["brier_skill_vs_neutral_pct"], 4),
        "log_loss": round(final_metrics["log_loss"], 6),
        "accuracy_pct": round(final_metrics["accuracy_pct"], 4),
        "roc_auc": round(final_metrics["roc_auc"], 6) if final_metrics["roc_auc"] is not None else None,
        "ece": round(final_metrics["ece"], 6),
        "reliability_bins": final_metrics["reliability_bins"],
        "feature_weights": feature_weights,
        "priors": {ticker: round(probability if forecast_eligible else 0.5, 3) for ticker, probability in fitted_latest.items()},
        "raw_model_priors": {ticker: round(probability, 3) for ticker, probability in fitted_latest.items()},
        "companies": company_metrics,
        "last_market_data_date": all_dates[-1],
        "limitations": [
            "Historical snapshot only; not a prospective live test.",
            "Model selection and shrinkage are estimated on earlier expanding-window folds; the final holdout is evaluated once.",
            "If the predefined eligibility gate fails, application priors are neutral 0.5 rather than presenting an unproven directional edge.",
            "Features are price/volume technical features; they do not include complete financial-statement fundamentals.",
        ],
    }
    (root / "data" / "calibration.json").write_text(json.dumps(calibration_out, indent=2), encoding="utf-8")
    (root / "reports").mkdir(exist_ok=True)
    (root / "reports" / "forecast_evaluation.json").write_text(json.dumps(calibration_out, indent=2), encoding="utf-8")

    print("\n=== PURGED WALK-FORWARD + FINAL HOLDOUT COMPLETE ===")
    print(f"Selected model: {selected_model} | shrinkage alpha: {shrinkage_alpha:.2f}")
    print(f"Development folds: {len(folds)} | positive folds: {selected['positive_folds']}")
    print(f"Development Brier: {development_metrics['brier_score']:.6f} | skill: {development_metrics['brier_skill_vs_neutral_pct']:.3f}%")
    print(f"Final train: {len(train_df)} | untouched holdout: {len(final_test_df)}")
    print(f"Last training label matures {train_label_end}; holdout starts {test_start_date}; purge={PURGE_SESSIONS}")
    print(f"Final Brier: {final_metrics['brier_score']:.6f} vs neutral {final_metrics['neutral_brier_0_5']:.6f} | skill: {final_metrics['brier_skill_vs_neutral_pct']:.3f}%")
    print(f"Log-loss: {final_metrics['log_loss']:.6f} | accuracy: {final_metrics['accuracy_pct']:.2f}% | AUC: {final_metrics['roc_auc']} | ECE: {final_metrics['ece']:.6f}")
    print(f"Forecast eligible: {forecast_eligible}")


if __name__ == "__main__":
    main()
