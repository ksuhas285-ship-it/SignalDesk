import { NextResponse } from 'next/server';
import { z } from 'zod';
import { consumeRateLimit, readLimitedBody, requestClientKey, RequestBodyTooLargeError } from '@/lib/rate-limit';
import { SUPPORTED_LANGUAGES, translateFact } from '@/lib/translate';


const RequestSchema = z.object({
  language: z.enum(SUPPORTED_LANGUAGES),
  texts: z.array(z.string().max(6_000)).min(1).max(20),
}).strict().refine((payload) => payload.texts.reduce((total, item) => total + item.length, 0) <= 16_000, {
  message: 'Combined translation text exceeds 16,000 characters',
});

export async function POST(request: Request) {
  const rate = consumeRateLimit(`translate:${requestClientKey(request)}`, 20, 60_000);
  if (!rate.allowed) return NextResponse.json({ error: 'Translation rate limit exceeded' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } });
  try {
    const raw = await readLimitedBody(request, 48_000);
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: 'Malformed JSON' }, { status: 400 }); }
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: 'Invalid translation request', details: parsed.error.flatten() }, { status: 400 });
    const translations: string[] = [];
    for (const text of parsed.data.texts) translations.push(await translateFact(text, parsed.data.language));
    return NextResponse.json({ language: parsed.data.language, translations }, { headers: { 'X-RateLimit-Remaining': String(rate.remaining) } });
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) return NextResponse.json({ error: 'Translation payload too large' }, { status: 413 });
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Translation failed' }, { status: 502 });
  }
}
