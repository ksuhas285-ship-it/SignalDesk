import { describe, expect, it } from 'vitest';
import { buildRiskManagedPortfolio } from '../lib/portfolio';

describe('Risk-managed paper portfolio allocation', () => {
  it('keeps every modeled stress loss and available historical drawdown within the configured 12% cap', () => {
    const candidates = [
      'RELIANCE', 'TCS', 'HDFCBANK', 'ICICIBANK', 'INFY', 'SBIN', 'ITC', 'LT',
    ].map((company) => ({
      company,
      p_final: 0.62,
      confidence: 'high' as const,
      direction: 'outperform' as const,
    }));
    const plan = buildRiskManagedPortfolio(candidates, 1_000_000);

    expect(plan.positions.length).toBeGreaterThan(0);
    expect(plan.positions.every((position) => position.weight_pct <= 15.01)).toBe(true);
    expect(plan.cash_pct).toBeGreaterThanOrEqual(20);
    expect(Math.max(...plan.stress_tests.map((scenario) => Math.abs(Math.min(0, scenario.portfolio_pnl_pct))))).toBeLessThanOrEqual(12);
    expect(plan.historical_risk.status).toBe('available');
    expect(plan.historical_risk.historical_max_drawdown_pct).not.toBeNull();
    expect(plan.historical_risk.historical_max_drawdown_pct as number).toBeLessThanOrEqual(12);
    expect(plan.guardrails.all_passed).toBe(true);
  });

});
