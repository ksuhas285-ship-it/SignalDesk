import fs from 'fs';
import path from 'path';
import type { PriceBar } from './types';

export interface DriverContribution {
  feature: string;
  label: string;
  rank_pct: number;
  contribution_pp: number;
}

export interface CompanyRiskMeta {
  company: string;
  sector: string;
  last_close: number;
  last_date: string;
  beta: number;
  annual_vol: number;
  mom_20d_pct: number;
  rel_mom_20d_pct: number;
  p_prior: number;
  drivers?: DriverContribution[];
}

export interface BacktestPoint {
  date: string;
  portfolio_nav: number;
  nifty_nav: number;
  drawdown_pct: number;
  nifty_drawdown_pct: number;
}

export interface WalkForwardBacktest {
  start_date: string;
  end_date: string;
  trading_sessions: number;
  rebalance_count: number;
  portfolio_total_return_pct: number;
  nifty_total_return_pct: number;
  portfolio_ann_return_pct: number;
  nifty_ann_return_pct: number;
  portfolio_ann_vol_pct: number;
  nifty_ann_vol_pct: number;
  portfolio_sharpe: number;
  nifty_sharpe: number;
  portfolio_sortino: number;
  portfolio_max_drawdown_pct: number;
  nifty_max_drawdown_pct: number;
  drawdown_reduction_pct: number;
  equity_curve: BacktestPoint[];
  note: string;
}

export interface CalibrationData {
  horizon_weeks: number;
  target: string;
  train_samples: number;
  test_samples: number;
  split_date: string;
  last_test_date?: string;
  base_rate: number;
  brier_score: number;
  brier_naive: number;
  brier_skill_pct: number;
  oos_accuracy_pct?: number;
  log_loss?: number;
  roc_auc?: number;
  ece_10_bin?: number;
  model_comparison?: Record<string, unknown>;
  regime_metrics?: Record<string, unknown>;
  purge_gap_sessions?: number;
  calibrator_summary?: string;
  walk_forward_folds?: {
    test_start: string;
    test_end: string;
    train_rows: number;
    test_rows: number;
    purge_sessions: number;
    calibrator?: string;
    brier?: number;
    accuracy_pct?: number;
    logistic?: Record<string, unknown>;
    random_forest?: Record<string, unknown>;
    train_last_feature_date?: string;
    last_training_label_end_date?: string;
    purge_invariant_pass?: boolean;
  }[];
  generated_at?: string;
  source?: string;
  method?: string;
  warning?: string;
  feature_weights?: Record<string, number>;
  reliability_bins: { bin: string; predicted: number; observed: number; count: number }[];
  priors: Record<string, number>;
  companies: Record<string, CompanyRiskMeta>;
  backtest?: WalkForwardBacktest;
}

export interface PortfolioCandidate {
  company: string;
  p_final: number;
  confidence: 'low' | 'medium' | 'high';
  direction: 'outperform' | 'underperform' | 'neutral';
}

export interface PositionAllocation {
  company: string;
  sector: string;
  weight_pct: number;
  active_tilt_pct: number;
  capital_inr: number;
  shares: number;
  last_close: number;
  p_final: number;
  beta: number;
  annual_vol_pct: number;
  rationale: string;
}

export interface StressScenarioResult {
  id: string;
  name: string;
  description: string;
  market_shock_pct: number;
  portfolio_pnl_pct: number;
  portfolio_pnl_inr: number;
  max_drawdown_breached: boolean;
  worst_holding: string;
  is_live_shock?: boolean;
}

export interface LiveShockScenarioInput {
  id?: string;
  name: string;
  description: string;
  marketShockPct: number;
  sectorMult: Record<string, number>;
  companyShockPct?: Record<string, number>;
}

export interface PortfolioPlan {
  capital_inr: number;
  invested_pct: number;
  cash_pct: number;
  cash_inr: number;
  portfolio_beta: number;
  expected_annual_vol_pct: number;
  vol_method: 'empirical-covariance' | 'fallback-diagonal';
  var_95_20d_pct: number;
  cvar_95_20d_pct: number;
  var_99_20d_pct: number;
  cvar_99_20d_pct: number;
  binding_limit: string;
  guardrails: {
    max_single_position_pct: number;
    max_sector_pct: number;
    min_cash_buffer_pct: number;
    max_drawdown_limit_pct: number;
    all_passed: boolean;
    checks: { rule: string; status: string; ok: boolean }[];
  };
  sector_weights: Record<string, number>;
  positions: PositionAllocation[];
  excluded: { company: string; reason: string }[];
  stress_tests: StressScenarioResult[];
  disclaimer: string;
}

let cachedCalibration: CalibrationData | null = null;
let cachedReturnSeries: Record<string, Map<string, number>> | null = null;

export function getCalibrationData(): CalibrationData {
  if (cachedCalibration) return cachedCalibration;
  const p = path.join(process.cwd(), 'data', 'calibration.json');
  const raw = fs.readFileSync(p, 'utf-8');
  cachedCalibration = JSON.parse(raw) as CalibrationData;
  return cachedCalibration;
}

function getDailyReturnSeries(): Record<string, Map<string, number>> {
  if (cachedReturnSeries) return cachedReturnSeries;
  const p = path.join(process.cwd(), 'data', 'prices.json');
  const out: Record<string, Map<string, number>> = {};
  if (!fs.existsSync(p)) {
    cachedReturnSeries = out;
    return out;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf-8')) as Record<string, PriceBar[]>;
    for (const [ticker, bars] of Object.entries(raw)) {
      if (!Array.isArray(bars) || bars.length < 30) continue;
      const map = new Map<string, number>();
      for (let i = 1; i < bars.length; i++) {
        const prev = bars[i - 1].close;
        const curr = bars[i].close;
        if (prev > 0 && Number.isFinite(curr)) {
          map.set(bars[i].date, curr / prev - 1);
        }
      }
      out[ticker] = map;
    }
  } catch {
    // Non-fatal fallback
  }
  cachedReturnSeries = out;
  return out;
}

export interface HoldingRiskMetrics {
  company: string;
  sample_size: number;
  sharpe_zero_rf: number | null;
  max_drawdown_pct: number | null;
}

/** Historical holding metrics from the local daily return snapshot. Sharpe assumes a zero risk-free rate. */
export function getHoldingRiskMetrics(company: string): HoldingRiskMetrics {
  const returns = getDailyReturnSeries()[company.toUpperCase()];
  if (!returns || returns.size < 20) return { company: company.toUpperCase(), sample_size: returns?.size ?? 0, sharpe_zero_rf: null, max_drawdown_pct: null };
  const values = [...returns.values()].slice(-252).filter(Number.isFinite);
  if (values.length < 20) return { company: company.toUpperCase(), sample_size: values.length, sharpe_zero_rf: null, max_drawdown_pct: null };
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, values.length - 1);
  const dailyStd = Math.sqrt(variance);
  const sharpe = dailyStd > 0 ? (mean / dailyStd) * Math.sqrt(252) : null;
  let nav = 1;
  let peak = 1;
  let maxDrawdown = 0;
  for (const dailyReturn of values) {
    nav *= 1 + dailyReturn;
    peak = Math.max(peak, nav);
    if (peak > 0) maxDrawdown = Math.min(maxDrawdown, (nav / peak) - 1);
  }
  return {
    company: company.toUpperCase(),
    sample_size: values.length,
    sharpe_zero_rf: sharpe === null ? null : Number(sharpe.toFixed(2)),
    max_drawdown_pct: Number((maxDrawdown * 100).toFixed(2)),
  };
}

function computeEmpiricalRiskMetrics(positions: PositionAllocation[]): {
  annVolPct: number;
  var95_20dPct: number;
  cvar95_20dPct: number;
  var99_20dPct: number;
  cvar99_20dPct: number;
  method: 'empirical-covariance' | 'fallback-diagonal';
} {
  if (!positions.length) {
    return { annVolPct: 0, var95_20dPct: 0, cvar95_20dPct: 0, var99_20dPct: 0, cvar99_20dPct: 0, method: 'empirical-covariance' };
  }

  const seriesMap = getDailyReturnSeries();
  const available = positions.filter((p) => seriesMap[p.company] && seriesMap[p.company].size >= 60);

  if (available.length === positions.length) {
    // Find common trailing dates across all held positions (up to 120 sessions)
    const firstDates = [...seriesMap[positions[0].company].keys()];
    const commonDates = firstDates
      .filter((d) => positions.every((pos) => seriesMap[pos.company].has(d)))
      .slice(-120);

    if (commonDates.length >= 40) {
      const n = positions.length;
      const T = commonDates.length;
      const weights = positions.map((p) => p.weight_pct / 100);
      const matrix: number[][] = positions.map((p) =>
        commonDates.map((d) => seriesMap[p.company].get(d) ?? 0)
      );
      const means = matrix.map((arr) => arr.reduce((a, b) => a + b, 0) / T);

      // True empirical covariance matrix Σ
      let portDailyVar = 0;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          let cov = 0;
          for (let t = 0; t < T; t++) {
            cov += (matrix[i][t] - means[i]) * (matrix[j][t] - means[j]);
          }
          cov /= Math.max(1, T - 1);
          portDailyVar += weights[i] * weights[j] * cov;
        }
      }

      const annVolPct = Number((Math.sqrt(Math.max(0, portDailyVar) * 252) * 100).toFixed(2));

      // Empirical portfolio daily return series for historical 95% VaR & CVaR (scaled to 20d horizon)
      const portDailyRets: number[] = [];
      for (let t = 0; t < T; t++) {
        let r = 0;
        for (let i = 0; i < n; i++) r += weights[i] * matrix[i][t];
        portDailyRets.push(r);
      }
      const sorted = [...portDailyRets].sort((a, b) => a - b);
      const tailCount = Math.max(1, Math.floor(sorted.length * 0.05));
      const dailyVar95 = Math.abs(Math.min(0, sorted[tailCount - 1]));
      const dailyCvar95 = Math.abs(
        Math.min(0, sorted.slice(0, tailCount).reduce((a, b) => a + b, 0) / tailCount)
      );
      const tailCount99 = Math.max(1, Math.floor(sorted.length * 0.01));
      const dailyVar99 = Math.abs(Math.min(0, sorted[tailCount99 - 1]));
      const dailyCvar99 = Math.abs(Math.min(0, sorted.slice(0, tailCount99).reduce((a, b) => a + b, 0) / tailCount99));
      const horizonScale = Math.sqrt(20);
      return {
        annVolPct,
        var95_20dPct: Number((dailyVar95 * horizonScale * 100).toFixed(2)),
        cvar95_20dPct: Number((dailyCvar95 * horizonScale * 100).toFixed(2)),
        var99_20dPct: Number((dailyVar99 * horizonScale * 100).toFixed(2)),
        cvar99_20dPct: Number((dailyCvar99 * horizonScale * 100).toFixed(2)),
        method: 'empirical-covariance',
      };
    }
  }

  // Fallback diagonal estimate if custom tickers lack local price history
  const diagVol = Math.sqrt(
    positions.reduce((acc, p) => acc + Math.pow((p.weight_pct / 100) * (p.annual_vol_pct / 100), 2), 0)
  );
  const annVolPct = Number((diagVol * 100).toFixed(2));
  const var20d = diagVol * Math.sqrt(20 / 252) * 1.645 * 100;
  const cvar20d = diagVol * Math.sqrt(20 / 252) * 2.063 * 100;
  const var99_20d = diagVol * Math.sqrt(20 / 252) * 2.326 * 100;
  const cvar99_20d = diagVol * Math.sqrt(20 / 252) * 2.665 * 100;
  return {
    annVolPct,
    var95_20dPct: Number(var20d.toFixed(2)),
    cvar95_20dPct: Number(cvar20d.toFixed(2)),
    var99_20dPct: Number(var99_20d.toFixed(2)),
    cvar99_20dPct: Number(cvar99_20d.toFixed(2)),
    method: 'fallback-diagonal',
  };
}

export function buildRiskManagedPortfolio(
  candidates: PortfolioCandidate[],
  capitalInr = 1000000,
  liveMeta: Record<string, CompanyRiskMeta> = {},
  injectedShock?: LiveShockScenarioInput
): PortfolioPlan {
  const cal = getCalibrationData();
  const MAX_POS_PCT = 15.0;
  const MAX_SECTOR_PCT = 35.0;
  const MIN_CASH_PCT = 20.0;
  const MAX_INVESTED_PCT = 100.0 - MIN_CASH_PCT; // 80% max deployed
  const MAX_DD_LIMIT = 12.0;
  const MIN_POSITIONS = 5;

  const excluded: { company: string; reason: string }[] = [];
  const priced: { cand: PortfolioCandidate; meta: CompanyRiskMeta }[] = [];

  for (const cand of candidates) {
    const meta = liveMeta[cand.company] ?? cal.companies[cand.company];
    if (!meta || meta.last_close <= 0) {
      excluded.push({ company: cand.company, reason: 'No active NSE price feed available' });
      continue;
    }
    priced.push({ cand, meta });
  }

  // Explicitly exclude high-conviction underperformers (p_final <= 0.45 or explicit underperform when >=5 others remain)
  const sortedByProb = [...priced].sort((a, b) => b.cand.p_final - a.cand.p_final);
  const eligible: { cand: PortfolioCandidate; meta: CompanyRiskMeta; rawScore: number; rankPct: number }[] = [];
  const nonUnderperform = sortedByProb.filter(
    (item) => item.cand.direction !== 'underperform' && item.cand.p_final >= 0.46
  );

  // Never empty: use non-underperformers if >= MIN_POSITIONS, otherwise fill from highest-ranked priced candidates
  // unless the caller passed fewer than 5 candidates where explicit underperformers should still be excluded
  const pool =
    nonUnderperform.length >= Math.min(MIN_POSITIONS, sortedByProb.length)
      ? nonUnderperform
      : sortedByProb.length >= MIN_POSITIONS
      ? sortedByProb.slice(0, Math.max(MIN_POSITIONS, nonUnderperform.length))
      : nonUnderperform;

  const poolSet = new Set(pool.map((x) => x.cand.company));
  for (const item of sortedByProb) {
    if (!poolSet.has(item.cand.company)) {
      excluded.push({
        company: item.cand.company,
        reason: `Excluded on weak conviction (${(item.cand.p_final * 100).toFixed(1)}% / ${item.cand.direction})`,
      });
    }
  }

  const N = pool.length;
  const equalWeightBenchmarkPct = N > 0 ? MAX_INVESTED_PCT / N : 0;

  // Rank-based active tilts versus benchmark, scaled by inverse volatility
  pool.forEach((item, idx) => {
    const rankPct = N > 1 ? 1 - idx / (N - 1) : 1.0; // 1.0 for top-ranked, 0.0 for lowest in pool
    const tiltFactor = 0.65 + 0.7 * rankPct; // 0.65x to 1.35x benchmark tilt
    const probBoost = Math.max(0, item.cand.p_final - 0.5) * 4.0;
    const volPenalty = Math.max(0.15, item.meta.annual_vol);
    const confMult = item.cand.confidence === 'high' ? 1.1 : item.cand.confidence === 'medium' ? 1.0 : 0.9;
    const rawScore = ((tiltFactor + probBoost) / volPenalty) * confMult;
    eligible.push({ cand: item.cand, meta: item.meta, rawScore, rankPct });
  });

  eligible.sort((a, b) => b.rawScore - a.rawScore);

  const totalScore = eligible.reduce((acc, e) => acc + e.rawScore, 0);
  const sectorUsed: Record<string, number> = {};
  let totalInvested = 0;
  const positions: PositionAllocation[] = [];
  let bindingLimit = 'Minimum 20% Cash Reserve (80% Deployment Cap)';
  let sectorCapHit = false;
  let posCapHit = false;

  for (const item of eligible) {
    if (totalInvested >= MAX_INVESTED_PCT - 0.05) {
      excluded.push({
        company: item.cand.company,
        reason: 'Minimum 20% portfolio cash reserve cap reached',
      });
      continue;
    }

    const sector = item.meta.sector;
    const curSector = sectorUsed[sector] ?? 0;
    const sectorRoom = Math.max(0, MAX_SECTOR_PCT - curSector);
    const cashRoom = Math.max(0, MAX_INVESTED_PCT - totalInvested);

    if (sectorRoom < 2.0) {
      sectorCapHit = true;
      excluded.push({
        company: item.cand.company,
        reason: `Sector cap (35% max in ${sector}) reached`,
      });
      continue;
    }

    const proportionalWeight =
      totalScore > 0 ? (item.rawScore / totalScore) * MAX_INVESTED_PCT : MAX_POS_PCT;
    if (proportionalWeight > MAX_POS_PCT) posCapHit = true;
    if (proportionalWeight > sectorRoom) sectorCapHit = true;

    const weightPct = Number(
      Math.min(MAX_POS_PCT, sectorRoom, cashRoom, Math.max(4.0, proportionalWeight)).toFixed(2)
    );

    const targetAllocInr = Math.round((weightPct / 100) * capitalInr);
    const shares = Math.floor(targetAllocInr / item.meta.last_close);
    if (shares < 1) {
      excluded.push({
        company: item.cand.company,
        reason: 'Allocation is below the cost of one whole share at the latest available price.',
      });
      continue;
    }

    const actualAllocInr = Number((shares * item.meta.last_close).toFixed(2));
    const actualWeightPct = Number(((actualAllocInr / capitalInr) * 100).toFixed(4));
    const activeTiltPct = Number((actualWeightPct - equalWeightBenchmarkPct).toFixed(2));

    sectorUsed[sector] = Number((curSector + actualWeightPct).toFixed(4));
    totalInvested = Number((totalInvested + actualWeightPct).toFixed(4));

    positions.push({
      company: item.cand.company,
      sector,
      weight_pct: actualWeightPct,
      active_tilt_pct: activeTiltPct,
      capital_inr: actualAllocInr,
      shares,
      last_close: item.meta.last_close,
      p_final: item.cand.p_final,
      beta: item.meta.beta,
      annual_vol_pct: Number((item.meta.annual_vol * 100).toFixed(1)),
      rationale: `Rank-tilt ${(activeTiltPct >= 0 ? '+' : '') + activeTiltPct.toFixed(1)}% vs eq-wt | Prob ${(
        item.cand.p_final * 100
      ).toFixed(1)}% | Vol ${(item.meta.annual_vol * 100).toFixed(1)}% (Beta ${item.meta.beta})`,
    });
  }

  let cashPct = Number((100 - totalInvested).toFixed(4));
  let cashInr = Math.round(capitalInr - positions.reduce((sum, pos) => sum + pos.capital_inr, 0));
  let portfolioBeta = Number(
    positions.reduce((acc, p) => acc + (p.weight_pct / 100) * p.beta, 0).toFixed(3)
  );

  // Historical Stress Windows (2020 COVID, 2022 Rate Tightening) + Macro Scenarios + Optional Live Shock
  const scenarios: {
    id: string;
    name: string;
    description: string;
    marketShock: number;
    sectorMult: Record<string, number>;
    companyShockPct?: Record<string, number>;
    isLive?: boolean;
  }[] = [
    {
      id: 'HIST-2020',
      name: '2020 COVID Liquidity Crash Window',
      description: 'Historical March 2020-style sharp FII outflow & correlation spike across NIFTY 50',
      marketShock: -14.0,
      sectorMult: { Conglomerate: 1.35, Finance: 1.35, Banking: 1.25, Auto: 1.2, FMCG: 0.65, Pharma: 0.65 },
    },
    {
      id: 'HIST-2022',
      name: '2022 RBI + Fed Rate Tightening Cycle',
      description: 'Historical 2022 monetary tightening pressuring growth multiples, IT & rate-sensitives',
      marketShock: -8.5,
      sectorMult: { Finance: 1.45, Banking: 1.35, IT: 1.4, Auto: 1.2, FMCG: 0.7, Pharma: 0.75 },
    },
    {
      id: 'STRESS-OIL',
      name: 'Crude Oil +30% Supply Shock',
      description: 'Geopolitical oil spike widening India CAD and squeezing margin-sensitive sectors',
      marketShock: -7.5,
      sectorMult: { Auto: 1.4, Materials: 1.35, 'Energy & Telecom': 0.7, IT: 0.65 },
    },
    {
      id: 'STRESS-IT',
      name: 'Global IT & Export Demand Slump',
      description: 'US/EU enterprise spending freeze hitting Indian IT exporters',
      marketShock: -5.5,
      sectorMult: { IT: 2.0, Pharma: 1.15, Banking: 0.85, FMCG: 0.55 },
    },
  ];

  if (injectedShock) {
    scenarios.unshift({
      id: injectedShock.id ?? 'LIVE-SHOCK',
      name: `Live Shock: ${injectedShock.name}`,
      description: injectedShock.description,
      marketShock: injectedShock.marketShockPct,
      sectorMult: injectedShock.sectorMult,
      companyShockPct: injectedShock.companyShockPct,
      isLive: true,
    });
  }

  const calculateStressTests = (): StressScenarioResult[] =>
    scenarios.map((sc) => {
      let pnlPct = 0;
      let worstCompany = 'CASH';
      let worstImpact = 0;

      for (const pos of positions) {
        let posShock: number;
        if (sc.companyShockPct && sc.companyShockPct[pos.company] !== undefined) {
          posShock = sc.companyShockPct[pos.company];
        } else {
          const sMult = sc.sectorMult[pos.sector] ?? 1.0;
          posShock = sc.marketShock * pos.beta * sMult;
        }
        const contrib = (pos.weight_pct / 100) * posShock;
        pnlPct += contrib;
        if (contrib < worstImpact) {
          worstImpact = contrib;
          worstCompany = pos.company;
        }
      }

      const roundedPnlPct = Number(pnlPct.toFixed(2));
      return {
        id: sc.id,
        name: sc.name,
        description: sc.description,
        market_shock_pct: sc.marketShock,
        portfolio_pnl_pct: roundedPnlPct,
        portfolio_pnl_inr: Math.round((roundedPnlPct / 100) * capitalInr),
        max_drawdown_breached: Math.abs(Math.min(0, roundedPnlPct)) > MAX_DD_LIMIT,
        worst_holding: worstCompany,
        ...(sc.isLive ? { is_live_shock: true } : {}),
      };
    });

  let stressTests = calculateStressTests();
  let drawdownGuardBound = false;

  const worstInitialLoss = Math.max(
    0,
    ...stressTests.map((test) => Math.abs(Math.min(0, test.portfolio_pnl_pct)))
  );
  if (worstInitialLoss > MAX_DD_LIMIT) {
    drawdownGuardBound = true;
    const scale = MAX_DD_LIMIT / worstInitialLoss;
    for (const position of positions) {
      const targetWeight = position.weight_pct * scale;
      const targetCapital = Math.floor((targetWeight / 100) * capitalInr);
      position.shares = Math.floor(targetCapital / position.last_close);
      position.capital_inr = Number((position.shares * position.last_close).toFixed(2));
      position.weight_pct = Number(((position.capital_inr / capitalInr) * 100).toFixed(4));
      position.rationale += ` | Scaled ${(scale * 100).toFixed(0)}% for 12% stress guard`;
    }
    for (const sector of Object.keys(sectorUsed)) delete sectorUsed[sector];
    for (let i = positions.length - 1; i >= 0; i--) {
      if (positions[i].shares < 1 || positions[i].capital_inr <= 0) {
        excluded.push({
          company: positions[i].company,
          reason: 'Removed after drawdown guard scaling left less than one whole share.',
        });
        positions.splice(i, 1);
      }
    }
    totalInvested = 0;
    for (const position of positions) {
      sectorUsed[position.sector] = Number(((sectorUsed[position.sector] ?? 0) + position.weight_pct).toFixed(4));
      totalInvested = Number((totalInvested + position.weight_pct).toFixed(4));
    }
    stressTests = calculateStressTests();
    cashPct = Number((100 - totalInvested).toFixed(4));
    cashInr = Math.round(capitalInr - positions.reduce((sum, pos) => sum + pos.capital_inr, 0));
    portfolioBeta = Number(
      positions.reduce((acc, position) => acc + (position.weight_pct / 100) * position.beta, 0).toFixed(3)
    );
  }

  const empiricalRisk = computeEmpiricalRiskMetrics(positions);
  const maxPosActual = positions.reduce((m, p) => Math.max(m, p.weight_pct), 0);
  const maxSecActual = Object.values(sectorUsed).reduce((m, v) => Math.max(m, v), 0);
  const worstStressLoss = Math.max(
    0,
    ...stressTests.map((test) => Math.abs(Math.min(0, test.portfolio_pnl_pct)))
  );

  if (drawdownGuardBound) {
    bindingLimit = `12.0% Stress Drawdown Guard (active scaling applied; worst loss ${worstStressLoss.toFixed(2)}%)`;
  } else if (sectorCapHit) {
    bindingLimit = `35.0% Sector Concentration Cap (max sector ${maxSecActual.toFixed(1)}%)`;
  } else if (posCapHit) {
    bindingLimit = `15.0% Single-Stock Cap (max stock ${maxPosActual.toFixed(1)}%)`;
  } else {
    bindingLimit = `20.0% Minimum Cash Reserve (${cashPct.toFixed(1)}% cash retained)`;
  }

  const checks = [
    {
      rule: 'Single Position Cap (≤ 15.0%)',
      status: `Max ${maxPosActual.toFixed(1)}%`,
      ok: maxPosActual <= MAX_POS_PCT + 0.01,
    },
    {
      rule: 'Sector Concentration Cap (≤ 35.0%)',
      status: `Max ${maxSecActual.toFixed(1)}%`,
      ok: maxSecActual <= MAX_SECTOR_PCT + 0.01,
    },
    {
      rule: 'Minimum Cash Liquidity Buffer (≥ 20.0%)',
      status: `${cashPct.toFixed(1)}% Cash`,
      ok: cashPct >= MIN_CASH_PCT - 0.01,
    },
    {
      rule: 'Worst Configured Stress Drawdown (≤ 12.0%)',
      status: `${worstStressLoss.toFixed(2)}% worst-case loss`,
      ok: worstStressLoss <= MAX_DD_LIMIT + 0.02,
    },
  ];

  return {
    capital_inr: capitalInr,
    invested_pct: Number(totalInvested.toFixed(2)),
    cash_pct: Number(cashPct.toFixed(2)),
    cash_inr: cashInr,
    portfolio_beta: portfolioBeta,
    expected_annual_vol_pct: empiricalRisk.annVolPct,
    vol_method: empiricalRisk.method,
    var_95_20d_pct: empiricalRisk.var95_20dPct,
    cvar_95_20d_pct: empiricalRisk.cvar95_20dPct,
    var_99_20d_pct: empiricalRisk.var99_20dPct,
    cvar_99_20d_pct: empiricalRisk.cvar99_20dPct,
    binding_limit: bindingLimit,
    guardrails: {
      max_single_position_pct: MAX_POS_PCT,
      max_sector_pct: MAX_SECTOR_PCT,
      min_cash_buffer_pct: MIN_CASH_PCT,
      max_drawdown_limit_pct: MAX_DD_LIMIT,
      all_passed: checks.every((c) => c.ok),
      checks,
    },
    sector_weights: sectorUsed,
    positions,
    excluded,
    stress_tests: stressTests,
    disclaimer:
      'EDUCATIONAL PAPER PORTFOLIO ONLY: Simulated allocation for research demonstration. Not SEBI-registered investment advice; no guaranteed returns.',
  };
}
