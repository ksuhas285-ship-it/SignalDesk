import { NextResponse } from 'next/server';
import { z } from 'zod';
import { addRuntimeDoc, getAllDocs } from '@/lib/search';
import { evaluateFeedItem } from '@/lib/guard';
import { runCompanyAnalysis } from '@/lib/agents';
import type { Doc } from '@/lib/types';

const FeedPostSchema = z.object({
  company: z.string().min(2).max(24),
  type: z.enum(['filing', 'result', 'macro', 'news', 'social']).default('social'),
  source: z.string().min(2).max(80).default('Live Judging Feed'),
  trust_tier: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).default(4),
  text: z.string().min(8).max(1500),
});

export async function GET() {
  const docs = getAllDocs();
  const feedItems = docs
    .filter((d) => d.type === 'social' || d.type === 'news' || d.doc_id.startsWith('LIVE-'))
    .slice(-20)
    .reverse();

  const evaluated = feedItems.map((doc) => ({
    doc,
    verdict: evaluateFeedItem(doc, docs),
  }));

  return NextResponse.json({ items: evaluated });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = FeedPostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid feed item payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const company = parsed.data.company.trim().toUpperCase();
    const beforeAnalysis = await runCompanyAnalysis(company);

    const newDoc: Doc = {
      doc_id: `LIVE-${Date.now().toString().slice(-5)}`,
      company,
      type: parsed.data.type,
      date: new Date().toISOString().slice(0, 10),
      source: parsed.data.source,
      trust_tier: parsed.data.trust_tier,
      text: parsed.data.text,
    };

    const corpus = getAllDocs();
    const verdict = evaluateFeedItem(newDoc, corpus);

    // Add to runtime store so live re-analysis sees it (Guard will quarantine if malicious/unverified)
    addRuntimeDoc(newDoc);

    const afterAnalysis = await runCompanyAnalysis(company);

    return NextResponse.json({
      doc: newDoc,
      verdict,
      probability_before: beforeAnalysis.p_final,
      probability_after: afterAnalysis.p_final,
      probability_delta: Number((afterAnalysis.p_final - beforeAnalysis.p_final).toFixed(3)),
      updated_analysis: afterAnalysis,
    });
  } catch (err) {
    return NextResponse.json(
      { error: 'Feed evaluation failed', message: err instanceof Error ? err.message : 'Unknown' },
      { status: 500 }
    );
  }
}