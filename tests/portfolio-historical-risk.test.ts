import { describe, expect, it } from 'vitest';
import { calculateHistoricalPortfolioRisk } from '../lib/portfolio';

function makeSeries(values: number[]) {
  return values.map((close, index) => ({
    date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    close,
  }));
}

describe('Historical portfolio risk from common price dates', () => {
  it('calculates empirical VaR, CVaR, volatility and drawdown using aligned histories', () => {
    const prices = {
      TCS: makeSeries(Array.from({ length: 100 }, (_, index) => 100 + index)),
      INFY: makeSeries(Array.from({ length: 100 }, (_, index) => 100 + index * 0.8)),
    };
    const risk = calculateHistoricalPortfolioRisk([
      { company: 'TCS', weight_pct: 10 },
      { company: 'INFY', weight_pct: 10 },
    ], prices);
    expect(risk.status).toBe('available');
    expect(risk.sample_size).toBe(99);
    expect(risk.historical_var_95_daily_pct).toBeGreaterThanOrEqual(0);
    expect(risk.historical_var_99_daily_pct).toBeGreaterThanOrEqual(risk.historical_var_95_daily_pct ?? 0);
    expect(risk.historical_cvar_95_daily_pct).toBeGreaterThanOrEqual(risk.historical_var_95_daily_pct ?? 0);
    expect(risk.historical_cvar_99_daily_pct).toBeGreaterThanOrEqual(risk.historical_var_99_daily_pct ?? 0);
    expect(risk.parametric_var_95_daily_pct).toBeGreaterThanOrEqual(0);
    expect(risk.parametric_var_99_daily_pct).toBeGreaterThanOrEqual(risk.parametric_var_95_daily_pct ?? 0);
    expect(risk.parametric_cvar_95_daily_pct).toBeGreaterThanOrEqual(risk.parametric_var_95_daily_pct ?? 0);
    expect(risk.parametric_cvar_99_daily_pct).toBeGreaterThanOrEqual(risk.parametric_var_99_daily_pct ?? 0);
    expect(risk.annualized_volatility_pct).toBeGreaterThan(0);
    expect(risk.historical_max_drawdown_pct).toBe(0);
  });

  it('does not invent zero returns when an active holding has no history', () => {
    const risk = calculateHistoricalPortfolioRisk([
      { company: 'TCS', weight_pct: 10 },
      { company: 'MISSING', weight_pct: 10 },
    ], { TCS: makeSeries(Array.from({ length: 100 }, (_, index) => 100 + index)) });
    expect(risk.status).toBe('insufficient_history');
    expect(risk.sample_size).toBe(0);
    expect(risk.historical_var_95_daily_pct).toBeNull();
    expect(risk.historical_var_99_daily_pct).toBeNull();
    expect(risk.parametric_var_99_daily_pct).toBeNull();
  });

  it('returns a no_positions state instead of fabricated metrics', () => {
    const risk = calculateHistoricalPortfolioRisk([], {});
    expect(risk.status).toBe('no_positions');
    expect(risk.annualized_volatility_pct).toBeNull();
  });
});
