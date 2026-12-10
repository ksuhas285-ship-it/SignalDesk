import type { Doc } from './types';

export function buildUntrustedFeedDocument(input: {
  docId: string;
  company: string;
  text: string;
  date: string;
}): Doc {
  return {
    doc_id: input.docId,
    company: input.company.trim().toUpperCase(),
    type: 'social',
    date: input.date,
    source: 'User-submitted (unverified)',
    trust_tier: 4,
    text: input.text.trim().slice(0, 1_500),
  };
}
