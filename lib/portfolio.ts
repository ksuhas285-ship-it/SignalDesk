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
  train_samples: number;
  test_samples: number;
  split_date: string;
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

export interface PortfolioPlan {
  capital_inr: number;
  invested_pct: number;
  cash_pct: number;
  cash_inr: number;
  portfolio_beta: number;
  expected_annual_vol_pct: number;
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
  cachedCalibration = JSON.parse(raw) as CalibrationData;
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

  const cashPct = Number((100 - totalInvested).toFixed(2));
  const cashInr = Math.round((cashPct / 100) * capitalInr);

  const portfolioBeta = Number(
    positions.reduce((acc, p) => acc + (p.weight_pct / 100) * p.beta, 0).toFixed(3)
  );
  const expectedAnnualVolPct = Number(
    (
      Math.sqrt(
        positions.reduce(
          (acc, p) => acc + Math.pow((p.weight_pct / 100) * (p.annual_vol_pct / 100), 2),
          0
        )
      ) *
      1.35 *
      100
    ).toFixed(2)
  );

  // 4 Deterministic Institutional Stress Scenarios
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
      description: 'Sudden monetary tightening pressuring Banking, Finance & Auto multiples',
      marketShock: -6.5,
      sectorMult: { Banking: 1.45, Finance: 1.55, Auto: 1.3, IT: 0.75, Pharma: 0.6 },
    },
    {
      id: 'STRESS-02',
      name: 'Global IT & Export Demand Slump',
      description: 'US/EU enterprise spending freeze hitting Indian IT exporters',
      marketShock: -5.0,
      sectorMult: { IT: 2.1, Pharma: 1.2, Banking: 0.85, FMCG: 0.55 },
    },
    {
      id: 'STRESS-03',
      name: 'Crude Oil +30% Supply Shock',
      description: 'Geopolitical oil spike widening CAD and squeezing margin-sensitive sectors',
      marketShock: -8.0,
      sectorMult: { Auto: 1.4, Materials: 1.35, 'Energy & Telecom': 0.7, IT: 0.65 },
    },
    {
      id: 'STRESS-04',
      name: '2020-Style Sharp Liquidity Drawdown',
      description: 'Broad-based FII outflow with correlation spiking across Nifty constituents',
      marketShock: -14.0,
      sectorMult: { Conglomerate: 1.35, Finance: 1.3, FMCG: 0.65, Pharma: 0.7 },
    },
  ];

  const stressTests: StressScenarioResult[] = scenarios.map((sc) => {
    let pnlPct = 0;
    let worstCompany = 'CASH';
    let worstImpact = 0;

    for (const pos of positions) {
      const sMult = sc.sectorMult[pos.sector] ?? 1.0;
      const posShock = sc.marketShock * pos.beta * sMult;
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
      max_drawdown_breached: Math.abs(roundedPnlPct) > MAX_DD_LIMIT,
      worst_holding: worstCompany,
    };
  });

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
      rule: 'Rate-Hike & Sector Shock Drawdown (< 12.0%)',
      status: `${Math.abs(stressTests[0].portfolio_pnl_pct).toFixed(2)}% Est. DD`,
      ok: Math.abs(stressTests[0].portfolio_pnl_pct) <= MAX_DD_LIMIT,
    },
  ];

  return {
    capital_inr: capitalInr,
    invested_pct: totalInvested,
    cash_pct: cashPct,
    cash_inr: cashInr,
    portfolio_beta: portfolioBeta,
    expected_annual_vol_pct: expectedAnnualVolPct,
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