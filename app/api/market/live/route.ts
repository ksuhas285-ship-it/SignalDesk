import { connection, NextResponse } from 'next/server';
import { z } from 'zod';
import { getLiveMarketSnapshot, type MarketSymbol } from '@/lib/live-market';
import { TICKER_CATALOG } from '@/lib/market';

const QuerySchema = z.object({
  chart: z.string().default('NIFTY50'),
  stock: z.string().default('HDFCBANK'),
});

export async function GET(request: Request) {
  await connection();
  const url = new URL(request.url);
  const parsed = QuerySchema.safeParse({ chart: url.searchParams.get('chart') ?? undefined, stock: url.searchParams.get('stock') ?? undefined });
  if (!parsed.success || !TICKER_CATALOG[parsed.data.stock]) {
    return NextResponse.json({ error: 'Unsupported chart symbol or NSE stock.' }, { status: 400 });
  }
  const chart = parsed.data.chart === 'NIFTY50' || parsed.data.chart === 'NIFTYBANK' || parsed.data.chart === 'SENSEX'
    ? parsed.data.chart
    : parsed.data.chart.startsWith('STOCK:') && TICKER_CATALOG[parsed.data.chart.slice(6)]
      ? parsed.data.chart
      : null;
  if (!chart) return NextResponse.json({ error: 'Unsupported chart symbol.' }, { status: 400 });
  try {
    const snapshot = await getLiveMarketSnapshot(chart as MarketSymbol, parsed.data.stock);
    return NextResponse.json(snapshot, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Market provider unavailable.' }, { status: 502 });
  }
}
