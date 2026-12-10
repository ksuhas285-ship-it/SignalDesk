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

class FeedPayloadTooLargeError extends Error {}

async function readFeedPayload(req: Request): Promise<unknown> {
  const declaredLength = Number(req.headers.get('content-length') ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > 12_000) {
    throw new FeedPayloadTooLargeError('Feed payload exceeds 12 KB limit');
  }
  if (!req.body) return {};
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let body = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > 12_000) {
        await reader.cancel();
        throw new FeedPayloadTooLargeError('Feed payload exceeds 12 KB limit');
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  try {
    return body ? JSON.parse(body) : {};
  } catch {
    throw new Error('Request body must contain valid JSON');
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
        'Dual-track Verify-First policy: committed probability moves only after official primary-source verification; secondary news headlines remain context-only; unverified events stay conditional what-if only; prompt injections are blocked with zero impact.',
      persistence_note:
        'Runtime feed items are process-instance-local and are lost on instance restart; this deployment has no durable shared store.',
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: Request) {
  try {
    const parsed = FeedPostSchema.safeParse(await readFeedPayload(req));
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid feed item payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    if (!TICKER_CATALOG[parsed.data.company]) {
      return NextResponse.json({ error: 'Unsupported NSE ticker' }, { status: 400 });
    }

    const shockResult = await evaluateMarketShock({
      company: parsed.data.company,
      sourceLabel: parsed.data.source_label,
      sourceUrl: parsed.data.source_url,
      text: parsed.data.text,
      corpus: getAllDocs(),
      probBeforeByCompany: {},
    });

    addRuntimeDoc(shockResult.doc);
    const updatedAnalysis = shockResult.verified
      ? await runCompanyAnalysis(parsed.data.company)
      : null;

    return NextResponse.json(
      {
        ...shockResult,
        persisted_to_disk: false,
        persistence_note: 'This instance keeps feed items in memory only. A shared durable store is required for restart/multi-instance persistence.',
        updated_analysis: updatedAnalysis,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    const tooLarge = error instanceof FeedPayloadTooLargeError;
    const invalidJson = error instanceof Error && error.message === 'Request body must contain valid JSON';
    return NextResponse.json(
      { error: tooLarge ? 'Feed payload exceeds 12 KB limit' : invalidJson ? error.message : 'Feed evaluation failed', message: error instanceof Error ? error.message : 'Unknown error' },
      { status: tooLarge ? 413 : invalidJson ? 400 : 500 }
    );
  }
}
