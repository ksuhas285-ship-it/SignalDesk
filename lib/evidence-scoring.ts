import type { Doc, Verified } from './types';

export interface EvidenceContribution {
  doc_id: string;
  direction: -1 | 0 | 1;
  weight: number;
  delta: number;
  reason: string;
  metric: string | null;
  source_tier: number;
  age_days: number | null;
}

export interface EvidenceScore {
  delta: number;
  contributions: EvidenceContribution[];
  uniqueEvidenceCount: number;
}

type Direction = -1 | 0 | 1;
type MetricClass = 'beneficial' | 'adverse' | 'market' | 'unknown';

const UP_TREND = /\b(increas\w*|rose|risen|higher|improv\w*|grew|growing|grows|gain\w*|expand\w*|outperform\w*|widen\w*)\b/i;
const DOWN_TREND = /\b(decreas\w*|fell|fallen|lower|weaken\w*|declin\w*|contract\w*|underperform\w*|narrow\w*)\b/i;
const NEGATED_TREND = /\b(?:not|no|never|without|neither|nor|didn't|doesn't|don't|hasn't|haven't|hadn't|fails? to|unable to)\b(?:\s+[a-z-]+){0,3}\s+(?:increas\w*|rose|risen|higher|improv\w*|grew|grow\w*|gain\w*|expand\w*|outperform\w*|widen\w*|decreas\w*|fell|fallen|lower|weaken\w*|declin\w*|contract\w*|underperform\w*|narrow\w*)\b/i;

const METRICS: Array<{ name: string; metricClass: MetricClass; pattern: RegExp }> = [
  { name: 'debt/leverage', metricClass: 'adverse', pattern: /\b(debt|leverage|liabilit(?:y|ies)|gearing)\b/ig },
  { name: 'cost/expense', metricClass: 'adverse', pattern: /\b(costs?|expenses?|interest burden|provisions?)\b/ig },
  { name: 'loss/impairment', metricClass: 'adverse', pattern: /\b(loss(?:es)?|impairments?|write[- ]?offs?|npa|non[- ]performing assets?|delinquenc(?:y|ies))\b/ig },
  { name: 'revenue/sales', metricClass: 'beneficial', pattern: /\b(revenue|sales|turnover|bookings?)\b/ig },
  { name: 'profit/earnings', metricClass: 'beneficial', pattern: /\b(net profit|profitability|profits?|earnings|ebitda|eps|operating income)\b/ig },
  { name: 'margin/cash flow', metricClass: 'beneficial', pattern: /\b(margins?|cash flow|free cash flow|return on equity|roe|roce|dividend|payout)\b/ig },
  { name: 'market performance', metricClass: 'market', pattern: /\b(share price|stock price|relative return|outperformance|underperformance|momentum|total return)\b/ig },
];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalizeQuote(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
}

function findMetric(text: string, trendIndex: number): { name: string; metricClass: MetricClass; distance: number } | null {
  const candidates: Array<{ name: string; metricClass: MetricClass; distance: number }> = [];
  for (const metric of METRICS) {
    metric.pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = metric.pattern.exec(text)) !== null) {
      const metricCenter = match.index + Math.floor(match[0].length / 2);
      candidates.push({ name: metric.name, metricClass: metric.metricClass, distance: Math.abs(metricCenter - trendIndex) });
      if (match[0].length === 0) metric.pattern.lastIndex++;
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  if (!candidates.length) return null;
  // If two different metric classes are almost equally close to the trend verb,
  // the sentence is ambiguous (e.g. revenue rose while debt also rose).
  const second = candidates.find((candidate) => candidate.metricClass !== candidates[0].metricClass);
  if (second && second.distance - candidates[0].distance < 24) return null;
  return candidates[0];
}

function classifyFinancialDirection(text: string): { direction: Direction; metric: string | null; reason: string } {
  const value = text.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!value || NEGATED_TREND.test(value)) {
    return { direction: 0, metric: null, reason: 'Negated or empty directional passage; excluded.' };
  }

  const upMatches = [...value.matchAll(new RegExp(UP_TREND.source, 'ig'))];
  const downMatches = [...value.matchAll(new RegExp(DOWN_TREND.source, 'ig'))];
  if (upMatches.length + downMatches.length !== 1) {
    return { direction: 0, metric: null, reason: 'No single unambiguous trend verb; excluded.' };
  }

  const isUp = upMatches.length === 1;
  const trendIndex = (isUp ? upMatches[0] : downMatches[0]).index ?? 0;
  const metric = findMetric(value, trendIndex);
  if (!metric || metric.metricClass === 'unknown') {
    return { direction: 0, metric: null, reason: 'Trend is not attached to a recognized financial metric; excluded.' };
  }

  const trendDirection: Direction = isUp ? 1 : -1;
  const impact: Direction = metric.metricClass === 'adverse' ? (trendDirection === 1 ? -1 : 1) : trendDirection;
  const metricLabel = metric.name;
  return {
    direction: impact,
    metric: metricLabel,
    reason: `${metricLabel} ${isUp ? 'increased' : 'decreased'}; ${metric.metricClass === 'adverse' ? 'adverse metrics are direction-inverted' : 'favourable/market metrics follow the observed trend'}.`,
  };
}

/** Shared deterministic direction parser used by fallback debate generation. */
export function getFinancialEvidenceDirection(text: string): Direction {
  return classifyFinancialDirection(text).direction;
}

function freshnessLimitDays(doc: Doc): number {
  const sourceText = `${doc.source} ${doc.text}`.toLowerCase();
  if (/price and volume summary|market quote|closing price snapshot|daily price/i.test(sourceText)) return 10;
  if (doc.type === 'result') return 210;
  if (doc.type === 'transcript') return 365;
  if (doc.type === 'macro') return 14;
  return 365;
}

function provenanceWeight(doc: Doc): number {
  if (doc.trust_tier === 1) return 1;
  if (doc.trust_tier === 2) return 0.62;
  return 0;
}

function materialityWeight(metric: string): number {
  if (metric === 'market performance') return 0.9;
  if (metric === 'profit/earnings' || metric === 'margin/cash flow') return 0.7;
  if (metric === 'revenue/sales') return 0.62;
  if (metric === 'debt/leverage' || metric === 'loss/impairment') return 0.65;
  if (metric === 'cost/expense') return 0.5;
  return 0;
}

/**
 * A deliberately small, deterministic research overlay. It is not a return model
 * and does not infer causality. Only unique, verified, company-specific source
 * passages can move the prior; ambiguous, negated or mixed-metric passages abstain.
 */
export function scoreVerifiedEvidence(
  evidence: Verified[],
  docsById: Map<string, Doc>,
  now = new Date(),
): EvidenceScore {
  // Deduplicate identical source passages across documents (e.g. syndicated copies).
  // Prefer the highest provenance tier and then the newest source record.
  const unique = new Map<string, Verified>();
  for (const item of evidence) {
    if (!item.ok) continue;
    const key = normalizeQuote(item.quote);
    if (!key) continue;
    const existing = unique.get(key);
    if (!existing) {
      unique.set(key, item);
      continue;
    }
    const existingDoc = docsById.get(existing.doc_id);
    const candidateDoc = docsById.get(item.doc_id);
    const existingTier = existingDoc?.trust_tier ?? 4;
    const candidateTier = candidateDoc?.trust_tier ?? 4;
    if (candidateTier < existingTier || (candidateTier === existingTier && (candidateDoc?.date ?? '') > (existingDoc?.date ?? ''))) {
      unique.set(key, item);
    }
  }

  const contributions: EvidenceContribution[] = [];
  for (const item of unique.values()) {
    const doc = docsById.get(item.doc_id);
    if (!doc || doc.trust_tier > 2 || doc.company === null || doc.type === 'social' || doc.type === 'macro') continue;
    const source = classifyFinancialDirection(item.quote);
    const claim = classifyFinancialDirection(item.claim);
    if (source.direction === 0 || claim.direction === 0 || source.direction !== claim.direction || !source.metric) {
      contributions.push({
        doc_id: item.doc_id, direction: 0, weight: 0, delta: 0,
        reason: 'Claim/source direction or metric context is ambiguous or inconsistent; excluded.',
        metric: source.metric, source_tier: doc.trust_tier, age_days: null,
      });
      continue;
    }

    const parsedDate = Date.parse(`${doc.date}T00:00:00Z`);
    if (!Number.isFinite(parsedDate) || parsedDate > now.getTime() + 86_400_000) {
      contributions.push({
        doc_id: item.doc_id, direction: 0, weight: 0, delta: 0,
        reason: 'Invalid or future-dated source; excluded.', metric: source.metric,
        source_tier: doc.trust_tier, age_days: null,
      });
      continue;
    }
    const ageDays = Math.max(0, (now.getTime() - parsedDate) / 86_400_000);
    const maxAge = freshnessLimitDays(doc);
    if (ageDays > maxAge) {
      contributions.push({
        doc_id: item.doc_id, direction: 0, weight: 0, delta: 0,
        reason: `Source is ${Math.round(ageDays)} days old; the ${maxAge}-day freshness limit was exceeded.`,
        metric: source.metric, source_tier: doc.trust_tier, age_days: Number(ageDays.toFixed(1)),
      });
      continue;
    }

    const provenance = provenanceWeight(doc);
    const freshness = Math.exp(-ageDays / Math.max(1, maxAge * 0.5));
    const materiality = materialityWeight(source.metric);
    const weight = provenance * freshness * materiality;
    // Keep each source contribution small; the aggregate is capped at +/- 3pp.
    const delta = source.direction * weight * 0.0075;
    contributions.push({
      doc_id: item.doc_id,
      direction: source.direction,
      weight: Number(weight.toFixed(4)),
      delta: Number(delta.toFixed(5)),
      reason: `${source.reason} Tier-${doc.trust_tier}, ${Math.round(ageDays)}d old, weight ${weight.toFixed(3)}. This is a bounded heuristic evidence overlay, not a causal estimate.`,
      metric: source.metric,
      source_tier: doc.trust_tier,
      age_days: Number(ageDays.toFixed(1)),
    });
  }

  const rawDelta = contributions.reduce((sum, item) => sum + item.delta, 0);
  return {
    delta: Number(clamp(rawDelta, -0.03, 0.03).toFixed(5)),
    contributions,
    uniqueEvidenceCount: unique.size,
  };
}
