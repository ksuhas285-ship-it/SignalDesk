import type { Doc, FreshnessAssessment, FreshnessState } from './types';
import { extractReportingPeriod } from './source-trust';

export type EvidenceFreshnessCategory = FreshnessAssessment['evidenceCategory'];

export interface FreshnessPolicyRule {
  maxAgeDays: number;
  agingThresholdDays: number;
  allowHistoricalReference: boolean;
  description: string;
}

export type FreshnessPolicyConfig = Record<EvidenceFreshnessCategory, FreshnessPolicyRule>;

export const DEFAULT_FRESHNESS_POLICIES: FreshnessPolicyConfig = {
  intraday_price: {
    maxAgeDays: 1,
    agingThresholdDays: 0.5,
    allowHistoricalReference: false,
    description: 'Intraday market prices expire within 24 hours.',
  },
  price_snapshot: {
    maxAgeDays: 10,
    agingThresholdDays: 5,
    allowHistoricalReference: true,
    description: 'Daily price and volume snapshots remain current for 10 days.',
  },
  company_announcement: {
    maxAgeDays: 365,
    agingThresholdDays: 180,
    allowHistoricalReference: true,
    description: 'Corporate filings and exchange announcements remain current for 365 days.',
  },
  financial_statement: {
    maxAgeDays: 210,
    agingThresholdDays: 120,
    allowHistoricalReference: true,
    description: 'Quarterly/annual financial statements remain current for 210 days (~2 quarters).',
  },
  rbi_policy: {
    maxAgeDays: 14,
    agingThresholdDays: 7,
    allowHistoricalReference: true,
    description: 'RBI monetary policy events remain live shocks for 14 days.',
  },
  news_report: {
    maxAgeDays: 14,
    agingThresholdDays: 7,
    allowHistoricalReference: true,
    description: 'Secondary news reports remain current for 14 days.',
  },
  transcript: {
    maxAgeDays: 180,
    agingThresholdDays: 90,
    allowHistoricalReference: true,
    description: 'Earnings call transcripts remain current for 180 days.',
  },
  historical_research: {
    maxAgeDays: 3650,
    agingThresholdDays: 365,
    allowHistoricalReference: true,
    description: 'Explicitly labelled historical research; never treated as a live current event.',
  },
};

export function classifyEvidenceCategory(doc: Doc): EvidenceFreshnessCategory {
  const combined = `${doc.source} ${doc.text}`.toLowerCase();
  if (/intraday|live quote|real[- ]time price/i.test(combined)) return 'intraday_price';
  if (/price and volume summary|market quote|closing price snapshot|daily price|52-week trading range/i.test(combined)) {
    return 'price_snapshot';
  }
  if (doc.type === 'macro' && /\b(rbi|reserve bank of india|repo rate|monetary policy)\b/i.test(combined)) {
    return 'rbi_policy';
  }
  if (doc.type === 'macro') return 'price_snapshot';
  if (doc.type === 'result') return 'financial_statement';
  if (doc.type === 'transcript') return 'transcript';
  if (doc.type === 'news') return 'news_report';
  if (doc.type === 'market_snapshot') return 'price_snapshot';
  if (doc.type === 'filing') return 'company_announcement';
  return 'news_report';
}

export function computeExpiryIso(doc: Doc, config: FreshnessPolicyConfig = DEFAULT_FRESHNESS_POLICIES): string | null {
  const parsed = Date.parse(`${doc.date}T00:00:00Z`);
  if (!Number.isFinite(parsed)) return null;
  const category = classifyEvidenceCategory(doc);
  const rule = config[category];
  return new Date(parsed + rule.maxAgeDays * 86_400_000).toISOString();
}

export function assessDocumentFreshness(
  doc: Doc,
  now: Date = new Date(),
  config: FreshnessPolicyConfig = DEFAULT_FRESHNESS_POLICIES
): FreshnessAssessment {
  const category = classifyEvidenceCategory(doc);
  const rule = config[category];
  const reportingPeriod = doc.reporting_period ?? extractReportingPeriod(doc.text, doc.date);
  const retrievedAt = doc.provenance?.retrievalTimestamp ?? now.toISOString();
  const parsed = Date.parse(`${doc.date}T00:00:00Z`);

  if (!Number.isFinite(parsed)) {
    return {
      evidenceCategory: category,
      publishedAt: null,
      retrievedAt,
      lastUpdatedAt: null,
      freshnessState: 'EXPIRED',
      reportingPeriod,
      temporalClassification: 'HISTORICAL',
      ageDays: null,
      maxAgeDays: rule.maxAgeDays,
      suitableForCurrentClaim: false,
      reason: 'Document lacks a valid ISO publication date.',
    };
  }

  if (parsed > now.getTime() + 86_400_000) {
    return {
      evidenceCategory: category,
      publishedAt: doc.date,
      retrievedAt,
      lastUpdatedAt: `${doc.date}T00:00:00.000Z`,
      freshnessState: 'EXPIRED',
      reportingPeriod,
      temporalClassification: 'HISTORICAL',
      ageDays: null,
      maxAgeDays: rule.maxAgeDays,
      suitableForCurrentClaim: false,
      reason: `Publication date ${doc.date} is in the future relative to reference clock.`,
    };
  }

  const ageDays = Number(Math.max(0, (now.getTime() - parsed) / 86_400_000).toFixed(1));

  if (category === 'historical_research') {
    return {
      evidenceCategory: category,
      publishedAt: doc.date,
      retrievedAt,
      lastUpdatedAt: `${doc.date}T00:00:00.000Z`,
      freshnessState: 'HISTORICAL',
      reportingPeriod,
      temporalClassification: 'HISTORICAL',
      ageDays,
      maxAgeDays: rule.maxAgeDays,
      suitableForCurrentClaim: false,
      reason: 'Document is classified as historical research and is temporally unsuitable for current-event claims.',
    };
  }

  let freshnessState: FreshnessState = 'CURRENT';
  let suitableForCurrentClaim = true;
  let temporalClassification: 'CURRENT' | 'HISTORICAL' = 'CURRENT';
  let reason = `Document is ${ageDays} day(s) old, within the ${rule.maxAgeDays}-day freshness window for ${category}.`;

  if (ageDays > rule.maxAgeDays * 2) {
    freshnessState = 'EXPIRED';
    suitableForCurrentClaim = false;
    temporalClassification = 'HISTORICAL';
    reason = `STALE — HISTORICAL DOCUMENT USED FOR CURRENT EVENT (${ageDays} days old; ${category} limit is ${rule.maxAgeDays} days).`;
  } else if (ageDays > rule.maxAgeDays) {
    freshnessState = 'STALE';
    suitableForCurrentClaim = false;
    temporalClassification = 'HISTORICAL';
    reason = `STALE — HISTORICAL DOCUMENT USED FOR CURRENT EVENT (${ageDays} days old exceeds ${rule.maxAgeDays}-day freshness window for ${category}).`;
  } else if (ageDays > rule.agingThresholdDays) {
    freshnessState = 'AGING';
    suitableForCurrentClaim = true;
    temporalClassification = 'CURRENT';
    reason = `Document is aging (${ageDays} days old; ${category} limit is ${rule.maxAgeDays} days).`;
  }

  return {
    evidenceCategory: category,
    publishedAt: doc.date,
    retrievedAt,
    lastUpdatedAt: `${doc.date}T00:00:00.000Z`,
    freshnessState,
    reportingPeriod,
    temporalClassification,
    ageDays,
    maxAgeDays: rule.maxAgeDays,
    suitableForCurrentClaim,
    reason,
  };
}
