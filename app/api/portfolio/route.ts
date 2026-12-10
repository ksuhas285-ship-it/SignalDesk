import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildRiskManagedPortfolio, getCalibrationData } from '@/lib/portfolio';
import { consumeRateLimit, readLimitedBody, requestClientKey, RequestBodyTooLargeError } from '@/lib/rate-limit';

const PortfolioReqSchema = z.object({
  capital_inr: z.number().min(50_000).max(100_000_000).default(1_000_000),
  tickers: z.array(z.string().trim().toUpperCase().regex(/^[A-Z0-9&.-]{2,24}$/)).min(1).max(15)
    .default(['RELIANCE', 'TCS', 'HDFCBANK', 'ICICIBANK', 'INFY', 'BHARTIARTL', 'SUNPHARMA', 'ITC']),
}).strict();

export async function POST(req: Request) {
  const rate = consumeRateLimit(`portfolio:${requestClientKey(req)}`, 6, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Portfolio request rate limit exceeded', retry_after_seconds: rate.retryAfterSeconds },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  try {
    const raw = await readLimitedBody(req, 2_048);
    let body: unknown = {};
    if (raw.trim()) {
      try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: 'Malformed JSON body' }, { status: 400 }); }
    }
    const parsed = PortfolioReqSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: 'Invalid portfolio input', details: parsed.error.flatten() }, { status: 400 });

    const calibration = getCalibrationData();
    const seen = new Set<string>();
    const tickers = parsed.data.tickers.filter((ticker) => {
      if (seen.has(ticker)) return false;
      seen.add(ticker);
      return true;
    });
    const supported = tickers.filter((ticker) => Object.hasOwn(calibration.companies, ticker));
    if (supported.length === 0) {
      return NextResponse.json({ error: 'No supported tickers in request' }, { status: 400 });
    }

    // Portfolio construction consumes cached quantitative priors and risk metadata.
    // It deliberately does not fan out into 5-agent LLM analyses for every holding.
    const modelHasPositiveSkill = calibration.forecast_eligible === true && Number(calibration.brier_skill_pct ?? -1) > 0;
    const candidates = supported.map((company) => {
      const prior = modelHasPositiveSkill ? (calibration.priors[company] ?? calibration.base_rate) : 0.5;
      return {
        company,
        p_final: prior,
        confidence: 'low' as const,
        direction: prior >= 0.54 ? 'outperform' as const : prior <= 0.46 ? 'underperform' as const : 'neutral' as const,
      };
    });

    const plan = buildRiskManagedPortfolio(candidates, parsed.data.capital_inr);
    return NextResponse.json({
      ...plan,
      research_basis: modelHasPositiveSkill
        ? 'Cached quantitative priors and market-risk metadata; no LLM calls were made for portfolio generation.'
        : 'Model has not demonstrated positive Brier skill against the neutral baseline. Forecast conviction is set to neutral; portfolio remains in cash rather than manufacturing an edge.',
      model_brier_skill_pct: calibration.brier_skill_pct,
      llm_calls: 0,
    }, { headers: { 'X-RateLimit-Remaining': String(rate.remaining) } });
  } catch (err) {
    if (err instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: 'Portfolio request exceeds the 2 KB limit' }, { status: 413 });
    }
    return NextResponse.json(
      { error: 'Portfolio construction failed', message: err instanceof Error ? err.message : 'Unknown' },
      { status: 500 }
    );
  }
}
