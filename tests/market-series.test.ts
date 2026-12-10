import { describe, expect, it } from 'vitest';
import { buildPackagedNiftySeries, parseMarketIndex, parseMarketIndexSeries, parseMarketRange } from '@/lib/market-series';

const fixture = {
  chart: {
    result: [{
      timestamp: [1796803200, 1796889600, 1796976000],
      indicators: { quote: [{ close: [25000, 25100, 24950], volume: [1000, 1100, 1200] }] },
    }],
  },
};

describe('market index chart series', () => {
  it('accepts only supported index symbols and ranges', () => {
    expect(parseMarketIndex('sensex')).toBe('SENSEX');
    expect(parseMarketRange('3m')).toBe('3m');
    expect(() => parseMarketIndex('UNKNOWN')).toThrow();
    expect(() => parseMarketRange('2y')).toThrow();
  });

  it('parses validated vendor price points and derives period metrics', () => {
    const result = parseMarketIndexSeries('NIFTY50', '1m', fixture);
    expect(result.points).toHaveLength(3);
    expect(result.latest).toBe(24950);
    expect(result.period_high).toBe(25100);
    expect(result.period_low).toBe(24950);
    expect(result.change_pct).toBeCloseTo(-0.2);
    expect(result.is_tick_stream).toBe(false);
  });

  it('rejects malformed or insufficient provider data', () => {
    expect(() => parseMarketIndexSeries('SENSEX', '1d', {})).toThrow();
    expect(() => parseMarketIndexSeries('SENSEX', '1d', {
      chart: { result: [{ timestamp: [1], indicators: { quote: [{ close: [100] }] } }] },
    })).toThrow();
  });

  it('uses only packaged NIFTY daily data for a clearly labelled fallback', () => {
    const result = buildPackagedNiftySeries([
      { date: '2026-12-08', close: 25000, volume: 100 },
      { date: '2026-12-09', close: 25100, volume: 120 },
    ], '1w');
    expect(result.status).toBe('cached_historical_fallback');
    expect(result.provider).toContain('Packaged');
    expect(result.points).toHaveLength(2);
    expect(() => buildPackagedNiftySeries([
      { date: '2026-12-09', close: 25100 },
      { date: '2026-12-10', close: 25200 },
    ], '1d')).toThrow(/Intraday/);
  });
});
