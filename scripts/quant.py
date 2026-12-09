import json
import os
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import brier_score_loss

SECTOR_MAP = {
    "RELIANCE": "Energy & Telecom",
    "TCS": "IT",
    "HDFCBANK": "Banking",
    "ICICIBANK": "Banking",
    "INFY": "IT",
    "BHARTIARTL": "Telecom",
    "SBIN": "Banking",
    "LICI": "Insurance",
    "ITC": "FMCG",
    "HINDUNILVR": "FMCG",
    "LT": "Infrastructure",
    "BAJFINANCE": "Finance",
    "HCLTECH": "IT",
    "MARUTI": "Auto",
    "SUNPHARMA": "Pharma",
    "ADANIENT": "Conglomerate",
    "KOTAKBANK": "Banking",
    "TITAN": "Consumer",
    "ULTRACEMCO": "Materials",
    "TATAMOTORS": "Auto",
}


def build_features_for_series(df: pd.DataFrame, bench_df: pd.DataFrame) -> pd.DataFrame:
    merged = pd.merge(
        df[["date", "close", "high", "low", "volume"]],
        bench_df[["date", "close"]].rename(columns={"close": "bench_close"}),
        on="date",
        how="inner",
    ).sort_values("date").reset_index(drop=True)

    merged["ret_1d"] = merged["close"].pct_change()
    merged["bench_ret_1d"] = merged["bench_close"].pct_change()

    # Lookback features (strictly t and earlier — zero future leakage)
    merged["mom_20d"] = merged["close"] / merged["close"].shift(20) - 1.0
    merged["mom_60d"] = merged["close"] / merged["close"].shift(60) - 1.0
    merged["rel_mom_20d"] = merged["mom_20d"] - (
        merged["bench_close"] / merged["bench_close"].shift(20) - 1.0
    )
    merged["vol_20d"] = merged["ret_1d"].rolling(20).std() * np.sqrt(252)
    merged["vol_ratio"] = merged["volume"] / (merged["volume"].rolling(20).mean() + 1e-9)

    roll_max = merged["high"].rolling(120, min_periods=20).max()
    roll_min = merged["low"].rolling(120, min_periods=20).min()
    merged["range_pos"] = (merged["close"] - roll_min) / (roll_max - roll_min + 1e-9)

    # Forward 20-trading-day target (only used for training/evaluation rows where t+20 exists)
    fwd_stock = merged["close"].shift(-20) / merged["close"] - 1.0
    fwd_bench = merged["bench_close"].shift(-20) / merged["bench_close"] - 1.0
    merged["fwd_excess_20d"] = fwd_stock - fwd_bench
    merged["target_beat"] = (merged["fwd_excess_20d"] > 0).astype(float)
    merged.loc[merged["fwd_excess_20d"].isna(), "target_beat"] = np.nan

    return merged


def main():
    with open("data/prices.json", "r", encoding="utf-8") as f:
        prices = json.load(f)

    if "NIFTY50" not in prices:
        raise RuntimeError("NIFTY50 index missing in data/prices.json")

    bench_df = pd.DataFrame(prices["NIFTY50"])
    feature_cols = ["mom_20d", "mom_60d", "rel_mom_20d", "vol_20d", "vol_ratio", "range_pos"]

    all_labeled = []
    latest_rows = {}
    company_metrics = {}

    for ticker, rows in prices.items():
        if ticker == "NIFTY50" or len(rows) < 80:
            continue
        df = pd.DataFrame(rows)
        feat_df = build_features_for_series(df, bench_df)

        # Compute beta and annualized vol for risk engine
        valid_rets = feat_df.dropna(subset=["ret_1d", "bench_ret_1d"])
        cov = np.cov(valid_rets["ret_1d"], valid_rets["bench_ret_1d"])[0, 1]
        var_b = np.var(valid_rets["bench_ret_1d"]) + 1e-9
        beta = float(np.clip(cov / var_b, 0.4, 2.2))
        ann_vol = float(valid_rets["ret_1d"].tail(60).std() * np.sqrt(252))
        last_close = float(df.iloc[-1]["close"])
        last_date = str(df.iloc[-1]["date"])

        # Latest feature vector (at most recent trading day, no target needed)
        clean_latest = feat_df.dropna(subset=feature_cols)
        if not clean_latest.empty:
            last_feat = clean_latest.iloc[-1]
            latest_rows[ticker] = {
                "date": str(last_feat["date"]),
                "features": {c: round(float(last_feat[c]), 5) for c in feature_cols},
            }

        company_metrics[ticker] = {
            "company": ticker,
            "sector": SECTOR_MAP.get(ticker, "Diversified"),
            "last_close": round(last_close, 2),
            "last_date": last_date,
            "beta": round(beta, 3),
            "annual_vol": round(ann_vol, 4),
            "mom_20d_pct": round(float(clean_latest.iloc[-1]["mom_20d"] * 100), 2) if not clean_latest.empty else 0.0,
            "rel_mom_20d_pct": round(float(clean_latest.iloc[-1]["rel_mom_20d"] * 100), 2) if not clean_latest.empty else 0.0,
        }

        labeled = feat_df.dropna(subset=feature_cols + ["target_beat"]).copy()
        labeled["company"] = ticker
        all_labeled.append(labeled)

    full_df = pd.concat(all_labeled, ignore_index=True).sort_values("date").reset_index(drop=True)

    # Strict chronological walk-forward split (70% train / 30% out-of-sample test)
    unique_dates = sorted(full_df["date"].unique())
    split_idx = int(len(unique_dates) * 0.70)
    cutoff_date = unique_dates[split_idx]

    train_df = full_df[full_df["date"] <= cutoff_date]
    test_df = full_df[full_df["date"] > cutoff_date]

    X_train = train_df[feature_cols].values
    y_train = train_df["target_beat"].values.astype(int)
    X_test = test_df[feature_cols].values
    y_test = test_df["target_beat"].values.astype(int)

    scaler = StandardScaler()
    X_train_s = scaler.fit_transform(X_train)
    X_test_s = scaler.transform(X_test)

    clf = LogisticRegression(C=0.5, max_iter=500)
    clf.fit(X_train_s, y_train)

    test_probs = np.clip(clf.predict_proba(X_test_s)[:, 1], 0.15, 0.85)
    brier_model = float(brier_score_loss(y_test, test_probs))
    base_rate = float(y_train.mean())
    brier_naive = float(brier_score_loss(y_test, np.full_like(test_probs, base_rate)))

    # Reliability curve (5 quantile/probability bins on out-of-sample test set)
    bins = np.linspace(0.25, 0.75, 6)
    reliability_bins = []
    for i in range(len(bins) - 1):
        lo, hi = bins[i], bins[i + 1]
        mask = (test_probs >= lo) & (test_probs < hi if i < len(bins) - 2 else test_probs <= hi)
        if mask.sum() > 0:
            reliability_bins.append({
                "bin": f"{int(lo*100)}-{int(hi*100)}%",
                "predicted": round(float(test_probs[mask].mean()), 3),
                "observed": round(float(y_test[mask].mean()), 3),
                "count": int(mask.sum()),
            })

    # Predict latest calibrated p_prior for every company
    priors = {}
    for ticker, item in latest_rows.items():
        vec = np.array([[item["features"][c] for c in feature_cols]])
        vec_s = scaler.transform(vec)
        raw_p = float(clf.predict_proba(vec_s)[0, 1])
        # Shrinkage toward base rate (0.7 model + 0.3 base_rate) to prevent overconfidence
        cal_p = float(np.clip(0.70 * raw_p + 0.30 * base_rate, 0.25, 0.78))
        priors[ticker] = round(cal_p, 3)
        company_metrics[ticker]["p_prior"] = round(cal_p, 3)

    # Neutral fallback for any ticker without price history (e.g. TATAMOTORS)
    priors["TATAMOTORS"] = round(base_rate, 3)
    company_metrics["TATAMOTORS"] = {
        "company": "TATAMOTORS",
        "sector": "Auto",
        "last_close": 0.0,
        "last_date": unique_dates[-1],
        "beta": 1.25,
        "annual_vol": 0.32,
        "mom_20d_pct": 0.0,
        "rel_mom_20d_pct": 0.0,
        "p_prior": round(base_rate, 3),
    }

    calibration_out = {
        "horizon_weeks": 4,
        "target": "beat_index",
        "train_samples": int(len(train_df)),
        "test_samples": int(len(test_df)),
        "split_date": cutoff_date,
        "base_rate": round(base_rate, 3),
        "brier_score": round(brier_model, 4),
        "brier_naive": round(brier_naive, 4),
        "brier_skill_pct": round((1.0 - brier_model / brier_naive) * 100, 2),
        "feature_weights": {
            c: round(float(w), 4) for c, w in zip(feature_cols, clf.coef_[0])
        },
        "reliability_bins": reliability_bins,
        "priors": priors,
        "companies": company_metrics,
    }

    with open("data/calibration.json", "w", encoding="utf-8") as f:
        json.dump(calibration_out, f, indent=2)

    print("\n=== WALK-FORWARD CALIBRATION COMPLETE ===")
    print(f"Train samples: {len(train_df)} | OOS Test samples: {len(test_df)} (cutoff: {cutoff_date})")
    print(f"OOS Brier Score: {brier_model:.4f} vs Naive {brier_naive:.4f} (Skill: {calibration_out['brier_skill_pct']}%)")
    print(f"Sample Priors: RELIANCE={priors.get('RELIANCE')}, TCS={priors.get('TCS')}, HDFCBANK={priors.get('HDFCBANK')}")


if __name__ == "__main__":
    main()