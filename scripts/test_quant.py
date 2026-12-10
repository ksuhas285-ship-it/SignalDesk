"""Validate the committed forecasting report and walk-forward invariants."""
import json
import math
from pathlib import Path

report_path = Path("reports/forecast_evaluation.json")
calibration_path = Path("data/calibration.json")
assert report_path.exists(), "reports/forecast_evaluation.json is missing; run scripts/quant.py first"
assert calibration_path.exists(), "data/calibration.json is missing; run scripts/quant.py first"
report = json.loads(report_path.read_text(encoding="utf-8"))
cal = json.loads(calibration_path.read_text(encoding="utf-8"))

assert report["observations"] > 0
assert report["fold_count"] >= 2
assert report["purge_sessions"] == report["forecast_horizon_sessions"] == 20
assert report["observations"] == cal["test_samples"]
assert report["neutral_baseline"]["brier"] == 0.25
assert "full 20-session forward outcome" in report["calibration_maturity_rule"]
assert report["selected_model"] in {"regularized_logistic_regression", "random_forest"}
comparison = report["model_comparison"]
assert "does not influence model selection" in comparison["selection_rule"]
assert comparison["last_30_percent_time_holdout_evaluation_only"]["logistic"]["sample_count"] > 0
assert comparison["last_30_percent_time_holdout_evaluation_only"]["random_forest"]["sample_count"] > 0

for fold in report["per_fold"]:
    assert fold["selected_model"] == report["selected_model"], fold
    selected_fold = fold["random_forest"] if report["selected_model"] == "random_forest" else fold["logistic"]
    assert fold["brier"] == selected_fold["brier"], fold
    assert fold["purge_invariant_pass"] is True, fold
    assert fold["last_training_label_end_date"] < fold["test_start"], fold
    assert fold["calibration_labels_matured_before_test"] is True, fold
    if fold["latest_calibration_label_end_date"] is not None:
        assert fold["latest_calibration_label_end_date"] < fold["test_start"], fold
    assert fold["train_rows"] > 0 and fold["test_rows"] > 0
    for model_name in ("logistic", "random_forest"):
        metrics = fold[model_name]
        assert metrics["sample_count"] == fold["test_rows"]
        for metric_name in ("brier", "log_loss", "accuracy_pct", "ece_10_bin"):
            assert math.isfinite(metrics[metric_name]), (fold, model_name, metric_name)

for model_name in ("logistic", "random_forest"):
    metrics = report["model_comparison"]["all_oos"][model_name]
    assert metrics["sample_count"] == report["observations"]
    assert 0 <= metrics["brier"] <= 1
    assert 0 <= metrics["ece_10_bin"] <= 1
    assert metrics["roc_auc"] is None or 0 <= metrics["roc_auc"] <= 1

assert sum(bucket["count"] for bucket in cal["reliability_bins"]) == cal["test_samples"]
assert len(report["regime_metrics"]["by_volatility_regime"]) >= 2
assert len(report["regime_metrics"]["by_market_regime"]) >= 1

print(
    "QUANT VALIDATION PASS | "
    f"{report['observations']} OOS rows | {report['fold_count']} purged folds | "
    f"selected={report['selected_model']} | logistic Brier={report['primary_logistic_metrics']['brier']}"
)
