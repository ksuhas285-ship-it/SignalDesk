import { describe, it, expect } from 'vitest';
import { scoreVerifiedEvidence } from '../lib/evidence-scoring';
import type { Doc, Verified } from '../lib/types';

const doc: Doc = {
  doc_id: 'TCS-R-001', company: 'TCS', type: 'result', date: '2026-12-09',
  source: 'Yahoo Finance market-data snapshot', trust_tier: 2,
  text: 'TCS revenue growth increased by 12.5%.',
};
const verified: Verified = {
  claim: 'TCS revenue growth increased by 12.5%.', doc_id: doc.doc_id,
  quote: 'TCS revenue growth increased by 12.5%.', ok: true,
};

describe('Deterministic evidence scoring', () => {
  it('uses verified source direction rather than Bull/Bear agent count', () => {
    const result = scoreVerifiedEvidence([verified], new Map([[doc.doc_id, doc]]), new Date('2026-12-10T00:00:00Z'));
    expect(result.delta).toBeGreaterThan(0);
    expect(result.delta).toBeLessThanOrEqual(0.01);
  });

  it('deduplicates repeated doc/quote pairs', () => {
    const single = scoreVerifiedEvidence([verified], new Map([[doc.doc_id, doc]]), new Date('2026-12-10T00:00:00Z'));
    const duplicate = scoreVerifiedEvidence([verified, verified], new Map([[doc.doc_id, doc]]), new Date('2026-12-10T00:00:00Z'));
    expect(duplicate.delta).toBe(single.delta);
    expect(duplicate.uniqueEvidenceCount).toBe(1);
  });

  it('does not move the probability when claim stance conflicts with source passage', () => {
    const conflict: Verified = {
      ...verified,
      claim: 'TCS revenue growth declined by 12.5%.',
      quote: 'TCS revenue growth increased by 12.5%.',
    };
    const result = scoreVerifiedEvidence([conflict], new Map([[doc.doc_id, doc]]), new Date('2026-12-10T00:00:00Z'));
    expect(result.delta).toBe(0);
    expect(result.contributions[0].direction).toBe(0);
  });

  it('does not give directional weight to Tier-3 headlines', () => {
    const secondary = { ...doc, trust_tier: 3 as const, type: 'news' as const };
    const result = scoreVerifiedEvidence([verified], new Map([[doc.doc_id, secondary]]), new Date('2026-12-10T00:00:00Z'));
    expect(result.delta).toBe(0);
  });
  it('does not let global macro context move an individual company probability', () => {
    const macro = { ...doc, company: null, type: 'macro' as const, text: 'RBI policy rate increased by 25 bps.' };
    const macroEvidence: Verified = {
      claim: 'RBI policy rate increased by 25 bps.', doc_id: doc.doc_id,
      quote: 'RBI policy rate increased by 25 bps.', ok: true,
    };
    const result = scoreVerifiedEvidence([macroEvidence], new Map([[doc.doc_id, macro]]), new Date('2026-12-10T00:00:00Z'));
    expect(result.delta).toBe(0);
  });

  it('prevents evidence older than one year from moving a four-week forecast', () => {
    const oldDoc = { ...doc, date: '2024-01-01' };
    const result = scoreVerifiedEvidence([verified], new Map([[oldDoc.doc_id, oldDoc]]), new Date('2026-12-10T00:00:00Z'));
    expect(result.delta).toBe(0);
    expect(result.contributions[0].reason).toContain('freshness limit was exceeded');
  });

});

describe('Financial metric-aware direction classification', () => {
  it('treats increased debt as adverse rather than automatically bullish', () => {
    const debtDoc: Doc = {
      doc_id: 'TCS-DEBT', company: 'TCS', type: 'result', date: '2026-12-09',
      source: 'Yahoo Finance fundamentals snapshot', trust_tier: 2,
      text: 'TCS debt increased by 12.5% during the quarter.',
    };
    const item: Verified = {
      claim: 'TCS debt increased by 12.5% during the quarter.',
      doc_id: debtDoc.doc_id, quote: debtDoc.text, ok: true,
    };
    const result = scoreVerifiedEvidence([item], new Map([[debtDoc.doc_id, debtDoc]]), new Date('2026-12-10T00:00:00Z'));
    expect(result.delta).toBeLessThan(0);
    expect(result.contributions[0].metric).toBe('debt/leverage');
  });

  it('treats declining debt as a favourable directional signal', () => {
    const debtDoc: Doc = {
      doc_id: 'TCS-DEBT-2', company: 'TCS', type: 'result', date: '2026-12-09',
      source: 'Yahoo Finance fundamentals snapshot', trust_tier: 2,
      text: 'TCS debt declined by 12.5% during the quarter.',
    };
    const item: Verified = { claim: debtDoc.text, doc_id: debtDoc.doc_id, quote: debtDoc.text, ok: true };
    const result = scoreVerifiedEvidence([item], new Map([[debtDoc.doc_id, debtDoc]]), new Date('2026-12-10T00:00:00Z'));
    expect(result.delta).toBeGreaterThan(0);
  });

  it('abstains on negated direction and mixed financial metrics', () => {
    const negated: Doc = {
      doc_id: 'TCS-NEG', company: 'TCS', type: 'result', date: '2026-12-09',
      source: 'Snapshot', trust_tier: 2, text: 'TCS revenue did not increase during the quarter.',
    };
    const mixed: Doc = {
      doc_id: 'TCS-MIX', company: 'TCS', type: 'result', date: '2026-12-09',
      source: 'Snapshot', trust_tier: 2, text: 'TCS revenue increased while debt increased during the quarter.',
    };
    const items: Verified[] = [negated, mixed].map((doc) => ({ claim: doc.text, doc_id: doc.doc_id, quote: doc.text, ok: true }));
    const result = scoreVerifiedEvidence(items, new Map([[negated.doc_id, negated], [mixed.doc_id, mixed]]), new Date('2026-12-10T00:00:00Z'));
    expect(result.delta).toBe(0);
    expect(result.contributions.every((item) => item.direction === 0)).toBe(true);
  });

  it('deduplicates syndicated copies across different document IDs', () => {
    const second: Doc = { ...doc, doc_id: 'TCS-R-002', trust_tier: 1 as const, source: 'Official' };
    const secondEvidence: Verified = { ...verified, doc_id: second.doc_id };
    const result = scoreVerifiedEvidence([verified, secondEvidence], new Map([[doc.doc_id, doc], [second.doc_id, second]]), new Date('2026-12-10T00:00:00Z'));
    expect(result.uniqueEvidenceCount).toBe(1);
    expect(result.contributions).toHaveLength(1);
    expect(result.contributions[0].doc_id).toBe(second.doc_id);
  });
});
