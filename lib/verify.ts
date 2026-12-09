import type { Claim, Doc, Verified } from './types';

function normalize(str: string): string {
  return str
    .toLowerCase()
    .replace(/[\u2018\u2019']/g, "'")
    .replace(/[\u201c\u201d"]/g, '"')
    .replace(/[^a-z0-9.%₹\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractNumbers(str: string): string[] {
  const matches = str.match(/-?\d+(?:,\d+)*(?:\.\d+)?/g);
  if (!matches) return [];
  return matches.map((n) => n.replace(/,/g, ''));
}

function tokenOverlapScore(quoteNorm: string, textNorm: string): number {
  const qTokens = quoteNorm.split(' ').filter((t) => t.length > 1);
  if (qTokens.length === 0) return 0;
  const textSet = new Set(textNorm.split(' '));
  let hits = 0;
  for (const tok of qTokens) {
    if (textSet.has(tok)) hits++;
  }
  return hits / qTokens.length;
}

export function verifyClaim(claim: Claim, docsById: Map<string, Doc>): Verified {
  if (!claim.doc_id || !claim.quote || !claim.claim) {
    return { ...claim, ok: false, reason: 'MALFORMED_CLAIM' };
  }

  const doc = docsById.get(claim.doc_id);
  if (!doc) {
    return { ...claim, ok: false, reason: `UNKNOWN_DOC: ${claim.doc_id} not found` };
  }

  // Tier 4 social items can never serve as verified factual evidence unless corroborated
  if (doc.trust_tier === 4 || doc.type === 'social') {
    return {
      ...claim,
      ok: false,
      reason: `LOW_TRUST_TIER: ${claim.doc_id} is unverified Tier-4 social noise`,
    };
  }

  const qNorm = normalize(claim.quote);
  const tNorm = normalize(doc.text);

  if (qNorm.length < 6) {
    return { ...claim, ok: false, reason: 'QUOTE_TOO_SHORT' };
  }

  const isExactSubstring = tNorm.includes(qNorm);
  const overlap = tokenOverlapScore(qNorm, tNorm);

  if (!isExactSubstring && overlap < 0.85) {
    return {
      ...claim,
      ok: false,
      reason: `QUOTE_MISMATCH: quote not found in ${claim.doc_id} (overlap ${(overlap * 100).toFixed(0)}%)`,
    };
  }

  // Verify every number stated in the claim or quote exists in the source document
  const claimNums = extractNumbers(`${claim.claim} ${claim.quote}`);
  const docNums = new Set(extractNumbers(doc.text));

  for (const num of claimNums) {
    // Allow 4-digit years if date matches doc.date
    if (doc.date.startsWith(num)) continue;
    if (!docNums.has(num)) {
      return {
        ...claim,
        ok: false,
        reason: `NUMBER_HALLUCINATION: value "${num}" not present in ${claim.doc_id}`,
      };
    }
  }

  return { ...claim, ok: true };
}

export function verifyAllClaims(
  claims: Claim[],
  docsById: Map<string, Doc>
): {
  verified: Verified[];
  passedCount: number;
  droppedCount: number;
  passRate: number;
} {
  const verified = claims.map((c) => verifyClaim(c, docsById));
  const passedCount = verified.filter((v) => v.ok).length;
  const droppedCount = verified.length - passedCount;
  const passRate = verified.length === 0 ? 1 : Number((passedCount / verified.length).toFixed(3));

  return { verified, passedCount, droppedCount, passRate };
}