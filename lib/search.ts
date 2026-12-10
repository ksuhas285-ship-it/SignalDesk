import fs from 'fs';
import path from 'path';
import MiniSearch from 'minisearch';
import type { ContextAdmissionDecision, Doc } from './types';
import { buildSourceProvenance, computeContentHash } from './source-trust';
import {
  admitEvidenceToResearchContext,
  DEFAULT_RESEARCH_POLICY,
  type ResearchContextPolicy,
} from './context-firewall';

let cachedDocs: Doc[] | null = null;
let docsByIdMap: Map<string, Doc> | null = null;
let miniSearchIndex: MiniSearch<Doc> | null = null;

const VALID_DOC_TYPES = new Set(['filing', 'market_snapshot', 'result', 'transcript', 'macro', 'news', 'social']);

function isValidDoc(value: unknown): value is Doc {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const doc = value as Record<string, unknown>;
  return typeof doc.doc_id === 'string' && doc.doc_id.length > 0 && doc.doc_id.length <= 120
    && (typeof doc.company === 'string' || doc.company === null)
    && typeof doc.type === 'string' && VALID_DOC_TYPES.has(doc.type)
    && typeof doc.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(doc.date)
    && typeof doc.source === 'string'
    && Number.isInteger(doc.trust_tier) && Number(doc.trust_tier) >= 1 && Number(doc.trust_tier) <= 4
    && typeof doc.text === 'string' && doc.text.length <= 100_000;
}

function enrichDocWithProvenance(doc: Doc): Doc {
  const hash = doc.content_hash ?? computeContentHash(doc.text);
  const provenance = doc.provenance ?? buildSourceProvenance({ ...doc, content_hash: hash });
  return {
    ...doc,
    content_hash: hash,
    trust_state: doc.trust_state ?? provenance.trustState,
    reporting_period: doc.reporting_period ?? provenance.reportingPeriod ?? null,
    provenance,
  };
}

function initStore() {
  if (cachedDocs && docsByIdMap && miniSearchIndex) {
    return;
  }

  const filePath = path.join(process.cwd(), 'data', 'docs.jsonl');
  const raw = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : '';
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  cachedDocs = lines.map((line, index) => {
    let parsed: unknown;
    try { parsed = JSON.parse(line); } catch { throw new Error(`Research corpus JSONL line ${index + 1} is malformed`); }
    if (!isValidDoc(parsed)) throw new Error(`Research corpus JSONL line ${index + 1} violates the document schema`);
    return enrichDocWithProvenance(parsed);
  });
  docsByIdMap = new Map<string, Doc>();
  for (const d of cachedDocs) {
    if (docsByIdMap.has(d.doc_id)) throw new Error(`Research corpus contains duplicate document ID: ${d.doc_id}`);
    docsByIdMap.set(d.doc_id, d);
  }

  miniSearchIndex = new MiniSearch<Doc>({
    idField: 'doc_id',
    fields: ['text', 'company', 'type', 'source'],
    storeFields: ['doc_id', 'company', 'type', 'date', 'source', 'trust_tier', 'text'],
    searchOptions: {
      boost: { text: 2, company: 1.5 },
      fuzzy: 0.15,
      prefix: true,
    },
  });

  miniSearchIndex.addAll(cachedDocs);
}

export function getAllDocs(): Doc[] {
  initStore();
  return cachedDocs!;
}

export function getDocsById(): Map<string, Doc> {
  initStore();
  return docsByIdMap!;
}

export function getDoc(id: string): Doc | null {
  initStore();
  return docsByIdMap!.get(id) ?? null;
}

export function addRuntimeDoc(doc: Doc): void {
  initStore();
  if (!docsByIdMap!.has(doc.doc_id)) {
    const enriched = enrichDocWithProvenance(doc);
    cachedDocs!.push(enriched);
    docsByIdMap!.set(enriched.doc_id, enriched);
    miniSearchIndex!.add(enriched);
  }
}

export function searchDocs(
  company: string | null,
  query: string,
  k = 8,
  opts?: { beforeDate?: string; maxTier?: number; excludeIds?: Set<string>; admittedOnly?: boolean; policy?: ResearchContextPolicy }
): Doc[] {
  initStore();
  const q = query.trim();
  let candidates: Doc[] = [];

  if (q.length > 0) {
    const hits = miniSearchIndex!.search(q);
    for (const h of hits) {
      const doc = docsByIdMap!.get(h.id);
      if (doc) candidates.push(doc);
    }
  } else {
    candidates = [...cachedDocs!];
  }

  if (company) {
    const compUpper = company.toUpperCase();
    candidates = candidates.filter(
      (d) => d.company?.toUpperCase() === compUpper || d.company === null
    );
  }

  if (opts?.beforeDate) {
    candidates = candidates.filter((d) => d.date <= opts.beforeDate!);
  }

  if (opts?.maxTier !== undefined) {
    candidates = candidates.filter((d) => d.trust_tier <= opts.maxTier!);
  }

  if (opts?.excludeIds && opts.excludeIds.size > 0) {
    candidates = candidates.filter((d) => !opts.excludeIds!.has(d.doc_id));
  }

  if (opts?.admittedOnly) {
    const policy = opts.policy ?? { ...DEFAULT_RESEARCH_POLICY, corpus: cachedDocs! };
    candidates = candidates.filter((d) => admitEvidenceToResearchContext(d, policy).accepted);
  }

  if (company && candidates.length < k) {
    const compUpper = company.toUpperCase();
    const seen = new Set(candidates.map((c) => c.doc_id));
    for (const d of cachedDocs!) {
      if (seen.has(d.doc_id)) continue;
      if (opts?.excludeIds?.has(d.doc_id)) continue;
      if (opts?.beforeDate && d.date > opts.beforeDate) continue;
      if (opts?.maxTier !== undefined && d.trust_tier > opts.maxTier) continue;
      if (d.company?.toUpperCase() === compUpper || d.company === null) {
        if (opts?.admittedOnly) {
          const policy = opts.policy ?? { ...DEFAULT_RESEARCH_POLICY, corpus: cachedDocs! };
          if (!admitEvidenceToResearchContext(d, policy).accepted) continue;
        }
        candidates.push(d);
        seen.add(d.doc_id);
        if (candidates.length >= k) break;
      }
    }
  }

  return candidates.slice(0, k);
}

/**
 * Policy-gated retrieval helper ensuring no downstream agent can receive
 * unverified, quarantined, tampered, or expired documents.
 */
export function searchAdmittedDocs(
  company: string | null,
  query: string,
  k = 8,
  policy: ResearchContextPolicy = DEFAULT_RESEARCH_POLICY
): Array<{ doc: Doc; decision: ContextAdmissionDecision }> {
  initStore();
  const effectivePolicy: ResearchContextPolicy = {
    ...DEFAULT_RESEARCH_POLICY,
    ...policy,
    corpus: policy.corpus ?? cachedDocs!,
  };
  const raw = searchDocs(company, query, Math.max(k * 2, 16));
  const admitted: Array<{ doc: Doc; decision: ContextAdmissionDecision }> = [];
  for (const doc of raw) {
    const decision = admitEvidenceToResearchContext(doc, effectivePolicy);
    if (decision.accepted) {
      admitted.push({ doc, decision });
      if (admitted.length >= k) break;
    }
  }
  return admitted;
}