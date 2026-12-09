import { NextResponse } from 'next/server';
import { z } from 'zod';
import { runCompanyAnalysis } from '@/lib/agents';

const AnalyzeReqSchema = z.object({
  company: z.string().min(2).max(24),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = AnalyzeReqSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid company ticker', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await runCompanyAnalysis(parsed.data.company);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: 'Analysis failed', message: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    );
  }
}