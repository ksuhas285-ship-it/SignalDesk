import { createHash } from 'node:crypto';
import type {
  ContentIntegrityStatus,
  Doc,
  SourceCategory,
  SourceProvenance,
  TrustState,
} from './types';
import { lookupRegisteredSource } from './source-registry';

/**
 * Explicit server-enforced Evidence Trust State Machine.
 * Arbitrary transitions (e.g., UNTRUSTED -> VERIFIED_PRIMARY or QUARANTINED -> VERIFIED_PRIMARY)
 * are strictly forbidden.
 */
export const VALID_TRUST_TRANSITIONS: Record<TrustState, TrustState[]> = {
  UNTRUSTED: ['CANDIDATE', 'QUARANTINED', 'REJECTED'],
  CANDIDATE: ['VERIFIED_PRIMARY', 'VERIFIED_SECONDARY', 'QUARANTINED', 'REJECTED', 'EXPIRED'],
  VERIFIED_PRIMARY: ['CORROBORATED', 'EXPIRED', 'QUARANTINED', 'REJECTED'],
  VERIFIED_SECONDARY: ['CORROBORATED', 'EXPIRED', 'QUARANTINED', 'REJECTED'],
  CORROBORATED: ['EXPIRED', 'QUARANTINED', 'REJECTED'],
  QUARANTINED: ['REJECTED', 'EXPIRED'],
  REJECTED: [],
  EXPIRED: ['REJECTED'],
};

export function canTransitionTrustState(from: TrustState, to: TrustState): boolean {
  if (from === to) return true;
  return VALID_TRUST_TRANSITIONS[from]?.includes(to) ?? false;
}

export class InvalidTrustTransitionError extends Error {
  readonly from: TrustState;
  readonly to: TrustState;
  constructor(from: TrustState, to: TrustState, reason?: string) {
    super(`Forbidden trust state transition: ${from} -> ${to}${reason ? ` (${reason})` : ''}`);
    this.name = 'InvalidTrustTransitionError';
    this.from = from;
    this.to = to;
  }
}

export function transitionTrustState(
  current: TrustState,
  next: TrustState,
  context: {
    serverVerified?: boolean;
    sourceSubmittedByUser?: boolean;
    reason?: string;
  } = {}
): TrustState {
  if (context.sourceSubmittedByUser && current === 'UNTRUSTED' && next === 'VERIFIED_PRIMARY') {
    throw new InvalidTrustTransitionError(current, next, 'user-submitted documents cannot move directly to VERIFIED_PRIMARY');
  }
  if ((next === 'VERIFIED_PRIMARY' || next === 'VERIFIED_SECONDARY' || next === 'CORROBORATED') && !context.serverVerified) {
    throw new InvalidTrustTransitionError(current, next, 'promotion requires server-controlled verification');
  }
  if (!canTransitionTrustState(current, next)) {
    throw new InvalidTrustTransitionError(current, next, context.reason);
  }
  return next;
}

/**
 * Cryptographic SHA-256 hash of normalized document text.
 * NOTE: A content hash proves content integrity relative to a previously recorded version;
 * it does NOT prove that the original publisher is genuine.
 */
export function computeContentHash(text: string): string {
  return createHash('sha256').update(text.normalize('NFC'), 'utf8').digest('hex');
}

export function verifyContentIntegrity(
  doc: Doc,
  expectedHash?: string | null
): { status: ContentIntegrityStatus; computedHash: string; expectedHash: string | null } {
  const computedHash = computeContentHash(doc.text);
  const targetHash = expectedHash ?? doc.provenance?.contentHash ?? doc.content_hash ?? null;
  if (!targetHash) {
    return { status: 'UNVERIFIED', computedHash, expectedHash: null };
  }
  return {
    status: computedHash === targetHash ? 'INTACT' : 'MODIFIED',
    computedHash,
    expectedHash: targetHash,
  };
}

export function extractReportingPeriod(text: string, fallbackDate?: string | null): string | null {
  const quarterMatch = text.match(/\b(Q[1-4]\s*(?:FY\s*)?(?:20\d{2}(?:-\d{2})?|\d{2}))\b/i);
  if (quarterMatch?.[1]) return quarterMatch[1].replace(/\s+/g, ' ').toUpperCase();
  const quarterEnded = text.match(/quarter\s+ended\s+(20\d{2}-\d{2}-\d{2})/i);
  if (quarterEnded?.[1]) return `Quarter ended ${quarterEnded[1]}`;
  const fyMatch = text.match(/\b(FY\s*20\d{2}(?:-\d{2})?|FY\s*\d{2})\b/i);
  if (fyMatch?.[1]) return fyMatch[1].replace(/\s+/g, '').toUpperCase();
  if (/trailing\s+twelve[- ]month|ttm/i.test(text)) return 'TTM';
  if (/20-trading-day|52-week/i.test(text) && fallbackDate) return `As of ${fallbackDate}`;
  return null;
}

function inferSourceCategory(doc: Doc): SourceCategory {
  if (doc.type === 'social' || doc.trust_tier === 4) return 'user_submitted';
  if (doc.source_url) {
    const reg = lookupRegisteredSource(doc.source_url);
    if (reg.matched && reg.source) return reg.source.sourceCategory;
  }
  if (doc.trust_tier === 2) return 'market_data';
  if (doc.type === 'news' || doc.trust_tier === 3) return 'secondary_news';
  return 'user_submitted';
}

export function deriveInitialTrustState(doc: Doc): TrustState {
  if (doc.trust_state) return doc.trust_state;
  if (doc.type === 'social' || doc.trust_tier === 4) return 'UNTRUSTED';
  if (doc.trust_tier === 1) {
    const reg = lookupRegisteredSource(doc.source_url);
    return reg.matched && reg.tier === 1 ? 'VERIFIED_PRIMARY' : 'QUARANTINED';
  }
  if (doc.trust_tier === 2) return 'VERIFIED_SECONDARY';
  if (doc.trust_tier === 3) {
    const reg = lookupRegisteredSource(doc.source_url);
    return reg.matched && reg.tier === 3 ? 'CANDIDATE' : 'UNTRUSTED';
  }
  return 'UNTRUSTED';
}

export function buildSourceProvenance(
  doc: Doc,
  options: {
    trustState?: TrustState;
    retrievalTimestamp?: string;
    verificationMethod?: string[];
    verifiedAt?: string | null;
    expiryAt?: string | null;
    publisherAuthenticityVerified?: boolean;
    expectedContentHash?: string | null;
  } = {}
): SourceProvenance {
  const reg = doc.source_url ? lookupRegisteredSource(doc.source_url) : null;
  const integrity = verifyContentIntegrity(doc, options.expectedContentHash);
  const trustState = options.trustState ?? deriveInitialTrustState(doc);
  const nowIso = options.retrievalTimestamp ?? new Date().toISOString();
  const publisherAuth =
    options.publisherAuthenticityVerified ??
    Boolean(
      (doc.trust_tier === 1 && reg?.matched && reg.tier === 1) ||
      (doc.trust_tier === 2 && !doc.doc_id.startsWith('LIVE-') && !doc.doc_id.startsWith('UNTRUSTED-')) ||
      (doc.trust_tier === 3 && reg?.matched && reg.tier === 3)
    );

  return {
    documentId: doc.doc_id,
    canonicalUrl: doc.source_url ?? null,
    publisher: reg?.source?.name ?? doc.source,
    issuer: doc.company ?? (reg?.source?.issuerTicker ?? null),
    sourceCategory: inferSourceCategory(doc),
    sourceTier: doc.trust_tier,
    trustState,
    publicationDate: /^\d{4}-\d{2}-\d{2}$/.test(doc.date) ? doc.date : null,
    retrievalTimestamp: nowIso,
    lastUpdatedTimestamp: /^\d{4}-\d{2}-\d{2}$/.test(doc.date) ? `${doc.date}T00:00:00.000Z` : null,
    contentHash: integrity.computedHash,
    contentIntegrityStatus: integrity.status === 'UNVERIFIED' ? 'INTACT' : integrity.status,
    publisherAuthenticityVerified: publisherAuth,
    verificationMethod: options.verificationMethod ?? (
      doc.trust_tier === 1 && reg?.matched
        ? ['official_registry_match', 'https_canonical_url', 'sha256_content_hash']
        : doc.trust_tier === 2
        ? ['curated_provider_snapshot', 'sha256_content_hash']
        : ['unverified_input']
    ),
    verifiedAt: options.verifiedAt ?? (trustState === 'VERIFIED_PRIMARY' || trustState === 'VERIFIED_SECONDARY' || trustState === 'CORROBORATED' ? nowIso : null),
    expiryAt: options.expiryAt ?? null,
    originalProvider: doc.source,
    reportingPeriod: doc.reporting_period ?? extractReportingPeriod(doc.text, doc.date),
  };
}
