'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Activity, ArrowDownRight, ArrowUpRight, Clock3, RefreshCw, Wifi, WifiOff } from 'lucide-react';

type Snapshot = {
  symbol: string; label: string; price: number; currency: string; change_pct: number | null;
  change_basis: 'first_intraday_bar_open' | 'previous_daily_close' | 'unavailable';
  market_timestamp: string | null; retrieval_timestamp: string; provider: string; interval: string;
  status: 'recent_vendor_snapshot' | 'delayed_or_stale_vendor_snapshot' | 'cached_fallback';
  is_tick_stream: false; fallback_reason?: string | null; unavailable?: false;
};
type UnavailableSnapshot = { symbol: string; label: string; unavailable: true; error: string; retrieval_timestamp: string };
type MarketItem = Snapshot | UnavailableSnapshot;
type Payload = { results: MarketItem[]; requested_at: string; data_semantics: string };
type RangeKey = '1d' | '1w' | '1m' | '3m' | '1y';
type IndexKey = 'NIFTY50' | 'SENSEX' | 'BANKNIFTY';
type SeriesPoint = { time: string; label: string; price: number; volume: number | null };
type SeriesPayload = {
  symbol: IndexKey; label: string; range: RangeKey; points: SeriesPoint[]; latest: number; first: number;
  change_pct: number | null; period_high: number; period_low: number; provider: string; interval: string;
  retrieval_timestamp: string; status: 'vendor_history' | 'cached_historical_fallback';
  is_tick_stream: false; fallback_reason?: string;
};

const INDEXES: { key: IndexKey; label: string; short: string }[] = [
  { key: 'NIFTY50', label: 'NIFTY 50', short: 'NIFTY' },
  { key: 'SENSEX', label: 'SENSEX', short: 'SENSEX' },
  { key: 'BANKNIFTY', label: 'BANK NIFTY', short: 'BANK NIFTY' },
];
const RANGES: { key: RangeKey; label: string }[] = [
  { key: '1d', label: '1D' }, { key: '1w', label: '1W' }, { key: '1m', label: '1M' },
  { key: '3m', label: '3M' }, { key: '1y', label: '1Y' },
];

function getIndicativeSession(now: Date): { label: string; note: string } {
  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const weekday = get('weekday');
  const minutes = Number(get('hour')) * 60 + Number(get('minute'));
  if (weekday === 'Sat' || weekday === 'Sun') return { label: 'Weekend / Closed', note: 'Indicative IST schedule' };
  if (minutes < 9 * 60 + 15) return { label: 'Pre-Open', note: 'Indicative weekday schedule' };
  if (minutes < 9 * 60 + 30) return { label: 'Opening', note: 'Indicative weekday schedule' };
  if (minutes <= 15 * 60 + 15) return { label: 'Regular Session', note: 'Indicative IST schedule' };
  if (minutes <= 15 * 60 + 30) return { label: 'Closing Window', note: 'Indicative weekday schedule' };
  return { label: 'Post-Market', note: 'Indicative weekday schedule' };
}

function formatPrice(value: number, currency = 'INR'): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
}
function formatIndexPrice(value: number): string {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value);
}
function formatCompact(value: number): string {
  return new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}
function formatTime(value?: string | null): string {
  if (!value) return 'Timestamp unavailable';
  return new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: { value?: unknown }[]; label?: string }) {
  if (!active || !payload?.length || typeof payload[0]?.value !== 'number') return null;
  return (
    <div className="rounded-lg border border-sd-border bg-[#101821] px-3 py-2.5 shadow-2xl shadow-black/30">
      <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-sd-muted">{label}</p>
      <p className="mt-1 font-mono text-sm font-semibold text-sd-text">{formatIndexPrice(payload[0].value)}</p>
      <p className="mt-0.5 text-[10px] text-sd-muted">Index points · INR market index</p>
    </div>
  );
}

export default function MarketPulseStrip({ selectedTicker }: { selectedTicker: string }) {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [lastRefresh, setLastRefresh] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState<IndexKey>('NIFTY50');
  const [activeRange, setActiveRange] = useState<RangeKey>('1m');
  const [series, setSeries] = useState<SeriesPayload | null>(null);
  const [seriesLoading, setSeriesLoading] = useState(false);
  const [seriesError, setSeriesError] = useState<string | null>(null);
  const [seriesRefresh, setSeriesRefresh] = useState(0);

  const session = useMemo(() => now ? getIndicativeSession(now) : { label: 'Session Check', note: 'Indicative NSE/BSE IST schedule' }, [now]);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const symbols = ['NIFTY50', 'BANKNIFTY', 'SENSEX', selectedTicker].filter((value, index, all) => all.indexOf(value) === index);
      const response = await fetch(`/api/market/live?symbols=${encodeURIComponent(symbols.join(','))}`, { cache: 'no-store', signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Market snapshot failed (${response.status}).`);
      setPayload(data as Payload);
      setLastRefresh(new Date().toISOString());
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Market snapshot unavailable.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [selectedTicker]);

  const refreshSeries = useCallback(async (signal?: AbortSignal) => {
    setSeriesLoading(true);
    setSeriesError(null);
    try {
      const response = await fetch(`/api/market/series?symbol=${activeIndex}&range=${activeRange}&refresh=${seriesRefresh > 0 ? 1 : 0}`, { cache: 'no-store', signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Index history failed (${response.status}).`);
      setSeries(data as SeriesPayload);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setSeries(null);
      setSeriesError(err instanceof Error ? err.message : 'Index chart unavailable.');
    } finally {
      if (!signal?.aborted) setSeriesLoading(false);
    }
  }, [activeIndex, activeRange, seriesRefresh]);

  useEffect(() => {
    const controller = new AbortController();
    const initial = window.setTimeout(() => { setNow(new Date()); void refresh(controller.signal); }, 0);
    const interval = window.setInterval(() => { void refresh(); }, 60_000);
    const clock = window.setInterval(() => setNow(new Date()), 30_000);
    return () => { window.clearTimeout(initial); controller.abort(); window.clearInterval(interval); window.clearInterval(clock); };
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void refreshSeries(controller.signal), 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [refreshSeries]);

  const currentIndex = INDEXES.find((index) => index.key === activeIndex) ?? INDEXES[0];
  const positive = (series?.change_pct ?? 0) >= 0;
  const chartStroke = positive ? '#35D39A' : '#FF6B78';
  const chartFill = positive ? 'url(#indexPositiveFill)' : 'url(#indexNegativeFill)';

  return (
    <section aria-label="Indian market overview" className="space-y-4 border-b border-sd-border pb-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-sd-muted">
          <span className="inline-flex items-center gap-1.5 font-semibold tracking-wide text-sd-text"><Activity className="h-3.5 w-3.5 text-sd-info" aria-hidden="true" />INDIAN MARKETS</span>
          <span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" aria-hidden="true" />{session.label}</span>
          <span className="inline-flex items-center gap-1">{payload ? <Wifi className="h-3.5 w-3.5 text-sd-pos" aria-hidden="true" /> : <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />}{payload ? 'Polled snapshots' : 'Awaiting provider'}</span>
          <span className="hidden sm:inline font-mono text-[10px]">{lastRefresh ? `IST ${new Date(lastRefresh).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}` : session.note}</span>
        </div>
        <button type="button" onClick={() => { void refresh(); setSeriesRefresh((value) => value + 1); }} disabled={loading || seriesLoading} className="inline-flex items-center gap-1.5 rounded-md border border-sd-border bg-sd-surface px-2.5 py-1.5 text-xs text-sd-muted transition hover:border-sd-info/50 hover:text-sd-text disabled:opacity-50" aria-label="Refresh market data">
          <RefreshCw className={`h-3.5 w-3.5 ${loading || seriesLoading ? 'animate-spin' : ''}`} aria-hidden="true" />Refresh
        </button>
      </div>

      {error && <p role="status" className="text-xs text-sd-warn">Snapshot: {error}</p>}
      <div className="grid grid-cols-2 divide-x divide-y divide-sd-border-subtle overflow-hidden rounded-xl border border-sd-border bg-gradient-to-br from-sd-surface to-[#111821] xl:grid-cols-4 xl:divide-y-0">
        {(payload?.results ?? []).map((item) => (
          <div key={item.symbol} className="min-w-0 px-3.5 py-3 sm:px-4" aria-label={`${item.label} market snapshot`}>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[11px] font-medium tracking-wide text-sd-muted">{item.label}</span>
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${'unavailable' in item ? 'bg-sd-muted' : item.status === 'recent_vendor_snapshot' ? 'bg-sd-pos shadow-[0_0_8px_rgba(53,211,154,0.5)]' : item.status === 'cached_fallback' ? 'bg-sd-warn' : 'bg-sd-muted'}`} title={'unavailable' in item ? 'unavailable' : item.status} />
            </div>
            {item.unavailable ? <p className="mt-2 text-sm text-sd-warn">Unavailable</p> : (
              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-mono text-[15px] font-semibold tracking-tight tabular-nums text-sd-text">{formatPrice(item.price, item.currency)}</span>
                <span className={`font-mono text-[11px] font-semibold tabular-nums ${item.change_pct === null ? 'text-sd-muted' : item.change_pct >= 0 ? 'text-sd-pos' : 'text-sd-neg'}`}>{item.change_pct === null ? 'n/a' : `${item.change_pct >= 0 ? '+' : ''}${item.change_pct.toFixed(2)}%`}</span>
              </div>
            )}
          </div>
        ))}
        {!payload && [0, 1, 2, 3].map((value) => <div key={value} className="h-[68px] px-4 py-3"><div className="h-full rounded-md bg-sd-surface-2 animate-pulse" /></div>)}
      </div>

      <div className="overflow-hidden rounded-xl border border-sd-border bg-[#111821] shadow-[0_16px_55px_rgba(0,0,0,0.16)]">
        <div className="flex flex-col gap-3 border-b border-sd-border px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-sd-info" /><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-sd-muted">Index performance</p></div>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="font-display text-lg font-semibold tracking-tight text-sd-text">{currentIndex.label}</h2>
                {series && <span className="font-mono text-lg font-semibold tabular-nums text-sd-text">{formatIndexPrice(series.latest)}</span>}
                {series && series.change_pct !== null && <span className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${positive ? 'bg-sd-pos/10 text-sd-pos' : 'bg-sd-neg/10 text-sd-neg'}`}>{positive ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{positive ? '+' : ''}{series.change_pct.toFixed(2)}%</span>}
              </div>
              <p className="mt-1 text-[10px] text-sd-muted">{series ? `${series.range.toUpperCase()} return · ${series.points.length} observations · ${series.interval} interval` : 'Historical index levels'}</p>
            </div>
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-sd-border bg-[#0C1219] p-1" role="group" aria-label="Select market index">
              {INDEXES.map((index) => <button key={index.key} type="button" onClick={() => setActiveIndex(index.key)} aria-pressed={activeIndex === index.key} className={`rounded-md px-2.5 py-1.5 text-[10px] font-semibold transition ${activeIndex === index.key ? 'bg-sd-surface-2 text-sd-text shadow-sm ring-1 ring-sd-border' : 'text-sd-muted hover:text-sd-text'}`}>{index.short}</button>)}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-[#0C1219] p-1" role="group" aria-label="Select chart time range">
              {RANGES.map((range) => <button key={range.key} type="button" onClick={() => setActiveRange(range.key)} aria-pressed={activeRange === range.key} className={`min-w-9 rounded-md px-2 py-1 text-[10px] font-semibold transition ${activeRange === range.key ? 'bg-sd-info/15 text-sd-info' : 'text-sd-muted hover:text-sd-text'}`}>{range.label}</button>)}
            </div>
            <span className="text-[10px] text-sd-muted">{series ? `High ${formatIndexPrice(series.period_high)}  ·  Low ${formatIndexPrice(series.period_low)}` : 'High / low loading'}</span>
          </div>
        </div>

        <div className="relative h-[238px] w-full px-1 pb-2 pt-3 sm:h-[270px] sm:px-3">
          {seriesLoading && <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#111821]/55 backdrop-blur-[1px]"><div className="flex items-center gap-2 rounded-lg border border-sd-border bg-sd-surface px-3 py-2 text-xs text-sd-muted"><RefreshCw className="h-3.5 w-3.5 animate-spin" />Loading index history</div></div>}
          {seriesError ? <div className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center"><p className="text-sm font-medium text-sd-warn">Chart unavailable</p><p className="max-w-sm text-xs text-sd-muted">{seriesError}</p><button type="button" onClick={() => setSeriesRefresh((value) => value + 1)} className="mt-2 rounded-md border border-sd-border px-3 py-1.5 text-xs text-sd-text hover:bg-sd-surface">Retry</button></div> : series && series.points.length > 1 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series.points} margin={{ top: 8, right: 16, left: 2, bottom: 0 }}>
                <defs>
                  <linearGradient id="indexPositiveFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#35D39A" stopOpacity={0.28} /><stop offset="92%" stopColor="#35D39A" stopOpacity={0.015} /></linearGradient>
                  <linearGradient id="indexNegativeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#FF6B78" stopOpacity={0.25} /><stop offset="92%" stopColor="#FF6B78" stopOpacity={0.012} /></linearGradient>
                </defs>
                <CartesianGrid stroke="#263342" strokeDasharray="3 6" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#8292A5', fontSize: 10 }} axisLine={{ stroke: '#263342' }} tickLine={false} minTickGap={32} dy={9} />
                <YAxis orientation="right" domain={['auto', 'auto']} tick={{ fill: '#8292A5', fontSize: 10 }} axisLine={false} tickLine={false} tickFormatter={(value: number) => formatCompact(value)} width={52} dx={5} />
                <Tooltip content={<ChartTooltip />} cursor={{ stroke: '#8292A5', strokeDasharray: '3 4', strokeOpacity: 0.55 }} />
                <Area type="monotone" dataKey="price" stroke={chartStroke} strokeWidth={2.35} fill={chartFill} activeDot={{ r: 4, strokeWidth: 2, stroke: '#111821', fill: chartStroke }} dot={false} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          ) : <div className="flex h-full items-center justify-center text-xs text-sd-muted">Waiting for index history…</div>}
        </div>

        <div className="grid grid-cols-2 divide-x divide-sd-border border-t border-sd-border bg-[#0D141C] sm:grid-cols-4">
          <div className="px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-sd-muted">Period start</p><p className="mt-1 font-mono text-xs font-semibold tabular-nums text-sd-text">{series ? formatIndexPrice(series.first) : '—'}</p></div>
          <div className="px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-sd-muted">Period high</p><p className="mt-1 font-mono text-xs font-semibold tabular-nums text-sd-text">{series ? formatIndexPrice(series.period_high) : '—'}</p></div>
          <div className="border-t border-sd-border px-4 py-3 sm:border-t-0"><p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-sd-muted">Period low</p><p className="mt-1 font-mono text-xs font-semibold tabular-nums text-sd-text">{series ? formatIndexPrice(series.period_low) : '—'}</p></div>
          <div className="border-t border-sd-border px-4 py-3 sm:border-t-0"><p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-sd-muted">Last observation</p><p className="mt-1 font-mono text-[10px] font-semibold tabular-nums text-sd-text">{series ? formatTime(series.points[series.points.length - 1]?.time) : '—'}</p></div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sd-border px-4 py-2.5 sm:px-5">
          <p className="text-[9px] leading-relaxed text-sd-muted">Source: {series?.provider ?? 'Yahoo Finance chart API'} · {series?.status === 'cached_historical_fallback' ? 'Packaged history fallback' : 'Vendor history'} · Not tick-level streaming data.</p>
          <p className="text-[9px] text-sd-muted">Retrieved {series ? formatTime(series.retrieval_timestamp) : '—'}</p>
        </div>
      </div>
    </section>
  );
}
