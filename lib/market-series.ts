/** Validated historical index-series parsing for the market overview charts. */
export const MARKET_INDEXES = {
  NIFTY50: { label: 'NIFTY 50', yahoo: '^NSEI' },
  SENSEX: { label: 'SENSEX', yahoo: '^BSESN' },
  BANKNIFTY: { label: 'BANK NIFTY', yahoo: '^NSEBANK' },
} as const;

export type MarketIndex = keyof typeof MARKET_INDEXES;
export type MarketRange = '1d' | '1w' | '1m' | '3m' | '1y';
export type MarketSeriesPoint = { time: string; label: string; price: number; volume: number | null };

const RANGE_CONFIG: Record<MarketRange, { yahooRange: string; interval: string }> = {
  '1d': { yahooRange: '1d', interval: '5m' },
  '1w': { yahooRange: '5d', interval: '15m' },
  '1m': { yahooRange: '1mo', interval: '1d' },
  '3m': { yahooRange: '3mo', interval: '1d' },
  '1y': { yahooRange: '1y', interval: '1d' },
};

export function parseMarketIndex(value: string | null): MarketIndex {
  const symbol = (value ?? 'NIFTY50').toUpperCase();
  if (!(symbol in MARKET_INDEXES)) throw new Error('Unsupported index. Use NIFTY50, SENSEX or BANKNIFTY.');
  return symbol as MarketIndex;
}

export function parseMarketRange(value: string | null): MarketRange {
  const range = (value ?? '1m').toLowerCase();
  if (!(range in RANGE_CONFIG)) throw new Error('Unsupported range.');
  return range as MarketRange;
}

export function getMarketRangeConfig(range: MarketRange) {
  return RANGE_CONFIG[range];
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function labelFor(epochSeconds: number, range: MarketRange): string {
  const date = new Date(epochSeconds * 1000);
  return new Intl.DateTimeFormat('en-IN', range === '1d' || range === '1w'
    ? { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
    : { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' }).format(date);
}

export function parseMarketIndexSeries(
  symbol: MarketIndex,
  range: MarketRange,
  payload: unknown,
  retrievedAt = new Date(),
) {
  const root = record(payload);
  const chart = record(root?.chart);
  const result = Array.isArray(chart?.result) ? record(chart?.result[0]) : null;
  if (!result || chart?.error) throw new Error('Market provider returned no index history.');
  const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
  const indicators = record(result.indicators);
  const quote = Array.isArray(indicators?.quote) ? record(indicators?.quote[0]) : null;
  const closes = Array.isArray(quote?.close) ? quote.close : [];
  const volumes = Array.isArray(quote?.volume) ? quote.volume : [];
  const points: MarketSeriesPoint[] = [];

  for (let i = 0; i < Math.min(timestamps.length, closes.length); i += 1) {
    const epoch = finite(timestamps[i]);
    const price = finite(closes[i]);
    if (epoch === null || price === null || price <= 0) continue;
    points.push({
      time: new Date(epoch * 1000).toISOString(),
      label: labelFor(epoch, range),
      price,
      volume: finite(volumes[i]),
    });
  }
  if (points.length < 2) throw new Error('Market provider returned insufficient valid chart points.');

  const first = points[0].price;
  const latest = points[points.length - 1].price;
  const changePct = first > 0 ? ((latest / first) - 1) * 100 : null;
  return {
    symbol,
    label: MARKET_INDEXES[symbol].label,
    range,
    points,
    latest,
    first,
    change_pct: changePct,
    period_high: Math.max(...points.map((point) => point.price)),
    period_low: Math.min(...points.map((point) => point.price)),
    provider: 'Yahoo Finance chart API (unofficial)',
    interval: RANGE_CONFIG[range].interval,
    retrieval_timestamp: retrievedAt.toISOString(),
    status: 'vendor_history' as const,
    is_tick_stream: false as const,
  };
}

export function buildPackagedNiftySeries(rows: unknown, range: MarketRange, retrievedAt = new Date()) {
  if (!Array.isArray(rows)) throw new Error('Packaged NIFTY history is unavailable.');
  const valid = rows.map((row) => record(row)).filter((row): row is Record<string, unknown> =>
    Boolean(row && typeof row.date === 'string' && finite(row.close) !== null && (row.close as number) > 0));
  if (range === '1d') throw new Error('Intraday NIFTY history is unavailable from the packaged daily dataset.');
  const sliced = range === '1w' ? valid.slice(-5) : range === '1m' ? valid.slice(-22) : range === '3m' ? valid.slice(-66) : valid.slice(-252);
  if (sliced.length < 2) throw new Error('Packaged NIFTY history has insufficient points.');
  const points = sliced.map((row) => {
    const date = String(row.date);
    const epoch = Date.parse(`${date}T10:00:00+05:30`);
    return {
      time: new Date(epoch).toISOString(),
      label: labelFor(epoch / 1000, range),
      price: finite(row.close) as number,
      volume: finite(row.volume),
    };
  });
  const first = points[0].price;
  const latest = points[points.length - 1].price;
  return {
    symbol: 'NIFTY50' as const,
    label: MARKET_INDEXES.NIFTY50.label,
    range,
    points,
    latest,
    first,
    change_pct: first > 0 ? ((latest / first) - 1) * 100 : null,
    period_high: Math.max(...points.map((point) => point.price)),
    period_low: Math.min(...points.map((point) => point.price)),
    provider: 'Packaged historical dataset',
    interval: 'daily',
    retrieval_timestamp: retrievedAt.toISOString(),
    status: 'cached_historical_fallback' as const,
    is_tick_stream: false as const,
  };
}
