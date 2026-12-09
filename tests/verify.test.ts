import { describe, it, expect } from 'vitest';
import { verifyClaim, verifyAllClaims } from '../lib/verify';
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
