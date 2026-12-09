import fs from 'fs';
import path from 'path';
import { connection, NextResponse } from 'next/server';
import { z } from 'zod';
import { addRuntimeDoc, getAllDocs } from '@/lib/search';
import { evaluateFeedItem } from '@/lib/guard';
import { runCompanyAnalysis } from '@/lib/agents';
import { evaluateMarketShock } from '@/lib/shock';
import { TICKER_CATALOG } from '@/lib/market';
import type { Doc } from '@/lib/types';

const FeedPostSchema = z.object({
  company: z.string().min(2).max(24).transform((value) => value.trim().toUpperCase()),
  source_label: z.string().max(160).optional(),
  source_url: z.string().url().max(1000).optional(),
  text: z.string().trim().min(8).max(3000),
});

function persistRuntimeDocIfWritable(doc: Doc): boolean {
  if (process.env.NODE_ENV === 'test') return false;
  try {
    const p = path.join(process.cwd(), 'data', 'runtime_feed.jsonl');
    fs.appendFileSync(p, JSON.stringify(doc) + '\n', 'utf-8');
    return true;
  } catch {
    // Serverless environments (e.g. Vercel) mount repo files read-only; fall back cleanly to in-memory store.
    return false;
  }
}

export async function GET() {
  await connection();
  const docs = getAllDocs();
  const feedItems = docs
    .filter(
      (doc) =>
        doc.type === 'social' ||
        doc.type === 'news' ||
        doc.doc_id.startsWith('LIVE-') ||
        doc.doc_id.startsWith('FEED-') ||
        doc.doc_id.startsWith('VERIFIED-') ||
        doc.doc_id.startsWith('PRIMARY-FEED-')
    )
    .slice(-30)
    .reverse();

  return NextResponse.json(
    {
      items: feedItems.map((doc) => ({ doc, verdict: evaluateFeedItem(doc, docs) })),
      trust_policy:
        'Dual-track Verify-First policy: committed probability moves only on Tier-1 primary verification or multi-publisher corroboration (non-fraud); unverified events stay conditional what-if only; prompt injections are blocked with zero impact.',
      persistence_note:
        'Runtime items are stored in process memory and best-effort appended to data/runtime_feed.jsonl on writable hosts (in-memory only on read-only serverless deploys).',
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: Request) {
  try {
    const parsed = FeedPostSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid feed item payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    if (!TICKER_CATALOG[parsed.data.company]) {
      return NextResponse.json({ error: 'Unsupported NSE ticker' }, { status: 400 });
    }

    const beforeAnalysis = await runCompanyAnalysis(parsed.data.company);
    const shockResult = await evaluateMarketShock({
      company: parsed.data.company,
      sourceLabel: parsed.data.source_label,
      sourceUrl: parsed.data.source_url,
      text: parsed.data.text,
      corpus: getAllDocs(),
      probBeforeByCompany: { [parsed.data.company]: beforeAnalysis.p_final },
    });

    addRuntimeDoc(shockResult.doc);
    const persistedToDisk = persistRuntimeDocIfWritable(shockResult.doc);
    const afterAnalysis = await runCompanyAnalysis(parsed.data.company);

    return NextResponse.json(
      {
        ...shockResult,
        persisted_to_disk: persistedToDisk,
        updated_analysis: afterAnalysis,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: 'Feed evaluation failed', message: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
