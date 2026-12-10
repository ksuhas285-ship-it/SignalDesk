import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { buildPackagedNiftySeries, getMarketRangeConfig, MARKET_INDEXES, parseMarketIndex, parseMarketIndexSeries, parseMarketRange, type MarketIndex, type MarketRange } from '@/lib/market-series';
import { consumeRateLimit, requestClientKey } from '@/lib/rate-limit';

const cache = new Map<string, { expiresAt: number; value: ReturnType<typeof parseMarketIndexSeries> | ReturnType<typeof buildPackagedNiftySeries> }>();
const MAX_CACHE = 30;
let packagedPrices: unknown[] | null = null;

function loadNiftyRows(): unknown[] {
  if (packagedPrices) return packagedPrices;
  const file = path.join(process.cwd(), 'data', 'prices.json');
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('Packaged market dataset is invalid.');
  const rows = (parsed as Record<string, unknown>).NIFTY50;
  if (!Array.isArray(rows)) throw new Error('Packaged NIFTY history is missing.');
  packagedPrices = rows;
  return rows;
}

export async function GET(request: Request) {
  const limit = consumeRateLimit(`market-series:${requestClientKey(request)}`, 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Index chart rate limit exceeded.', retry_after_seconds: limit.retryAfterSeconds }, { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } });
  }

  let symbol: MarketIndex;
  let range: MarketRange;
  try {
    const params = new URL(request.url).searchParams;
    symbol = parseMarketIndex(params.get('symbol'));
    range = parseMarketRange(params.get('range'));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid chart request.' }, { status: 400 });
  }

  const key = `${symbol}:${range}`;
  const forceRefresh = new URL(request.url).searchParams.get('refresh') === '1';
  const cached = cache.get(key);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) return NextResponse.json(cached.value, { headers: { 'Cache-Control': 'no-store', 'X-SignalDesk-Cache': 'HIT' } });

  const retrievedAt = new Date();
  const config = getMarketRangeConfig(range);
  const endpoint = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(MARKET_INDEXES[symbol].yahoo)}`);
  endpoint.searchParams.set('range', config.yahooRange);
  endpoint.searchParams.set('interval', config.interval);
  endpoint.searchParams.set('includePrePost', 'false');

  try {
    const response = await fetch(endpoint, {
      cache: 'no-store',
      signal: AbortSignal.timeout(6_500),
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 SignalDesk/1.0 index-chart' },
    });
    if (!response.ok) throw new Error(`Market provider returned HTTP ${response.status}.`);
    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (contentLength > 2_000_000) throw new Error('Market history response exceeded 2 MB.');
    const body = await response.text();
    if (new TextEncoder().encode(body).byteLength > 2_000_000) throw new Error('Market history response exceeded 2 MB.');
    const payload: unknown = JSON.parse(body);
    const parsed = parseMarketIndexSeries(symbol, range, payload, retrievedAt);
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
    cache.set(key, { expiresAt: Date.now() + 60_000, value: parsed });
    return NextResponse.json(parsed, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (symbol === 'NIFTY50') {
      try {
        const fallback = buildPackagedNiftySeries(loadNiftyRows(), range, retrievedAt);
        const value = { ...fallback, fallback_reason: error instanceof Error ? error.message.slice(0, 180) : 'Vendor unavailable.' };
        cache.set(key, { expiresAt: Date.now() + 60_000, value });
        return NextResponse.json(value, { headers: { 'Cache-Control': 'no-store' } });
      } catch { /* Return the upstream failure below. */ }
    }
    return NextResponse.json({ error: error instanceof Error ? error.message.slice(0, 180) : 'Index history unavailable.', symbol, label: MARKET_INDEXES[symbol].label, range, provider: 'Yahoo Finance chart API (unofficial)', retrieval_timestamp: retrievedAt.toISOString() }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
