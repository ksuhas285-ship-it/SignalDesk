import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildRiskManagedPortfolio, getCalibrationData } from '@/lib/portfolio';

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

    const calibration = getCalibrationData();
    const candidates = parsed.data.tickers.map((ticker) => {
      const pFinal = Math.max(0.3, Math.min(0.7, calibration.priors[ticker] ?? 0.5));
      const distanceFromNeutral = Math.abs(pFinal - 0.5);
      const confidence = distanceFromNeutral >= 0.08 ? 'high' : distanceFromNeutral >= 0.035 ? 'medium' : 'low';
      const direction = pFinal >= 0.53 ? 'outperform' : pFinal <= 0.47 ? 'underperform' : 'neutral';
      return {
        company: ticker,
        p_final: pFinal,
        confidence: confidence as 'low' | 'medium' | 'high',
        direction: direction as 'outperform' | 'underperform' | 'neutral',
      };
    });
    // Use packaged calibration/risk metadata; do not launch a five-agent workflow
    // for every portfolio constituent merely to render the portfolio screen.
    const plan = buildRiskManagedPortfolio(candidates, parsed.data.capital_inr);
    return NextResponse.json(
      {
        ...plan,
        data_mode: 'cached-calibration-snapshot',
        calibration_generated_at: calibration.generated_at ?? null,
        data_note: 'Portfolio candidates use packaged calibration priors and historical price/risk metadata; this endpoint does not call the LLM or imply live quotes.',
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
