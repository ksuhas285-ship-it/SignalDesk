import type {
  ContextAdmissionDecision,
  Doc,
  EvidenceGraphNode,
  Verified,
} from './types';
import type { EvidenceContribution } from './evidence-scoring';
import { buildSourceProvenance, deriveInitialTrustState } from './source-trust';

/**
 * Constructs a complete traceable Evidence Graph linking every claim
 * (verified or rejected) to its source provenance, exact offsets,
 * deterministic checks, trust decision, bounded forecast impact, and Judge explanation.
 * Rejected claims are strictly guaranteed committedDelta = 0.
 */
export function buildEvidenceGraph(params: {
  allClaims: Verified[];
  docsById: Map<string, Doc>;
  admissionsByDocId: Map<string, ContextAdmissionDecision>;
  contributions: EvidenceContribution[];
}): EvidenceGraphNode[] {
  const { allClaims, docsById, admissionsByDocId, contributions } = params;
  const contribByDocId = new Map<string, EvidenceContribution>();
  for (const c of contributions) {
    if (!contribByDocId.has(c.doc_id) || Math.abs(c.delta) > Math.abs(contribByDocId.get(c.doc_id)!.delta)) {
      contribByDocId.set(c.doc_id, c);
    }
  }

  return allClaims.map((item, idx) => {
    const doc = docsById.get(item.doc_id) ?? null;
    const admission = admissionsByDocId.get(item.doc_id) ?? null;
    const provenance = admission?.provenance ?? (doc ? buildSourceProvenance(doc) : null);
    const contrib = item.ok ? contribByDocId.get(item.doc_id) ?? null : null;
    const committedDelta = item.ok && contrib ? contrib.delta : 0;
    const weight = item.ok && contrib ? contrib.weight : 0;

    const checks = item.verification_checks ?? {
      exactQuote: item.ok,
      entityMatch: item.ok,
      metricMatch: item.ok,
      numericMatch: item.ok,
      polarityMatch: item.ok,
      temporalMatch: item.ok,
      provenanceMatch: item.ok,
    };

    const trustState = admission?.trustState ?? (doc ? deriveInitialTrustState(doc) : 'REJECTED');
    const claimStatus = item.status ?? (item.ok ? (doc?.trust_tier === 1 ? 'VERIFIED FACT' : 'SECONDARY-SOURCE FACT') : 'REJECTED CLAIM');

    const judgeExplanation = item.ok
      ? committedDelta !== 0
        ? `[${claimStatus}] Verified against ${item.doc_id} (${provenance?.publisher ?? doc?.source ?? 'source'}); contributed ${(committedDelta * 100).toFixed(2)} pp to forecast.`
        : `[${claimStatus}] Verified against ${item.doc_id}, recorded as supporting context with 0.00 pp committed forecast impact.`
      : `[REJECTED CLAIM] ${item.rejection_banner ?? item.reason ?? 'Failed deterministic verification'}. Zero committed forecast impact.`;

    return {
      claimId: item.claim_id ?? `CLM-${idx + 1}`,
      claimText: item.claim,
      claimStatus,
      sourceDocumentId: item.doc_id,
      provenance,
      exactQuote: item.quote,
      quoteStart: item.quote_start ?? null,
      quoteEnd: item.quote_end ?? null,
      structuredClaim: item.structured ?? null,
      checks,
      trustDecision: {
        trustState,
        accepted: item.ok && (admission ? admission.accepted : true),
        reason: item.ok
          ? admission?.reason ?? 'Passed deterministic claim and provenance verification.'
          : item.reason ?? 'Failed verification.',
        banner: item.rejection_banner ?? admission?.rejectionBanner,
      },
      forecastImpact: {
        committedDelta,
        weight,
        reason: item.ok
          ? contrib?.reason ?? 'Directional or freshness weight was zero; no probability adjustment applied.'
          : 'Rejected claim: strictly zero committed forecast impact.',
      },
      judgeExplanation,
    };
  });
}
