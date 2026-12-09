import { describe, it, expect } from 'vitest';
import { buildRiskManagedPortfolio } from '../lib/portfolio';

describe('Risk-Managed Paper Portfolio Engine', () => {
  it('enforces single-position, sector, 20% cash, and 12% stress drawdown caps', () => {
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
    expect(plan.positions.length).toBeGreaterThanOrEqual(5);
    expect(plan.vol_method).toBe('empirical-covariance');
    expect(plan.var_95_20d_pct).toBeGreaterThan(0);
    expect(plan.cvar_95_20d_pct).toBeGreaterThanOrEqual(plan.var_95_20d_pct);
    for (const pos of plan.positions) {
      expect(pos.weight_pct).toBeLessThanOrEqual(15);
    }
    for (const secWeight of Object.values(plan.sector_weights)) {
      expect(secWeight).toBeLessThanOrEqual(35);
    }
    expect(plan.stress_tests.length).toBeGreaterThanOrEqual(4);
  });

  it('never returns an empty portfolio when all p_final are neutral (0.48-0.50)', () => {
    const plan = buildRiskManagedPortfolio(
      [
        { company: 'RELIANCE', p_final: 0.50, confidence: 'medium', direction: 'neutral' },
        { company: 'TCS', p_final: 0.495, confidence: 'medium', direction: 'neutral' },
        { company: 'HDFCBANK', p_final: 0.49, confidence: 'medium', direction: 'neutral' },
        { company: 'ICICIBANK', p_final: 0.488, confidence: 'medium', direction: 'neutral' },
        { company: 'INFY', p_final: 0.485, confidence: 'medium', direction: 'neutral' },
        { company: 'SUNPHARMA', p_final: 0.482, confidence: 'medium', direction: 'neutral' },
        { company: 'ITC', p_final: 0.48, confidence: 'medium', direction: 'neutral' },
      ],
      1000000
    );
    expect(plan.positions.length).toBeGreaterThanOrEqual(5);
    expect(plan.guardrails.all_passed).toBe(true);
    expect(plan.cash_pct).toBeGreaterThanOrEqual(20);
    expect(plan.binding_limit.length).toBeGreaterThan(5);
  });

  it('excludes explicit underperformers in small candidate lists', () => {
    const plan = buildRiskManagedPortfolio([
      { company: 'TCS', p_final: 0.42, confidence: 'high', direction: 'underperform' },
      { company: 'ITC', p_final: 0.64, confidence: 'medium', direction: 'outperform' },
    ]);
    expect(plan.positions.map((p) => p.company)).toEqual(['ITC']);
    expect(plan.excluded.some((e) => e.company === 'TCS')).toBe(true);
  });
});
