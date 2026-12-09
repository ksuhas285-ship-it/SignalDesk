"""Purged expanding walk-forward calibration with cross-sectional ranking features
and out-of-sample Platt/Isotonic calibration over Yahoo Finance historical bars.

Data source is refreshed by scripts/preprocess.py; no organizer dataset is used.
Every train row is purged if its 20-session forward label overlaps the test fold.
"""
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, log_loss
from sklearn.preprocessing import StandardScaler

SECTOR_MAP = {
    "RELIANCE": "Energy & Telecom", "TCS": "IT", "HDFCBANK": "Banking",
    "ICICIBANK": "Banking", "INFY": "IT", "BHARTIARTL": "Telecom",
    "SBIN": "Banking", "LICI": "Insurance", "ITC": "FMCG",
    "HINDUNILVR": "FMCG", "LT": "Infrastructure", "BAJFINANCE": "Finance",
    "HCLTECH": "IT", "MARUTI": "Auto", "SUNPHARMA": "Pharma",
    "ADANIENT": "Conglomerate", "KOTAKBANK": "Banking", "TITAN": "Consumer",
    "ULTRACEMCO": "Materials", "TATAMOTORS": "Auto",
}
HORIZON = 20
PURGE = 20

# Point-in-time cross-sectional rank features (0..1 per trading date, zero lookahead)
FEATURES = [
    "mom_60d",
    "cs_rank_mom_60d",
    "cs_rank_rel_60d",
    "down_vol_20d",
]
FEATURE_LABELS = {
    "mom_60d": "60-session price reversal",
    "cs_rank_mom_60d": "Cross-sectional 60d momentum rank",
    "cs_rank_rel_60d": "Cross-sectional NIFTY-relative rank",
    "down_vol_20d": "20-session downside volatility premium",
}


def build_raw_features(df: pd.DataFrame, bench_df: pd.DataFrame, ticker: str) -> pd.DataFrame:
    merged = pd.merge(
        df[["date", "close", "high", "low", "volume"]],
        bench_df[["date", "close"]].rename(columns={"close": "bench_close"}),
        on="date", how="inner",
    ).sort_values("date").reset_index(drop=True)
    merged["company"] = ticker
    merged["sector"] = SECTOR_MAP.get(ticker, "Diversified")
    merged["ret_1d"] = merged["close"].pct_change()
    merged["bench_ret_1d"] = merged["bench_close"].pct_change()
    merged["mom_20d"] = merged["close"] / merged["close"].shift(20) - 1.0
    merged["mom_60d"] = merged["close"] / merged["close"].shift(60) - 1.0
    merged["rel_mom_20d"] = merged["mom_20d"] - (merged["bench_close"] / merged["bench_close"].shift(20) - 1.0)
    merged["rel_60d"] = merged["mom_60d"] - (merged["bench_close"] / merged["bench_close"].shift(60) - 1.0)
    merged["vol_20d"] = merged["ret_1d"].rolling(20).std() * np.sqrt(252)
    merged["down_vol_20d"] = merged["ret_1d"].clip(upper=0).rolling(20).std() * np.sqrt(252)
    roll_max = merged["high"].rolling(120, min_periods=20).max()
    merged["dist_high_120"] = merged["close"] / (roll_max + 1e-9) - 1.0

    fwd_stock = merged["close"].shift(-HORIZON) / merged["close"] - 1.0
    fwd_bench = merged["bench_close"].shift(-HORIZON) / merged["bench_close"] - 1.0
    merged["fwd_stock_20d"] = fwd_stock
    merged["fwd_bench_20d"] = fwd_bench
    merged["fwd_excess_20d"] = fwd_stock - fwd_bench
    merged["target_beat"] = (merged["fwd_excess_20d"] > 0).astype(float)
    merged.loc[merged["fwd_excess_20d"].isna(), "target_beat"] = np.nan
    return merged


def add_cross_sectional_ranks(full: pd.DataFrame) -> pd.DataFrame:
    # Purely point-in-time cross-sectional percentile rank within each date
    raw_cols = ["mom_60d", "rel_60d", "down_vol_20d", "vol_20d", "dist_high_120"]
    for col in raw_cols:
        full[f"cs_rank_{col}"] = full.groupby("date")[col].rank(pct=True) - 0.5
    return full


def fit_base_model(train: pd.DataFrame) -> tuple[StandardScaler, LogisticRegression]:
    scaler = StandardScaler()
    x_tr = scaler.fit_transform(train[FEATURES].to_numpy())
    y_tr = train["target_beat"].astype(int).to_numpy()
    model = LogisticRegression(C=0.05, max_iter=600, class_weight="balanced")
    model.fit(x_tr, y_tr)
    return scaler, model


def calibrate_oos_probs(
    prev_raw: list[float],
    prev_y: list[int],
    current_raw: np.ndarray,
) -> tuple[np.ndarray, str]:
    """Compare Platt scaling vs Isotonic vs conservative shrinkage strictly on prior OOS folds."""
    if len(prev_raw) < 180 or len(set(prev_y)) < 2:
        # Conservative shrinkage toward 0.5 before enough OOS history exists
        return np.clip(0.5 + 0.25 * (current_raw - 0.5), 0.15, 0.85), "initial_shrinkage"

    pr = np.asarray(prev_raw, dtype=float)
    py = np.asarray(prev_y, dtype=int)

    # Split previous OOS into calibration fit (first 70%) and selection val (last 30%)
    cut = max(80, int(len(pr) * 0.7))
    pr_fit, py_fit = pr[:cut], py[:cut]
    pr_val, py_val = pr[cut:], py[cut:]
    if len(pr_val) < 40 or len(set(py_fit)) < 2:
        pr_fit, py_fit, pr_val, py_val = pr, py, pr, py

    candidates = []

    # 1. Platt scaling (logistic regression on log-odds)
    eps = 1e-5
    logit_fit = np.log(np.clip(pr_fit, eps, 1 - eps) / (1 - np.clip(pr_fit, eps, 1 - eps))).reshape(-1, 1)
    logit_val = np.log(np.clip(pr_val, eps, 1 - eps) / (1 - np.clip(pr_val, eps, 1 - eps))).reshape(-1, 1)
    logit_cur = np.log(np.clip(current_raw, eps, 1 - eps) / (1 - np.clip(current_raw, eps, 1 - eps))).reshape(-1, 1)
    platt = LogisticRegression(C=0.05, max_iter=400)
    platt.fit(logit_fit, py_fit)
    p_val_platt = np.clip(platt.predict_proba(logit_val)[:, 1], 0.15, 0.85)
    candidates.append((brier_score_loss(py_val, p_val_platt), "platt", np.clip(platt.predict_proba(logit_cur)[:, 1], 0.15, 0.85)))

    # 2. Isotonic regression (with gentle shrinkage toward 0.5 to avoid step extremes)
    iso = IsotonicRegression(y_min=0.15, y_max=0.85, out_of_bounds="clip")
    iso.fit(pr_fit, py_fit)
    p_val_iso = 0.5 + 0.6 * (iso.predict(pr_val) - 0.5)
    p_cur_iso = 0.5 + 0.6 * (iso.predict(current_raw) - 0.5)
    candidates.append((brier_score_loss(py_val, p_val_iso), "isotonic_shrunk", np.clip(p_cur_iso, 0.15, 0.85)))

    # 3. Direct linear shrinkage grid
    for lam in [0.15, 0.3, 0.5]:
        p_val_s = np.clip(0.5 + lam * (pr_val - 0.5), 0.15, 0.85)
        p_cur_s = np.clip(0.5 + lam * (current_raw - 0.5), 0.15, 0.85)
        candidates.append((brier_score_loss(py_val, p_val_s), f"shrink_{lam}", p_cur_s))

    _, best_name, best_cur = min(candidates, key=lambda item: item[0])
    return best_cur, best_name


def reliability_bins(y, p):
    edges = [0.0, 0.44, 0.48, 0.52, 0.56, 1.0]
    labels = ["<44%", "44-48%", "48-52%", "52-56%", ">56%"]
    out = []
    for i in range(len(labels)):
        mask = (p >= edges[i]) & ((p < edges[i + 1]) if i < len(labels) - 1 else (p <= edges[i + 1]))
        if mask.sum():
            out.append({
                "bin": labels[i],
                "predicted": round(float(np.mean(p[mask])), 4),
                "observed": round(float(np.mean(y[mask])), 4),
                "count": int(mask.sum()),
            })
    return out


def run_defensive_backtest(oos_df: pd.DataFrame, prices: dict, brier_skill_pct: float) -> dict:
    """Strictly out-of-sample 20-session rebalanced paper-portfolio risk simulation."""
    bench_df = pd.DataFrame(prices["NIFTY50"]).sort_values("date").reset_index(drop=True)
    bench_df["bench_ret"] = bench_df["close"].pct_change().fillna(0.0)
    bench_ret_map = dict(zip(bench_df["date"], bench_df["bench_ret"]))

    stock_ret_map: dict[str, dict[str, float]] = {}
    for ticker, rows in prices.items():
        if ticker == "NIFTY50":
            continue
        sdf = pd.DataFrame(rows).sort_values("date").reset_index(drop=True)
        sdf["ret"] = sdf["close"].pct_change().fillna(0.0)
        stock_ret_map[ticker] = dict(zip(sdf["date"], sdf["ret"]))

    oos_dates = sorted(oos_df["date"].unique())
    if len(oos_dates) < 25:
        return {}

    rebalance_dates = oos_dates[::HORIZON]
    rebalance_set = set(rebalance_dates)
    daily_rf = 0.055 / 252.0

    weights: dict[str, float] = {}
    cash_w = 1.0
    port_nav = 100.0
    nifty_nav = 100.0
    port_peak = 100.0
    nifty_peak = 100.0
    port_rets, nifty_rets, equity_curve = [], [], []

    for dt in oos_dates:
        if dt in rebalance_set:
            snap = oos_df[oos_df["date"] == dt].copy()
            # Rank-based top-8 active tilt with inverse-vol scaling + caps (never empty)
            snap["vol"] = snap["vol_20d"].fillna(0.25).clip(lower=0.12)
            snap["rank_pct"] = snap["p"].rank(pct=True)
            snap["score"] = (0.35 + snap["rank_pct"]) / snap["vol"]
            snap = snap.sort_values("score", ascending=False).head(8)
            total_score = float(snap["score"].sum())
            weights = {}
            sector_used: dict[str, float] = {}
            deployed = 0.0
            for _, row in snap.iterrows():
                if deployed >= 0.80 - 1e-6:
                    break
                sec = str(row["sector"])
                sec_room = max(0.0, 0.35 - sector_used.get(sec, 0.0))
                cash_room = max(0.0, 0.80 - deployed)
                if sec_room < 0.02:
                    continue
                prop = (float(row["score"]) / total_score) * 0.80 if total_score > 0 else 0.10
                w = min(0.15, sec_room, cash_room, max(0.05, prop))
                weights[str(row["company"])] = w
                sector_used[sec] = sector_used.get(sec, 0.0) + w
                deployed += w
            cash_w = max(0.20, 1.0 - deployed)

        day_p_ret = cash_w * daily_rf + sum(w * stock_ret_map.get(c, {}).get(dt, 0.0) for c, w in weights.items())
        day_n_ret = bench_ret_map.get(dt, 0.0)
        port_nav *= (1.0 + day_p_ret)
        nifty_nav *= (1.0 + day_n_ret)
        port_peak = max(port_peak, port_nav)
        nifty_peak = max(nifty_peak, nifty_nav)
        p_dd = (port_nav / port_peak - 1.0) * 100.0
        n_dd = (nifty_nav / nifty_peak - 1.0) * 100.0
        port_rets.append(day_p_ret)
        nifty_rets.append(day_n_ret)
        equity_curve.append({
            "date": dt,
            "portfolio_nav": round(port_nav, 2),
            "nifty_nav": round(nifty_nav, 2),
            "drawdown_pct": round(p_dd, 2),
            "nifty_drawdown_pct": round(n_dd, 2),
        })

    pr = np.asarray(port_rets, dtype=float)
    nr = np.asarray(nifty_rets, dtype=float)
    ann_factor = 252.0 / max(1, len(pr))
    port_ann_ret = ((port_nav / 100.0) ** ann_factor - 1.0) * 100.0
    nifty_ann_ret = ((nifty_nav / 100.0) ** ann_factor - 1.0) * 100.0
    port_vol = float(np.std(pr, ddof=1) * np.sqrt(252)) * 100.0
    nifty_vol = float(np.std(nr, ddof=1) * np.sqrt(252)) * 100.0
    excess_p = pr - daily_rf
    excess_n = nr - daily_rf
    port_sharpe = float(np.mean(excess_p) / (np.std(pr, ddof=1) + 1e-9) * np.sqrt(252))
    nifty_sharpe = float(np.mean(excess_n) / (np.std(nr, ddof=1) + 1e-9) * np.sqrt(252))
    downside_p = np.minimum(0.0, excess_p)
    port_sortino = float(np.mean(excess_p) / (np.sqrt(np.mean(downside_p ** 2)) + 1e-9) * np.sqrt(252))
    port_max_dd = min(pt["drawdown_pct"] for pt in equity_curve)
    nifty_max_dd = min(pt["nifty_drawdown_pct"] for pt in equity_curve)

    step = max(1, len(equity_curve) // 60)
    sampled_curve = equity_curve[::step]
    if sampled_curve[-1]["date"] != equity_curve[-1]["date"]:
        sampled_curve.append(equity_curve[-1])

    caveat = (
        "Risk-budget simulation only (20% cash reserve + inverse-vol caps). Because OOS Brier skill is not positive, "
        "do NOT attribute return differences to forecasting alpha; drawdown reduction primarily reflects the 20% cash buffer and volatility scaling."
        if brier_skill_pct <= 0
        else "Strictly out-of-sample walk-forward paper simulation (20% cash buffer + 15% stock / 35% sector caps). Not live realized performance."
    )

    return {
        "start_date": oos_dates[0],
        "end_date": oos_dates[-1],
        "trading_sessions": len(pr),
        "rebalance_count": len(rebalance_dates),
        "portfolio_total_return_pct": round(port_nav - 100.0, 2),
        "nifty_total_return_pct": round(nifty_nav - 100.0, 2),
        "portfolio_ann_return_pct": round(port_ann_ret, 2),
        "nifty_ann_return_pct": round(nifty_ann_ret, 2),
        "portfolio_ann_vol_pct": round(port_vol, 2),
        "nifty_ann_vol_pct": round(nifty_vol, 2),
        "portfolio_sharpe": round(port_sharpe, 2),
        "nifty_sharpe": round(nifty_sharpe, 2),
        "portfolio_sortino": round(port_sortino, 2),
        "portfolio_max_drawdown_pct": round(port_max_dd, 2),
        "nifty_max_drawdown_pct": round(nifty_max_dd, 2),
        "drawdown_reduction_pct": round(abs(nifty_max_dd) - abs(port_max_dd), 2),
        "equity_curve": sampled_curve,
        "note": caveat,
    }


def main():
    price_path = Path("data/prices.json")
    if not price_path.exists():
        raise RuntimeError("Missing data/prices.json.")
    prices = json.loads(price_path.read_text(encoding="utf-8"))
    if "NIFTY50" not in prices:
        raise RuntimeError("NIFTY50 benchmark missing.")

    benchmark = pd.DataFrame(prices["NIFTY50"])
    raw_frames = []
    company_metrics = {}
    for ticker, rows in prices.items():
        if ticker == "NIFTY50" or len(rows) < 120:
            continue
        df = pd.DataFrame(rows)
        feat = build_raw_features(df, benchmark, ticker)
        valid = feat.dropna(subset=["ret_1d", "bench_ret_1d"])
        if len(valid) < 120:
            continue
        stock_r = valid["ret_1d"].to_numpy()
        bench_r = valid["bench_ret_1d"].to_numpy()
        beta = np.cov(stock_r[-120:], bench_r[-120:])[0, 1] / (np.var(bench_r[-120:]) + 1e-9)
        ann_vol = float(np.std(stock_r[-60:], ddof=1) * np.sqrt(252))
        latest_valid_mom = feat.dropna(subset=["mom_20d", "rel_mom_20d"])
        company_metrics[ticker] = {
            "company": ticker,
            "sector": SECTOR_MAP.get(ticker, "Diversified"),
            "last_close": round(float(df.iloc[-1]["close"]), 2),
            "last_date": str(df.iloc[-1]["date"]),
            "beta": round(float(np.clip(beta, 0.2, 3.0)), 3),
            "annual_vol": round(float(max(0.01, ann_vol)), 4),
            "mom_20d_pct": round(float(latest_valid_mom.iloc[-1]["mom_20d"] * 100), 2) if not latest_valid_mom.empty else 0.0,
            "rel_mom_20d_pct": round(float(latest_valid_mom.iloc[-1]["rel_mom_20d"] * 100), 2) if not latest_valid_mom.empty else 0.0,
        }
        raw_frames.append(feat)

    panel = pd.concat(raw_frames, ignore_index=True)
    panel = add_cross_sectional_ranks(panel)

    # Latest clean row per ticker (for live priors + per-driver contributions)
    latest_rows = {}
    for ticker, grp in panel.groupby("company"):
        clean = grp.dropna(subset=FEATURES)
        if not clean.empty:
            latest_rows[ticker] = clean.iloc[-1]

    full = panel.dropna(subset=FEATURES + ["target_beat"]).sort_values(["date", "company"]).reset_index(drop=True)
    unique_dates = sorted(full["date"].unique())
    date_index = {d: i for i, d in enumerate(unique_dates)}
    full["date_index"] = full["date"].map(date_index)

    first_test_start = max(140, PURGE + 80)
    fold_width = 20
    raw_oos, y_oos, p_oos = [], [], []
    oos_records, fold_summaries, methods_used = [], [], []

    for start in range(first_test_start, len(unique_dates) - HORIZON, fold_width):
        end = min(start + fold_width, len(unique_dates) - HORIZON)
        train_cut = start - PURGE - 1
        train = full[full["date_index"] <= train_cut]
        test = full[(full["date_index"] >= start) & (full["date_index"] < end)]
        if len(train) < 150 or len(test) < 20 or train["target_beat"].nunique() < 2:
            continue

        scaler, model = fit_base_model(train)
        raw = model.predict_proba(scaler.transform(test[FEATURES].to_numpy()))[:, 1]
        p, cal_method = calibrate_oos_probs(raw_oos, y_oos, raw)
        y = test["target_beat"].astype(int).to_numpy()

        raw_oos.extend(raw.tolist())
        y_oos.extend(y.tolist())
        p_oos.extend(p.tolist())
        methods_used.append(cal_method)

        fold_summaries.append({
            "test_start": str(unique_dates[start]),
            "test_end": str(unique_dates[end - 1]),
            "train_rows": int(len(train)),
            "test_rows": int(len(test)),
            "purge_sessions": PURGE,
            "calibrator": cal_method,
            "brier": round(float(brier_score_loss(y, p)), 5),
            "accuracy_pct": round(float(np.mean((p >= 0.5) == y) * 100.0), 1),
        })
        for idx_row, (_, row) in enumerate(test.iterrows()):
            oos_records.append({
                "date": str(row["date"]),
                "company": str(row["company"]),
                "sector": str(row["sector"]),
                "p": float(p[idx_row]),
                "y": int(y[idx_row]),
                "vol_20d": float(row["vol_20d"]) if pd.notna(row["vol_20d"]) else 0.25,
            })

    y_arr = np.asarray(y_oos, dtype=int)
    p_arr = np.asarray(p_oos, dtype=float)
    brier_model = float(brier_score_loss(y_arr, p_arr))
    brier_50 = float(brier_score_loss(y_arr, np.full(len(y_arr), 0.5)))
    brier_skill_pct = round((1 - brier_model / brier_50) * 100, 2)
    logloss = float(log_loss(y_arr, np.clip(p_arr, 1e-6, 1 - 1e-6), labels=[0, 1]))
    oos_accuracy = float(np.mean((p_arr >= 0.5) == y_arr) * 100.0)

    # Fit final model on matured labels & compute per-driver contributions
    matured_cut = len(unique_dates) - HORIZON - 1
    matured = full[full["date_index"] <= matured_cut]
    final_scaler, final_model = fit_base_model(matured)
    feature_weights = {f: round(float(w), 4) for f, w in zip(FEATURES, final_model.coef_[0])}

    priors = {}
    for ticker, item in latest_rows.items():
        x_raw = pd.DataFrame([item])[FEATURES].to_numpy()
        x_std = final_scaler.transform(x_raw)
        raw_prob = float(final_model.predict_proba(x_std)[0, 1])
        cal_prob_arr, chosen_cal = calibrate_oos_probs(raw_oos, y_oos, np.array([raw_prob]))
        p_prior = float(np.clip(cal_prob_arr[0], 0.35, 0.65))
        priors[ticker] = round(p_prior, 4)
        company_metrics[ticker]["p_prior"] = round(p_prior, 4)

        # Approximate linear log-odds driver decomposition scaled to percentage points around 50%
        contribs = []
        raw_logits = [float(x_std[0, i] * final_model.coef_[0][i]) for i in range(len(FEATURES))]
        logit_sum = sum(abs(v) for v in raw_logits) + 1e-9
        total_pp = (p_prior - 0.5) * 100.0
        for i, feat_name in enumerate(FEATURES):
            pp = (raw_logits[i] / logit_sum) * abs(total_pp) if abs(total_pp) > 0.05 else raw_logits[i] * 2.0
            contribs.append({
                "feature": feat_name,
                "label": FEATURE_LABELS[feat_name],
                "rank_pct": round((float(item[feat_name]) + 0.5) * 100.0, 1),
                "contribution_pp": round(float(pp), 2),
            })
        company_metrics[ticker]["drivers"] = contribs

    oos_df = pd.DataFrame(oos_records)
    backtest = run_defensive_backtest(oos_df, prices, brier_skill_pct)

    calibration = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "Yahoo Finance historical OHLCV via yfinance; refreshed by scripts/preprocess.py",
        "horizon_weeks": 4,
        "horizon_sessions": HORIZON,
        "target": "company 20-session return beats NIFTY 50",
        "method": "expanding-window walk-forward (cross-sectional rank L2 logistic + OOS Platt/Isotonic calibration); 20-session purge",
        "calibrator_summary": methods_used[-1] if methods_used else "shrinkage",
        "train_samples": int(len(matured)),
        "test_samples": int(len(y_arr)),
        "split_date": str(fold_summaries[0]["test_start"]),
        "last_test_date": str(fold_summaries[-1]["test_end"]),
        "base_rate": round(float(np.mean(y_arr)), 4),
        "brier_score": round(brier_model, 5),
        "brier_naive": round(brier_50, 5),
        "brier_skill_pct": brier_skill_pct,
        "oos_accuracy_pct": round(oos_accuracy, 1),
        "log_loss": round(logloss, 5),
        "purge_gap_sessions": PURGE,
        "feature_weights": feature_weights,
        "walk_forward_folds": fold_summaries,
        "reliability_bins": reliability_bins(y_arr, p_arr),
        "priors": priors,
        "companies": company_metrics,
        "backtest": backtest,
        "warning": (
            "Honest disclosure: historical OOS Brier score does not meaningfully beat the naive 0.50 coin-flip baseline on this 2-year sample. "
            "Do not claim positive forecasting alpha; treat probabilities as conservative, risk-bounded priors."
        ),
    }
    Path("data/calibration.json").write_text(json.dumps(calibration, indent=2), encoding="utf-8")
    print("=== PURGED WALK-FORWARD CALIBRATION (CROSS-SECTIONAL RANK + PLATT/ISOTONIC) ===")
    print(f"Folds: {len(fold_summaries)} | OOS rows: {len(y_arr)} | Calibrator: {calibration['calibrator_summary']}")
    print(f"OOS Brier: {brier_model:.5f} vs 0.25000 | Brier Skill: {brier_skill_pct:+.2f}% | Acc: {oos_accuracy:.1f}% | LogLoss: {logloss:.5f}")
    print(f"Backtest: Port={backtest['portfolio_total_return_pct']}% vs NIFTY={backtest['nifty_total_return_pct']}% | Sharpe={backtest['portfolio_sharpe']} vs {backtest['nifty_sharpe']} | MaxDD={backtest['portfolio_max_drawdown_pct']}% vs {backtest['nifty_max_drawdown_pct']}%")
    print("Sample priors:", {k: priors[k] for k in list(priors)[:6]})


if __name__ == "__main__":
    main()
