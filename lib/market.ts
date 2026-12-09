import type { Doc, PriceBar } from './types';

export interface TickerMeta {
  symbol: string;
  yahooSymbol: string;
  name: string;
  sector: string;
}

export const TICKER_CATALOG: Record<string, TickerMeta> = {
  RELIANCE: { symbol: 'RELIANCE', yahooSymbol: 'RELIANCE.NS', name: 'Reliance Industries', sector: 'Energy & Telecom' },
  TCS: { symbol: 'TCS', yahooSymbol: 'TCS.NS', name: 'Tata Consultancy Services', sector: 'IT' },
  HDFCBANK: { symbol: 'HDFCBANK', yahooSymbol: 'HDFCBANK.NS', name: 'HDFC Bank', sector: 'Banking' },
  ICICIBANK: { symbol: 'ICICIBANK', yahooSymbol: 'ICICIBANK.NS', name: 'ICICI Bank', sector: 'Banking' },
  INFY: { symbol: 'INFY', yahooSymbol: 'INFY.NS', name: 'Infosys', sector: 'IT' },
  BHARTIARTL: { symbol: 'BHARTIARTL', yahooSymbol: 'BHARTIARTL.NS', name: 'Bharti Airtel', sector: 'Telecom' },
  SBIN: { symbol: 'SBIN', yahooSymbol: 'SBIN.NS', name: 'State Bank of India', sector: 'Banking' },
  LICI: { symbol: 'LICI', yahooSymbol: 'LICI.NS', name: 'Life Insurance Corporation', sector: 'Insurance' },
  ITC: { symbol: 'ITC', yahooSymbol: 'ITC.NS', name: 'ITC', sector: 'FMCG' },
  HINDUNILVR: { symbol: 'HINDUNILVR', yahooSymbol: 'HINDUNILVR.NS', name: 'Hindustan Unilever', sector: 'FMCG' },
  LT: { symbol: 'LT', yahooSymbol: 'LT.NS', name: 'Larsen & Toubro', sector: 'Infrastructure' },
  BAJFINANCE: { symbol: 'BAJFINANCE', yahooSymbol: 'BAJFINANCE.NS', name: 'Bajaj Finance', sector: 'Finance' },
  HCLTECH: { symbol: 'HCLTECH', yahooSymbol: 'HCLTECH.NS', name: 'HCL Technologies', sector: 'IT' },
  MARUTI: { symbol: 'MARUTI', yahooSymbol: 'MARUTI.NS', name: 'Maruti Suzuki', sector: 'Auto' },
  SUNPHARMA: { symbol: 'SUNPHARMA', yahooSymbol: 'SUNPHARMA.NS', name: 'Sun Pharmaceutical', sector: 'Pharma' },
  ADANIENT: { symbol: 'ADANIENT', yahooSymbol: 'ADANIENT.NS', name: 'Adani Enterprises', sector: 'Conglomerate' },
  KOTAKBANK: { symbol: 'KOTAKBANK', yahooSymbol: 'KOTAKBANK.NS', name: 'Kotak Mahindra Bank', sector: 'Banking' },
  TITAN: { symbol: 'TITAN', yahooSymbol: 'TITAN.NS', name: 'Titan Company', sector: 'Consumer' },
  ULTRACEMCO: { symbol: 'ULTRACEMCO', yahooSymbol: 'ULTRACEMCO.NS', name: 'UltraTech Cement', sector: 'Materials' },
  TATAMOTORS: { symbol: 'TATAMOTORS', yahooSymbol: 'TATAMOTORS.NS', name: 'Tata Motors', sector: 'Auto' },
};

export interface LiveCompanyMeta {
  company: string;
  sector: string;
  last_close: number;
  last_date: string;
  beta: number;
  annual_vol: number;
  mom_20d_pct: number;
  rel_mom_20d_pct: number;
  p_prior: number;
}

export interface MarketSourceStatus {
  mode: 'live' | 'cached' | 'unavailable';
  retrieved_at: string | null;
  providers: { name: string; status: 'live' | 'cached' | 'unavailable'; detail: string }[];
  message: string;
}

export interface LiveResearchBundle {
  docs: Doc[];
  meta: LiveCompanyMeta | null;
  prices: PriceBar[];
  benchmark: PriceBar[];
  status: MarketSourceStatus;
}

type YahooChart = {
  chart?: {
    error?: { description?: string } | null;
    result?: Array<{
      timestamp?: number[];
      indicators?: { quote?: Array<{ open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }> };
      meta?: { regularMarketPrice?: number; chartPreviousClose?: number; previousClose?: number; currency?: string; exchangeName?: string };
    }>;
  };
};

const cache = new Map<string, { value: unknown; expiresAt: number; retrievedAt: string }>();
const bundleCache = new Map<string, { value: LiveResearchBundle; expiresAt: number }>();
const CACHE_TTL_MS = 2 * 60 * 1000;

function xmlDecode(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .trim();
}

function tag(block: string, name: string): string {
  const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'));
  return match ? xmlDecode(match[1]) : '';
}

async function timedFetch(url: string, timeoutMs = 9000, headers?: HeadersInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: { 'User-Agent': 'SignalDesk/1.0 (Promptwaves educational research project)', ...headers },
      cache: 'no-store',
      signal: controller.signal,
      redirect: 'follow',
    });
  } finally {
    clearTimeout(timer);
  }
}

function parseChart(payload: YahooChart): { bars: PriceBar[]; lastPrice: number | null; previousClose: number | null } {
  const result = payload.chart?.result?.[0];
  if (!result || payload.chart?.error) return { bars: [], lastPrice: null, previousClose: null };
  const timestamps = result.timestamp ?? [];
  const quote = result.indicators?.quote?.[0];
  if (!quote) return { bars: [], lastPrice: null, previousClose: null };
  const bars: PriceBar[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const close = quote.close?.[i];
    if (close == null || !Number.isFinite(close)) continue;
    const date = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
    bars.push({
      date,
      open: Number(quote.open?.[i] ?? close),
      high: Number(quote.high?.[i] ?? close),
      low: Number(quote.low?.[i] ?? close),
      close: Number(close),
      volume: Number(quote.volume?.[i] ?? 0),
    });
  }
  return {
    bars,
    lastPrice: Number(result.meta?.regularMarketPrice ?? bars.at(-1)?.close ?? 0) || null,
    previousClose: Number(result.meta?.chartPreviousClose ?? result.meta?.previousClose ?? 0) || null,
  };
}

async function fetchYahooChart(symbol: string): Promise<{ bars: PriceBar[]; lastPrice: number | null; previousClose: number | null; retrievedAt: string }> {
  const safeSymbol = symbol.replace(/[^A-Za-z0-9.^=-]/g, '');
  const key = `yahoo:${safeSymbol}`;
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...(cached.value as ReturnType<typeof parseChart>), retrievedAt: cached.retrievedAt };
  }
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(safeSymbol)}?range=2y&interval=1d&events=div%2Csplits`;
  const response = await timedFetch(url, 10000, { Accept: 'application/json' });
  if (!response.ok) throw new Error(`Yahoo Finance returned HTTP ${response.status} for ${safeSymbol}`);
  const payload = (await response.json()) as YahooChart;
  const parsed = parseChart(payload);
  if (parsed.bars.length < 80) throw new Error(`Yahoo Finance returned insufficient history for ${safeSymbol}`);
  const retrievedAt = new Date().toISOString();
  cache.set(key, { value: parsed, expiresAt: Date.now() + CACHE_TTL_MS, retrievedAt });
  return { ...parsed, retrievedAt };
}

async function fetchGoogleNews(symbol: string, companyName: string): Promise<Doc[]> {
  const query = encodeURIComponent(`"${companyName}" India stock OR NSE OR results when:7d`);
  const url = `https://news.google.com/rss/search?q=${query}&hl=en-IN&gl=IN&ceid=IN:en`;
  const response = await timedFetch(url, 8000, { Accept: 'application/rss+xml, application/xml, text/xml' });
  if (!response.ok) throw new Error(`Google News RSS returned HTTP ${response.status}`);
  const xml = await response.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 8);
  const retrievedAt = new Date().toISOString();
  return items.map((m, index) => {
    const block = m[1];
    const title = tag(block, 'title');
    const link = tag(block, 'link');
    const pubDate = tag(block, 'pubDate');
    const publisher = tag(block, 'source') || 'Google News RSS';
    const published = pubDate ? new Date(pubDate) : null;
    const publishedAt = published && !Number.isNaN(published.getTime()) ? published.toISOString() : null;
    return {
      doc_id: `${symbol}-LIVE-NEWS-${Date.now()}-${index}`,
      company: symbol,
      type: 'news' as const,
      date: (publishedAt ?? retrievedAt).slice(0, 10),
      source: `${publisher} via Google News RSS`,
      source_url: link || url,
      provider: 'Google News RSS search',
      retrieved_at: retrievedAt,
      ...(publishedAt ? { published_at: publishedAt } : {}),
      trust_tier: 3 as const,
      text: title,
    } satisfies Doc;
  }).filter((doc) => doc.text.length > 12 && Boolean(doc.source_url));
}

async function fetchNseFilings(symbol: string): Promise<Doc[]> {
  // NSE's public announcements endpoint is cookie-gated and can be unavailable to automated clients.
  // Failure is non-fatal: the application never promotes a user-submitted feed item to Tier 1.
  try {
    const home = await timedFetch('https://www.nseindia.com/', 7000, {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-IN,en;q=0.9',
    });
    const headerWithCookies = home.headers as Headers & { getSetCookie?: () => string[] };
    const cookies = headerWithCookies.getSetCookie?.() ?? [home.headers.get('set-cookie') ?? ''];
    const cookieHeader = cookies.filter(Boolean).map((item) => item.split(';')[0]).join('; ');
    const url = `https://www.nseindia.com/api/corporate-announcements?index=equities&symbol=${encodeURIComponent(symbol)}`;
    const response = await timedFetch(url, 8000, {
      Accept: 'application/json, text/plain, */*',
      Referer: 'https://www.nseindia.com/',
      'X-Requested-With': 'XMLHttpRequest',
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
    });
    if (!response.ok) return [];
    const json = await response.json() as unknown;
    const rows = Array.isArray(json) ? json : Array.isArray((json as { data?: unknown[] })?.data) ? (json as { data: unknown[] }).data : [];
    const retrievedAt = new Date().toISOString();
    const docs: Doc[] = [];
    for (const [index, row] of rows.slice(0, 8).entries()) {
      const item = row as Record<string, unknown>;
      const description = String(item.desc ?? item.sm_name ?? item.subject ?? item.attchmntFile ?? 'NSE corporate announcement');
      const attachment = String(item.attchmntFile ?? item.url ?? '');
      let sourceUrl = '';
      try {
        const parsedAttachment = new URL(attachment);
        if (
          parsedAttachment.protocol === 'https:' &&
          (parsedAttachment.hostname === 'nseindia.com' || parsedAttachment.hostname.endsWith('.nseindia.com'))
        ) {
          sourceUrl = parsedAttachment.toString();
        }
      } catch {
        // A generic quote page is not proof of a specific filing.
      }

      // Skip announcements without a specific NSE-hosted attachment or useful text.
      if (!sourceUrl || description.length < 12) continue;

      const rawDate = String(item.an_dt ?? item.dt ?? item.date ?? '').slice(0, 40);
      const parsedDate = rawDate ? new Date(rawDate) : null;
      const publishedAt = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : null;
      const doc: Doc = {
        doc_id: `${symbol}-NSE-FILING-${Date.now()}-${index}`,
        company: symbol,
        type: 'filing',
        date: (publishedAt ?? retrievedAt).slice(0, 10),
        source: 'NSE India Corporate Announcements',
        source_url: sourceUrl,
        provider: 'NSE India',
        retrieved_at: retrievedAt,
        ...(publishedAt ? { published_at: publishedAt } : {}),
        trust_tier: 1,
        text: description,
      };
      docs.push(doc);
    }
    return docs;
  } catch {
    return [];
  }
}

function returns(bars: PriceBar[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const prior = bars[i - 1].close;
    if (prior > 0) out.push(bars[i].close / prior - 1);
  }
  return out;
}

function calculateMeta(symbol: string, bars: PriceBar[], benchmark: PriceBar[]): LiveCompanyMeta {
  const catalog = TICKER_CATALOG[symbol];
  const close = bars.at(-1)!.close;
  const old20 = bars[Math.max(0, bars.length - 21)].close;
  const benchMap = new Map(benchmark.map((bar) => [bar.date, bar.close]));
  const matched = bars.filter((bar) => benchMap.has(bar.date));
  const benchBars = matched.map((bar) => ({ ...bar, close: benchMap.get(bar.date)! }));
  const stockRets = returns(matched);
  const benchRets = returns(benchBars);
  const n = Math.min(stockRets.length, benchRets.length);
  const windowSize = Math.min(60, n);
  const sr = stockRets.slice(-windowSize);
  const br = benchRets.slice(-windowSize);
  const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
  const sMean = mean(sr);
  const bMean = mean(br);
  const variance = mean(br.map((v) => (v - bMean) ** 2));
  const covariance = mean(sr.map((v, i) => (v - sMean) * (br[i] - bMean)));
  const beta = variance > 1e-10 ? Math.max(0.2, Math.min(3, covariance / variance)) : 1;
  const vol = Math.sqrt(mean(sr.map((v) => (v - sMean) ** 2))) * Math.sqrt(252);
  const benchOld = benchBars[Math.max(0, benchBars.length - 21)]?.close ?? benchBars[0]?.close ?? 0;
  const stockMomentum = old20 > 0 ? (close / old20 - 1) * 100 : 0;
  const benchMomentum = benchOld > 0 && benchBars.at(-1) ? (benchBars.at(-1)!.close / benchOld - 1) * 100 : 0;
  return {
    company: symbol,
    sector: catalog.sector,
    last_close: Number(close.toFixed(2)),
    last_date: bars.at(-1)!.date,
    beta: Number(beta.toFixed(3)),
    annual_vol: Number.isFinite(vol) ? Number(vol.toFixed(4)) : 0.25,
    mom_20d_pct: Number(stockMomentum.toFixed(2)),
    rel_mom_20d_pct: Number((stockMomentum - benchMomentum).toFixed(2)),
    p_prior: 0.5,
  };
}

export async function fetchLiveResearchBundle(rawSymbol: string): Promise<LiveResearchBundle> {
  const symbol = rawSymbol.trim().toUpperCase();
  if (process.env.NODE_ENV === 'test') {
    return { docs: [], meta: null, prices: [], benchmark: [], status: { mode: 'unavailable', retrieved_at: null, providers: [], message: 'Live providers are disabled in unit-test mode.' } };
  }
  const catalog = TICKER_CATALOG[symbol];
  if (!catalog) throw new Error(`Unsupported NSE symbol: ${symbol}`);
  const cachedBundle = bundleCache.get(symbol);
  if (cachedBundle && cachedBundle.expiresAt > Date.now()) return cachedBundle.value;

  const retrievedAt = new Date().toISOString();
  const providers: MarketSourceStatus['providers'] = [];
  const docs: Doc[] = [];
  let prices: PriceBar[] = [];
  let benchmark: PriceBar[] = [];
  let meta: LiveCompanyMeta | null = null;

  try {
    const [companyChart, indexChart] = await Promise.all([
      fetchYahooChart(catalog.yahooSymbol),
      fetchYahooChart('^NSEI'),
    ]);
    prices = companyChart.bars;
    benchmark = indexChart.bars;
    meta = calculateMeta(symbol, prices, benchmark);
    const latest = prices.at(-1)!;
    const previous = prices.at(-2)?.close ?? latest.close;
    const high52 = Math.max(...prices.slice(-252).map((b) => b.high));
    const low52 = Math.min(...prices.slice(-252).map((b) => b.low));
    const avgVol20 = prices.slice(-20).reduce((sum, b) => sum + b.volume, 0) / Math.max(1, prices.slice(-20).length);
    const priceUrl = `https://finance.yahoo.com/quote/${encodeURIComponent(catalog.yahooSymbol)}/history/`;
    docs.push({
      doc_id: `${symbol}-LIVE-PRICE-${Date.now()}`,
      company: symbol,
      type: 'price',
      date: latest.date,
      source: 'Yahoo Finance chart data (unofficial provider; may be delayed)',
      source_url: priceUrl,
      provider: 'Yahoo Finance',
      retrieved_at: companyChart.retrievedAt,
      published_at: `${latest.date}T00:00:00.000Z`,
      trust_tier: 2,
      text: `${catalog.name} (${symbol}) latest available daily close was Rs ${latest.close.toFixed(2)} on ${latest.date}; previous close Rs ${previous.toFixed(2)}; one-session change ${((latest.close / previous - 1) * 100).toFixed(2)}%; 20-session return ${meta.mom_20d_pct.toFixed(2)}%; relative 20-session return versus NIFTY 50 ${meta.rel_mom_20d_pct.toFixed(2)}%; 52-week range Rs ${low52.toFixed(2)} to Rs ${high52.toFixed(2)}; latest volume ${latest.volume}; 20-session average volume ${Math.round(avgVol20)}.`,
    });
    const indexLast = benchmark.at(-1)!;
    docs.push({
      doc_id: `${symbol}-LIVE-INDEX-${Date.now()}`,
      company: null,
      type: 'macro',
      date: indexLast.date,
      source: 'Yahoo Finance NIFTY 50 index chart data (unofficial provider; may be delayed)',
      source_url: 'https://finance.yahoo.com/quote/%5ENSEI/history/',
      provider: 'Yahoo Finance',
      retrieved_at: indexChart.retrievedAt,
      published_at: `${indexLast.date}T00:00:00.000Z`,
      trust_tier: 2,
      text: `NIFTY 50 latest available daily close was ${indexLast.close.toFixed(2)} on ${indexLast.date}. This is a market-data observation, not an official exchange filing.`,
    });
    providers.push({ name: 'Yahoo Finance chart', status: 'live', detail: `${prices.length} daily bars for ${catalog.yahooSymbol}; ${benchmark.length} benchmark bars; latest market date ${latest.date}; source retrieved ${companyChart.retrievedAt}.` });
  } catch (error) {
    providers.push({ name: 'Yahoo Finance chart', status: 'unavailable', detail: error instanceof Error ? error.message : 'Market data request failed.' });
  }

  try {
    const filings = await fetchNseFilings(symbol);
    docs.push(...filings);
    providers.push({ name: 'NSE corporate announcements', status: filings.length ? 'live' : 'unavailable', detail: filings.length ? `${filings.length} primary announcements retrieved.` : 'NSE endpoint did not return accessible announcements; no filing claims are inferred.' });
  } catch {
    providers.push({ name: 'NSE corporate announcements', status: 'unavailable', detail: 'NSE corporate announcements could not be retrieved.' });
  }

  try {
    const news = await fetchGoogleNews(symbol, catalog.name);
    docs.push(...news);
    providers.push({ name: 'Google News RSS', status: news.length ? 'live' : 'unavailable', detail: `${news.length} headlines retrieved; headlines are secondary sources and are not treated as filings.` });
    if (news.length) {
      const positive = /growth|profit|record|upgrade|order win|expansion|surge|beats|strong/i;
      const negative = /fraud|probe|decline|loss|downgrade|fall|crash|default|resign|weak/i;
      const pos = news.filter((item) => positive.test(item.text)).length;
      const neg = news.filter((item) => negative.test(item.text)).length;
      docs.push({
        doc_id: `${symbol}-LIVE-SENTIMENT-${Date.now()}`,
        company: symbol,
        type: 'sentiment',
        date: retrievedAt.slice(0, 10),
        source: 'SignalDesk headline lexicon (derived from Google News RSS; not a market fact)',
        provider: 'SignalDesk deterministic sentiment heuristic',
        retrieved_at: retrievedAt,
        trust_tier: 3,
        text: `Headline-only sentiment snapshot across ${news.length} recent RSS headlines: ${pos} positive-keyword matches, ${neg} negative-keyword matches, ${news.length - pos - neg} neutral or unmatched. This simple lexicon is directional context only and is not a validated sentiment model.`,
      });
    }
  } catch (error) {
    providers.push({ name: 'Google News RSS', status: 'unavailable', detail: error instanceof Error ? error.message : 'News request failed.' });
  }

  const liveCount = providers.filter((p) => p.status === 'live').length;
  const livePriceProvider = providers.some((p) => p.name === 'Yahoo Finance chart' && p.status === 'live');
  const status: MarketSourceStatus = {
    mode: livePriceProvider ? 'live' : 'unavailable',
    retrieved_at: retrievedAt,
    providers,
    message: livePriceProvider ? 'Live price history and benchmark refreshed. Other providers are shown independently; market data may be delayed.' : liveCount ? 'Some news/filing sources refreshed, but live price history was unavailable. Cached price observations are shown separately.' : 'Live sources were unavailable. Cached observations, if present, are shown separately.',
  };

  const bundle = { docs, meta, prices, benchmark, status };
  bundleCache.set(symbol, { value: bundle, expiresAt: Date.now() + CACHE_TTL_MS });
  return bundle;
}

export async function fetchLiveMeta(rawSymbol: string): Promise<LiveCompanyMeta | null> {
  const symbol = rawSymbol.trim().toUpperCase();
  const catalog = TICKER_CATALOG[symbol];
  if (!catalog || process.env.NODE_ENV === 'test') return null;
  try {
    // Portfolio refresh needs only quote history and the benchmark. Do not fan out to
    // news and NSE announcements for every constituent.
    const [companyChart, indexChart] = await Promise.all([
      fetchYahooChart(catalog.yahooSymbol),
      fetchYahooChart('^NSEI'),
    ]);
    return calculateMeta(symbol, companyChart.bars, indexChart.bars);
  } catch {
    return null;
  }
}
