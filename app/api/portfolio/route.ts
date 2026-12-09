import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildRiskManagedPortfolio } from '@/lib/portfolio';
import { runCompanyAnalysis } from '@/lib/agents';

const PortfolioReqSchema = z.object({
  capital_inr: z.number().min(50000).max(100000000).default(1000000),
  tickers: z
    .array(z.string())
    .min(1)
    .max(15)
    .default(['RELIANCE', 'TCS', 'HDFCBANK', 'ICICIBANK', 'INFY', 'BHARTIARTL', 'SUNPHARMA', 'ITC']),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = PortfolioReqSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid portfolio input' }, { status: 400 });
    }

    const analyses = await Promise.all(
      parsed.data.tickers.map((t) => runCompanyAnalysis(t))
    );

    const candidates = analyses.map((a) => ({
      company: a.company,
      p_final: a.p_final,
      confidence: a.confidence,
      direction: a.direction,
    }));

    const plan = buildRiskManagedPortfolio(candidates, parsed.data.capital_inr);
    return NextResponse.json(plan);
  } catch (err) {
    return NextResponse.json(
      { error: 'Portfolio construction failed', message: err instanceof Error ? err.message : 'Unknown' },
      { status: 500 }
    );
  }
}