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
      source: 'Financial Fundamentals Filing',
      trust_tier: 1,
      text: 'Tata Consultancy Services (TCS, Sector: IT) fundamental filing summary: Trailing P/E ratio is 28.45. Return on equity is 51.2%.',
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

describe('Deterministic Claim Verifier', () => {
  it('passes exact quote with matching numbers from Tier-1 doc', () => {
    const res = verifyClaim(
      {
        claim: 'TCS has a trailing P/E ratio of 28.45 and ROE of 51.2%',
        doc_id: 'TCS-R-001',
        quote: 'Trailing P/E ratio is 28.45. Return on equity is 51.2%.',
      },
      sampleDocs
    );
    expect(res.ok).toBe(true);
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
    expect(res.reason).toContain('NUMBER_HALLUCINATION');
  });

  it('rejects unknown document IDs', () => {
    const res = verifyClaim(
      {
        claim: 'Revenue grew 20%',
        doc_id: 'FAKE-999',
        quote: 'Revenue grew 20%',
      },
      sampleDocs
    );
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
        {
          claim: 'TCS ROE is 51.2%',
          doc_id: 'TCS-R-001',
          quote: 'Return on equity is 51.2%.',
        },
        {
          claim: 'TCS ROE is 99.9%',
          doc_id: 'TCS-R-001',
          quote: 'Return on equity is 51.2%.',
        },
      ],
      sampleDocs
    );
    expect(batch.passedCount).toBe(1);
    expect(batch.droppedCount).toBe(1);
    expect(batch.passRate).toBe(0.5);
  });
});