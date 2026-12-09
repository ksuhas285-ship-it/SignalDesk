import { describe, expect, it } from 'vitest';
import { getNseMarketClock } from '../lib/market-clock';

describe('NSE market session clock', () => {
  it('labels the 09:00–09:15 IST pre-open session', () => {
    expect(getNseMarketClock(new Date('2026-12-10T09:07:00+05:30')).phase).toBe('pre-open');
  });

  it('opens the continuous market at 09:15 IST', () => {
    expect(getNseMarketClock(new Date('2026-12-10T09:15:00+05:30')).phase).toBe('open');
  });

  it('marks the last 30 minutes as closing soon', () => {
    expect(getNseMarketClock(new Date('2026-12-10T15:05:00+05:30')).phase).toBe('closing-soon');
  });

  it('marks the post-close transition separately', () => {
    expect(getNseMarketClock(new Date('2026-12-10T15:35:00+05:30')).phase).toBe('post-close');
  });

  it('tracks the 15:40–16:00 closing session', () => {
    expect(getNseMarketClock(new Date('2026-12-10T15:45:00+05:30')).phase).toBe('closing-auction');
  });

  it('marks the session closed from 16:00 IST', () => {
    expect(getNseMarketClock(new Date('2026-12-10T16:00:00+05:30')).phase).toBe('closed');
  });

  it('does not show a trading session on Sunday', () => {
    expect(getNseMarketClock(new Date('2026-12-13T10:00:00+05:30')).phase).toBe('weekend');
  });

  it('recognizes the published 2026 Christmas holiday', () => {
    expect(getNseMarketClock(new Date('2026-12-25T10:00:00+05:30')).phase).toBe('holiday');
  });
});
