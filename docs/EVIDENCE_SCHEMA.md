# SignalDesk Phase 1 Evidence Schema (`lib/types.ts`)

## 1. Trust & Epistemic Enums
- `TrustState`: `'UNTRUSTED' | 'CANDIDATE' | 'VERIFIED_PRIMARY' | 'VERIFIED_SECONDARY' | 'CORROBORATED' | 'QUARANTINED' | 'REJECTED' | 'EXPIRED'`
- `SourceCategory`: `'regulator' | 'exchange' | 'corporate_ir' | 'market_data' | 'secondary_news' | 'user_submitted' | 'historical_research'`
- `ContentIntegrityStatus`: `'INTACT' | 'MODIFIED' | 'UNVERIFIED'`
- `FreshnessState`: `'CURRENT' | 'AGING' | 'STALE' | 'EXPIRED' | 'HISTORICAL'`
- `ClaimStatus`: `'VERIFIED FACT' | 'SECONDARY-SOURCE FACT' | 'UNVERIFIED CLAIM' | 'INTERPRETATION' | 'MODEL ASSUMPTION' | 'REJECTED CLAIM'`

## 2. `SourceProvenance`
```ts
export interface SourceProvenance {
  documentId: string;
  canonicalUrl: string | null;
  publisher: string;
  issuer: string | null;
  sourceCategory: SourceCategory;
  sourceTier: 1 | 2 | 3 | 4;
  trustState: TrustState;
  publicationDate: string | null;
  retrievalTimestamp: string;
  lastUpdatedTimestamp?: string | null;
  contentHash: string; // SHA-256 hex digest
  contentIntegrityStatus: ContentIntegrityStatus;
  publisherAuthenticityVerified: boolean;
  verificationMethod: string[];
  verifiedAt: string | null;
  expiryAt: string | null;
  originalProvider: string;
  reportingPeriod?: string | null;
}
```

## 3. `StructuredFinancialClaim` (Zod-Validated in `lib/verify.ts`)
```ts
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
```

## 4. `FreshnessAssessment`
```ts
export interface FreshnessAssessment {
  evidenceCategory:
    | 'intraday_price' | 'price_snapshot' | 'company_announcement'
    | 'financial_statement' | 'rbi_policy' | 'news_report'
    | 'transcript' | 'historical_research';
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
```

## 5. `ContextAdmissionDecision`
```ts
export interface ContextAdmissionDecision {
  accepted: boolean;
  reason: string;
  reasonCode: string;
  rejectionBanner?: string;
  trustState: TrustState;
  permittedUse:
    | 'COMMITTED_RESEARCH'
    | 'SECONDARY_CONTEXT_ONLY'
    | 'HISTORICAL_REFERENCE_ONLY'
    | 'QUARANTINE_DISPLAY_ONLY'
    | 'BLOCKED';
  restrictions: string[];
  evidenceExpiry: string | null;
  auditEventId: string;
  freshness: FreshnessAssessment;
  provenance: SourceProvenance;
}
```

## 6. `EvidenceConflict` & `EvidenceGraphNode`
- `EvidenceConflict` records `sourceA`, `sourceB`, `publicationDates`, `reportingPeriods`, `value`/`unit`/`currency`, `resolutionStatus` (`RESOLVED_BY_AUTHORITY` | `RESOLVED_BY_RECENCY` | `UNRESOLVED_CONFLICT`), `preferredDocId`, `confidenceImpact`, and `banner`.
- `EvidenceGraphNode` traces `claimId` -> `sourceDocumentId` -> `provenance` -> `exactQuote` (`quoteStart`, `quoteEnd`) -> `structuredClaim` -> 7 deterministic `checks` -> `trustDecision` -> `forecastImpact` (`committedDelta`, `weight`, `reason`) -> `judgeExplanation`.
