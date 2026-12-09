import { TICKER_CATALOG } from './market';

export type MarketSymbol = 'NIFTY50' | 'NIFTYBANK' | 'SENSEX' | `STOCK:${string}`;
export type MarketFeedMode = 'upstox-exchange-snapshot' | 'yahoo-intraday-delayed' | 'unavailable';

export interface IntradayPoint {
  time: number;
  price: number;
  volume: number;
}

export interface MarketQuote {
  symbol: MarketSymbol;
  label: string;
  exchange: 'NSE' | 'BSE';
  price: number | null;
  previousClose: number | null;
  change: number | null;
  changePct: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  marketTime: string | null;
  retrievedAt: string;
  source: string;
  sourceUrl: string;
  mode: Exclude<MarketFeedMode, 'unavailable'> | 'unavailable';
  points: IntradayPoint[];
  error?: string;
}

export interface MarketSnapshot {
  retrievedAt: string;
  pollingMs: number;
  feedMode: MarketFeedMode;
  feedLabel: string;
  feedNote: string;
  quotes: MarketQuote[];
  chart: MarketQuote;
}

type YahooChartResponse = {
  chart?: {
    error?: { description?: string } | null;
    result?: Array<{
      timestamp?: number[];
      indicators?: { quote?: Array<{ open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }> };
      meta?: {
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        regularMarketTime?: number;
        currency?: string;
        exchangeName?: string;
      };
    }>;
  };
};

type UpstoxInstrumentRow = { instrument_key?: string; trading_symbol?: string; exchange?: string; segment?: string; instrument_type?: string };
type UpstoxQuoteRow = {
  last_price?: number;
  net_change?: number;
  instrument_token?: string;
  symbol?: string;
  trading_symbol?: string;
  timestamp?: string | number;
  last_trade_time?: string | number;
  volume?: number;
  ohlc?: { open?: number; high?: number; low?: number; close?: number };
};

const INDEX_DEFS: Array<{ symbol: MarketSymbol; label: string; exchange: 'NSE' | 'BSE'; yahoo: string; url: string }> = [
  { symbol: 'NIFTY50', label: 'NIFTY 50', exchange: 'NSE', yahoo: '^NSEI', url: 'https://finance.yahoo.com/quote/%5ENSEI/' },
  { symbol: 'NIFTYBANK', label: 'NIFTY BANK', exchange: 'NSE', yahoo: '^NSEBANK', url: 'https://finance.yahoo.com/quote/%5ENSEBANK/' },
  { symbol: 'SENSEX', label: 'SENSEX', exchange: 'BSE', yahoo: '^BSESN', url: 'https://finance.yahoo.com/quote/%5EBSESN/' },
];

const responseCache = new Map<string, { snapshot: MarketSnapshot; expiresAt: number }>();
const yahooCache = new Map<string, { quote: MarketQuote; expiresAt: number }>();
const upstoxInstrumentCache = new Map<string, { instrumentKey: string | null; expiresAt: number }>();

function asNumber(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function timeValue(value: string | number | undefined, fallback: number) {
  if (typeof value === 'number' && Number.isFinite(value)) return value > 1e12 ? value : value * 1000;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric > 1e12 ? numeric : numeric * 1000;
  }
  return fallback;
}

async function fetchWithTimeout(url: string, timeoutMs = 7500, headers?: HeadersInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      cache: 'no-store',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'SignalDesk/1.0 educational market monitor', Accept: 'application/json', ...headers },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYahooIntraday(def: { symbol: MarketSymbol; label: string; exchange: 'NSE' | 'BSE'; yahoo: string; url: string }): Promise<MarketQuote> {
  const cached = yahooCache.get(def.symbol);
  if (cached && cached.expiresAt > Date.now()) return cached.quote;

  const retrievedAt = new Date().toISOString();
  const endpoint = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(def.yahoo)}?range=1d&interval=1m&includePrePost=false`;
  const response = await fetchWithTimeout(endpoint, 8000);
  if (!response.ok) throw new Error(`Yahoo Finance ${response.status}`);
  const payload = (await response.json()) as YahooChartResponse;
  const result = payload.chart?.result?.[0];
  if (!result || payload.chart?.error) throw new Error(payload.chart?.error?.description || 'No intraday chart returned');

  const timestamps = result.timestamp ?? [];
  const row = result.indicators?.quote?.[0];
  const points: IntradayPoint[] = [];
  if (row) {
    for (let i = 0; i < timestamps.length; i++) {
      const price = asNumber(row.close?.[i]);
      if (price == null) continue;
      points.push({ time: timestamps[i] * 1000, price, volume: Number(row.volume?.[i] ?? 0) });
    }
  }
  const lastPoint = points.at(-1);
  const price = asNumber(result.meta?.regularMarketPrice) ?? lastPoint?.price ?? null;
  const previousClose = asNumber(result.meta?.chartPreviousClose) ?? asNumber(result.meta?.previousClose);
  if (price == null || previousClose == null) throw new Error('Provider returned no usable price/previous close');
  const open = asNumber(row?.open?.find((v) => v != null));
  const highs = (row?.high ?? []).filter((v): v is number => typeof v === 'number');
  const lows = (row?.low ?? []).filter((v): v is number => typeof v === 'number');
  const volume = (row?.volume ?? []).reduce<number>((sum, v) => sum + Number(v ?? 0), 0);
  const quote: MarketQuote = {
    symbol: def.symbol,
    label: def.label,
    exchange: def.exchange,
    price,
    previousClose,
    change: price - previousClose,
    changePct: ((price / previousClose) - 1) * 100,
    open,
    high: highs.length ? Math.max(...highs) : null,
    low: lows.length ? Math.min(...lows) : null,
    volume,
    marketTime: result.meta?.regularMarketTime ? new Date(result.meta.regularMarketTime * 1000).toISOString() : lastPoint ? new Date(lastPoint.time).toISOString() : null,
    retrievedAt,
    source: 'Yahoo Finance · unofficial chart feed · may be delayed',
    sourceUrl: def.url,
    mode: 'yahoo-intraday-delayed',
    points,
  };
  yahooCache.set(def.symbol, { quote, expiresAt: Date.now() + 12000 });
  return quote;
}

function selectedDefinition(symbol: MarketSymbol) {
  if (symbol === 'NIFTY50' || symbol === 'NIFTYBANK' || symbol === 'SENSEX') {
    return INDEX_DEFS.find((item) => item.symbol === symbol)!;
  }
  const ticker = symbol.replace('STOCK:', '');
  const meta = TICKER_CATALOG[ticker];
  if (!meta) throw new Error(`Unsupported market symbol: ${ticker}`);
  return {
    symbol,
    label: `${meta.symbol} · ${meta.name}`,
    exchange: 'NSE' as const,
    yahoo: meta.yahooSymbol,
    url: `https://finance.yahoo.com/quote/${encodeURIComponent(meta.yahooSymbol)}/`,
  };
}

function upstoxInstrumentMap(): Record<string, string> {
  // These two index instrument keys are shown in Upstox's official Market Data Feed examples.
  const defaults: Record<string, string> = {
    NIFTY50: 'NSE_INDEX|Nifty 50',
    NIFTYBANK: 'NSE_INDEX|Nifty Bank',
    SENSEX: 'BSE_INDEX|SENSEX',
  };
  const raw = process.env.UPSTOX_INSTRUMENT_KEYS;
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const entries = Object.entries(parsed).filter(([key, value]) => /^[A-Z0-9:_-]{2,30}$/.test(key) && typeof value === 'string' && value.length < 100) as Array<[string, string]>;
    return { ...defaults, ...Object.fromEntries(entries) };
  } catch {
    return defaults;
  }
}

async function resolveUpstoxInstrumentKey(alias: string): Promise<string | null> {
  const mapping = upstoxInstrumentMap();
  if (mapping[alias]) return mapping[alias];
  const cached = upstoxInstrumentCache.get(alias);
  if (cached && cached.expiresAt > Date.now()) return cached.instrumentKey;
  const token = process.env.UPSTOX_ACCESS_TOKEN;
  if (!token) return null;

  const query = new URLSearchParams({
    query: alias,
    exchanges: 'NSE',
    segments: 'EQ',
    page_number: '1',
    records: '10',
  });
  try {
    const response = await fetchWithTimeout(`https://api.upstox.com/v2/instruments/search?${query.toString()}`, 6000, { Authorization: `Bearer ${token}` });
    if (!response.ok) throw new Error(`Upstox instrument search returned HTTP ${response.status}`);
    const payload = await response.json() as { data?: UpstoxInstrumentRow[] };
    const rows = Array.isArray(payload.data) ? payload.data : [];
    const expected = alias.toUpperCase();
    const exact = rows.find((row) =>
      row.exchange === 'NSE'
      && row.segment === 'NSE_EQ'
      && (row.trading_symbol ?? '').toUpperCase() === expected
      && typeof row.instrument_key === 'string'
      && row.instrument_key.startsWith('NSE_EQ|'),
    );
    const instrumentKey = exact?.instrument_key ?? null;
    upstoxInstrumentCache.set(alias, { instrumentKey, expiresAt: Date.now() + (instrumentKey ? 24 : 5) * 60 * 1000 });
    return instrumentKey;
  } catch {
    upstoxInstrumentCache.set(alias, { instrumentKey: null, expiresAt: Date.now() + 60_000 });
    return null;
  }
}

async function fetchUpstoxQuotes(symbols: MarketSymbol[]): Promise<Record<string, UpstoxQuoteRow>> {
  const token = process.env.UPSTOX_ACCESS_TOKEN;
  if (!token) return {};
  const mapping = upstoxInstrumentMap();
  const rows = (await Promise.all(symbols.map(async (symbol) => {
    const alias = symbol === 'NIFTY50' || symbol === 'NIFTYBANK' || symbol === 'SENSEX'
      ? symbol
      : symbol.replace('STOCK:', '');
    const key = mapping[alias] ?? await resolveUpstoxInstrumentKey(alias);
    return key ? { symbol, key } : null;
  }))).filter((item): item is { symbol: MarketSymbol; key: string } => item !== null);
  if (!rows.length) return {};
  const url = `https://api.upstox.com/v2/market-quote/quotes?instrument_key=${encodeURIComponent(rows.map((row) => row.key).join(','))}`;
  const response = await fetchWithTimeout(url, 6000, { Authorization: `Bearer ${token}` });
  if (!response.ok) throw new Error(`Upstox quotes returned HTTP ${response.status}`);
  const payload = await response.json() as { data?: Record<string, UpstoxQuoteRow> };
  const data = payload.data ?? {};
  const output: Record<string, UpstoxQuoteRow> = {};
  for (const row of rows) {
    const expectedSymbol = row.symbol.startsWith('STOCK:') ? row.symbol.slice(6) : row.symbol;
    const normalizeSymbol = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const expectedNormalized = normalizeSymbol(expectedSymbol);
    const match = Object.entries(data).find(([responseKey, candidate]) => {
      const returnedSymbol = normalizeSymbol(String(candidate.symbol ?? candidate.trading_symbol ?? ''));
      const normalizedKey = normalizeSymbol(responseKey.split(':').at(-1) ?? '');
      return candidate.instrument_token === row.key || returnedSymbol === expectedNormalized || normalizedKey === expectedNormalized;
    });
    if (match?.[1]) output[row.symbol] = match[1];
  }
  return output;
}

function mergeUpstox(
  definition: ReturnType<typeof selectedDefinition>,
  upstox: UpstoxQuoteRow,
  base?: MarketQuote,
): MarketQuote {
  const price = asNumber(upstox.last_price);
  const now = Date.now();
  const quoteTime = timeValue(upstox.last_trade_time ?? upstox.timestamp, now);
  if (price == null) {
    if (base) return base;
    throw new Error(`Upstox returned no usable last price for ${definition.label}`);
  }

  const previousClose = (typeof upstox.net_change === 'number' ? price - upstox.net_change : null)
    ?? asNumber(upstox.ohlc?.close)
    ?? base?.previousClose
    ?? null;
  if (previousClose == null) {
    if (base) return base;
    throw new Error(`Upstox returned no previous close for ${definition.label}`);
  }

  // Historical 1-minute bars are retained here. The browser appends each
  // exchange snapshot to its own chart series so history survives serverless
  // instance changes and does not depend on process-local memory.
  const points = base?.points ?? [];
  const marketTime = upstox.last_trade_time || upstox.timestamp
    ? new Date(quoteTime).toISOString()
    : new Date(now).toISOString();

  return {
    symbol: definition.symbol,
    label: definition.label,
    exchange: definition.exchange,
    price,
    previousClose,
    change: price - previousClose,
    changePct: ((price / previousClose) - 1) * 100,
    open: asNumber(upstox.ohlc?.open) ?? base?.open ?? null,
    high: asNumber(upstox.ohlc?.high) ?? base?.high ?? null,
    low: asNumber(upstox.ohlc?.low) ?? base?.low ?? null,
    volume: Number(upstox.volume ?? base?.volume ?? 0),
    marketTime,
    retrievedAt: new Date(now).toISOString(),
    source: base?.points.length ? 'Upstox exchange snapshot · Yahoo 1-minute chart history' : 'Upstox exchange quote snapshot',
    sourceUrl: 'https://upstox.com/developer/api-documentation/get-full-market-quote/',
    mode: 'upstox-exchange-snapshot',
    points,
  };
}

export async function getLiveMarketSnapshot(chartSymbol: MarketSymbol, selectedStock: string): Promise<MarketSnapshot> {
  const stockSymbol = `STOCK:${selectedStock}` as MarketSymbol;
  const quoteSymbols = [...INDEX_DEFS.map((item) => item.symbol), stockSymbol];
  const cacheKey = `${chartSymbol}:${selectedStock}`;
  const configuredUpstox = Boolean(process.env.UPSTOX_ACCESS_TOKEN);
  const cached = responseCache.get(cacheKey);
  const ttl = configuredUpstox ? 3500 : 12000;
  if (cached && cached.expiresAt > Date.now()) return cached.snapshot;

  const upstoxSymbols = configuredUpstox ? quoteSymbols : [];
  const [yahooResults, upstoxResult] = await Promise.all([
    Promise.allSettled(quoteSymbols.map((symbol) => fetchYahooIntraday(selectedDefinition(symbol)))),
    configuredUpstox && upstoxSymbols.length
      ? fetchUpstoxQuotes(upstoxSymbols).then((rows) => ({ rows, error: null as string | null })).catch((error) => ({
          rows: {} as Record<string, UpstoxQuoteRow>,
          error: error instanceof Error ? error.message : 'Upstox feed unavailable',
        }))
      : Promise.resolve({ rows: {} as Record<string, UpstoxQuoteRow>, error: null as string | null }),
  ]);
  const bySymbol: Record<string, MarketQuote> = {};
  for (const result of yahooResults) if (result.status === 'fulfilled') bySymbol[result.value.symbol] = result.value;
  const upstoxRows = upstoxResult.rows;
  const upstoxError = upstoxResult.error;
  for (const [symbol, row] of Object.entries(upstoxRows)) {
    const definition = selectedDefinition(symbol as MarketSymbol);
    try {
      bySymbol[symbol] = mergeUpstox(definition, row, bySymbol[symbol]);
    } catch {
      // Retain Yahoo history if the exchange response lacks a usable snapshot.
    }
  }

  const quotes = quoteSymbols.map((symbol) => bySymbol[symbol]).filter(Boolean);
  const chart = bySymbol[chartSymbol];
  const hasUpstox = quotes.some((quote) => quote.mode === 'upstox-exchange-snapshot');
  const hasYahooHistory = quotes.some((quote) => quote.points.length > 0);
  const feedMode: MarketFeedMode = hasUpstox ? 'upstox-exchange-snapshot' : quotes.length ? 'yahoo-intraday-delayed' : 'unavailable';
  const retrievedAt = new Date().toISOString();
  const snapshot: MarketSnapshot = {
    retrievedAt,
    pollingMs: hasUpstox ? 5000 : 15000,
    feedMode,
    feedLabel: hasUpstox ? 'UPSTOX EXCHANGE SNAPSHOT' : feedMode === 'yahoo-intraday-delayed' ? 'YAHOO INTRADAY · MAY BE DELAYED' : 'MARKET FEED UNAVAILABLE',
    feedNote: hasUpstox
      ? `Exchange quote snapshots are polled every 5 seconds.${hasYahooHistory ? ' Historical 1-minute chart context is sourced from Yahoo Finance.' : ' The intraday line is building from received exchange snapshots.'}`
      : upstoxError
        ? `Upstox is configured but unavailable (${upstoxError}); showing Yahoo Finance data where available. Yahoo data may be delayed.`
        : 'Yahoo Finance 1-minute chart data is unofficial and may be delayed. Add Upstox credentials for exchange quote snapshots.',
    quotes,
    chart: chart ?? {
      symbol: chartSymbol,
      label: selectedDefinition(chartSymbol).label,
      exchange: selectedDefinition(chartSymbol).exchange,
      price: null, previousClose: null, change: null, changePct: null, open: null, high: null, low: null, volume: null,
      marketTime: null, retrievedAt, source: 'Unavailable', sourceUrl: '', mode: 'unavailable', points: [],
      error: 'No quote returned by the configured providers.',
    },
  };
  responseCache.set(cacheKey, { snapshot, expiresAt: Date.now() + ttl });
  return snapshot;
}
