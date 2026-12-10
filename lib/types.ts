export type Tier = 1 | 2 | 3 | 4; // 1 fetched official source, 2 curated provider snapshot, 3 secondary news, 4 social/user content

export type DocType = 'filing' | 'market_snapshot' | 'result' | 'transcript' | 'macro' | 'news' | 'social';

export type TrustState =
  | 'UNTRUSTED'
  | 'CANDIDATE'
  | 'VERIFIED_PRIMARY'
  | 'VERIFIED_SECONDARY'
  | 'CORROBORATED'
  | 'QUARANTINED'
  | 'REJECTED'
  | 'EXPIRED';

export type SourceCategory =
  | 'regulator'
  | 'exchange'
  | 'corporate_ir'
  | 'market_data'
  | 'secondary_news'
  | 'user_submitted'
  | 'historical_research';

export type ContentIntegrityStatus = 'INTACT' | 'MODIFIED' | 'UNVERIFIED';

export type FreshnessState = 'CURRENT' | 'AGING' | 'STALE' | 'EXPIRED' | 'HISTORICAL';

export type ClaimStatus =
  | 'VERIFIED FACT'
  | 'SECONDARY-SOURCE FACT'
  | 'UNVERIFIED CLAIM'
  | 'INTERPRETATION'
  | 'MODEL ASSUMPTION'
  | 'REJECTED CLAIM';

export interface SourceProvenance {
  documentId: string;
  canonicalUrl: string | null;
  publisher: string;
  issuer: string | null;
  sourceCategory: SourceCategory;
  sourceTier: Tier;
  trustState: TrustState;
  publicationDate: string | null;
  retrievalTimestamp: string;
  lastUpdatedTimestamp?: string | null;
  contentHash: string;
  contentIntegrityStatus: ContentIntegrityStatus;
  publisherAuthenticityVerified: boolean;
  verificationMethod: string[];
  verifiedAt: string | null;
  expiryAt: string | null;
  originalProvider: string;
  reportingPeriod?: string | null;
}

export interface FreshnessAssessment {
  evidenceCategory:
    | 'intraday_price'
    | 'price_snapshot'
    | 'company_announcement'
    | 'financial_statement'
    | 'rbi_policy'
    | 'news_report'
    | 'transcript'
    | 'historical_research';
  publishedAt: string | null;
  retrievedAt: string;
  lastUpdatedAt: string | null;
  freshnessState: FreshnessState;
  reportingPeriod: string | null;
  temporalClassification: 'CURRENT' | 'HISTORICAL';
  ageDays: number | null;
  maxAgeDays: number | null;
  suitableForCurrentClaim: boolean;
  reason: string;
}

export interface StructuredFinancialClaim {
  claimId: string;
  entity: string;
  ticker: string | null;
  metric: string | null;
  predicate: string;
  value: number | null;
  unit: string | null;
  currency: string | null;
  reportingPeriod: string | null;
  eventDate: string | null;
  direction: 'positive' | 'negative' | 'neutral' | 'unknown';
  sourceDocumentId: string;
  exactQuote: string;
  quoteStart: number | null;
  quoteEnd: number | null;
}

export interface EvidenceConflict {
  conflictId: string;
  entity: string;
  metric: string;
  reportingPeriod: string | null;
  sourceA: {
    docId: string;
    publisher: string;
    trustState: TrustState;
    sourceTier: Tier;
    publicationDate: string;
    value: number;
    unit: string;
    currency: string | null;
    quote: string;
  };
  sourceB: {
    docId: string;
    publisher: string;
    trustState: TrustState;
    sourceTier: Tier;
    publicationDate: string;
    value: number;
    unit: string;
    currency: string | null;
    quote: string;
  };
  resolutionStatus: 'RESOLVED_BY_AUTHORITY' | 'RESOLVED_BY_RECENCY' | 'UNRESOLVED_CONFLICT';
  preferredDocId: string | null;
  confidenceImpact: 'NONE' | 'DOWNGRADE_CONFIDENCE';
  banner: string;
  reason: string;
}

export interface ContextAdmissionDecision {
  accepted: boolean;
  reason: string;
  reasonCode: string;
  rejectionBanner?: string;
  trustState: TrustState;
  permittedUse: 'COMMITTED_RESEARCH' | 'SECONDARY_CONTEXT_ONLY' | 'HISTORICAL_REFERENCE_ONLY' | 'QUARANTINE_DISPLAY_ONLY' | 'BLOCKED';
  restrictions: string[];
  evidenceExpiry: string | null;
  auditEventId: string;
  freshness: FreshnessAssessment;
  provenance: SourceProvenance;
}

export interface EvidenceGraphNode {
  claimId: string;
  claimText: string;
  claimStatus: ClaimStatus;
  sourceDocumentId: string;
  provenance: SourceProvenance | null;
  exactQuote: string;
  quoteStart: number | null;
  quoteEnd: number | null;
  structuredClaim: StructuredFinancialClaim | null;
  checks: {
    exactQuote: boolean;
    entityMatch: boolean;
    metricMatch: boolean;
    numericMatch: boolean;
    polarityMatch: boolean;
    temporalMatch: boolean;
    provenanceMatch: boolean;
  };
  trustDecision: {
    trustState: TrustState;
    accepted: boolean;
    reason: string;
    banner?: string;
  };
  forecastImpact: {
    committedDelta: number;
    weight: number;
    reason: string;
  };
  judgeExplanation: string;
}

export interface VerificationMetricsSnapshot {
  verificationCalls: number;
  verificationFailures: number;
  avgVerificationLatencyMs: number;
  externalFetches: number;
  avgExternalFetchLatencyMs: number;
  cacheHits: number;
  cacheMisses: number;
  cacheHitRatio: number;
  rejectedSourceCount: number;
  quarantinedSourceCount: number;
  apiErrorCount: number;
  llmCallsAvoided: number;
}

export type Doc = {
  doc_id: string;
  company: string | null;
  type: DocType;
  date: string;
  source: string;
  source_url?: string;
  trust_tier: Tier;
  text: string;
  trust_state?: TrustState;
  content_hash?: string;
  reporting_period?: string | null;
  provenance?: SourceProvenance;
};

export type Claim = {
  claim: string;
  doc_id: string;
  quote: string;
};

export type Verified = Claim & {
  ok: boolean;
  reason?: string;
  claim_id?: string;
  status?: ClaimStatus;
  structured?: StructuredFinancialClaim;
  quote_start?: number | null;
  quote_end?: number | null;
  freshness?: FreshnessAssessment;
  rejection_banner?: string;
  verification_checks?: {
    exactQuote: boolean;
    entityMatch: boolean;
    metricMatch: boolean;
    numericMatch: boolean;
    polarityMatch: boolean;
    temporalMatch: boolean;
    provenanceMatch: boolean;
  };
};

export type FeedLabel = 'real' | 'rumour' | 'coordinated_hype' | 'injection' | 'unverified';

export type FeedVerdict = {
  label: FeedLabel;
  risk: number;
  flags: string[];
  reasons: string[];
  corroborated_by: string[];
  accepted: boolean;
  trust_state?: TrustState;
  rejection_banner?: string;
  trace: { step: string; result: string; ok: boolean }[];
};

export type Forecast = {
  company: string;
  horizon_weeks: 4;
  target: 'beat_index';
  p_prior: number;
  p_final: number;
  adjustments: { doc_id: string; delta: number; why: string }[];
  direction: 'outperform' | 'underperform' | 'neutral';
  confidence: 'low' | 'medium' | 'high';
  thesis: string;
  evidence: Verified[];
  red_flags: { doc_id: string; why: string }[];
  mode: 'live' | 'safe';
};

export type PriceBar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};