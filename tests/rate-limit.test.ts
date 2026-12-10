import { describe, it, expect } from 'vitest';
import { consumeRateLimit, requestClientKey } from '../lib/rate-limit';

describe('Best-effort per-instance API rate limiter', () => {
  it('allows requests up to the configured limit', () => {
    const key = `test:${Date.now()}:a`;
    expect(consumeRateLimit(key, 2, 60_000, 1_000).allowed).toBe(true);
    expect(consumeRateLimit(key, 2, 60_000, 1_001).allowed).toBe(true);
    expect(consumeRateLimit(key, 2, 60_000, 1_002).allowed).toBe(false);
  });

  it('resets after the window expires', () => {
    const key = `test:${Date.now()}:b`;
    consumeRateLimit(key, 1, 1_000, 1_000);
    expect(consumeRateLimit(key, 1, 1_000, 1_500).allowed).toBe(false);
    expect(consumeRateLimit(key, 1, 1_000, 2_001).allowed).toBe(true);
  });
  it('does not allow a client-supplied X-Forwarded-For value to rotate the rate-limit identity', () => {
    const first = requestClientKey(new Request('https://local.test', { headers: { 'x-forwarded-for': '198.51.100.1' } }));
    const second = requestClientKey(new Request('https://local.test', { headers: { 'x-forwarded-for': '198.51.100.2' } }));
    expect(first).toBe('unknown');
    expect(second).toBe('unknown');
    expect(first).toBe(second);
  });

  it('does not include the attacker-controlled User-Agent in the rate-limit identity', () => {
    const first = requestClientKey(new Request('https://local.test', { headers: { 'x-real-ip': '203.0.113.10', 'user-agent': 'browser-a' } }));
    const second = requestClientKey(new Request('https://local.test', { headers: { 'x-real-ip': '203.0.113.10', 'user-agent': 'browser-b' } }));
    expect(first).toBe(second);
  });

  it('uses trusted edge client IP headers when present', () => {
    const first = requestClientKey(new Request('https://local.test', { headers: { 'x-vercel-forwarded-for': '203.0.113.10, 10.0.0.1' } }));
    const second = requestClientKey(new Request('https://local.test', { headers: { 'x-vercel-forwarded-for': '203.0.113.11' } }));
    expect(first).toBe('203.0.113.10');
    expect(second).toBe('203.0.113.11');
  });

});
