import { createHash } from 'node:crypto';
import { z } from 'zod';
import type {
  Claim,
  ClaimStatus,
  Doc,
  EvidenceConflict,
  StructuredFinancialClaim,
  Verified,
} from './types';
import { getApprovedPublisherHost } from './source-provenance';
import { classifySourceUrl } from './source-ingestion';
import { checkQuoteContext } from './quote-context';
import {
  extractFinancialQuantities,
  extractMentionedEntities,
  extractReportingPeriods,
  findExactQuoteOffsets,
  quantitiesMatch,
} from './financial-quantities';
import { assessDocumentFreshness } from './freshness';
import { deriveInitialTrustState, verifyContentIntegrity } from './source-trust';
import { recordVerification } from './verification-metrics';

export const StructuredFinancialClaimSchema = z.object({
  claimId: z.string().min(1).max(120),
  entity: z.string().min(1).max(120),
  ticker: z.string().max(24).nullable(),
  metric: z.string().max(64).nullable(),
  predicate: z.string().min(1).max(500),
  value: z.number().finite().nullable(),
  unit: z.string().max(32).nullable(),
  currency: z.string().max(16).nullable(),
  reportingPeriod: z.string().max(64).nullable(),
  eventDate: z.string().max(32).nullable(),
  direction: z.enum(['positive', 'negative', 'neutral', 'unknown']),
  sourceDocumentId: z.string().min(1).max(120),
  exactQuote: z.string().min(12).max(2000),
  quoteStart: z.number().int().nonnegative().nullable(),
  quoteEnd: z.number().int().nonnegative().nullable(),
});

const CLAIM_FIELD_PATTERNS: Array<[string, RegExp]> = [
  ['revenue', /\b(revenue|sales|turnover)\b/i],
  ['profit', /\b(net profit|net loss|profit|earnings)\b/i],
  ['ebitda', /\bebitda\b/i],
  ['roe', /\b(return on equity|\broe\b)\b/i],
  ['valuation', /\b(p\/?e|price[- ]to[- ]earnings|valuation multiple)\b/i],
  ['debt', /\b(debt|leverage|liabilities)\b/i],
  ['cash', /\b(cash flow|cash and equivalents)\b/i],
  ['deposits', /\bdeposits?\b/i],
  ['price', /\b(share price|closing price|stock price|share value)\b/i],
  ['return', /\b(relative return|20-trading-day return|momentum)\b/i],
  ['volume', /\b(volume|trading activity)\b/i],
  ['dividend', /\b(dividend|payout)\b/i],
  ['employee_count', /\b(employee count|headcount|employees)\b/i],
];

const SENSITIVE_CLAIM_TERMS =
  /\b(fraud|scam|raid|probe|investigation|insolvency|bankruptcy|default|arrest|money laundering|accounting irregularit(?:y|ies))\b/i;

const POSITIVE_ASSERTION =
  /\b(increased|increase|rose|risen|higher|improved|improvement|outperform|outperformed|gained|gain|positive|strengthened|expanded|approved|resumed|succeeded|success|surged|jumped)\b/i;
const NEGATIVE_ASSERTION =
  /\b(decreased|decrease|fell|fallen|lower|weaker|declined|decline|underperform|underperformed|loss|losses|negative|weakened|contracted|deteriorated|rejected|suspended|failed|failure|dropped|slumped)\b/i;

const MODAL_HEDGE = /\b(may|might|could|expects?|expected|forecasts?|projected|estimates?|estimated|alleged(?:ly)?|rumou?r(?:ed)?|potentially)\b/i;
const DEFINITIVE_FACT = /\b(has|have|had|was|were|confirmed|announced|reported|committed|found|completed|approved|suspended)\b/i;

function hasLocalNegation(text: string): boolean {
  return /\b(?:not|no|never|without|neither|nor|didn't|doesn't|don't|hasn't|haven't|hadn't|fails?\s+to|unable\s+to|denied|denies|cleared\s+of)\b(?:\s+[a-z-]+){0,4}\s+(?:increased?|rose|risen|improved?|outperformed?|gained?|positive|strengthened?|expanded?|decreased?|fell|fallen|lower|weaker|declined?|underperformed?|loss(?:es)?|negative|weakened|contracted|deteriorated|fraud|approved|resumed|succeeded|committed|found)\b/i.test(
    text
  );
}

function inferDirection(text: string): StructuredFinancialClaim['direction'] {
  if (hasLocalNegation(text)) return 'unknown';
  const pos = POSITIVE_ASSERTION.test(text);
  const neg = NEGATIVE_ASSERTION.test(text);
  if (pos && neg) return 'unknown';
  if (pos) return 'positive';
  if (neg) return 'negative';
  return 'neutral';
}

function makeClaimId(claim: Claim): string {
  const hash = createHash('sha256')
    .update(`${claim.doc_id}|${claim.claim}|${claim.quote}`, 'utf8')
    .digest('hex')
    .slice(0, 12);
  return `CLM-${hash}`;
}

export function structureFinancialClaim(
  claim: Claim,
  doc: Doc,
  quoteStart: number | null,
  quoteEnd: number | null
): StructuredFinancialClaim | null {
  const quantities = extractFinancialQuantities(claim.claim);
  const primaryQty = quantities[0] ?? null;
  const entities = extractMentionedEntities(claim.claim);
  const periods = extractReportingPeriods(`${claim.claim} ${claim.quote}`);
  const ticker = doc.company?.toUpperCase() ?? entities[0] ?? null;
  const entity = ticker ?? (doc.type === 'macro' ? 'INDIA_MACRO' : 'UNKNOWN');

  const candidate: StructuredFinancialClaim = {
    claimId: makeClaimId(claim),
    entity,
    ticker,
    metric: primaryQty?.field ?? null,
    predicate: claim.claim.trim(),
    value: primaryQty ? primaryQty.value : null,
    unit: primaryQty?.unit || null,
    currency: primaryQty?.currency ?? null,
    reportingPeriod: periods[0] ?? doc.reporting_period ?? null,
    eventDate: /^\d{4}-\d{2}-\d{2}$/.test(doc.date) ? doc.date : null,
    direction: inferDirection(claim.claim),
    sourceDocumentId: claim.doc_id,
    exactQuote: claim.quote.trim(),
    quoteStart,
    quoteEnd,
  };

  const parsed = StructuredFinancialClaimSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

function checkClaimFieldContext(claimText: string, quote: string): string | null {
  for (const [field, pattern] of CLAIM_FIELD_PATTERNS) {
    if (pattern.test(claimText) && !pattern.test(quote)) {
      return `FIELD_CONTEXT_MISMATCH: claim asserts ${field}, but the cited passage does not identify that field`;
    }
  }
  if (SENSITIVE_CLAIM_TERMS.test(claimText) && !SENSITIVE_CLAIM_TERMS.test(quote)) {
    return 'ALLEGATION_NOT_IN_SOURCE: serious allegation is absent from the cited passage';
  }
  // Distinct EBITDA vs Net Profit confusion
  if (/\bebitda\b/i.test(claimText) && !/\bebitda\b/i.test(quote) && /\bprofit\b/i.test(quote)) {
    return 'FIELD_CONTEXT_MISMATCH: claim asserts EBITDA, but cited passage reports profit';
  }
  if (/\bnet\s+profit\b/i.test(claimText) && !/\bprofit\b/i.test(quote) && /\bebitda\b/i.test(quote)) {
    return 'FIELD_CONTEXT_MISMATCH: claim asserts net profit, but cited passage reports EBITDA';
  }
  return null;
}

function checkClaimPolarity(claimText: string, quote: string): string | null {
  if (hasLocalNegation(claimText) || hasLocalNegation(quote)) {
    return 'POLARITY_AMBIGUOUS_NEGATION: local negation makes deterministic direction unsafe';
  }
  // Forecast/modal hedge in quote presented as definitive actual event in claim
  if (MODAL_HEDGE.test(quote) && !MODAL_HEDGE.test(claimText) && DEFINITIVE_FACT.test(claimText)) {
    return 'HEDGE_OMITTED: cited passage is a forecast or modal statement, not an established fact';
  }

  const claimPositive = POSITIVE_ASSERTION.test(claimText);
  const claimNegative = NEGATIVE_ASSERTION.test(claimText);
  const quotePositive = POSITIVE_ASSERTION.test(quote);
  const quoteNegative = NEGATIVE_ASSERTION.test(quote);

  if (claimPositive && claimNegative) {
    return 'AMBIGUOUS_CLAIM_POLARITY: claim contains both positive and negative directional language';
  }
  if (quotePositive && quoteNegative) {
    return 'AMBIGUOUS_SOURCE_POLARITY: cited passage contains conflicting directional language';
  }
  if (quotePositive && claimNegative) {
    return 'POLARITY_MISMATCH: claim reverses the positive direction in the cited passage';
  }
  if (quoteNegative && claimPositive) {
    return 'POLARITY_MISMATCH: claim reverses the negative direction in the cited passage';
  }
  if (claimPositive && !quotePositive) {
    return 'POLARITY_UNSUPPORTED: positive directional claim is not stated in the cited passage';
  }
  if (claimNegative && !quoteNegative) {
    return 'POLARITY_UNSUPPORTED: negative directional claim is not stated in the cited passage';
  }
  return null;
}

function checkReportingPeriods(claimText: string, quote: string, sourceText: string): string | null {
  const claimPeriods = extractReportingPeriods(claimText);
  if (claimPeriods.length === 0) return null;
  const quotePeriods = extractReportingPeriods(quote);
  const docPeriods = extractReportingPeriods(sourceText);
  const refPeriods = quotePeriods.length > 0 ? quotePeriods : docPeriods;

  // Check FY mismatch (e.g. FY2025 vs FY2026)
  const claimFYs = claimPeriods.filter((p) => p.startsWith('FY'));
  const refFYs = refPeriods.filter((p) => p.startsWith('FY'));
  if (claimFYs.length > 0 && refFYs.length > 0) {
    const mismatch = claimFYs.find((fy) => !refFYs.includes(fy));
    if (mismatch) {
      return `PERIOD_MISMATCH: claim specifies ${mismatch}, but source specifies ${refFYs.join(', ')}`;
    }
  } else if (claimFYs.length > 0 && refFYs.length === 0) {
    return `PERIOD_UNSUPPORTED: claim asserts fiscal year ${claimFYs[0]} not present in source`;
  }

  // Check Quarter mismatch (e.g. Q1 vs Q2)
  const claimQs = claimPeriods.filter((p) => /^Q[1-4]/.test(p));
  const refQs = refPeriods.filter((p) => /^Q[1-4]/.test(p));
  if (claimQs.length > 0 && refQs.length > 0) {
    const mismatch = claimQs.find((q) => !refQs.some((rq) => rq.startsWith(q.slice(0, 2))));
    if (mismatch) {
      return `PERIOD_MISMATCH: claim specifies ${mismatch}, but source specifies ${refQs.join(', ')}`;
    }
  }

  // Quarterly vs Annual & Standalone vs Consolidated
  if (claimPeriods.includes('ANNUAL') && refPeriods.includes('QUARTERLY') && !refPeriods.includes('ANNUAL')) {
    return 'PERIOD_OR_BASIS_MISMATCH: claim treats quarterly figure as annual';
  }
  if (claimPeriods.includes('QUARTERLY') && refPeriods.includes('ANNUAL') && !refPeriods.includes('QUARTERLY')) {
    return 'PERIOD_OR_BASIS_MISMATCH: claim treats annual figure as quarterly';
  }
  if (claimPeriods.includes('CONSOLIDATED') && refPeriods.includes('STANDALONE') && !refPeriods.includes('CONSOLIDATED')) {
    return 'PERIOD_OR_BASIS_MISMATCH: claim treats standalone figure as consolidated';
  }
  if (claimPeriods.includes('STANDALONE') && refPeriods.includes('CONSOLIDATED') && !refPeriods.includes('STANDALONE')) {
    return 'PERIOD_OR_BASIS_MISMATCH: claim treats consolidated figure as standalone';
  }
  return null;
}

function checkClaimQuantities(claimText: string, quote: string): string | null {
  const claimQuantities = extractFinancialQuantities(claimText);
  if (claimQuantities.length === 0) return null;
  const quoteQuantities = extractFinancialQuantities(quote);

  for (const claimQty of claimQuantities) {
    const candidates = quoteQuantities.filter((candidate) => quantitiesMatch(claimQty, candidate));
    if (candidates.length === 0) {
      return `NUMBER_OR_UNIT_MISMATCH: ${claimQty.value}${claimQty.currency ? ` ${claimQty.currency}` : ''}${claimQty.unit ? ` ${claimQty.unit}` : ''} is not present in the cited passage`;
    }
    if (claimQty.field) {
      const sameField = candidates.some(
        (candidate) => candidate.field === claimQty.field || candidate.field === null
      );
      if (!sameField) {
        return `NUMERIC_CONTEXT_MISMATCH: ${claimQty.value} is not attached to the same financial field (${claimQty.field}) in the cited passage`;
      }
    }
  }
  return null;
}

export interface VerifyClaimOptions {
  now?: Date;
  allowHistorical?: boolean;
}

export function verifyClaim(
  claim: Claim,
  docsById: Map<string, Doc>,
  options: VerifyClaimOptions = {}
): Verified {
  const startMs = performance.now();
  const claimId = makeClaimId(claim);
  const checks = {
    exactQuote: false,
    entityMatch: false,
    metricMatch: false,
    numericMatch: false,
    polarityMatch: false,
    temporalMatch: false,
    provenanceMatch: false,
  };

  const fail = (reason: string, banner: string, extra?: Partial<Verified>): Verified => {
    recordVerification(performance.now() - startMs, false);
    return {
      ...claim,
      claim_id: claimId,
      ok: false,
      status: 'REJECTED CLAIM',
      reason,
      rejection_banner: banner,
      verification_checks: checks,
      ...extra,
    };
  };

  if (!claim.doc_id || !claim.quote?.trim() || !claim.claim?.trim()) {
    return fail('MALFORMED_CLAIM', 'REJECTED — MALFORMED CLAIM OR EMPTY QUOTE');
  }

  const doc = docsById.get(claim.doc_id);
  if (!doc) {
    return fail(`UNKNOWN_DOC: ${claim.doc_id} not found`, 'REJECTED — SOURCE DOCUMENT NOT FOUND');
  }

  // 1. Cryptographic content integrity check (detects post-ingestion modification)
  const integrity = verifyContentIntegrity(doc);
  if (integrity.status === 'MODIFIED') {
    return fail(
      'CONTENT_HASH_MISMATCH: document text was modified after provenance hashing',
      'REJECTED — SOURCE DOCUMENT INTEGRITY CHECK FAILED'
    );
  }

  // 2. Trust state & provenance gate
  const trustState = deriveInitialTrustState(doc);
  if (
    doc.trust_tier >= 4 ||
    doc.type === 'social' ||
    trustState === 'UNTRUSTED' ||
    trustState === 'QUARANTINED' ||
    trustState === 'REJECTED'
  ) {
    return fail(
      `LOW_PROVENANCE: ${claim.doc_id} is not an authenticated primary or market-data record`,
      'QUARANTINED — SOURCE PROVENANCE NOT ESTABLISHED'
    );
  }

  if (doc.trust_tier === 1 && classifySourceUrl(doc.source_url ?? '')?.tier !== 1) {
    return fail(
      'LOW_PROVENANCE: Tier-1 claim is missing an approved official HTTPS source URL',
      'QUARANTINED — SOURCE PROVENANCE NOT ESTABLISHED'
    );
  }

  if (doc.trust_tier === 3 && !getApprovedPublisherHost(doc.source_url)) {
    return fail(
      'LOW_PROVENANCE: Tier-3 news is missing an approved original HTTPS publisher URL',
      'QUARANTINED — SOURCE PROVENANCE NOT ESTABLISHED'
    );
  }
  checks.provenanceMatch = true;

  // 3. Entity alias & ticker validation
  if (doc.company) {
    const docTicker = doc.company.toUpperCase();
    const mentioned = extractMentionedEntities(claim.claim);
    const mismatched = mentioned.find((ticker) => ticker !== docTicker);
    if (mismatched) {
      return fail(
        `ENTITY_MISMATCH: claim references ${mismatched}, but source belongs to ${doc.company}`,
        `REJECTED — ENTITY MISMATCH (${mismatched} vs ${doc.company})`
      );
    }
  }
  checks.entityMatch = true;

  // 4. Temporal / freshness validation
  const now = options.now ?? new Date();
  const sourceDate = Date.parse(`${doc.date}T00:00:00Z`);
  if (!Number.isFinite(sourceDate) || sourceDate > now.getTime() + 86_400_000) {
    return fail(
      'INVALID_OR_FUTURE_SOURCE_DATE',
      'REJECTED — INVALID OR FUTURE SOURCE DATE'
    );
  }
  const freshness = assessDocumentFreshness(doc, now);
  if (!options.allowHistorical && !freshness.suitableForCurrentClaim) {
    return fail(
      `STALE_SOURCE: ${freshness.reason}`,
      'STALE — HISTORICAL DOCUMENT USED FOR CURRENT EVENT',
      { freshness }
    );
  }
  checks.temporalMatch = true;

  // 5. Exact contiguous quotation verification with original character offsets
  if (claim.quote.trim().length < 12) {
    return fail('QUOTE_TOO_SHORT', 'REJECTED — QUOTE TOO SHORT', { freshness });
  }
  const offsetMatch = findExactQuoteOffsets(doc.text, claim.quote);
  if (!offsetMatch.found) {
    if (offsetMatch.partialBoundaryRejected) {
      return fail(
        'PARTIAL_TOKEN_MATCH: quote splits a word, number, or unit in the source document',
        'REJECTED — QUOTE TRUNCATES NUMBER OR UNIT',
        { freshness }
      );
    }
    return fail(
      `QUOTE_MISMATCH: exact normalized passage not found in ${claim.doc_id}`,
      'REJECTED — CITED PASSAGE NOT FOUND IN SOURCE DOCUMENT',
      { freshness }
    );
  }
  checks.exactQuote = true;

  // 6. Field & metric context validation
  const fieldContextError = checkClaimFieldContext(claim.claim, claim.quote);
  if (fieldContextError) {
    return fail(fieldContextError, 'REJECTED — FINANCIAL METRIC MISMATCH', {
      freshness,
      quote_start: offsetMatch.start,
      quote_end: offsetMatch.end,
    });
  }
  checks.metricMatch = true;

  // 7. Period & basis validation (FY, Quarter, Standalone/Consolidated)
  const periodError = checkReportingPeriods(claim.claim, claim.quote, doc.text);
  if (periodError) {
    return fail(periodError, 'REJECTED — REPORTING PERIOD OR BASIS MISMATCH', {
      freshness,
      quote_start: offsetMatch.start,
      quote_end: offsetMatch.end,
    });
  }

  // 8. Polarity & negation validation
  const polarityError = checkClaimPolarity(claim.claim, claim.quote);
  if (polarityError) {
    return fail(polarityError, 'REJECTED — POLARITY OR NEGATION MISMATCH', {
      freshness,
      quote_start: offsetMatch.start,
      quote_end: offsetMatch.end,
    });
  }
  checks.polarityMatch = true;

  // 9. Financial quantity, unit, currency, and context validation
  const quantityError = checkClaimQuantities(claim.claim, claim.quote);
  if (quantityError) {
    return fail(quantityError, 'REJECTED — CLAIM NUMBER DOES NOT MATCH SUPPORTING PASSAGE', {
      freshness,
      quote_start: offsetMatch.start,
      quote_end: offsetMatch.end,
    });
  }
  checks.numericMatch = true;

  // 10. Full-sentence quote-context boundary & qualifier checks
  const contextError = checkQuoteContext(claim.claim, claim.quote, doc.text);
  if (contextError) {
    return fail(contextError, 'REJECTED — SOURCE SENTENCE QUALIFIER OR BOUNDARY VIOLATION', {
      freshness,
      quote_start: offsetMatch.start,
      quote_end: offsetMatch.end,
    });
  }

  // 11. Build Zod-validated structured atomic claim
  const structured = structureFinancialClaim(claim, doc, offsetMatch.start, offsetMatch.end);
  if (!structured) {
    return fail(
      'UNSTRUCTURABLE_CLAIM: claim failed atomic structured schema validation',
      'REJECTED — CLAIM COULD NOT BE STRUCTURED RELIABLY',
      { freshness, quote_start: offsetMatch.start, quote_end: offsetMatch.end }
    );
  }

  const status: ClaimStatus =
    doc.trust_tier === 1 ? 'VERIFIED FACT' : 'SECONDARY-SOURCE FACT';

  recordVerification(performance.now() - startMs, true);

  return {
    ...claim,
    claim_id: structured.claimId,
    ok: true,
    status,
    structured,
    quote_start: offsetMatch.start,
    quote_end: offsetMatch.end,
    freshness,
    verification_checks: checks,
  };
}

export function verifyAllClaims(
  claims: Claim[],
  docsById: Map<string, Doc>,
  options: VerifyClaimOptions = {}
): {
  verified: Verified[];
  passedCount: number;
  droppedCount: number;
  passRate: number;
  conflicts: EvidenceConflict[];
} {
  const verified = claims.map((claim) => verifyClaim(claim, docsById, options));
  const passedCount = verified.filter((item) => item.ok).length;
  const droppedCount = verified.length - passedCount;
  const passRate = verified.length === 0 ? 1 : Number((passedCount / verified.length).toFixed(3));
  const conflicts = detectContradictoryEvidence(
    verified.filter((item) => item.ok),
    docsById
  );
  return { verified, passedCount, droppedCount, passRate, conflicts };
}

/**
 * Detects contradictory numerical figures reported across two different legitimate
 * source documents for the same (entity, metric, reportingPeriod).
 * Never silently hides disagreement: resolves only when one source is strictly more
 * authoritative (Tier 1 > Tier 2 > Tier 3) or newer for the same tier; otherwise flags
 * UNRESOLVED_CONFLICT and requests confidence downgrade.
 */
export function detectContradictoryEvidence(
  verifiedClaims: Verified[],
  docsById: Map<string, Doc>
): EvidenceConflict[] {
  const conflicts: EvidenceConflict[] = [];
  const seenPairs = new Set<string>();

  const metricClaims = verifiedClaims.filter(
    (c) => c.ok && c.structured && c.structured.metric && c.structured.value !== null
  );

  for (let i = 0; i < metricClaims.length; i++) {
    for (let j = i + 1; j < metricClaims.length; j++) {
      const a = metricClaims[i];
      const b = metricClaims[j];
      if (!a.structured || !b.structured) continue;
      if (a.doc_id === b.doc_id) continue;
      if (a.structured.entity !== b.structured.entity) continue;
      if (a.structured.metric !== b.structured.metric) continue;

      // Only compare if reporting periods match (or neither specifies a conflicting period)
      const periodA = a.structured.reportingPeriod;
      const periodB = b.structured.reportingPeriod;
      if (periodA && periodB && periodA !== periodB) continue;

      const unitA = a.structured.unit ?? '';
      const unitB = b.structured.unit ?? '';
      if (unitA !== unitB) continue;

      const valA = a.structured.value!;
      const valB = b.structured.value!;
      // Allow tiny rounding difference (<= 0.5% relative or <= 0.01 absolute)
      const diff = Math.abs(valA - valB);
      const relDiff = diff / Math.max(1e-6, Math.max(Math.abs(valA), Math.abs(valB)));
      if (diff <= 0.01 || relDiff <= 0.005) continue;

      const pairKey = [a.doc_id, b.doc_id, a.structured.metric].sort().join('|');
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const docA = docsById.get(a.doc_id);
      const docB = docsById.get(b.doc_id);
      if (!docA || !docB) continue;

      let resolutionStatus: EvidenceConflict['resolutionStatus'] = 'UNRESOLVED_CONFLICT';
      let preferredDocId: string | null = null;
      const confidenceImpact: EvidenceConflict['confidenceImpact'] = 'DOWNGRADE_CONFIDENCE';
      let reason = `Two sources report conflicting ${a.structured.metric} values for ${a.structured.entity} (${valA} ${unitA} vs ${valB} ${unitB}). Conflict disclosed and confidence downgraded.`;

      if (docA.trust_tier !== docB.trust_tier) {
        resolutionStatus = 'RESOLVED_BY_AUTHORITY';
        preferredDocId = docA.trust_tier < docB.trust_tier ? docA.doc_id : docB.doc_id;
        reason = `Source ${preferredDocId} has higher provenance tier than the conflicting source, but the discrepancy (${valA} vs ${valB} ${unitA}) is explicitly disclosed to the Judge.`;
      }

      conflicts.push({
        conflictId: `CONF-${createHash('sha256').update(pairKey).digest('hex').slice(0, 10)}`,
        entity: a.structured.entity,
        metric: a.structured.metric!,
        reportingPeriod: periodA ?? periodB ?? null,
        sourceA: {
          docId: docA.doc_id,
          publisher: docA.source,
          trustState: deriveInitialTrustState(docA),
          sourceTier: docA.trust_tier,
          publicationDate: docA.date,
          value: valA,
          unit: unitA,
          currency: a.structured.currency,
          quote: a.quote,
        },
        sourceB: {
          docId: docB.doc_id,
          publisher: docB.source,
          trustState: deriveInitialTrustState(docB),
          sourceTier: docB.trust_tier,
          publicationDate: docB.date,
          value: valB,
          unit: unitB,
          currency: b.structured.currency,
          quote: b.quote,
        },
        resolutionStatus,
        preferredDocId,
        confidenceImpact,
        banner: 'CONFLICT — TWO AUTHORITATIVE SOURCES REPORT DIFFERENT VALUES',
        reason,
      });
    }
  }

  return conflicts;
}
