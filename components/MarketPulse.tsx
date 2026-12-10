'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  Activity, ArrowDownRight, ArrowUpRight, CalendarDays, Clock3, RefreshCw,
  Wifi, WifiOff,
} from 'lucide-react';
import { getNseMarketClock } from '@/lib/market-clock';
import type { IntradayPoint, MarketQuote, MarketSnapshot, MarketSymbol } from '@/lib/live-market';
import type { SupportedLanguage } from '@/lib/translate';
import { getUiText } from '@/lib/ui-copy';

type Props = { selectedStock: string; language?: SupportedLanguage };

const SESSION_STYLE: Record<string, { dot: string; pill: string; glow: string }> = {
  'pre-open': { dot: 'bg-sky-300', pill: 'border-sky-400/30 bg-sky-400/10 text-sky-200', glow: 'shadow-[0_0_18px_rgba(56,189,248,.15)]' },
  open: { dot: 'bg-[#10B981]', pill: 'border-[#10B981]/30 bg-[#10B981]/10 text-[#A7F3D0]', glow: 'shadow-[0_0_18px_rgba(114,214,197,.15)]' },
  'closing-soon': { dot: 'bg-amber-300', pill: 'border-amber-300/30 bg-amber-300/10 text-amber-200', glow: 'shadow-[0_0_18px_rgba(252,211,77,.12)]' },
  'closing-auction': { dot: 'bg-sky-300', pill: 'border-sky-300/30 bg-sky-300/10 text-sky-200', glow: '' },
  'post-close': { dot: 'bg-slate-400', pill: 'border-slate-400/30 bg-slate-400/10 text-slate-300', glow: '' },
  holiday: { dot: 'bg-rose-300', pill: 'border-rose-300/30 bg-rose-300/10 text-rose-200', glow: '' },
  weekend: { dot: 'bg-slate-500', pill: 'border-slate-500/30 bg-slate-500/10 text-slate-300', glow: '' },
  closed: { dot: 'bg-slate-500', pill: 'border-slate-500/30 bg-slate-500/10 text-slate-300', glow: '' },
};

const INR = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const number = (value: number | null | undefined) => value == null ? '—' : INR.format(value);
const signed = (value: number | null | undefined, suffix = '') => value == null ? '—' : `${value >= 0 ? '+' : ''}${value.toFixed(2)}${suffix}`;

function formatCountdown(targetIso: string | null, now: Date) {
  if (!targetIso) return '—';
  const seconds = Math.max(0, Math.floor((new Date(targetIso).getTime() - now.getTime()) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

function timeLabel(epoch: number) {
  return new Date(epoch).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

function QuoteCard({ quote, active, onClick }: { quote: MarketQuote; active: boolean; onClick: () => void }) {
  const up = (quote.changePct ?? 0) >= 0;
  const ToneIcon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group min-w-0 rounded-2xl border p-3.5 text-left transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#10B981] ${
        active
          ? 'border-[#10B981]/50 bg-[#10B981]/[0.07] shadow-[inset_0_0_0_1px_rgba(114,214,197,.07)]'
          : 'border-[rgba(148,163,184,.14)] bg-white/[0.025] hover:border-white/15 hover:bg-white/[0.045]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold tracking-[.14em] text-slate-400">{quote.label.split(' · ')[0]}</div>
          <div className="mt-1 truncate text-[10px] text-slate-500">{quote.exchange} · {quote.mode === 'upstox-exchange-snapshot' ? 'EXCHANGE' : 'INTRADAY'}</div>
        </div>
        <span className={`rounded-lg p-1.5 ${up ? 'bg-emerald-400/10 text-emerald-300' : 'bg-rose-400/10 text-rose-300'}`}>
          <ToneIcon size={15} strokeWidth={2.2}/>
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-mono text-[19px] font-semibold tracking-tight tabular-nums text-slate-100">{quote.price == null ? '—' : number(quote.price)}</span>
        <span className={`font-mono text-[11px] tabular-nums ${up ? 'text-emerald-300' : 'text-rose-300'}`}>{signed(quote.changePct, '%')}</span>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[0.06]">
        <div className={`h-full rounded-full transition-all ${up ? 'bg-emerald-300/75' : 'bg-rose-300/75'}`} style={{ width: `${Math.min(100, Math.max(6, Math.abs(quote.changePct ?? 0) * 12))}%` }}/>
      </div>
    </button>
  );
}

export default function MarketPulse({ selectedStock, language = 'en' }: Props) {
  const copy = (key: Parameters<typeof getUiText>[1]) => getUiText(language, key);
  const [now, setNow] = useState(() => new Date('2026-12-09T09:15:00+05:30'));
  const [chartSymbol, setChartSymbol] = useState<MarketSymbol>('NIFTY50');
  const [marketDetailsOpen, setMarketDetailsOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>(null);
  const [upstoxSamples, setUpstoxSamples] = useState<Record<string, IntradayPoint[]>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hoveredChartIndex, setHoveredChartIndex] = useState<number | null>(null);
  const busy = useRef(false);
  const hasSnapshot = useRef(false);
  const session = useMemo(() => getNseMarketClock(now), [now]);
  const marketSessionActive = ['pre-open', 'open', 'closing-soon', 'closing-auction'].includes(session.phase);
  const selectedChart = snapshot?.chart;
  const statusStyle = SESSION_STYLE[session.phase] ?? SESSION_STYLE.closed;
  const sessionHeadlineKey = session.phase === 'pre-open' ? 'preOpen' :
    session.phase === 'open' || session.phase === 'closing-soon' ? 'continuousTrading' :
    session.phase === 'closing-auction' ? 'closingSession' : null;
  const sessionHeadline = sessionHeadlineKey ? copy(sessionHeadlineKey) : session.label;

  useEffect(() => {
    setNow(new Date()); const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (chartSymbol.startsWith('STOCK:') && chartSymbol !== `STOCK:${selectedStock}`) {
      setChartSymbol(`STOCK:${selectedStock}` as MarketSymbol);
    }
  }, [chartSymbol, selectedStock]);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (busy.current) return;
    busy.current = true;
    if (hasSnapshot.current) setRefreshing(true);
    else setLoading(true);
    try {
      const params = new URLSearchParams({ chart: chartSymbol, stock: selectedStock });
      const response = await fetch(`/api/market/live?${params.toString()}`, { cache: 'no-store', signal });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || `Market feed returned ${response.status}`);
      const nextSnapshot = payload as MarketSnapshot;
      setSnapshot(nextSnapshot);
      if (nextSnapshot.chart.mode === 'upstox-exchange-snapshot' && nextSnapshot.chart.price != null) {
        const sample: IntradayPoint = { time: Date.now(), price: nextSnapshot.chart.price, volume: nextSnapshot.chart.volume ?? 0 };
        setUpstoxSamples((previous) => {
          const current = previous[nextSnapshot.chart.symbol] ?? [];
          const last = current.at(-1);
          if (last && sample.time - last.time < 1500 && last.price === sample.price) return previous;
          return { ...previous, [nextSnapshot.chart.symbol]: [...current, sample].slice(-5200) };
        });
      }
      hasSnapshot.current = true;
      setError(null);
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setError(cause instanceof Error ? cause.message : 'Market feed unavailable');
    } finally {
      busy.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, [chartSymbol, selectedStock]);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const delay = marketSessionActive ? (snapshot?.pollingMs ?? 15000) : 60000;
    const interval = window.setInterval(() => void refresh(), delay);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [refresh, marketSessionActive, snapshot?.feedMode]);

  const chartPoints = useMemo(() => {
    const history = selectedChart?.points ?? [];
    const liveSamples = selectedChart?.mode === 'upstox-exchange-snapshot'
      ? (upstoxSamples[selectedChart.symbol] ?? [])
      : [];
    const byTime = new Map<number, IntradayPoint>();
    for (const point of [...history, ...liveSamples]) byTime.set(point.time, point);
    return [...byTime.values()].sort((a, b) => a.time - b.time).slice(-5200);
  }, [selectedChart, upstoxSamples]);
  const rising = (selectedChart?.changePct ?? 0) >= 0;
  const chartColor = rising ? '#10B981' : '#EF4444';
  const marketAge = selectedChart?.marketTime ? Math.max(0, Math.floor((now.getTime() - new Date(selectedChart.marketTime).getTime()) / 1000)) : null;
  const ageLabel = marketAge == null ? 'Timestamp unavailable' : marketAge < 60 ? `${marketAge}s ago` : `${Math.floor(marketAge / 60)}m ago`;
  const quotes = snapshot?.quotes ?? [];
  const nextTime = formatCountdown(session.countdownTargetIso, now);
  const chartButtons: Array<{ symbol: MarketSymbol; label: string }> = [
    { symbol: 'NIFTY50', label: 'NIFTY 50' },
    { symbol: 'NIFTYBANK', label: 'BANK NIFTY' },
    { symbol: 'SENSEX', label: 'SENSEX' },
    { symbol: `STOCK:${selectedStock}` as MarketSymbol, label: selectedStock },
  ];
  const mainLabel = selectedChart?.label ?? 'NIFTY 50';
  const providerIsLive = selectedChart?.mode === 'upstox-exchange-snapshot';
  const isIndexChart = chartSymbol === 'NIFTY50' || chartSymbol === 'NIFTYBANK' || chartSymbol === 'SENSEX';
  const chartCurrency = isIndexChart ? '' : '₹';
  const chartFeedLabel = selectedChart?.mode === 'upstox-exchange-snapshot'
    ? 'EXCHANGE SNAPSHOT'
    : selectedChart?.mode === 'yahoo-intraday-delayed'
      ? 'MAY BE DELAYED'
      : 'NO LIVE QUOTE';
  const chartMin = chartPoints.length ? Math.min(...chartPoints.map((point) => point.price)) : 0;
  const chartMax = chartPoints.length ? Math.max(...chartPoints.map((point) => point.price)) : 1;
  const chartPad = Math.max((chartMax - chartMin) * 0.12, Math.abs(chartMax) * 0.0005, 0.01);
  const chartLow = chartMin - chartPad;
  const chartHigh = chartMax + chartPad;
  const chartX = (index: number) => 54 + (index / Math.max(1, chartPoints.length - 1)) * 700;
  const chartY = (price: number) => 24 + ((chartHigh - price) / Math.max(0.00001, chartHigh - chartLow)) * 164;
  const chartPolyline = chartPoints.map((point, index) => `${chartX(index).toFixed(2)},${chartY(point.price).toFixed(2)}`).join(' ');
  const chartAreaPath = chartPoints.length > 1
    ? `M ${chartX(0)} ${chartY(chartPoints[0].price)} L ${chartPoints.map((point, index) => `${chartX(index)} ${chartY(point.price)}`).join(' L ')} L ${chartX(chartPoints.length - 1)} 190 L ${chartX(0)} 190 Z`
    : '';
  const activePoint = hoveredChartIndex == null ? null : chartPoints[hoveredChartIndex] ?? null;
  function moveChartPointer(event: ReactPointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || chartPoints.length < 2) return;
    const viewX = ((event.clientX - rect.left) / rect.width) * 800;
    const index = Math.round(((viewX - 54) / 700) * (chartPoints.length - 1));
    setHoveredChartIndex(Math.max(0, Math.min(chartPoints.length - 1, index)));
  }

  return (
    <section aria-label="Live Indian market monitor" className="sd-market-shell space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-semibold tracking-[.22em] text-[#10B981]/90">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] shadow-[0_0_9px_#10B981]"/>
            {copy('marketLabel')}
          </div>
          <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-white sm:text-[25px]">{copy('marketTitle')}</h2>
          <p className="mt-1 text-xs text-slate-400">Live session clock · intraday price action · source-aware updates</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-[11px] font-semibold ${statusStyle.pill} ${statusStyle.glow}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dot} ${session.isTradingSession ? 'animate-pulse' : ''}`}/>
            {sessionHeadline}
          </div>
          <div className="rounded-full border border-white/[0.08] bg-white/[0.025] px-3 py-2 font-mono text-[11px] tabular-nums text-slate-300">
            <Clock3 className="mr-1.5 inline h-3.5 w-3.5 text-slate-500"/>{session.time} IST
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {quotes.map((quote) => (
          <QuoteCard
            key={quote.symbol}
            quote={quote}
            active={chartSymbol === quote.symbol}
            onClick={() => setChartSymbol(quote.symbol)}
          />
        ))}
        {!quotes.length && !loading && (
          <div className="col-span-full rounded-2xl border border-rose-400/20 bg-rose-400/[0.04] p-4 text-sm text-rose-200">
            No market quotes are available. {error ?? 'Check provider connectivity and retry.'}
          </div>
        )}
        {loading && !quotes.length && [0, 1, 2, 3].map((i) => <div key={i} className="h-[112px] animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.025]"/>)}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          aria-expanded={marketDetailsOpen}
          aria-controls="market-details"
          onClick={() => setMarketDetailsOpen((open) => !open)}
          className="rounded-lg border border-white/[0.09] bg-white/[0.025] px-3 py-1.5 text-[10px] font-semibold tracking-wide text-slate-300 transition hover:border-[#10B981]/40 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#10B981]"
        >
          {marketDetailsOpen ? 'Hide chart & session details −' : 'View chart & session details +'}
        </button>
      </div>

      {marketDetailsOpen && (
      <div id="market-details" className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.65fr)_minmax(270px,.75fr)]">
        <div className="sd-market-panel min-w-0 overflow-hidden rounded-[22px] border border-[rgba(148,163,184,.14)] bg-[#0F1623]">
          <div className="flex flex-col gap-3 border-b border-[rgba(148,163,184,.14)] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-semibold tracking-[.19em] text-slate-500">{copy('intradayChart')}</span>
                <span className={`rounded-md border px-2 py-1 text-[9px] font-bold tracking-wider ${providerIsLive ? 'border-emerald-300/25 bg-emerald-300/10 text-emerald-200' : selectedChart?.mode === 'yahoo-intraday-delayed' ? 'border-amber-300/25 bg-amber-300/10 text-amber-200' : 'border-rose-300/25 bg-rose-300/10 text-rose-200'}`}>
                  {chartFeedLabel}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 className="text-lg font-semibold tracking-tight text-white">{mainLabel}</h3>
                <span className="font-mono text-[25px] font-semibold tracking-tight tabular-nums text-white sm:text-[29px]">{chartCurrency}{number(selectedChart?.price)}</span>
                <span className={`font-mono text-xs font-semibold tabular-nums ${rising ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {rising ? '+' : ''}{signed(selectedChart?.change)} ({signed(selectedChart?.changePct, '%')})
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-500">
                <span>vs previous close · last market timestamp {ageLabel}</span>
                {selectedChart?.sourceUrl && <a href={selectedChart.sourceUrl} target="_blank" rel="noreferrer" className="text-slate-400 underline decoration-slate-700 underline-offset-2 hover:text-[#6EE7B7]">Source: {selectedChart.source}</a>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {chartButtons.map((item) => (
                <button
                  type="button"
                  key={item.symbol}
                  onClick={() => setChartSymbol(item.symbol)}
                  className={`rounded-lg px-2.5 py-1.5 text-[10px] font-semibold tracking-wide transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#10B981] ${chartSymbol === item.symbol ? 'bg-[#10B981] text-[#0F1623]' : 'border border-[rgba(148,163,184,.14)] bg-white/[0.025] text-slate-400 hover:bg-white/[0.07] hover:text-white'}`}
                >{item.label}</button>
              ))}
            </div>
          </div>

          <div className="relative px-2 pb-3 pt-4 sm:px-4">
            {chartPoints.length > 1 ? (
              <div className="h-[230px] w-full sm:h-[270px]" aria-label={`${mainLabel} one-minute intraday price chart`}>
                <svg
                  viewBox="0 0 800 226"
                  preserveAspectRatio="none"
                  role="img"
                  tabIndex={0}
                  aria-label={`${mainLabel} intraday price chart. Use the left and right arrow keys to inspect data points.`}
                  aria-describedby="market-chart-help"
                  onPointerMove={moveChartPointer}
                  onPointerLeave={() => setHoveredChartIndex(null)}
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                    event.preventDefault();
                    setHoveredChartIndex((current) => {
                      const startIndex = current ?? chartPoints.length - 1;
                      return Math.max(0, Math.min(chartPoints.length - 1, startIndex + (event.key === 'ArrowRight' ? 1 : -1)));
                    });
                  }}
                  className="h-full w-full overflow-visible focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#10B981]"
                >
                  <defs>
                    <linearGradient id="sd-market-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={chartColor} stopOpacity=".25" />
                      <stop offset="100%" stopColor={chartColor} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {[0, 1, 2, 3].map((tick) => {
                    const y = 24 + tick * (164 / 3);
                    const value = chartHigh - tick * ((chartHigh - chartLow) / 3);
                    return <g key={tick} aria-hidden="true"><line x1="54" x2="754" y1={y} y2={y} stroke="rgba(148,163,184,.13)" strokeDasharray="3 5"/><text x="48" y={y + 3} textAnchor="end" fill="#64748B" fontSize="10">{value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</text></g>;
                  })}
                  {chartAreaPath && <path d={chartAreaPath} fill="url(#sd-market-fill)" />}
                  {chartPolyline && <polyline points={chartPolyline} fill="none" stroke={chartColor} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
                  {activePoint && hoveredChartIndex != null && <g aria-hidden="true"><line x1={chartX(hoveredChartIndex)} x2={chartX(hoveredChartIndex)} y1="15" y2="190" stroke="#CBD5E1" strokeDasharray="4 4" opacity=".75"/><line x1="54" x2="754" y1={chartY(activePoint.price)} y2={chartY(activePoint.price)} stroke="#CBD5E1" strokeDasharray="3 5" opacity=".35"/><circle cx={chartX(hoveredChartIndex)} cy={chartY(activePoint.price)} r="5" fill={chartColor} stroke="#0F1623" strokeWidth="2" /></g>}
                  {chartPoints.length > 0 && <g aria-hidden="true"><text x="54" y="211" fill="#64748B" fontSize="10">{timeLabel(chartPoints[0].time)}</text><text x="404" y="211" textAnchor="middle" fill="#64748B" fontSize="10">{timeLabel(chartPoints[Math.floor((chartPoints.length - 1) / 2)].time)}</text><text x="754" y="211" textAnchor="end" fill="#64748B" fontSize="10">{timeLabel(chartPoints[chartPoints.length - 1].time)}</text></g>}
                </svg>
                <div className="mt-1 flex min-h-7 items-center justify-between gap-3 px-2 text-[10px]" aria-live="polite">
                  <span id="market-chart-help" className="text-slate-500">Hover, tap, or focus the chart and use arrow keys to inspect a point.</span>
                  {activePoint && <span className="shrink-0 font-mono tabular-nums text-slate-200">{timeLabel(activePoint.time)} IST · {chartCurrency}{number(activePoint.price)}</span>}
                </div>
              </div>
            ) : (
              <div className="flex h-[230px] flex-col items-center justify-center gap-3 text-center sm:h-[270px]">
                <Activity className="h-7 w-7 text-slate-600"/>
                <div className="text-sm font-medium text-slate-300">Intraday chart unavailable</div>
                <div className="max-w-sm text-xs leading-5 text-slate-500">The provider has not returned usable 1-minute candles. No synthetic price points are displayed.</div>
                <button type="button" onClick={() => void refresh()} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-200 hover:bg-white/5">Retry feed</button>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-px border-t border-[rgba(148,163,184,.14)] bg-white/[0.06] sm:grid-cols-4">
            {[
              [copy('open'), selectedChart?.open], [copy('dayHigh'), selectedChart?.high], [copy('dayLow'), selectedChart?.low], [copy('volume'), selectedChart?.volume],
            ].map(([label, value]) => (
              <div key={String(label)} className="bg-[#0F1623] px-4 py-3">
                <div className="text-[9px] font-semibold tracking-[.17em] text-slate-500">{label}</div>
                <div className="mt-1 font-mono text-[13px] font-medium tabular-nums text-slate-200">{label === 'VOLUME' ? (typeof value === 'number' ? value.toLocaleString('en-IN', { notation: 'compact', maximumFractionDigits: 1 }) : '—') : `${chartCurrency}${number(typeof value === 'number' ? value : null)}`}</div>
              </div>
            ))}
          </div>
        </div>

        <aside className="sd-market-panel flex min-w-0 flex-col rounded-[22px] border border-[rgba(148,163,184,.14)] bg-[#0F1623] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] font-semibold tracking-[.19em] text-slate-500">{copy('sessionClock')}</div>
            <CalendarDays className="h-4 w-4 text-slate-500"/>
          </div>
          <div className="mt-5 flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${statusStyle.dot} ${session.isTradingSession ? 'animate-pulse' : ''}`}/>
            <span className="text-sm font-semibold text-slate-100">{session.label}</span>
          </div>
          <p className="mt-2 min-h-[42px] text-xs leading-5 text-slate-400">{session.detail}</p>
          <div className="mt-5 rounded-2xl border border-[rgba(148,163,184,.14)] bg-black/20 p-4">
            <div className="text-[9px] font-semibold tracking-[.18em] text-slate-500">{session.countdownLabel.toUpperCase()}</div>
            <div className="mt-2 font-mono text-[30px] font-semibold tracking-[.06em] tabular-nums text-white">{nextTime}</div>
            <div className="mt-1 text-[10px] text-slate-500">{session.isTradingSession && session.phase !== 'closing-auction' ? 'Session countdown · India Standard Time' : `Next trading day · ${session.nextSessionLabel}`}</div>
          </div>
          <div className="mt-5 space-y-3">
            <div className="flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-500"><span>{copy('sessionPhases')}</span><span>IST</span></div>
            {[
              { label: copy('preOpen'), time: '09:00–09:15', active: session.phase === 'pre-open' },
              { label: copy('continuousTrading'), time: '09:15–15:30', active: session.phase === 'open' || session.phase === 'closing-soon' },
              { label: copy('closingSession'), time: '15:40–16:00', active: session.phase === 'closing-auction' },
            ].map((phase) => (
              <div key={phase.label} className={`flex items-center justify-between rounded-lg px-2.5 py-2 ${phase.active ? 'bg-white/[0.055]' : ''}`}>
                <div className="flex items-center gap-2 text-[11px] text-slate-300"><span className={`h-1.5 w-1.5 rounded-full ${phase.active ? 'bg-[#10B981]' : 'bg-slate-600'}`}/>{phase.label}</div>
                <div className={`font-mono text-[10px] tabular-nums ${phase.active ? 'text-[#6EE7B7]' : 'text-slate-500'}`}>{phase.time}</div>
              </div>
            ))}
          </div>
          <div className="mt-auto pt-5">
            <div className="flex items-center justify-between text-[10px] text-slate-500"><span>{session.progressLabel.toUpperCase()}</span><span>{Math.round(session.progressPct)}%</span></div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
              <div className="h-full rounded-full bg-gradient-to-r from-[#3E9C91] to-[#A7F3D0] transition-all duration-500" style={{ width: `${session.progressPct}%` }}/>
            </div>
          </div>
        </aside>
      </div>
      )}

      <div className="flex flex-col gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2">
          {providerIsLive ? <Wifi size={14} className="shrink-0 text-emerald-300"/> : <WifiOff size={14} className="shrink-0 text-amber-300"/>}
          <span className="truncate text-[10px] font-semibold tracking-[.12em] text-slate-300">{snapshot?.feedLabel ?? 'CONNECTING TO MARKET FEED'}</span>
          <span className="hidden text-[10px] text-slate-600 sm:inline">·</span>
          <span className="hidden truncate text-[10px] text-slate-500 sm:inline">{snapshot?.feedNote ?? 'Requesting intraday quotes…'}</span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="text-[10px] text-slate-500">Updated {snapshot ? new Date(snapshot.retrievedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'} IST</span>
          <button type="button" onClick={() => void refresh()} disabled={refreshing} className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] px-2.5 py-1.5 text-[10px] text-slate-300 transition hover:border-white/20 hover:bg-white/[0.05] disabled:opacity-50">
            <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''}/> {copy('marketRefresh')}
          </button>
        </div>
      </div>
      {error && <div role="status" className="rounded-lg border border-amber-300/20 bg-amber-300/[0.05] px-3 py-2 text-[11px] text-amber-100">Latest refresh failed: {error}. {snapshot ? 'Showing the last successful snapshot.' : 'No market values are being fabricated.'}</div>}
      <p className="px-1 text-[10px] leading-5 text-slate-600">Market schedule: NSE equity pre-open 09:00–09:15 IST; normal market 09:15–15:30; closing session 15:40–16:00. Exchange holidays and weekends are marked closed. Market-data provider timestamps may differ from the wall clock. Educational display only; not investment advice.</p>
    </section>
  );
}
