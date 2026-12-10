/** Pure validation/mapping for Yahoo Finance chart responses. Yahoo is an unofficial
 * provider; values must always be labelled as vendor snapshots, never tick data. */

export const MARKET_INSTRUMENTS = {
  NIFTY50: { yahoo: '^NSEI', label: 'NIFTY 50', fallback: 'NIFTY50' },
  BANKNIFTY: { yahoo: '^NSEBANK', label: 'BANK NIFTY' },
  SENSEX: { yahoo: '^BSESN', label: 'SENSEX' },
  RELIANCE: { yahoo: 'RELIANCE.NS', label: 'RELIANCE', fallback: 'RELIANCE' },
  TCS: { yahoo: 'TCS.NS', label: 'TCS', fallback: 'TCS' },
  HDFCBANK: { yahoo: 'HDFCBANK.NS', label: 'HDFC BANK', fallback: 'HDFCBANK' },
  ICICIBANK: { yahoo: 'ICICIBANK.NS', label: 'ICICI BANK', fallback: 'ICICIBANK' },
  INFY: { yahoo: 'INFY.NS', label: 'INFOSYS', fallback: 'INFY' },
  SBIN: { yahoo: 'SBIN.NS', label: 'SBI', fallback: 'SBIN' },
  BHARTIARTL: { yahoo: 'BHARTIARTL.NS', label: 'BHARTI AIRTEL', fallback: 'BHARTIARTL' },
  LICI: { yahoo: 'LICI.NS', label: 'LIC', fallback: 'LICI' },
  ITC: { yahoo: 'ITC.NS', label: 'ITC', fallback: 'ITC' },
  HINDUNILVR: { yahoo: 'HINDUNILVR.NS', label: 'HINDUSTAN UNILEVER', fallback: 'HINDUNILVR' },
  LT: { yahoo: 'LT.NS', label: 'LARSEN & TOUBRO', fallback: 'LT' },
  BAJFINANCE: { yahoo: 'BAJFINANCE.NS', label: 'BAJAJ FINANCE', fallback: 'BAJFINANCE' },
  HCLTECH: { yahoo: 'HCLTECH.NS', label: 'HCLTECH', fallback: 'HCLTECH' },
  MARUTI: { yahoo: 'MARUTI.NS', label: 'MARUTI SUZUKI', fallback: 'MARUTI' },
  SUNPHARMA: { yahoo: 'SUNPHARMA.NS', label: 'SUN PHARMA', fallback: 'SUNPHARMA' },
  ADANIENT: { yahoo: 'ADANIENT.NS', label: 'ADANI ENTERPRISES', fallback: 'ADANIENT' },
  KOTAKBANK: { yahoo: 'KOTAKBANK.NS', label: 'KOTAK BANK', fallback: 'KOTAKBANK' },
  TITAN: { yahoo: 'TITAN.NS', label: 'TITAN', fallback: 'TITAN' },
  ULTRACEMCO: { yahoo: 'ULTRACEMCO.NS', label: 'ULTRATECH CEMENT', fallback: 'ULTRACEMCO' },
} as const;

export type MarketSymbol = keyof typeof MARKET_INSTRUMENTS;

export interface YahooMarketSnapshot {
  symbol: MarketSymbol;
  instrument: string;
  label: string;
  price: number;
  currency: string;
  change_pct: number | null;
  change_basis: 'first_intraday_bar_open' | 'previous_daily_close' | 'unavailable';
  market_timestamp: string | null;
  retrieval_timestamp: string;
  provider: 'Yahoo Finance chart API (unofficial)';
  interval: '5m';
  status: 'recent_vendor_snapshot' | 'delayed_or_stale_vendor_snapshot';
  is_tick_stream: false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function normalizeMarketSymbols(raw: string | null): MarketSymbol[] {
  const values = (raw ?? 'NIFTY50,BANKNIFTY,SENSEX,RELIANCE')
    .split(',')
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
  const unique = [...new Set(values)];
  if (unique.length < 1 || unique.length > 5) throw new Error('Request between 1 and 5 supported market symbols.');
  const supported = unique.filter((value): value is MarketSymbol => value in MARKET_INSTRUMENTS);
  if (supported.length !== unique.length) throw new Error('One or more market symbols are not supported.');
  return supported;
}

export function parseYahooMarketSnapshot(
  symbol: MarketSymbol,
  payload: unknown,
  retrievedAt = new Date(),
): YahooMarketSnapshot {
  if (!isRecord(payload) || !isRecord(payload.chart)) throw new Error('Malformed Yahoo chart response.');
  const chart = payload.chart;
  if (chart.error) throw new Error('Yahoo chart provider returned an error.');
  if (!Array.isArray(chart.result) || !isRecord(chart.result[0])) throw new Error('Yahoo chart response has no result.');
  const result = chart.result[0];
  const meta = isRecord(result.meta) ? result.meta : {};
  const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
  const indicators = isRecord(result.indicators) ? result.indicators : {};
  const quoteBlock = Array.isArray(indicators.quote) && isRecord(indicators.quote[0])
    ? indicators.quote[0]
    : {};
  const closes = Array.isArray(quoteBlock.close) ? quoteBlock.close : [];
  const opens = Array.isArray(quoteBlock.open) ? quoteBlock.open : [];

  let latestIndex = -1;
  for (let i = Math.min(timestamps.length, closes.length) - 1; i >= 0; i--) {
    if (finiteNumber(timestamps[i]) !== null && finiteNumber(closes[i]) !== null && (closes[i] as number) > 0) {
      latestIndex = i;
      break;
    }
  }
  if (latestIndex < 0) throw new Error('Yahoo chart response contains no valid closing price.');

  const price = closes[latestIndex] as number;
  let dayReference: number | null = null;
  for (let i = 0; i <= latestIndex; i++) {
    const open = finiteNumber(opens[i]);
    if (open !== null && open > 0) { dayReference = open; break; }
  }
  const changePct = dayReference === null ? null : ((price / dayReference) - 1) * 100;
  const marketEpoch = finiteNumber(timestamps[latestIndex]);
  const marketDate = marketEpoch === null ? null : new Date(marketEpoch * 1000);
  const safeMarketDate = marketDate && Number.isFinite(marketDate.getTime()) ? marketDate : null;
  const ageMs = safeMarketDate ? retrievedAt.getTime() - safeMarketDate.getTime() : Number.POSITIVE_INFINITY;

  return {
    symbol,
    instrument: String(meta.symbol ?? MARKET_INSTRUMENTS[symbol].yahoo),
    label: MARKET_INSTRUMENTS[symbol].label,
    price,
    currency: typeof meta.currency === 'string' && /^[A-Z]{3}$/.test(meta.currency) ? meta.currency : 'INR',
    change_pct: changePct !== null && Number.isFinite(changePct) ? changePct : null,
    change_basis: changePct === null ? 'unavailable' : 'first_intraday_bar_open',
    market_timestamp: safeMarketDate?.toISOString() ?? null,
    retrieval_timestamp: retrievedAt.toISOString(),
    provider: 'Yahoo Finance chart API (unofficial)',
    interval: '5m',
    status: ageMs >= 0 && ageMs <= 15 * 60_000 ? 'recent_vendor_snapshot' : 'delayed_or_stale_vendor_snapshot',
    is_tick_stream: false,
  };
}

export function buildCachedMarketFallback(
  symbol: MarketSymbol,
  rows: unknown,
  retrievedAt = new Date(),
): Omit<YahooMarketSnapshot, 'status' | 'is_tick_stream' | 'provider' | 'interval'> & {
  status: 'cached_fallback';
  provider: 'Packaged historical snapshot';
  interval: 'daily';
  is_tick_stream: false;
} {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error(`No packaged fallback exists for ${symbol}.`);
  const valid = rows.filter((row): row is Record<string, unknown> => isRecord(row)
    && typeof row.date === 'string'
    && finiteNumber(row.close) !== null
    && (row.close as number) > 0);
  const latest = valid[valid.length - 1];
  const prior = valid.length > 1 ? valid[valid.length - 2] : null;
  if (!latest) throw new Error(`No valid packaged fallback exists for ${symbol}.`);
  const price = latest.close as number;
  const priorClose = prior ? prior.close as number : null;
  const changePct = priorClose && priorClose > 0 ? ((price / priorClose) - 1) * 100 : null;
  const marketDate = new Date(`${latest.date}T10:00:00+05:30`);
  return {
    symbol,
    instrument: MARKET_INSTRUMENTS[symbol].yahoo,
    label: MARKET_INSTRUMENTS[symbol].label,
    price,
    currency: 'INR',
    change_pct: changePct,
    change_basis: changePct === null ? 'unavailable' : 'previous_daily_close',
    market_timestamp: Number.isFinite(marketDate.getTime()) ? marketDate.toISOString() : null,
    retrieval_timestamp: retrievedAt.toISOString(),
    provider: 'Packaged historical snapshot',
    interval: 'daily',
    status: 'cached_fallback',
    is_tick_stream: false,
  };
}
