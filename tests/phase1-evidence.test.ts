import { describe, expect, it } from 'vitest';
import { verifyClaim } from '../lib/verify';
import type { Doc } from '../lib/types';

const run = (text: string, claim: string, quote = claim) => verifyClaim(
  { claim, quote, doc_id: 'D' } as never,
  new Map([['D', { doc_id: 'D', company: 'TCS', type: 'filing', date: '2026-01-01', source: 'x', trust_tier: 2, text } as Doc]]),
).ok;

// [name, source, claim] : the claim doubles as the quote and must be rejected
const attacks: [string, string, string][] = [
  ['truncated number', 'TCS revenue was Rs 5000 crore.', 'TCS revenue was Rs 500'],
  ['comma truncation', 'TCS revenue was Rs 5,000 crore.', 'TCS revenue was Rs 5'],
  ['decimal truncation', 'TCS margin was 12.5% overall.', 'TCS margin was 12'],
  ['dropped unit', 'TCS revenue was Rs 100 crore.', 'TCS revenue was Rs 100'],
  ['dropped negation', 'Auditors did not find that TCS committed fraud.', 'TCS committed fraud'],
  ['forecast as actual', 'Analysts expect TCS revenue was Rs 90 crore.', 'TCS revenue was Rs 90 crore'],
  ['may as fact', 'The regulator may open a TCS fraud probe.', 'open a TCS fraud probe'],
  ['bracket negative', 'TCS net profit was (500) crore.', 'TCS net profit was 500 crore'],
];

describe('phase 1 adversarial quotes', () => {
  it.each(attacks)('rejects %s', (_n, source, claim) => expect(run(source, claim)).toBe(false));
  it('rejects period swap', () => expect(run('TCS quarterly revenue was Rs 100 crore.', 'TCS annual revenue was Rs 100 crore', 'revenue was Rs 100 crore')).toBe(false));
  it('rejects basis swap', () => expect(run('TCS standalone revenue was Rs 100 crore.', 'TCS consolidated revenue was Rs 100 crore', 'revenue was Rs 100 crore')).toBe(false));
  it.each([
    'TCS revenue was Rs 5,000 crore.',
    'TCS quarterly revenue was Rs 100 crore.',
  ])('accepts faithful quote: %s', (s) => expect(run(s, s)).toBe(true));
});
