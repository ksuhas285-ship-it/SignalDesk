import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCachedMarketFallback,
  MARKET_INSTRUMENTS,
  normalizeMarketSymbols,
  parseYahooMarketSnapshot,
  type MarketSymbol,
} from '@/lib/yahoo-market';
import { consumeRateLimit, requestClientKey } from '@/lib/rate-limit';


const CACHE_TTL_MS = 30_000;
const cache = new Map<MarketSymbol, { expiresAt: number; value: ReturnType<typeof parseYahooMarketSnapshot> }>();
const MAX_CACHE_ENTRIES = 64;
let packagedPrices: Record<string, unknown[]> | null = null;

function loadPackagedPrices(): Record<string, unknown[]> {
  if (packagedPrices) return packagedPrices;
  const file = path.join(process.cwd(), 'data', 'prices.json');
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('Packaged market dataset is invalid.');
  packagedPrices = parsed as Record<string, unknown[]>;
  return packagedPrices;
}

async function getVendorSnapshot(symbol: MarketSymbol) {
  const cached = cache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const instrument = MARKET_INSTRUMENTS[symbol].yahoo;
  const endpoint = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(instrument)}`);
  endpoint.searchParams.set('range', '1d');
  endpoint.searchParams.set('interval', '5m');
  endpoint.searchParams.set('includePrePost', 'false');

  const response = await fetch(endpoint, {
    cache: 'no-store',
    signal: AbortSignal.timeout(6_500),
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 SignalDesk/1.0 market-snapshot' },
  });
  if (!response.ok) throw new Error(`Market provider returned HTTP ${response.status}.`);
  const length = Number(response.headers.get('content-length') ?? 0);
  if (length > 1_000_000) throw new Error('Market provider response exceeded 1 MB.');
  if (!response.body) throw new Error('Market provider returned an empty response.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > 1_000_000) {
        await reader.cancel();
        throw new Error('Market provider response exceeded 1 MB.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const parsed = parseYahooMarketSnapshot(symbol, JSON.parse(text) as unknown);

  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(symbol, { expiresAt: Date.now() + CACHE_TTL_MS, value: parsed });
  return parsed;
}

export async function GET(request: Request) {
  const limit = consumeRateLimit(`market-live:${requestClientKey(request)}`, 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Market snapshot rate limit exceeded.', retry_after_seconds: limit.retryAfterSeconds },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  let symbols: MarketSymbol[];
  try {
    symbols = normalizeMarketSymbols(new URL(request.url).searchParams.get('symbols'));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid symbols.' }, { status: 400 });
  }

  const retrievedAt = new Date();
  const results = await Promise.all(symbols.map(async (symbol) => {
    try {
      const value = await getVendorSnapshot(symbol);
      return { ...value, fallback_reason: null };
    } catch (error) {
      const config = MARKET_INSTRUMENTS[symbol];
      const fallbackKey = 'fallback' in config ? config.fallback : undefined;
      if (fallbackKey) {
        try {
          const fallback = buildCachedMarketFallback(symbol, loadPackagedPrices()[fallbackKey], retrievedAt);
          return {
            ...fallback,
            fallback_reason: error instanceof Error ? error.message.slice(0, 180) : 'Vendor unavailable.',
          };
        } catch { /* Return the provider error below if no valid fallback exists. */ }
      }
      return {
        symbol,
        label: MARKET_INSTRUMENTS[symbol].label,
        unavailable: true as const,
        error: error instanceof Error ? error.message.slice(0, 180) : 'Market snapshot unavailable.',
        retrieval_timestamp: retrievedAt.toISOString(),
      };
    }
  }));

  return NextResponse.json({
    ok: results.some((result) => !('unavailable' in result)),
    requested_at: retrievedAt.toISOString(),
    data_semantics: 'Vendor snapshots are polled, may be delayed and are not tick-level streaming data.',
    market_calendar: 'Indicative weekday session only; exchange holiday calendar is not integrated.',
    results,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
