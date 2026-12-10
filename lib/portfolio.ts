import fs from 'fs';
import path from 'path';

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
}

export interface CalibrationData {
  horizon_weeks: number;
  target: string;
  validation_method?: string;
  walk_forward_folds?: number;
  selected_model?: string;
  selected_shrinkage_alpha?: number;
  development_positive_folds?: number;
  development_fold_consistency?: number;
  forecast_eligibility_rule?: string;
  prospective_test?: boolean;
  forecast_eligible?: boolean;
  ece?: number;
  development_metrics?: {
    observations?: number; brier_skill_vs_neutral_pct?: number; brier_score?: number;
    log_loss?: number; accuracy_pct?: number; roc_auc?: number | null; ece?: number;
    reliability_bins?: { bin: string; predicted: number; observed: number; count: number }[];
  } | null;
  candidate_development_results?: Record<string, {
    folds?: { fold: number; test_start_date: string; test_end_date: string; brier_score: number; brier_skill_vs_neutral_pct: number; observations: number }[];
  }>;
  train_samples: number;
  test_samples: number;
  split_date: string;
  test_start_date?: string;
  purge_sessions?: number;
  train_max_label_end_date?: string;
  log_loss?: number;
  accuracy_pct?: number;
  roc_auc?: number | null;
  brier_neutral_50?: number;
  brier_train_base_rate?: number;
  base_rate: number;
  brier_score: number;
  brier_naive: number;
  brier_skill_pct: number;
  feature_weights: Record<string, number>;
  reliability_bins: { bin: string; predicted: number; observed: number; count: number }[];
  priors: Record<string, number>;
  companies: Record<string, CompanyRiskMeta>;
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
}

export interface HistoricalPortfolioRisk {
  sample_size: number;
  start_date: string | null;
  end_date: string | null;
  annualized_volatility_pct: number | null;
  historical_var_95_daily_pct: number | null;
  historical_var_99_daily_pct: number | null;
  historical_cvar_95_daily_pct: number | null;
  historical_cvar_99_daily_pct: number | null;
  parametric_var_95_daily_pct: number | null;
  parametric_var_99_daily_pct: number | null;
  parametric_cvar_95_daily_pct: number | null;
  parametric_cvar_99_daily_pct: number | null;
  historical_max_drawdown_pct: number | null;
  annualized_sharpe_zero_risk_free: number | null;
  risk_free_rate_assumption: number;
  return_methodology: 'buy_and_hold_fixed_shares_cash_zero_return';
  status: 'available' | 'insufficient_history' | 'no_positions';
}

export interface HistoricalClose {
  date: string;
  close: number;
}

export function calculateHistoricalPortfolioRisk(
  positions: Array<{ company: string; weight_pct: number }>,
  prices: Record<string, HistoricalClose[]>,
  minimumObservations = 60,
): HistoricalPortfolioRisk {
  const unavailable: HistoricalPortfolioRisk = {
    sample_size: 0, start_date: null, end_date: null,
    annualized_volatility_pct: null, historical_var_95_daily_pct: null,
    historical_var_99_daily_pct: null, historical_cvar_95_daily_pct: null,
    historical_cvar_99_daily_pct: null, parametric_var_95_daily_pct: null,
    parametric_var_99_daily_pct: null, parametric_cvar_95_daily_pct: null,
    parametric_cvar_99_daily_pct: null, historical_max_drawdown_pct: null,
    annualized_sharpe_zero_risk_free: null, risk_free_rate_assumption: 0,
    return_methodology: 'buy_and_hold_fixed_shares_cash_zero_return',
    status: positions.length === 0 ? 'no_positions' : 'insufficient_history',
  };
  if (positions.length === 0) return unavailable;

  const returnsByCompany = new Map<string, Map<string, number>>();
  for (const position of positions) {
    const series = prices[position.company];
    if (!Array.isArray(series) || series.length < 2) return unavailable;
    const sorted = [...series].filter((row) => Number.isFinite(row.close) && row.close > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    const returns = new Map<string, number>();
    for (let index = 1; index < sorted.length; index++) {
      const previous = sorted[index - 1];
      const current = sorted[index];
      if (current.date <= previous.date) continue;
      returns.set(current.date, current.close / previous.close - 1);
    }
    returnsByCompany.set(position.company, returns);
  }

  // Use common dates only. Missing prices are not silently replaced with zero returns.
  const firstSeries = returnsByCompany.values().next().value as Map<string, number> | undefined;
  if (!firstSeries) return unavailable;
  const commonDates = [...firstSeries.keys()].filter((date) =>
    [...returnsByCompany.values()].every((returns) => returns.has(date))
  ).sort();
  if (commonDates.length < minimumObservations) return unavailable;

  // Buy-and-hold proxy: initial position weights drift with each constituent's
  // daily return. Uninvested cash is assumed to earn 0%; no daily rebalancing is
  // assumed. This avoids silently treating fixed target weights as buy-and-hold.
  let driftingWeights = positions.map((position) => position.weight_pct / 100);
  const portfolioReturns: number[] = [];
  for (const date of commonDates) {
    const dailyConstituentReturns = positions.map((position) =>
      returnsByCompany.get(position.company)?.get(date) ?? 0
    );
    const portfolioReturn = driftingWeights.reduce(
      (sum, weight, index) => sum + weight * dailyConstituentReturns[index], 0
    );
    portfolioReturns.push(portfolioReturn);
    const wealthFactor = Math.max(1e-9, 1 + portfolioReturn);
    driftingWeights = driftingWeights.map((weight, index) =>
      weight * (1 + dailyConstituentReturns[index]) / wealthFactor
    );
  }
  const mean = portfolioReturns.reduce((sum, value) => sum + value, 0) / portfolioReturns.length;
  const variance = portfolioReturns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, portfolioReturns.length - 1);
  const dailyVol = Math.sqrt(variance);
  const sortedReturns = [...portfolioReturns].sort((a, b) => a - b);
  const tailCount95 = Math.max(1, Math.ceil(sortedReturns.length * 0.05));
  const tailCount99 = Math.max(1, Math.ceil(sortedReturns.length * 0.01));
  const tail95 = sortedReturns.slice(0, tailCount95);
  const tail99 = sortedReturns.slice(0, tailCount99);
  const historicalVar95 = Math.max(0, -sortedReturns[Math.max(0, Math.floor((sortedReturns.length - 1) * 0.05))]);
  const historicalVar99 = Math.max(0, -sortedReturns[Math.max(0, Math.floor((sortedReturns.length - 1) * 0.01))]);
  const historicalCvar95 = Math.max(0, -tail95.reduce((sum, value) => sum + value, 0) / tail95.length);
  const historicalCvar99 = Math.max(0, -tail99.reduce((sum, value) => sum + value, 0) / tail99.length);
  // Normal-parametric daily loss estimates. The 0% risk-free assumption is
  // disclosed for Sharpe only; VaR/ES use the empirical daily mean and stdev.
  const z95 = 1.6448536269514722;
  const z99 = 2.3263478740408408;
  const phi95 = Math.exp(-0.5 * z95 * z95) / Math.sqrt(2 * Math.PI);
  const phi99 = Math.exp(-0.5 * z99 * z99) / Math.sqrt(2 * Math.PI);
  const parametricVar95 = Math.max(0, z95 * dailyVol - mean);
  const parametricVar99 = Math.max(0, z99 * dailyVol - mean);
  const parametricCvar95 = Math.max(0, (phi95 / 0.05) * dailyVol - mean);
  const parametricCvar99 = Math.max(0, (phi99 / 0.01) * dailyVol - mean);
  let wealth = 1;
  let peak = 1;
  let maxDrawdown = 0;
  for (const dailyReturn of portfolioReturns) {
    wealth *= Math.max(0, 1 + dailyReturn);
    peak = Math.max(peak, wealth);
    if (peak > 0) maxDrawdown = Math.max(maxDrawdown, (peak - wealth) / peak);
  }
  const annualizedSharpe = dailyVol > 0 ? (mean / dailyVol) * Math.sqrt(252) : null;

  return {
    sample_size: portfolioReturns.length,
    start_date: commonDates[0],
    end_date: commonDates[commonDates.length - 1],
    annualized_volatility_pct: Number((dailyVol * Math.sqrt(252) * 100).toFixed(2)),
    historical_var_95_daily_pct: Number((historicalVar95 * 100).toFixed(2)),
    historical_var_99_daily_pct: Number((historicalVar99 * 100).toFixed(2)),
    historical_cvar_95_daily_pct: Number((historicalCvar95 * 100).toFixed(2)),
    historical_cvar_99_daily_pct: Number((historicalCvar99 * 100).toFixed(2)),
    parametric_var_95_daily_pct: Number((parametricVar95 * 100).toFixed(2)),
    parametric_var_99_daily_pct: Number((parametricVar99 * 100).toFixed(2)),
    parametric_cvar_95_daily_pct: Number((parametricCvar95 * 100).toFixed(2)),
    parametric_cvar_99_daily_pct: Number((parametricCvar99 * 100).toFixed(2)),
    historical_max_drawdown_pct: Number((maxDrawdown * 100).toFixed(2)),
    annualized_sharpe_zero_risk_free: annualizedSharpe === null ? null : Number(annualizedSharpe.toFixed(3)),
    risk_free_rate_assumption: 0,
    return_methodology: 'buy_and_hold_fixed_shares_cash_zero_return',
    status: 'available',
  };
}

export interface PortfolioPlan {
  capital_inr: number;
  invested_pct: number;
  cash_pct: number;
  cash_inr: number;
  portfolio_beta: number;
  expected_annual_vol_pct: number | null;
  expected_vol_methodology: 'historical_aligned_buy_and_hold' | 'independent_constituent_approximation' | 'unavailable';
  historical_risk: HistoricalPortfolioRisk;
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

export function getCalibrationData(): CalibrationData {
  if (cachedCalibration) return cachedCalibration;
  const p = path.join(process.cwd(), 'data', 'calibration.json');
  const raw = fs.readFileSync(p, 'utf-8');
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Calibration artifact must be a JSON object');
  }
  const value = parsed as Record<string, unknown>;
  const requiredNumbers = ['base_rate', 'brier_score', 'brier_naive', 'brier_skill_pct', 'train_samples', 'test_samples'];
  for (const field of requiredNumbers) {
    if (typeof value[field] !== 'number' || !Number.isFinite(value[field])) {
      throw new Error(`Calibration artifact has invalid numeric field: ${field}`);
    }
  }
  if (!value.priors || typeof value.priors !== 'object' || Array.isArray(value.priors)
      || !value.companies || typeof value.companies !== 'object' || Array.isArray(value.companies)
      || !Array.isArray(value.reliability_bins)) {
    throw new Error('Calibration artifact is missing priors, companies or reliability bins');
  }
  for (const [ticker, probability] of Object.entries(value.priors as Record<string, unknown>)) {
    if (typeof probability !== 'number' || !Number.isFinite(probability) || probability < 0 || probability > 1) {
      throw new Error(`Calibration artifact has invalid prior for ${ticker}`);
    }
  }
  for (const [ticker, company] of Object.entries(value.companies as Record<string, unknown>)) {
    if (!company || typeof company !== 'object' || Array.isArray(company)) throw new Error(`Invalid company risk metadata: ${ticker}`);
    const meta = company as Record<string, unknown>;
    for (const field of ['last_close', 'beta', 'annual_vol', 'p_prior']) {
      if (typeof meta[field] !== 'number' || !Number.isFinite(meta[field])) {
        throw new Error(`Invalid ${field} in company risk metadata: ${ticker}`);
      }
    }
  }
  cachedCalibration = parsed as CalibrationData;
  return cachedCalibration;
}

export function buildRiskManagedPortfolio(
  candidates: PortfolioCandidate[],
  capitalInr = 1000000
): PortfolioPlan {
  const cal = getCalibrationData();
  const MAX_POS_PCT = 15.0;
  const MAX_SECTOR_PCT = 35.0;
  const MIN_CASH_PCT = 20.0;
  const MAX_INVESTED_PCT = 100.0 - MIN_CASH_PCT; // 80% max deployed
  const MAX_DD_LIMIT = 12.0;

  const excluded: { company: string; reason: string }[] = [];
  const eligible: {
    cand: PortfolioCandidate;
    meta: CompanyRiskMeta;
    rawScore: number;
  }[] = [];

  for (const cand of candidates) {
    const meta = cal.companies[cand.company];
    if (!meta || meta.last_close <= 0) {
      excluded.push({ company: cand.company, reason: 'No active NSE price feed available' });
      continue;
    }
    if (cand.p_final < 0.52 || cand.direction === 'underperform') {
      excluded.push({
        company: cand.company,
        reason: `Forecast probability ${(cand.p_final * 100).toFixed(1)}% below 52% conviction threshold`,
      });
      continue;
    }
    // Inverse-volatility adjusted edge score (fractional Kelly style)
    const edge = Math.max(0.01, cand.p_final - 0.5);
    const volPenalty = Math.max(0.15, meta.annual_vol);
    const confMult = cand.confidence === 'high' ? 1.15 : cand.confidence === 'medium' ? 1.0 : 0.75;
    const rawScore = (edge / volPenalty) * confMult;
    eligible.push({ cand, meta, rawScore });
  }

  eligible.sort((a, b) => b.rawScore - a.rawScore);

  const totalScore = eligible.reduce((acc, e) => acc + e.rawScore, 0);
  const sectorUsed: Record<string, number> = {};
  let totalInvested = 0;
  const positions: PositionAllocation[] = [];

  for (const item of eligible) {
    if (totalInvested >= MAX_INVESTED_PCT - 0.01) {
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
      excluded.push({
        company: item.cand.company,
        reason: `Sector cap (35% max in ${sector}) reached`,
      });
      continue;
    }

    const proportionalWeight =
      totalScore > 0 ? (item.rawScore / totalScore) * MAX_INVESTED_PCT : MAX_POS_PCT;
    const weightPct = Number(
      Math.min(MAX_POS_PCT, sectorRoom, cashRoom, Math.max(4.0, proportionalWeight)).toFixed(2)
    );

    const allocInr = Math.round((weightPct / 100) * capitalInr);
    const shares = Math.floor(allocInr / item.meta.last_close);

    sectorUsed[sector] = Number((curSector + weightPct).toFixed(2));
    totalInvested = Number((totalInvested + weightPct).toFixed(2));

    positions.push({
      company: item.cand.company,
      sector,
      weight_pct: weightPct,
      capital_inr: allocInr,
      shares,
      last_close: item.meta.last_close,
      p_final: item.cand.p_final,
      beta: item.meta.beta,
      annual_vol_pct: Number((item.meta.annual_vol * 100).toFixed(1)),
      rationale: `Calibrated edge ${((item.cand.p_final - 0.5) * 100).toFixed(1)}% scaled by ${(
        item.meta.annual_vol * 100
      ).toFixed(1)}% annualized vol (Beta ${item.meta.beta})`,
    });
  }

  let cashPct = Number((100 - totalInvested).toFixed(2));
  let cashInr = Math.round((cashPct / 100) * capitalInr);
  let portfolioBeta = 0;
  let expectedAnnualVolPct: number | null = null;

  // 4 deterministic stress scenarios. These are illustrative assumptions, not
  // fitted causal models or observed historical events.
  const scenarios: {
    id: string;
    name: string;
    description: string;
    marketShock: number;
    sectorMult: Record<string, number>;
  }[] = [
    {
      id: 'STRESS-01',
      name: 'RBI +100 bps Rate Hike Shock',
      description: 'Illustrative monetary-tightening scenario affecting Banking, Finance and Auto multiples.',
      marketShock: -6.5,
      sectorMult: { Banking: 1.45, Finance: 1.55, Auto: 1.3, IT: 0.75, Pharma: 0.6 },
    },
    {
      id: 'STRESS-02',
      name: 'Global IT & Export Demand Slump',
      description: 'Illustrative US/EU enterprise spending slowdown affecting Indian exporters.',
      marketShock: -5.0,
      sectorMult: { IT: 2.1, Pharma: 1.2, Banking: 0.85, FMCG: 0.55 },
    },
    {
      id: 'STRESS-03',
      name: 'Crude Oil +30% Supply Shock',
      description: 'Illustrative oil-price increase affecting CAD and margin-sensitive sectors.',
      marketShock: -8.0,
      sectorMult: { Auto: 1.4, Materials: 1.35, 'Energy & Telecom': 0.7, IT: 0.65 },
    },
    {
      id: 'STRESS-04',
      name: 'Sharp Liquidity Drawdown',
      description: 'Illustrative broad-market selloff with increased cross-sector correlation.',
      marketShock: -14.0,
      sectorMult: { Conglomerate: 1.35, Finance: 1.3, FMCG: 0.65, Pharma: 0.7 },
    },
  ];

  const buildStressTests = (): StressScenarioResult[] => scenarios.map((sc) => {
    let pnlPct = 0;
    let worstCompany = 'CASH';
    let worstImpact = 0;
    for (const pos of positions) {
      const sectorMultiplier = sc.sectorMult[pos.sector] ?? 1.0;
      const positionShock = sc.marketShock * pos.beta * sectorMultiplier;
      const contribution = (pos.weight_pct / 100) * positionShock;
      pnlPct += contribution;
      if (contribution < worstImpact) {
        worstImpact = contribution;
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
      max_drawdown_breached: Math.abs(roundedPnlPct) > MAX_DD_LIMIT,
      worst_holding: worstCompany,
    };
  });

  let priceHistory: Record<string, HistoricalClose[]> = {};
  try {
    const pricesPath = path.join(process.cwd(), 'data', 'prices.json');
    const rawPrices = JSON.parse(fs.readFileSync(pricesPath, 'utf-8')) as Record<string, HistoricalClose[]>;
    priceHistory = rawPrices;
  } catch {
    // Missing history is disclosed as insufficient; never fabricate zero volatility.
  }

  let stressTests = buildStressTests();
  let historicalRisk = calculateHistoricalPortfolioRisk(positions, priceHistory);

  // Iteratively reduce exposure when either observed historical drawdown or an
  // illustrative stress loss breaches the policy limit. If history is missing,
  // do not invent a value: the historical-risk guardrail remains explicitly failed.
  for (let iteration = 0; iteration < 8 && positions.length > 0; iteration++) {
    const stressLoss = Math.max(0, ...stressTests.map((scenario) => Math.abs(Math.min(0, scenario.portfolio_pnl_pct))));
    const observedDrawdown = historicalRisk.historical_max_drawdown_pct;
    const riskToScale = Math.max(stressLoss, observedDrawdown ?? Number.POSITIVE_INFINITY);
    if (Number.isFinite(riskToScale) && riskToScale <= MAX_DD_LIMIT) break;
    if (!Number.isFinite(riskToScale)) break;

    const scale = Math.max(0.05, Math.min(0.95, (MAX_DD_LIMIT / riskToScale) * 0.97));
    for (const position of positions) {
      position.weight_pct = Number((position.weight_pct * scale).toFixed(2));
      position.capital_inr = Math.round((position.weight_pct / 100) * capitalInr);
      position.shares = Math.floor(position.capital_inr / position.last_close);
    }
    for (let index = positions.length - 1; index >= 0; index--) {
      if (positions[index].weight_pct < 0.25 || positions[index].shares <= 0) positions.splice(index, 1);
    }

    totalInvested = Number(positions.reduce((sum, position) => sum + position.weight_pct, 0).toFixed(2));
    for (const sector of Object.keys(sectorUsed)) delete sectorUsed[sector];
    for (const position of positions) {
      sectorUsed[position.sector] = Number(((sectorUsed[position.sector] ?? 0) + position.weight_pct).toFixed(2));
    }
    cashPct = Number((100 - totalInvested).toFixed(2));
    cashInr = Math.round((cashPct / 100) * capitalInr);
    stressTests = buildStressTests();
    historicalRisk = calculateHistoricalPortfolioRisk(positions, priceHistory);
  }

  portfolioBeta = Number(
    positions.reduce((acc, position) => acc + (position.weight_pct / 100) * position.beta, 0).toFixed(3)
  );
  const expectedVolMethodology: PortfolioPlan['expected_vol_methodology'] =
    historicalRisk.status === 'available' && historicalRisk.annualized_volatility_pct !== null
      ? 'historical_aligned_buy_and_hold'
      : positions.length > 0 ? 'independent_constituent_approximation' : 'unavailable';
  expectedAnnualVolPct = expectedVolMethodology === 'historical_aligned_buy_and_hold'
    ? historicalRisk.annualized_volatility_pct
    : positions.length > 0
      ? Number((Math.sqrt(positions.reduce(
          (acc, position) => acc + Math.pow((position.weight_pct / 100) * (position.annual_vol_pct / 100), 2), 0
        )) * 100).toFixed(2))
      : null;

  const maxPosActual = positions.reduce((m, p) => Math.max(m, p.weight_pct), 0);
  const maxSecActual = Object.values(sectorUsed).reduce((m, v) => Math.max(m, v), 0);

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
      rule: 'Worst Illustrative Stress Loss (≤ 12.0%)',
      status: `${Math.max(0, ...stressTests.map((scenario) => Math.abs(Math.min(0, scenario.portfolio_pnl_pct)))).toFixed(2)}%`,
      ok: Math.max(0, ...stressTests.map((scenario) => Math.abs(Math.min(0, scenario.portfolio_pnl_pct)))) <= MAX_DD_LIMIT + 0.01,
    },
    {
      rule: 'Historical Maximum Drawdown (≤ 12.0%)',
      status: historicalRisk.status === 'no_positions'
        ? '0.00% (100% cash — no qualifying equity positions)'
        : historicalRisk.historical_max_drawdown_pct === null
        ? 'Unavailable — insufficient aligned price history'
        : `${historicalRisk.historical_max_drawdown_pct.toFixed(2)}% observed`,
      ok: historicalRisk.status === 'no_positions'
        || (historicalRisk.status === 'available'
          && historicalRisk.historical_max_drawdown_pct !== null
          && historicalRisk.historical_max_drawdown_pct <= MAX_DD_LIMIT + 0.01),
    },
  ];

  return {
    capital_inr: capitalInr,
    invested_pct: totalInvested,
    cash_pct: cashPct,
    cash_inr: cashInr,
    portfolio_beta: portfolioBeta,
    expected_annual_vol_pct: expectedAnnualVolPct,
    expected_vol_methodology: expectedVolMethodology,
    historical_risk: historicalRisk,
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