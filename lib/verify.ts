import type { Claim, Doc, Verified } from './types';
import { providerTrust } from './guard';

const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

const POSITIVE_CLAIM_RE = /\b(grew|growth|surged|jumped|rose|beat|strong\s+profit|record\s+profit|expanded|outperformed|upgrade|bullish\s+earnings|rate\s+cut)\b/i;
const NEGATIVE_CLAIM_RE = /\b(declined|fell|dropped|plunged|loss|slumped|weak|contracted|downgrade|fraud|penalty|rate\s+hike|default|negative\s+growth)\b/i;
const NEGATIVE_QUOTE_RE = /\b(decline|declined|fall|fell|drop|dropped|plunge|loss|negative|-\d+(?:\.\d+)?%|shrink|default|penalty|raises?\s+(?:the\s+)?(?:policy\s+)?repo\s+rate|rate\s+hike|probe|fraud)\b/i;
const POSITIVE_QUOTE_RE = /\b(growth|grew|strong\s+profit|record\s+profit|net\s+profit\s+(?:rose|grew|surged)|surged|rose|rally|record|expansion|upgrade|cut\s+(?:the\s+)?(?:policy\s+)?repo\s+rate|rate\s+cut)\b/i;

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'has', 'was', 'were', 'are', 'its', 'into',
  'over', 'under', 'about', 'company', 'stock', 'shares', 'reported', 'shows', 'shows', 'remains', 'merits',
  'review', 'recent', 'baseline', 'snapshot', 'current', 'metric', 'evidence', 'source', 'period', 'quarter',
  'not', 'guarantee', 'future', 'performance', 'exposed', 'risk', 'primary', 'event', 'impact', 'assessed',
]);

export function normalizeEvidenceText(value: string): string {
  return value
    .normalize('NFKC')
    .replace(INVISIBLE, '')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\u00A0/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeNumberToken(value: string): string {
  const cleaned = value.replace(/,/g, '').replace(/\.$/, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? String(parsed) : cleaned;
}

export function extractNumbers(value: string): string[] {
  const matches = value.match(/-?\d[\d,]*(?:\.\d+)?/g) ?? [];
  return matches.map(normalizeNumberToken);
}

function contentTokens(text: string): string[] {
  return normalizeEvidenceText(text)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !STOPWORDS.has(t));
}

/**
 * Second-pass deterministic claim-entailment gate.
 * Verifies that the verbatim quote actually supports the polarity and subject of the claim.
 */
export function checkClaimEntailment(claimText: string, quoteText: string): { ok: boolean; reason?: string } {
  const normClaim = normalizeEvidenceText(claimText);
  const normQuote = normalizeEvidenceText(quoteText);

  const claimPos = POSITIVE_CLAIM_RE.test(normClaim);
  const claimNeg = NEGATIVE_CLAIM_RE.test(normClaim);
  const quotePos = POSITIVE_QUOTE_RE.test(normQuote);
  const quoteNeg = NEGATIVE_QUOTE_RE.test(normQuote);

  // Reject clear polarity contradictions (e.g. claiming "surged/grew" when quote shows only negative/decline)
  if (claimPos && !claimNeg && quoteNeg && !quotePos) {
    return { ok: false, reason: 'ENTAILMENT_MISMATCH: positive claim contradicts negative evidence in quote' };
  }
  if (claimNeg && !claimPos && quotePos && !quoteNeg && !/risk|valuation|debt|p\/e|not\s+a\s+guarantee|volume/i.test(normClaim)) {
    return { ok: false, reason: 'ENTAILMENT_MISMATCH: negative claim contradicts positive evidence in quote' };
  }

  // Require grounding: either shared numeric values OR meaningful lexical overlap with the quote
  const claimNums = extractNumbers(claimText);
  const quoteNums = new Set(extractNumbers(quoteText));
  const hasSharedNumber = claimNums.length > 0 && claimNums.every((n) => quoteNums.has(n));

  if (!hasSharedNumber) {
    const cTokens = contentTokens(claimText);
    const qTokens = new Set(contentTokens(quoteText));
    const qText = normalizeEvidenceText(quoteText);
    const overlap = cTokens.filter((t) => qTokens.has(t) || qText.includes(t.slice(0, Math.min(5, t.length)))).length;
    if (cTokens.length >= 3 && overlap === 0) {
      return { ok: false, reason: 'ENTAILMENT_MISMATCH: claim topic is not supported by the quoted passage' };
    }
  }

  return { ok: true };
}

export function verifyClaim(claim: Claim, docsById: Map<string, Doc>): Verified {
  if (!claim.doc_id || !claim.quote || !claim.claim) {
    return { ...claim, ok: false, reason: 'MALFORMED_CLAIM' };
  }

  const doc = docsById.get(claim.doc_id);
  if (!doc) return { ...claim, ok: false, reason: `UNKNOWN_DOC: ${claim.doc_id} not found` };
  const effectiveTier = providerTrust(doc);
  if (effectiveTier === 4 || doc.type === 'social') {
    return { ...claim, ok: false, reason: `LOW_TRUST_TIER: ${claim.doc_id} has no trusted provider provenance` };
  }

  const quote = normalizeEvidenceText(claim.quote);
  const source = normalizeEvidenceText(doc.text);
  if (quote.length < 18) return { ...claim, ok: false, reason: 'QUOTE_TOO_SHORT' };
  if (!source.includes(quote)) {
    return { ...claim, ok: false, reason: 'QUOTE_NOT_EXACT: the normalized quote is not a contiguous source passage' };
  }

  // Gate 1: Every numeric assertion in the claim must appear in the exact quoted passage
  const quoteNumbers = new Set(extractNumbers(claim.quote));
  const claimNumbers = extractNumbers(claim.claim);
  for (const number of claimNumbers) {
    if (!quoteNumbers.has(number)) {
      return { ...claim, ok: false, reason: `NUMBER_NOT_IN_QUOTE: ${number}` };
    }
  }

  // Gate 2: Second-pass entailment check ensuring the quote semantically supports the claim
  const entailment = checkClaimEntailment(claim.claim, claim.quote);
  if (!entailment.ok) {
    return { ...claim, ok: false, reason: entailment.reason };
  }

  return { ...claim, ok: true };
}

export function verifyAllClaims(claims: Claim[], docsById: Map<string, Doc>): {
  verified: Verified[];
  passedCount: number;
  droppedCount: number;
  passRate: number;
} {
  const verified = claims.map((claim) => verifyClaim(claim, docsById));
  const passedCount = verified.filter((claim) => claim.ok).length;
  const droppedCount = verified.length - passedCount;
  return {
    verified,
    passedCount,
    droppedCount,
    passRate: verified.length ? Number((passedCount / verified.length).toFixed(4)) : 0,
  };
}
