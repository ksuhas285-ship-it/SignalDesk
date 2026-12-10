import { NextResponse } from 'next/server';
import { getAllDocs, getDoc } from '@/lib/search';
import { admitEvidenceToResearchContext, DEFAULT_RESEARCH_POLICY } from '@/lib/context-firewall';
import { assessDocumentFreshness } from '@/lib/freshness';
import { buildSourceProvenance } from '@/lib/source-trust';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const doc = getDoc(decodeURIComponent(id));
  if (!doc) {
    return NextResponse.json({ error: 'Document not found' }, { status: 404 });
  }
  const corpus = getAllDocs();
  const admission = admitEvidenceToResearchContext(doc, {
    ...DEFAULT_RESEARCH_POLICY,
    corpus,
  });
  const freshness = assessDocumentFreshness(doc);
  const provenance = doc.provenance ?? buildSourceProvenance(doc, { trustState: admission.trustState });

  return NextResponse.json({
    ...doc,
    provenance,
    freshness,
    admission,
  });
}