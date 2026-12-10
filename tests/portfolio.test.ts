import { describe, it, expect } from 'vitest';
import { buildRiskManagedPortfolio } from '../lib/portfolio';

describe('Risk-Managed Paper Portfolio Engine', () => {
  it('enforces single-position, sector, and 20% cash reserve caps', () => {
    const plan = buildRiskManagedPortfolio(
      [
        { company: 'HDFCBANK', p_final: 0.72, confidence: 'high', direction: 'outperform' },
        { company: 'ICICIBANK', p_final: 0.71, confidence: 'high', direction: 'outperform' },
        { company: 'SBIN', p_final: 0.7, confidence: 'high', direction: 'outperform' },
        { company: 'KOTAKBANK', p_final: 0.69, confidence: 'high', direction: 'outperform' },
        { company: 'TCS', p_final: 0.68, confidence: 'high', direction: 'outperform' },
        { company: 'INFY', p_final: 0.66, confidence: 'medium', direction: 'outperform' },
        { company: 'RELIANCE', p_final: 0.65, confidence: 'medium', direction: 'outperform' },
        { company: 'SUNPHARMA', p_final: 0.64, confidence: 'medium', direction: 'outperform' },
      ],
      1000000
    );

    expect(plan.guardrails.all_passed).toBe(true);
    expect(plan.cash_pct).toBeGreaterThanOrEqual(20);
    for (const pos of plan.positions) {
      expect(pos.weight_pct).toBeLessThanOrEqual(15);
    }
    for (const secWeight of Object.values(plan.sector_weights)) {
      expect(secWeight).toBeLessThanOrEqual(35);
    }
    expect(plan.stress_tests.length).toBe(4);
  });

  it('excludes low-conviction or underperform forecasts', () => {
    const plan = buildRiskManagedPortfolio([
      { company: 'TCS', p_final: 0.42, confidence: 'high', direction: 'underperform' },
      { company: 'ITC', p_final: 0.64, confidence: 'medium', direction: 'outperform' },
    ]);
    expect(plan.positions.map((p) => p.company)).toEqual(['ITC']);
    expect(plan.excluded.some((e) => e.company === 'TCS')).toBe(true);
  });
});