import { NextResponse } from 'next/server';
import { z } from 'zod';
import { runCompanyAnalysis } from '@/lib/agents';
import { getCalibrationData } from '@/lib/portfolio';
import { consumeRateLimit, readLimitedBody, requestClientKey, RequestBodyTooLargeError } from '@/lib/rate-limit';

const AnalyzeReqSchema = z.object({
  company: z.string().trim().toUpperCase().regex(/^[A-Z0-9&.-]{2,24}$/),
}).strict();

export async function POST(req: Request) {
  const rate = consumeRateLimit(`analyze:${requestClientKey(req)}`, 4, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Try again shortly.', retry_after_seconds: rate.retryAfterSeconds },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  try {
    const raw = await readLimitedBody(req, 1_024);
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: 'Malformed JSON body' }, { status: 400 }); }
    const parsed = AnalyzeReqSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid company ticker', details: parsed.error.flatten() }, { status: 400 });
    }

    const company = parsed.data.company;
    const calibration = getCalibrationData();
    if (!Object.hasOwn(calibration.companies, company)) {
      return NextResponse.json({ error: 'Ticker is not supported by the current research universe' }, { status: 404 });
    }

    const result = await runCompanyAnalysis(company);
    return NextResponse.json(result, {
      headers: { 'X-RateLimit-Remaining': String(rate.remaining) },
    });
  } catch (err) {
    if (err instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: 'Request body too large' }, { status: 413 });
    }
    return NextResponse.json(
      { error: 'Analysis failed', message: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
