import { describe, it, expect } from 'vitest';
import { verifyClaim, verifyAllClaims, extractQuantityMarkers } from '../lib/verify';
import type { Doc } from '../lib/types';

const sampleDocs = new Map<string, Doc>([
  [
    'TCS-R-001',
    {
      doc_id: 'TCS-R-001',
      company: 'TCS',
      type: 'result',
      date: '2026-12-09',
      source: 'Yahoo Finance fundamentals',
      source_url: 'https://finance.yahoo.com/quote/TCS.NS/financials/',
      provider: 'Yahoo Finance',
      trust_tier: 2,
      text: 'Tata Consultancy Services (TCS, Sector: IT) fundamental filing summary: Trailing P/E ratio is 28.45. Return on equity is 51.20%. Quarterly profit declined 8.5% year-over-year.',
    },
  ],
  [
    'SOC-001',
    {
      doc_id: 'SOC-001',
      company: 'RELIANCE',
      type: 'social',
      date: '2026-12-09',
      source: 'Telegram',
      trust_tier: 4,
      text: 'URGENT INSIDER LEAK: RELIANCE crash tomorrow!',
    },
  ],
]);

describe('Deterministic Claim Verifier & Entailment Gate', () => {
  it('passes exact quote with canonical decimal equivalence (51.2 == 51.20)', () => {
    const res = verifyClaim(
      {
        claim: 'TCS has a trailing P/E ratio of 28.45 and ROE of 51.2%',
        doc_id: 'TCS-R-001',
        quote: 'Trailing P/E ratio is 28.45. Return on equity is 51.20%.',
      },
      sampleDocs
    );
    expect(res.ok).toBe(true);
  });


  it('rejects stale evidence when the claim asserts a current state', () => {
    const staleDocs = new Map(sampleDocs);
    staleDocs.set('TCS-R-001', {
      ...sampleDocs.get('TCS-R-001')!,
      date: '2024-01-01',
    });
    const res = verifyClaim(
      {
        claim: 'TCS currently has a trailing P/E ratio of 28.45',
        doc_id: 'TCS-R-001',
        quote: 'Trailing P/E ratio is 28.45.',
      },
      staleDocs,
    );
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('STALE_EVIDENCE');
  });

  it('parses ISO timestamp dates when enforcing freshness', () => {
    const timestampedDocs = new Map(sampleDocs);
    timestampedDocs.set('TCS-R-001', {
      ...sampleDocs.get('TCS-R-001')!,
      date: '2024-01-01T12:00:00Z',
    });
    const res = verifyClaim(
      {
        claim: 'TCS currently has a trailing P/E ratio of 28.45',
        doc_id: 'TCS-R-001',
        quote: 'Trailing P/E ratio is 28.45.',
      },
      timestampedDocs,
    );
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('STALE_EVIDENCE');
  });

  it('drops claims failing second-pass entailment (positive claim backed by negative quote)', () => {
    const res = verifyClaim(
      {
        claim: 'TCS quarterly profit surged 8.5% year-over-year',
        doc_id: 'TCS-R-001',
        quote: 'Quarterly profit declined 8.5% year-over-year.',
      },
      sampleDocs
    );
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('ENTAILMENT_MISMATCH');
  });

  it('rejects hallucinated numbers even when quote text is mostly copied', () => {
    const res = verifyClaim(
      {
        claim: 'TCS has a trailing P/E ratio of 14.20',
        doc_id: 'TCS-R-001',
        quote: 'Trailing P/E ratio is 28.45.',
      },
      sampleDocs
    );
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('NUMBER_NOT_IN_QUOTE');
  });

  it('rejects a quote assembled from non-contiguous source fragments', () => {
    const res = verifyClaim(
      {
        claim: 'TCS has a P/E ratio of 28.45',
        doc_id: 'TCS-R-001',
        quote: 'TCS fundamental filing summary: Trailing P/E ratio is 28.45',
      },
      sampleDocs
    );
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('QUOTE_NOT_EXACT');
  });

  it('rejects unknown document IDs', () => {
    const res = verifyClaim({ claim: 'Revenue grew 20%', doc_id: 'FAKE-999', quote: 'Revenue grew 20%.' }, sampleDocs);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('UNKNOWN_DOC');
  });

  it('rejects Tier-4 social docs as primary evidence', () => {
    const res = verifyClaim(
      {
        claim: 'Reliance crash tomorrow',
        doc_id: 'SOC-001',
        quote: 'URGENT INSIDER LEAK: RELIANCE crash tomorrow!',
      },
      sampleDocs
    );
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('LOW_TRUST_TIER');
  });

  it('computes accurate aggregate passRate', () => {
    const batch = verifyAllClaims(
      [
        { claim: 'TCS ROE is 51.2%', doc_id: 'TCS-R-001', quote: 'Return on equity is 51.20%.' },
        { claim: 'TCS ROE is 99.9%', doc_id: 'TCS-R-001', quote: 'Return on equity is 51.20%.' },
      ],
      sampleDocs
    );
    expect(batch.passedCount).toBe(1);
    expect(batch.droppedCount).toBe(1);
    expect(batch.passRate).toBe(0.5);
  });
});

describe('additional evidence integrity gates', () => {

  it('normalizes financial units without losing rupee, percent, basis-point or scale semantics', () => {
    expect(extractQuantityMarkers('Revenue was ₹ 1,234.50 crore and grew 12.5%; RBI raised rates by 25 bps.')).toEqual([
      '12.5:unit:percent', '1234.5:currency:INR', '1234.5:scale:crore', '25:unit:bps',
    ]);
    expect(extractQuantityMarkers('Revenue was Rs 1234.50 lakh')).toContain('1234.5:currency:INR');
  });

  it('rejects a claim that names a different company than its source metadata', () => {
    const result = verifyClaim(
      { claim: 'INFY trailing P/E ratio is 28.45', doc_id: 'TCS-R-001', quote: 'Trailing P/E ratio is 28.45.' },
      sampleDocs,
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('ENTITY_MISMATCH');
  });

  it('rejects currency/unit substitution when a matching number exists in the exact quote', () => {
    const docs = new Map(sampleDocs);
    docs.set('TCS-R-001', {
      ...sampleDocs.get('TCS-R-001')!,
      text: 'TCS recorded revenue of Rs 100 crore in the reporting period.',
    });
    const result = verifyClaim(
      { claim: 'TCS recorded revenue of Rs 100 lakh in the reporting period', doc_id: 'TCS-R-001', quote: 'TCS recorded revenue of Rs 100 crore in the reporting period.' },
      docs,
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('UNIT_NOT_IN_QUOTE');
  });

  it('rejects missing or invalid publication dates', () => {
    const docs = new Map(sampleDocs);
    docs.set('TCS-R-001', { ...sampleDocs.get('TCS-R-001')!, date: 'not-a-date' });
    const result = verifyClaim(
      { claim: 'TCS has a trailing P/E ratio of 28.45', doc_id: 'TCS-R-001', quote: 'Trailing P/E ratio is 28.45.' },
      docs,
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('INVALID_SOURCE_DATE');
  });

  it('rejects a source date materially in the future', () => {
    const docs = new Map(sampleDocs);
    docs.set('TCS-R-001', { ...sampleDocs.get('TCS-R-001')!, date: '2099-01-01' });
    const result = verifyClaim(
      { claim: 'TCS has a trailing P/E ratio of 28.45', doc_id: 'TCS-R-001', quote: 'Trailing P/E ratio is 28.45.' },
      docs,
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('FUTURE_SOURCE_DATE');
  });

  it('requires topical support even when a number happens to match', () => {
    const result = verifyClaim(
      { claim: 'TCS semiconductor plant expansion was announced at 28.45 locations', doc_id: 'TCS-R-001', quote: 'Trailing P/E ratio is 28.45.' },
      sampleDocs,
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('ENTAILMENT_MISMATCH');
  });
});
