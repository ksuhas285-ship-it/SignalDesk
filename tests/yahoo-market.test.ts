import { describe, expect, it } from 'vitest';
import {
  buildCachedMarketFallback,
  normalizeMarketSymbols,
  parseYahooMarketSnapshot,
} from '@/lib/yahoo-market';

const retrieved = new Date('2026-12-10T05:00:00.000Z');

describe('Yahoo market snapshot validation', () => {
  it('accepts only a bounded allowlist of NSE instruments', () => {
    expect(normalizeMarketSymbols('NIFTY50,RELIANCE')).toEqual(['NIFTY50', 'RELIANCE']);
    expect(() => normalizeMarketSymbols('NIFTY50,https://evil.example')).toThrow();
    expect(() => normalizeMarketSymbols('NIFTY50,TCS,HDFCBANK,INFY,SBIN,SENSEX')).toThrow();
  });

  it('parses a chart response and labels it as a vendor snapshot, not a stream', () => {
    const snapshot = parseYahooMarketSnapshot('RELIANCE', {
      chart: { result: [{
        meta: { symbol: 'RELIANCE.NS', currency: 'INR' },
        timestamp: [retrieved.getTime() / 1000 - 300, retrieved.getTime() / 1000],
        indicators: { quote: [{ open: [100, 100], close: [101, 102] }] },
      }], error: null },
    }, retrieved);
    expect(snapshot.price).toBe(102);
    expect(snapshot.change_pct).toBeCloseTo(2);
    expect(snapshot.change_basis).toBe('first_intraday_bar_open');
    expect(snapshot.is_tick_stream).toBe(false);
    expect(snapshot.provider).toContain('unofficial');
    expect(snapshot.status).toBe('recent_vendor_snapshot');
  });

  it('rejects malformed provider payloads and empty prices', () => {
    expect(() => parseYahooMarketSnapshot('TCS', {})).toThrow();
    expect(() => parseYahooMarketSnapshot('TCS', { chart: { result: [] } })).toThrow();
    expect(() => parseYahooMarketSnapshot('TCS', {
      chart: { result: [{ timestamp: [1], indicators: { quote: [{ close: [null] }] } }] },
    })).toThrow();
  });

  it('labels stale vendor bars and historical packaged fallbacks explicitly', () => {
    const stale = parseYahooMarketSnapshot('TCS', {
      chart: { result: [{ meta: { symbol: 'TCS.NS' }, timestamp: [1], indicators: { quote: [{ open: [100], close: [101] }] } }] },
    }, retrieved);
    expect(stale.status).toBe('delayed_or_stale_vendor_snapshot');
    const fallback = buildCachedMarketFallback('NIFTY50', [
      { date: '2026-12-08', close: 25000 }, { date: '2026-12-09', close: 25100 },
    ], retrieved);
    expect(fallback.status).toBe('cached_fallback');
    expect(fallback.change_pct).toBeCloseTo(0.4);
    expect(fallback.change_basis).toBe('previous_daily_close');
    expect(fallback.is_tick_stream).toBe(false);
  });
});
