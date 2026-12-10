import { NextResponse } from 'next/server';
import { z } from 'zod';
import { translateSegments, translateText, type SupportedLanguage } from '@/lib/translate';
import { pruneRateLimitMap, readRequestTextLimited, RequestBodyTooLargeError } from '@/lib/read-body';


const schema = z.object({
  language: z.enum(['en', 'hi', 'kn', 'mr']),
  text: z.string().max(12_000).optional(),
  segments: z.record(z.string(), z.string().max(12_000)).optional(),
}).refine((value) => Boolean(value.text !== undefined || value.segments), {
  message: 'Provide text or segments',
});

const rateWindow = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 45;

function allowRequest(key: string): boolean {
  const now = Date.now();
  const current = rateWindow.get(key);
  if (!current || current.resetAt <= now) {
    pruneRateLimitMap(rateWindow);
    rateWindow.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (current.count >= MAX_REQUESTS_PER_WINDOW) return false;
  current.count += 1;
  return true;
}

export async function POST(request: Request) {
  const ipKey = (request.headers.get('x-forwarded-for') ?? 'unknown').split(',')[0].trim().slice(0, 64) || 'unknown';
  if (!allowRequest(ipKey)) return NextResponse.json({ error: 'Translation rate limit reached. Retry shortly.' }, { status: 429 });

  try {
    const rawBody = await readRequestTextLimited(request, 64_000);
    let raw: unknown;
    try { raw = JSON.parse(rawBody); }
    catch { return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 }); }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return NextResponse.json({ error: 'Invalid translation request', details: parsed.error.flatten() }, { status: 400 });
    const language = parsed.data.language as SupportedLanguage;
    if (parsed.data.segments) {
      const totalChars = Object.values(parsed.data.segments).reduce((sum, value) => sum + value.length, 0);
      if (totalChars > 24_000) return NextResponse.json({ error: 'Aggregate translation text exceeds 24,000 characters' }, { status: 413 });
      const translated = await translateSegments(parsed.data.segments, language);
      return NextResponse.json({ language, segments: translated }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const translated = await translateText(parsed.data.text ?? '', language);
    return NextResponse.json({ language, text: translated }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) return NextResponse.json({ error: error.message }, { status: 413 });
    return NextResponse.json(
      { error: 'Translation unavailable', message: error instanceof Error ? error.message : 'Unknown provider error' },
      { status: 502 }
    );
  }
}
