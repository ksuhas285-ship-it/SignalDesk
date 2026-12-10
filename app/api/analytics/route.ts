import { NextResponse } from 'next/server';
import { getHoldingRiskMetrics, type HoldingRiskMetrics } from '@/lib/portfolio';
import { computeTransmissionDelta } from '@/lib/shock';


const SECTORS = ['Banking', 'IT', 'Pharma', 'Auto', 'FMCG', 'Energy', 'Metals'] as const;
type Scenario = 'rate_hike' | 'rate_hike_50' | 'oil_spike' | 'fii_outflow';
const FII_OUTFLOW_ASSUMPTIONS: Record<(typeof SECTORS)[number], number> = {
  Banking: -0.045, IT: -0.025, Pharma: -0.02, Auto: -0.04,
  FMCG: -0.015, Energy: -0.035, Metals: -0.05,
};

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get('view') === 'holdings') {
    const raw = url.searchParams.get('companies') ?? '';
    const companies = [...new Set(raw.split(',').map((value) => value.trim().toUpperCase()).filter((value) => /^[A-Z0-9]{2,24}$/.test(value)))].slice(0, 20);
    const holdings: HoldingRiskMetrics[] = companies.map(getHoldingRiskMetrics);
    return NextResponse.json({ holdings, disclosure: 'Historical daily returns from the packaged price snapshot. Sharpe assumes a zero risk-free rate. Missing sample history is reported as unavailable.' }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const scenario = (url.searchParams.get('scenario') ?? 'rate_hike') as Scenario;
  if (!['rate_hike', 'rate_hike_50', 'oil_spike', 'fii_outflow'].includes(scenario)) {
    return NextResponse.json({ error: 'Unsupported scenario' }, { status: 400 });
  }
  const sensitivity = SECTORS.map((sector) => {
    const delta = scenario === 'fii_outflow'
      ? FII_OUTFLOW_ASSUMPTIONS[sector]
      : computeTransmissionDelta(scenario === 'rate_hike_50' ? 'rate_hike' : scenario, sector, false).rawDelta * (scenario === 'rate_hike_50' ? 2 : 1);
    return { sector, baselinePct: 0, shockedPct: Number((delta * 100).toFixed(2)), bps: Math.round(delta * 10_000) };
  });
  return NextResponse.json({
    scenario,
    modelType: scenario === 'fii_outflow' ? 'illustrative-scenario-assumption' : 'deterministic-sector-transmission-table',
    disclosure: scenario === 'fii_outflow'
      ? 'Illustrative sensitivity assumption only; not a fitted or historically estimated response and not an automatic committed forecast adjustment.'
      : scenario === 'rate_hike_50'
        ? 'Illustrative 50 bps scenario: twice the fixed +25 bps sector sensitivity coefficients. This linear scaling is an assumption, not a causal estimate or return forecast.'
        : 'Deterministic sector sensitivity table; this is a model assumption, not a causal estimate or return forecast.',
    sensitivity,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
