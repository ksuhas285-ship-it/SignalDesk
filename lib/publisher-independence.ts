import type { Doc } from './types';
import { lookupRegisteredSource } from './source-registry';

export interface PublisherIdentity {
  canonicalPublisher: string;
  parentOrganization: string | null;
  wireServiceAttribution: string | null;
  publisherDomain: string | null;
  sourceCategory: string;
  independenceStatus: 'KNOWN' | 'UNKNOWN';
}

export interface CorroborationIndependenceReport {
  totalDocuments: number;
  independentGroupCount: number;
  syndicatedDuplicateCount: number;
  unknownOwnershipCount: number;
  identities: Array<{ docId: string; identity: PublisherIdentity; independenceGroupKey: string }>;
  independentCorroborationAchieved: boolean;
  reason: string;
}

const KNOWN_PUBLISHER_OWNERSHIP: Array<{
  match: RegExp;
  canonicalPublisher: string;
  parentOrganization: string;
  domain: string | null;
  category: string;
}> = [
  { match: /\b(rbi|reserve bank of india)\b/i, canonicalPublisher: 'Reserve Bank of India', parentOrganization: 'Reserve Bank of India', domain: 'rbi.org.in', category: 'regulator' },
  { match: /\bsebi\b/i, canonicalPublisher: 'SEBI', parentOrganization: 'Securities and Exchange Board of India', domain: 'sebi.gov.in', category: 'regulator' },
  { match: /\bnse(\s+india)?\b/i, canonicalPublisher: 'NSE India', parentOrganization: 'National Stock Exchange of India', domain: 'nseindia.com', category: 'exchange' },
  { match: /\bbse(\s+india)?\b/i, canonicalPublisher: 'BSE India', parentOrganization: 'BSE Limited', domain: 'bseindia.com', category: 'exchange' },
  { match: /\bmca\b/i, canonicalPublisher: 'MCA', parentOrganization: 'Ministry of Corporate Affairs', domain: 'mca.gov.in', category: 'regulator' },
  { match: /\breuters\b/i, canonicalPublisher: 'Reuters', parentOrganization: 'Thomson Reuters', domain: 'reuters.com', category: 'secondary_news' },
  { match: /\bbloomberg\b/i, canonicalPublisher: 'Bloomberg', parentOrganization: 'Bloomberg L.P.', domain: 'bloomberg.com', category: 'secondary_news' },
  { match: /\bmoneycontrol\b/i, canonicalPublisher: 'Moneycontrol', parentOrganization: 'Network18 Media & Investments', domain: 'moneycontrol.com', category: 'secondary_news' },
  { match: /\bcnbc[- ]?tv18\b/i, canonicalPublisher: 'CNBC-TV18', parentOrganization: 'Network18 Media & Investments', domain: 'cnbctv18.com', category: 'secondary_news' },
  { match: /\beconomic\s+times\b|economictimes/i, canonicalPublisher: 'The Economic Times', parentOrganization: 'Bennett, Coleman & Co. Ltd.', domain: 'economictimes.indiatimes.com', category: 'secondary_news' },
  { match: /\btimes\s+of\s+india\b/i, canonicalPublisher: 'The Times of India', parentOrganization: 'Bennett, Coleman & Co. Ltd.', domain: 'timesofindia.indiatimes.com', category: 'secondary_news' },
  { match: /\b(livemint|mint)\b/i, canonicalPublisher: 'Mint', parentOrganization: 'HT Media', domain: 'livemint.com', category: 'secondary_news' },
  { match: /\bbusiness\s+standard\b/i, canonicalPublisher: 'Business Standard', parentOrganization: 'Business Standard Pvt. Ltd.', domain: 'business-standard.com', category: 'secondary_news' },
  { match: /\bndtv\s*profit\b/i, canonicalPublisher: 'NDTV Profit', parentOrganization: 'AMG Media Networks', domain: 'ndtvprofit.com', category: 'secondary_news' },
  { match: /\bhindu\s+business\s*line\b|thehindubusinessline/i, canonicalPublisher: 'The Hindu BusinessLine', parentOrganization: 'The Hindu Group', domain: 'thehindubusinessline.com', category: 'secondary_news' },
  { match: /\bfinancial\s+express\b/i, canonicalPublisher: 'Financial Express', parentOrganization: 'Indian Express Group', domain: 'financialexpress.com', category: 'secondary_news' },
  { match: /\byahoo\s+finance\b|yfinance/i, canonicalPublisher: 'Yahoo Finance', parentOrganization: 'Yahoo Inc.', domain: 'finance.yahoo.com', category: 'market_data' },
];

const WIRE_SERVICE_PATTERNS: Array<[string, RegExp]> = [
  ['PTI', /\b(pti|press trust of india)\b|\(pti\)|with inputs from pti|agency:\s*pti/i],
  ['ANI', /\b(ani|asian news international)\b|\(ani\)|with inputs from ani/i],
  ['Reuters Wire', /\b(reuters reported|according to reuters|\(reuters\)|with inputs from reuters)\b/i],
  ['Bloomberg Wire', /\b(bloomberg reported|\(bloomberg\)|with inputs from bloomberg)\b/i],
  ['IANS', /\b(ians|\(ians\)|indo-asian news service)\b/i],
  ['UNI', /\b(united news of india|\(uni\))\b/i],
];

export function detectWireServiceAttribution(text: string): string | null {
  for (const [wire, pattern] of WIRE_SERVICE_PATTERNS) {
    if (pattern.test(text)) return wire;
  }
  return null;
}

export function normalizePublisherIdentity(doc: Doc): PublisherIdentity {
  const wire = detectWireServiceAttribution(doc.text);
  const reg = doc.source_url ? lookupRegisteredSource(doc.source_url) : null;
  if (reg?.matched && reg.source) {
    return {
      canonicalPublisher: reg.source.name,
      parentOrganization: reg.source.parentOrganization ?? reg.source.name,
      wireServiceAttribution: wire,
      publisherDomain: reg.source.canonicalDomain,
      sourceCategory: reg.source.sourceCategory,
      independenceStatus: 'KNOWN',
    };
  }

  for (const entry of KNOWN_PUBLISHER_OWNERSHIP) {
    if (entry.match.test(doc.source)) {
      return {
        canonicalPublisher: entry.canonicalPublisher,
        parentOrganization: entry.parentOrganization,
        wireServiceAttribution: wire,
        publisherDomain: entry.domain,
        sourceCategory: entry.category,
        independenceStatus: 'KNOWN',
      };
    }
  }

  let domain: string | null = null;
  if (doc.source_url) {
    try {
      domain = new URL(doc.source_url).hostname.toLowerCase();
    } catch {
      domain = null;
    }
  }

  return {
    canonicalPublisher: doc.source.trim() || 'Unknown Publisher',
    parentOrganization: null,
    wireServiceAttribution: wire,
    publisherDomain: domain,
    sourceCategory: doc.type === 'social' ? 'user_submitted' : 'secondary_news',
    independenceStatus: 'UNKNOWN',
  };
}

function normalizedWordSet(text: string): Set<string> {
  return new Set(
    text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  return shared / (a.size + b.size - shared);
}

/**
 * Assesses whether a set of documents represents genuinely independent corroboration.
 * - Articles sharing a parent organization (e.g. Moneycontrol & CNBC-TV18 -> Network18) count as ONE group.
 * - Articles sharing a wire service attribution (e.g. PTI) or >= 0.72 lexical syndication similarity count as ONE group.
 * - Unknown publisher ownership is explicitly labelled UNKNOWN and never assumed independent by domain alone.
 */
export function assessCorroborationIndependence(docs: Doc[]): CorroborationIndependenceReport {
  if (docs.length === 0) {
    return {
      totalDocuments: 0,
      independentGroupCount: 0,
      syndicatedDuplicateCount: 0,
      unknownOwnershipCount: 0,
      identities: [],
      independentCorroborationAchieved: false,
      reason: 'No documents provided for corroboration assessment.',
    };
  }

  const seenGroups = new Set<string>();
  const wordSets: Array<{ docId: string; words: Set<string>; groupKey: string }> = [];
  const identities: CorroborationIndependenceReport['identities'] = [];
  let syndicatedDuplicateCount = 0;
  let unknownOwnershipCount = 0;

  for (const doc of docs) {
    const identity = normalizePublisherIdentity(doc);
    if (identity.independenceStatus === 'UNKNOWN') unknownOwnershipCount++;

    const words = normalizedWordSet(doc.text);
    const syndicatedMatch = wordSets.find((prev) => jaccard(words, prev.words) >= 0.72);

    let groupKey: string;
    if (identity.wireServiceAttribution) {
      groupKey = `WIRE:${identity.wireServiceAttribution}`;
    } else if (syndicatedMatch) {
      groupKey = syndicatedMatch.groupKey;
    } else if (identity.parentOrganization) {
      groupKey = `ORG:${identity.parentOrganization.toLowerCase()}`;
    } else {
      // Unknown ownership: group all unknown publishers together rather than inferring independence from distinct domains
      groupKey = 'UNKNOWN_OWNERSHIP';
    }

    if (seenGroups.has(groupKey)) {
      syndicatedDuplicateCount++;
    } else {
      seenGroups.add(groupKey);
    }

    wordSets.push({ docId: doc.doc_id, words, groupKey });
    identities.push({ docId: doc.doc_id, identity, independenceGroupKey: groupKey });
  }

  // Only known, distinct parent organizations / primary sources count toward independent corroboration
  const knownIndependentGroups = [...seenGroups].filter((g) => g !== 'UNKNOWN_OWNERSHIP');
  const independentGroupCount = knownIndependentGroups.length;
  const independentCorroborationAchieved = independentGroupCount >= 2;

  return {
    totalDocuments: docs.length,
    independentGroupCount,
    syndicatedDuplicateCount,
    unknownOwnershipCount,
    identities,
    independentCorroborationAchieved,
    reason: independentCorroborationAchieved
      ? `${independentGroupCount} independent publisher/organization groups confirmed.`
      : `Only ${independentGroupCount} known independent publisher group(s) found (${syndicatedDuplicateCount} duplicate/syndicated or same-parent copy; ${unknownOwnershipCount} unknown-ownership source(s)).`,
  };
}
