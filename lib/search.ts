import { recordPipelineStage } from './metrics';
import fs from 'fs';
import path from 'path';
import MiniSearch from 'minisearch';
import type { Doc } from './types';

let cachedDocs: Doc[] | null = null;
let docsByIdMap: Map<string, Doc> | null = null;
let miniSearchIndex: MiniSearch<Doc> | null = null;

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

  cachedDocs = lines.map((line) => JSON.parse(line) as Doc);
  docsByIdMap = new Map<string, Doc>();
  for (const d of cachedDocs) {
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
    cachedDocs!.push(doc);
    docsByIdMap!.set(doc.doc_id, doc);
    miniSearchIndex!.add(doc);
  }
}

function searchDocsCore(
  company: string | null,
  query: string,
  k = 8,
  opts?: { beforeDate?: string; maxTier?: number; excludeIds?: Set<string> }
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

  // Filter by company (include company docs + macro docs where company === null)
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

  // Fallback: if BM25 query returned few matches for this company, pad with top Tier-1 company docs
  if (company && candidates.length < k) {
    const compUpper = company.toUpperCase();
    const seen = new Set(candidates.map((c) => c.doc_id));
    for (const d of cachedDocs!) {
      if (seen.has(d.doc_id)) continue;
      if (opts?.excludeIds?.has(d.doc_id)) continue;
      if (opts?.beforeDate && d.date > opts.beforeDate) continue;
      if (opts?.maxTier !== undefined && d.trust_tier > opts.maxTier) continue;
      if (d.company?.toUpperCase() === compUpper || d.company === null) {
        candidates.push(d);
        seen.add(d.doc_id);
        if (candidates.length >= k) break;
      }
    }
  }

  return candidates.slice(0, k);
}
export function searchDocs(...args: Parameters<typeof searchDocsCore>): ReturnType<typeof searchDocsCore> {
  const started = performance.now();
  try { return searchDocsCore(...args); }
  finally { recordPipelineStage('search', performance.now() - started); }
}
