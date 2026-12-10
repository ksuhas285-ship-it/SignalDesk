import { recordPipelineStage, recordClaimVerification } from './metrics';
import type { Claim, Doc, Verified } from './types';
import { providerTrust } from './guard';
import { TICKER_CATALOG } from './market';

const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

const POSITIVE_CLAIM_RE = /\b(grew|growth|surged|jumped|rose|beat|strong\s+profit|record\s+profit|expanded|outperformed|upgrade|bullish\s+earnings|rate\s+cut)\b/i;
const NEGATIVE_CLAIM_RE = /\b(declined|fell|dropped|plunged|loss|slumped|weak|contracted|downgrade|fraud|penalty|rate\s+hike|default|negative\s+growth)\b/i;
const NEGATIVE_QUOTE_RE = /\b(decline|declined|fall|fell|drop|dropped|plunge|loss|negative|-\d+(?:\.\d+)?%|shrink|default|penalty|raises?\s+(?:the\s+)?(?:policy\s+)?repo\s+rate|rate\s+hike|probe|fraud)\b/i;
const POSITIVE_QUOTE_RE = /\b(growth|grew|strong\s+profit|record\s+profit|net\s+profit\s+(?:rose|grew|surged)|surged|rose|rally|record|expansion|upgrade|cut\s+(?:the\s+)?(?:policy\s+)?repo\s+rate|rate\s+cut)\b/i;

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'has', 'was', 'were', 'are', 'its', 'into',
  'over', 'under', 'about', 'company', 'stock', 'shares', 'reported', 'shows', 'remains', 'merits',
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

/** Explicit financial units attached to a number. Values are canonicalized, not converted. */
export function extractQuantityMarkers(value: string): string[] {
  const text = value.normalize('NFKC');
  const markers = new Set<string>();
  const numeric = '-?\\d[\\d,]*(?:\\.\\d+)?';
  const add = (pattern: RegExp, unit: string) => {
    for (const match of text.matchAll(pattern)) {
      if (match[1]) markers.add(`${normalizeNumberToken(match[1])}:${unit}`);
    }
  };

  add(new RegExp(`(?:₹|\\b(?:rs\\.?|inr)\\b)\\s*(${numeric})`, 'gi'), 'currency:INR');
  add(new RegExp(`(?:\\$|\\b(?:usd)\\b)\\s*(${numeric})`, 'gi'), 'currency:USD');
  add(new RegExp(`(${numeric})\\s*(?:%|percent(?:age)?|per\\s+cent)(?=\\s|$|[.,;])`, 'gi'), 'unit:percent');
  add(new RegExp(`(${numeric})\\s*(?:bps|basis\\s+points?)(?=\\s|$|[.,;])`, 'gi'), 'unit:bps');
  add(new RegExp(`(${numeric})\\s*(?:crores?|cr\\.?)(?=\\s|$|[.,;])`, 'gi'), 'scale:crore');
  add(new RegExp(`(${numeric})\\s*(?:lakhs?|lacs?)(?=\\s|$|[.,;])`, 'gi'), 'scale:lakh');
  add(new RegExp(`(${numeric})\\s*(?:millions?|mn)(?=\\s|$|[.,;])`, 'gi'), 'scale:million');
  add(new RegExp(`(${numeric})\\s*(?:billions?|bn)(?=\\s|$|[.,;])`, 'gi'), 'scale:billion');
  return [...markers].sort();
}

function contentTokens(text: string): string[] {
  return normalizeEvidenceText(text)
    .replace(/\b(?:roe|eps|ebitda|pe|p\/e)\b/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !STOPWORDS.has(t));
}

function mentionedCompanyIdentifiers(text: string): string[] {
  const normalized = text.toUpperCase();
  const found: string[] = [];
  for (const [ticker, meta] of Object.entries(TICKER_CATALOG)) {
    const tickerPattern = new RegExp(`(^|[^A-Z0-9])${ticker}([^A-Z0-9]|$)`, 'i');
    const namePattern = new RegExp(`(^|[^A-Z0-9])${meta.name}([^A-Z0-9]|$)`, 'i');
    if (tickerPattern.test(normalized) || namePattern.test(text)) found.push(ticker);
  }
  return found;
}

function checkEntityConsistency(claimText: string, doc: Doc): { ok: boolean; reason?: string } {
  if (!doc.company) return { ok: true };
  const expected = doc.company.toUpperCase();
  const mentioned = mentionedCompanyIdentifiers(claimText);
  const mismatched = mentioned.filter((ticker) => ticker !== expected);
  if (mismatched.length) {
    return {
      ok: false,
      reason: `ENTITY_MISMATCH: claim names ${mismatched.join(', ')} but source metadata is ${expected}`,
    };
  }
  return { ok: true };
}

function freshnessLimitDays(doc: Doc): number {
  switch (doc.type) {
    case 'price': return 3;
    case 'news': return 14;
    case 'sentiment': return 14;
    case 'macro': return 90;
    case 'filing':
    case 'result':
    case 'fundamental': return 180;
    default: return 60;
  }
}

/**
 * Deterministic quote-grounding gate. This is not a general natural-language entailment proof;
 * it enforces exact contiguous provenance, entity/date/numeric/unit consistency and conservative
 * lexical/polarity checks before a claim can enter the committed evidence set.
 */
export function checkClaimEntailment(claimText: string, quoteText: string): { ok: boolean; reason?: string } {
  const normClaim = normalizeEvidenceText(claimText);
  const normQuote = normalizeEvidenceText(quoteText);

  const claimPos = POSITIVE_CLAIM_RE.test(normClaim);
  const claimNeg = NEGATIVE_CLAIM_RE.test(normClaim);
  const quotePos = POSITIVE_QUOTE_RE.test(normQuote);
  const quoteNeg = NEGATIVE_QUOTE_RE.test(normQuote);

  if (claimPos && !claimNeg && quoteNeg && !quotePos) {
    return { ok: false, reason: 'ENTAILMENT_MISMATCH: positive claim contradicts negative evidence in quote' };
  }
  if (claimNeg && !claimPos && quotePos && !quoteNeg && !/risk|valuation|debt|p\/e|not\s+a\s+guarantee|volume/i.test(normClaim)) {
    return { ok: false, reason: 'ENTAILMENT_MISMATCH: negative claim contradicts positive evidence in quote' };
  }

  const claimTokens = contentTokens(claimText);
  const quoteTokens = new Set(contentTokens(quoteText));
  const quoteNormalized = normalizeEvidenceText(quoteText);
  if (claimTokens.length >= 3) {
    const overlap = claimTokens.filter((token) => quoteTokens.has(token) || quoteNormalized.includes(token.slice(0, Math.min(5, token.length)))).length;
    const minimumOverlap = Math.max(2, Math.ceil(claimTokens.length * 0.3));
    if (overlap < minimumOverlap) {
      return { ok: false, reason: 'ENTAILMENT_MISMATCH: insufficient topical overlap with the exact quoted passage' };
    }
  }

  const claimNumbers = extractNumbers(claimText);
  const quoteNumbers = new Set(extractNumbers(quoteText));
  for (const number of claimNumbers) {
    if (!quoteNumbers.has(number)) {
      return { ok: false, reason: `NUMBER_NOT_IN_QUOTE: ${number}` };
    }
  }

  const quoteMarkers = new Set(extractQuantityMarkers(quoteText));
  for (const marker of extractQuantityMarkers(claimText)) {
    if (!quoteMarkers.has(marker)) {
      return { ok: false, reason: `UNIT_NOT_IN_QUOTE: ${marker}` };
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
    return { ...claim, ok: false, reason: `LOW_TRUST_TIER: ${claim.doc_id} has no trusted HTTPS provider provenance` };
  }

  const sourceTime = Date.parse(doc.date);
  if (!Number.isFinite(sourceTime)) {
    return { ...claim, ok: false, reason: `INVALID_SOURCE_DATE: ${claim.doc_id} has no parseable publication/market date` };
  }
  if (sourceTime > Date.now() + 86_400_000) {
    return { ...claim, ok: false, reason: `FUTURE_SOURCE_DATE: ${claim.doc_id} is dated in the future` };
  }

  const assertsCurrentState = /\b(currently|current|latest|today|right now|as of now|at present|most recent)\b/i.test(claim.claim);
  if (assertsCurrentState) {
    const ageDays = (Date.now() - sourceTime) / 86_400_000;
    const limitDays = freshnessLimitDays(doc);
    if (ageDays > limitDays) {
      return { ...claim, ok: false, reason: `STALE_EVIDENCE: ${claim.doc_id} is ${Math.floor(ageDays)} days old; ${doc.type} freshness limit is ${limitDays} days` };
    }
  }

  const quote = normalizeEvidenceText(claim.quote);
  const source = normalizeEvidenceText(doc.text);
  if (quote.length < 18) return { ...claim, ok: false, reason: 'QUOTE_TOO_SHORT' };
  if (!source.includes(quote)) {
    return { ...claim, ok: false, reason: 'QUOTE_NOT_EXACT: the normalized quote is not a contiguous source passage' };
  }

  const entityCheck = checkEntityConsistency(claim.claim, doc);
  if (!entityCheck.ok) return { ...claim, ok: false, reason: entityCheck.reason };

  const quoteNumbers = new Set(extractNumbers(claim.quote));
  const claimNumbers = extractNumbers(claim.claim);
  for (const number of claimNumbers) {
    if (!quoteNumbers.has(number)) {
      return { ...claim, ok: false, reason: `NUMBER_NOT_IN_QUOTE: ${number}` };
    }
  }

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
  const started = performance.now();
  const verified = claims.map((claim) => verifyClaim(claim, docsById));
  const passedCount = verified.filter((claim) => claim.ok).length;
  recordPipelineStage('verify', performance.now() - started);
  recordClaimVerification(claims.length, passedCount);
  const droppedCount = verified.length - passedCount;
  return {
    verified,
    passedCount,
    droppedCount,
    passRate: verified.length ? Number((passedCount / verified.length).toFixed(4)) : 0,
  };
}
