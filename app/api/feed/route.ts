import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { addRuntimeDoc, getAllDocs } from '@/lib/search';
import { evaluateFeedItem } from '@/lib/guard';
import { runCompanyAnalysis } from '@/lib/agents';
import { buildUntrustedFeedDocument } from '@/lib/feed-input';
import { verifySubmittedSourceQuote } from '@/lib/source-ingestion';
import { getCalibrationData } from '@/lib/portfolio';
import { consumeRateLimit, readLimitedBody, requestClientKey, RequestBodyTooLargeError } from '@/lib/rate-limit';
import { buildSourceProvenance, computeContentHash, transitionTrustState } from '@/lib/source-trust';
import { admitEvidenceToResearchContext, DEFAULT_RESEARCH_POLICY } from '@/lib/context-firewall';
import { recordApiError } from '@/lib/verification-metrics';
import type { Doc, TrustState } from '@/lib/types';

// Strictly rejects all client-supplied trust/provenance/date/source/type fields.
const FeedPostSchema = z.object({
  company: z.string().trim().toUpperCase().regex(/^[A-Z0-9&.-]{2,24}$/),
  text: z.string().trim().min(8).max(1_500),
  source_url: z.string().trim().url().max(1_000).optional(),
}).strict();

export async function GET() {
  const docs = getAllDocs();
  const feedItems = docs
    .filter((doc) => doc.type === 'social' || doc.type === 'news' || doc.doc_id.startsWith('LIVE-'))
    .slice(-20)
    .reverse();
  return NextResponse.json({
    items: feedItems.map((doc) => ({
      doc,
      verdict: evaluateFeedItem(doc, docs),
      admission: admitEvidenceToResearchContext(doc, { ...DEFAULT_RESEARCH_POLICY, corpus: docs }),
    })),
  });
}

export async function POST(req: Request) {
  const rate = consumeRateLimit(`feed:${requestClientKey(req)}`, 3, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Feed rate limit exceeded. Try again shortly.', retry_after_seconds: rate.retryAfterSeconds },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  try {
    const raw = await readLimitedBody(req, 4_096);
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: 'Malformed JSON body' }, { status: 400 }); }
    const parsed = FeedPostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid feed item payload. Only company, text, and optional source_url are accepted; client-supplied trust or provenance fields are rejected.', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const company = parsed.data.company;
    const calibration = getCalibrationData();
    if (!Object.hasOwn(calibration.companies, company)) {
      return NextResponse.json({ error: 'Ticker is not supported by the current research universe' }, { status: 404 });
    }

    const docId = `LIVE-${Date.now()}-${randomUUID().slice(0, 8)}`;
    // Every submission starts strictly in TrustState = UNTRUSTED
    let trustState: TrustState = 'UNTRUSTED';
    const sourceVerification = await verifySubmittedSourceQuote(parsed.data.source_url, parsed.data.text, company);

    const untrustedDoc = buildUntrustedFeedDocument({
      docId,
      company,
      date: sourceVerification.verified && sourceVerification.publishedDate
        ? sourceVerification.publishedDate
        : new Date().toISOString().slice(0, 10),
      text: parsed.data.text,
    });

    const sourceUrl = sourceVerification.verified ? sourceVerification.sourceUrl : undefined;
    const isRbiMacro = sourceVerification.verified && sourceVerification.tier === 1
      && /(^|\.)rbi\.org\.in$/i.test(sourceVerification.publisher);

    if (sourceVerification.verified) {
      // Server-controlled state transition: UNTRUSTED -> CANDIDATE -> VERIFIED_PRIMARY | VERIFIED_SECONDARY
      trustState = transitionTrustState(trustState, 'CANDIDATE', { serverVerified: true, sourceSubmittedByUser: true });
      const targetState: TrustState = sourceVerification.tier === 1 ? 'VERIFIED_PRIMARY' : 'VERIFIED_SECONDARY';
      trustState = transitionTrustState(trustState, targetState, { serverVerified: true, sourceSubmittedByUser: true });
    } else {
      trustState = transitionTrustState(trustState, 'QUARANTINED', { sourceSubmittedByUser: true });
    }

    const contentHash = computeContentHash(untrustedDoc.text);
    const newDoc: Doc = sourceVerification.verified
      ? {
          ...untrustedDoc,
          company: isRbiMacro ? null : company,
          type: isRbiMacro
            ? 'macro'
            : sourceVerification.tier === 1
            ? 'filing'
            : 'news',
          source: sourceVerification.publisher,
          source_url: sourceUrl,
          trust_tier: sourceVerification.tier,
          trust_state: trustState,
          content_hash: contentHash,
        }
      : {
          ...untrustedDoc,
          trust_state: trustState,
          content_hash: contentHash,
        };

    newDoc.provenance = buildSourceProvenance(newDoc, {
      trustState,
      retrievalTimestamp: sourceVerification.retrievalTimestamp,
      publisherAuthenticityVerified: sourceVerification.verified,
      verificationMethod: sourceVerification.verified
        ? ['https_fetch', 'dns_public_ip_check', 'official_registry_match', 'exact_quote_offset_match', 'sha256_content_hash']
        : ['unverified_user_submission'],
    });

    const corpus = getAllDocs();
    const verdict = evaluateFeedItem(newDoc, corpus);
    const admission = admitEvidenceToResearchContext(newDoc, { ...DEFAULT_RESEARCH_POLICY, corpus });

    // Reconcile document trust state if firewall downgraded it (e.g. injection or stale)
    if (!admission.accepted) {
      newDoc.trust_state = admission.trustState;
      newDoc.provenance = admission.provenance;
    }

    const beforeAnalysis = admission.accepted ? await runCompanyAnalysis(company) : null;
    addRuntimeDoc(newDoc);
    const afterAnalysis = await runCompanyAnalysis(company, [], { skipLLM: !admission.accepted });
    const probabilityBefore = beforeAnalysis?.p_final ?? afterAnalysis.p_final;

    return NextResponse.json({
      doc: newDoc,
      verdict,
      admission,
      source_verification: {
        verified: sourceVerification.verified,
        publisher: sourceVerification.publisher,
        reason: sourceVerification.reason,
        source_url: sourceUrl,
        published_date: sourceVerification.publishedDate,
        content_hash: contentHash,
        quote_start: sourceVerification.quoteStart ?? null,
        quote_end: sourceVerification.quoteEnd ?? null,
      },
      probability_before: probabilityBefore,
      probability_after: afterAnalysis.p_final,
      probability_delta: Number((afterAnalysis.p_final - probabilityBefore).toFixed(4)),
      analysis_reused: false,
      updated_analysis: afterAnalysis,
    }, { headers: { 'X-RateLimit-Remaining': String(rate.remaining) } });
  } catch (err) {
    if (err instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: 'Feed item exceeds the 4 KB request limit' }, { status: 413 });
    }
    recordApiError();
    return NextResponse.json(
      { error: 'Feed evaluation failed', message: err instanceof Error ? err.message : 'Unknown' },
      { status: 500 }
    );
  }
}
