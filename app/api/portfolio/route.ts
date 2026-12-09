import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildRiskManagedPortfolio, type CompanyRiskMeta } from '@/lib/portfolio';
import { runCompanyAnalysis } from '@/lib/agents';

const PortfolioReqSchema = z.object({
  capital_inr: z.number().min(50000).max(100000000).default(1000000),
  tickers: z
    .array(z.string().regex(/^[A-Z0-9]{2,15}$/))
    .min(1)
    .max(19)
    .default([
      'RELIANCE',
      'TCS',
      'HDFCBANK',
      'ICICIBANK',
      'INFY',
      'BHARTIARTL',
      'SUNPHARMA',
      'ITC',
      'BAJFINANCE',
      'MARUTI',
    ]),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = PortfolioReqSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid portfolio input', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const analyses = await Promise.all(parsed.data.tickers.map((ticker) => runCompanyAnalysis(ticker)));
    const candidates = analyses.map((analysis) => ({
      company: analysis.company,
      p_final: analysis.p_final,
      confidence: analysis.confidence,
      direction: analysis.direction,
    }));
    const liveMeta: Record<string, CompanyRiskMeta> = {};
    analyses.forEach((analysis) => {
      if (analysis.market_status.mode !== 'live' || analysis.last_close <= 0) return;
      liveMeta[analysis.company] = {
        company: analysis.company,
        sector: analysis.sector,
        last_close: analysis.last_close,
        last_date: analysis.last_market_date,
        beta: analysis.beta,
        annual_vol: analysis.annual_vol_pct / 100,
        mom_20d_pct: 0,
        rel_mom_20d_pct: 0,
        p_prior: analysis.p_prior,
      };
    });
    const plan = buildRiskManagedPortfolio(candidates, parsed.data.capital_inr, liveMeta);
    return NextResponse.json(
      {
        ...plan,
        data_mode: Object.keys(liveMeta).length ? 'live-market-snapshot' : 'cached-calibration-fallback',
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      { error: 'Portfolio construction failed', message: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
