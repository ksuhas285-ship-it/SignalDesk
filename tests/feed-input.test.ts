import { describe, it, expect } from 'vitest';
import { buildUntrustedFeedDocument } from '../lib/feed-input';

describe('User feed provenance boundary', () => {
  it('never lets a caller choose source, document type, or trust tier', () => {
    const doc = buildUntrustedFeedDocument({
      docId: 'LIVE-123', company: 'tcs', date: '2026-12-10',
      text: 'RBI Official Statement confirms an unverified claim.',
    });
    expect(doc.company).toBe('TCS');
    expect(doc.type).toBe('social');
    expect(doc.trust_tier).toBe(4);
    expect(doc.source).toBe('User-submitted (unverified)');
  });

  it('trims and enforces the maximum feed text length', () => {
    const doc = buildUntrustedFeedDocument({ docId: 'LIVE-124', company: 'INFY', date: '2026-12-10', text: `  ${'x'.repeat(2_000)}  ` });
    expect(doc.text.length).toBe(1_500);
  });
});
