import { describe, it, expect } from 'vitest';
import { verifyClaim, verifyAllClaims } from '../lib/verify';
import type { Doc } from '../lib/types';

const sampleDocs = new Map<string, Doc>([
  ['TCS-R-001', {
    doc_id: 'TCS-R-001', company: 'TCS', type: 'result', date: '2026-12-09',
    source: 'Yahoo Finance Fundamentals Snapshot', trust_tier: 2,
    text: 'Tata Consultancy Services (TCS) quarterly revenue was Rs 100 crore. Employee count was 5000. Trailing P/E ratio is 28.45. Return on equity is 51.2%.',
  }],
  ['SOC-001', {
    doc_id: 'SOC-001', company: 'RELIANCE', type: 'social', date: '2026-12-09',
    source: 'Telegram', trust_tier: 4, text: 'URGENT INSIDER LEAK: RELIANCE crash tomorrow!',
  }],
  ['NEWS-001', {
    doc_id: 'NEWS-001', company: 'TCS', type: 'news', date: '2026-12-09',
    source: 'Moneycontrol', trust_tier: 3, text: 'TCS revenue growth was 12.5%.',
  }],
]);

describe('Deterministic Claim Verifier', () => {
  it('passes exact quote with matching numbers and units', () => {
    const res = verifyClaim({
      claim: 'TCS has a trailing P/E ratio of 28.45 and ROE of 51.2%',
      doc_id: 'TCS-R-001',
      quote: 'Trailing P/E ratio is 28.45. Return on equity is 51.2%.',
    }, sampleDocs);
    expect(res.ok).toBe(true);
  });

  it('rejects a number found elsewhere in the document but not in the cited passage', () => {
    const res = verifyClaim({
      claim: 'TCS quarterly revenue was Rs 5000 crore',
      doc_id: 'TCS-R-001',
      quote: 'TCS quarterly revenue was Rs 100 crore.',
    }, sampleDocs);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('NUMBER_OR_UNIT_MISMATCH');
  });

  it('rejects a number from the wrong financial field even if the whole document contains it', () => {
    const res = verifyClaim({
      claim: 'TCS quarterly revenue was 5000',
      doc_id: 'TCS-R-001',
      quote: 'TCS quarterly revenue was Rs 100 crore. Employee count was 5000.',
    }, sampleDocs);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('NUMERIC_CONTEXT_MISMATCH');
  });

  it('rejects a unit mismatch even when the numeric value is present', () => {
    const res = verifyClaim({
      claim: 'TCS return on equity was 51.2 crore',
      doc_id: 'TCS-R-001',
      quote: 'Return on equity is 51.2%.',
    }, sampleDocs);
    expect(res.ok).toBe(false);
  });

  it('rejects a claim that changes the source field from revenue to employee count', () => {
    const doc: Doc = {
      doc_id: 'TCS-FIELD', company: 'TCS', type: 'result', date: '2026-12-09',
      source: 'Provider snapshot', trust_tier: 2,
      text: 'TCS quarterly revenue was Rs 100 crore. Employee count was 5000.',
    };
    const result = verifyClaim({
      claim: 'TCS employee count was 100 crore',
      doc_id: doc.doc_id,
      quote: 'TCS quarterly revenue was Rs 100 crore.',
    }, new Map([[doc.doc_id, doc]]));
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('FIELD_CONTEXT_MISMATCH');
  });

  it('rejects an allegation not stated in the cited passage', () => {
    const doc: Doc = {
      doc_id: 'TCS-ALLEGATION', company: 'TCS', type: 'result', date: '2026-12-09',
      source: 'Provider snapshot', trust_tier: 2,
      text: 'TCS quarterly revenue increased by 12.5%.',
    };
    const result = verifyClaim({
      claim: 'TCS is under a fraud investigation',
      doc_id: doc.doc_id,
      quote: doc.text,
    }, new Map([[doc.doc_id, doc]]));
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('ALLEGATION_NOT_IN_SOURCE');
  });

  it('fails closed when the exact passage contains local negation near a directional term', () => {
    const doc: Doc = {
      doc_id: 'TCS-NEGATION', company: 'TCS', type: 'result', date: '2026-12-09',
      source: 'Provider snapshot', trust_tier: 2,
      text: 'TCS revenue did not increase during the quarter.',
    };
    const result = verifyClaim({
      claim: 'TCS revenue increased during the quarter',
      doc_id: doc.doc_id,
      quote: doc.text,
    }, new Map([[doc.doc_id, doc]]));
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('POLARITY_AMBIGUOUS_NEGATION');
  });

  it('rejects a claim that reverses the direction in the exact source passage', () => {
    const doc: Doc = {
      doc_id: 'TCS-POLARITY', company: 'TCS', type: 'result', date: '2026-12-09',
      source: 'Provider snapshot', trust_tier: 2,
      text: 'TCS revenue growth increased by 12.5%.',
    };
    const result = verifyClaim({
      claim: 'TCS revenue growth declined by 12.5%',
      doc_id: doc.doc_id,
      quote: 'TCS revenue growth increased by 12.5%.',
    }, new Map([[doc.doc_id, doc]]));
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/POLARITY/);
  });

  it('rejects approximate or altered quotes rather than accepting n-gram similarity', () => {
    const res = verifyClaim({
      claim: 'TCS P/E is 28.45',
      doc_id: 'TCS-R-001',
      quote: 'Trailing P/E ratio was 28.45.',
    }, sampleDocs);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('QUOTE_MISMATCH');
  });


  it('rejects a claim that names a different listed company than the cited document', () => {
    const res = verifyClaim({
      claim: 'HDFCBANK quarterly revenue was Rs 100 crore',
      doc_id: 'TCS-R-001',
      quote: 'TCS quarterly revenue was Rs 100 crore.',
    }, sampleDocs);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('ENTITY_MISMATCH');
  });

  it('rejects unknown document IDs', () => {
    const res = verifyClaim({ claim: 'Revenue grew 20%', doc_id: 'FAKE-999', quote: 'Revenue grew 20%' }, sampleDocs);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('UNKNOWN_DOC');
  });

  it('rejects Tier-4 social docs as factual evidence', () => {
    const res = verifyClaim({ claim: 'Reliance crash tomorrow', doc_id: 'SOC-001', quote: 'URGENT INSIDER LEAK: RELIANCE crash tomorrow!' }, sampleDocs);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('LOW_PROVENANCE');
  });

  it('rejects Tier-3 headlines without an original document URL as factual citations', () => {
    const res = verifyClaim({ claim: 'TCS revenue growth was 12.5%', doc_id: 'NEWS-001', quote: 'TCS revenue growth was 12.5%.' }, sampleDocs);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('LOW_PROVENANCE');
  });

  it('computes accurate aggregate passRate', () => {
    const batch = verifyAllClaims([
      { claim: 'TCS ROE is 51.2%', doc_id: 'TCS-R-001', quote: 'Return on equity is 51.2%.' },
      { claim: 'TCS ROE is 99.9%', doc_id: 'TCS-R-001', quote: 'Return on equity is 51.2%.' },
    ], sampleDocs);
    expect(batch.passedCount).toBe(1);
    expect(batch.droppedCount).toBe(1);
    expect(batch.passRate).toBe(0.5);
  });
  it('rejects a currency mismatch between rupees and US dollars', () => {
    const doc: Doc = {
      doc_id: 'TCS-USD', company: 'TCS', type: 'result', date: '2026-12-09',
      source: 'Verified snapshot', trust_tier: 2,
      text: 'TCS quarterly revenue was Rs 100 crore.',
    };
    const res = verifyClaim({
      claim: 'TCS quarterly revenue was USD 100 crore',
      doc_id: 'TCS-USD', quote: 'TCS quarterly revenue was Rs 100 crore.',
    }, new Map([[doc.doc_id, doc]]));
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('NUMBER_OR_UNIT_MISMATCH');
  });

  it('parses full unseparated five-digit values without splitting them', () => {
    const doc: Doc = {
      doc_id: 'TCS-LARGE', company: 'TCS', type: 'result', date: '2026-12-09',
      source: 'Verified snapshot', trust_tier: 2,
      text: 'TCS quarterly revenue was 12500 crore.',
    };
    const res = verifyClaim({
      claim: 'TCS quarterly revenue was 12500 crore',
      doc_id: 'TCS-LARGE', quote: 'TCS quarterly revenue was 12500 crore.',
    }, new Map([[doc.doc_id, doc]]));
    expect(res.ok).toBe(true);
  });

});
