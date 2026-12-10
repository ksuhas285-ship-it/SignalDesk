'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Clock3, RefreshCw, Wifi, WifiOff } from 'lucide-react';

type Snapshot = {
  symbol: string;
  label: string;
  price: number;
  currency: string;
  change_pct: number | null;
  change_basis: 'first_intraday_bar_open' | 'previous_daily_close' | 'unavailable';
  market_timestamp: string | null;
  retrieval_timestamp: string;
  provider: string;
  interval: string;
  status: 'recent_vendor_snapshot' | 'delayed_or_stale_vendor_snapshot' | 'cached_fallback';
  is_tick_stream: false;
  fallback_reason?: string | null;
  unavailable?: false;
};
type UnavailableSnapshot = {
  symbol: string;
  label: string;
  unavailable: true;
  error: string;
  retrieval_timestamp: string;
};
type MarketItem = Snapshot | UnavailableSnapshot;

type Payload = { results: MarketItem[]; requested_at: string; data_semantics: string };

function getIndicativeSession(now: Date): { label: string; note: string } {
  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const weekday = get('weekday');
  const minutes = Number(get('hour')) * 60 + Number(get('minute'));
  if (weekday === 'Sat' || weekday === 'Sun') return { label: 'WEEKEND / CLOSED', note: 'Indicative; holiday calendar not connected' };
  if (minutes < 9 * 60 + 15) return { label: 'PRE-OPEN', note: 'Indicative weekday schedule' };
  if (minutes < 9 * 60 + 30) return { label: 'OPENING', note: 'Indicative weekday schedule' };
  if (minutes <= 15 * 60 + 15) return { label: 'REGULAR SESSION', note: 'Indicative; holiday calendar not connected' };
  if (minutes <= 15 * 60 + 30) return { label: 'CLOSING WINDOW', note: 'Indicative weekday schedule' };
  return { label: 'POST-MARKET', note: 'Indicative weekday schedule' };
}

function formatPrice(value: number, currency: string): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: currency || 'INR', maximumFractionDigits: 2,
  }).format(value);
}

export default function MarketPulseStrip({ selectedTicker }: { selectedTicker: string }) {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [lastRefresh, setLastRefresh] = useState<string | null>(null);
  const session = useMemo(
    () => (now ? getIndicativeSession(now) : { label: 'SESSION CHECK', note: 'Indicative NSE/BSE IST schedule' }),
    [now]
  );

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const symbols = ['NIFTY50', 'BANKNIFTY', 'SENSEX', selectedTicker].filter((value, index, all) => all.indexOf(value) === index);
      const response = await fetch(`/api/market/live?symbols=${encodeURIComponent(symbols.join(','))}`, {
        cache: 'no-store', signal,
      });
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

  useEffect(() => {
    const controller = new AbortController();
    const initial = window.setTimeout(() => { setNow(new Date()); void refresh(controller.signal); }, 0);
    const interval = window.setInterval(() => { void refresh(); }, 60_000);
    const clock = window.setInterval(() => setNow(new Date()), 30_000);
    return () => { window.clearTimeout(initial); controller.abort(); window.clearInterval(interval); window.clearInterval(clock); };
  }, [refresh]);

  return (
    <section aria-label="Indian market pulse" className="rounded-xl border border-[#1E293B] bg-[#0F1623] p-3 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-mono text-[#E8EDF3]">
          <Activity className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
          <span className="font-semibold tracking-wide">INDIAN MARKET PULSE</span>
          <span className="rounded border border-[#334155] px-2 py-0.5 text-[10px] text-[#A8B3C2]">POLLED SNAPSHOTS · NOT TICK STREAM</span>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading}
          className="inline-flex min-h-8 items-center gap-1.5 rounded border border-[#334155] px-2.5 text-[11px] text-[#CBD5E1] hover:border-[#10B981] hover:text-white disabled:opacity-50"
          aria-label="Refresh market snapshots">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-2 text-[10px] font-mono">
        <span className="inline-flex items-center gap-1 rounded bg-[#162033] px-2 py-1 text-[#CBD5E1]"><Clock3 className="h-3 w-3" aria-hidden="true" /> {session.label}</span>
        <span className="rounded bg-[#162033] px-2 py-1 text-[#94A3B8]">Asia/Kolkata · {session.note}</span>
        <span className="inline-flex items-center gap-1 rounded bg-[#162033] px-2 py-1 text-[#94A3B8]">{payload ? <Wifi className="h-3 w-3" aria-hidden="true" /> : <WifiOff className="h-3 w-3" aria-hidden="true" />} {payload ? 'Provider response received' : 'Awaiting provider'}</span>
      </div>

      {error && <p role="status" className="text-xs text-[#F59E0B]">{error}</p>}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2">
        {(payload?.results ?? []).map((item) => (
          <article key={item.symbol} className="min-w-0 rounded-lg border border-[#263449] bg-[#162033] p-3" aria-label={`${item.label} market snapshot`}>
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-[10px] font-mono tracking-wide text-[#94A3B8]">{item.label}</span>
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${'unavailable' in item ? 'bg-[#64748B]' : item.status === 'recent_vendor_snapshot' ? 'bg-[#10B981]' : item.status === 'cached_fallback' ? 'bg-[#F59E0B]' : 'bg-[#64748B]'}`} title={'unavailable' in item ? 'unavailable' : item.status} />
            </div>
            {item.unavailable ? <p className="mt-2 text-xs text-[#F59E0B]">Unavailable</p> : <>
              <p className="mt-2 truncate font-mono text-lg font-semibold tabular-nums text-white">{formatPrice(item.price, item.currency)}</p>
              <p className={`mt-1 text-xs font-mono tabular-nums ${item.change_pct === null ? 'text-[#94A3B8]' : item.change_pct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}`}>
                {item.change_pct === null ? 'Change unavailable' : `${item.change_pct >= 0 ? '+' : ''}${item.change_pct.toFixed(2)}%`}
              {item.change_pct !== null && <span className="ml-1 text-[9px] text-[#64748B]">{item.change_basis === 'first_intraday_bar_open' ? 'vs. first bar open' : 'vs. prior close'}</span>}
              </p>
              <p className="mt-2 text-[9px] text-[#64748B]">{item.status === 'cached_fallback' ? 'CACHED DAILY FALLBACK' : item.status === 'recent_vendor_snapshot' ? 'RECENT VENDOR SNAPSHOT' : 'DELAYED / STALE SNAPSHOT'}</p>
            </>}
          </article>
        ))}
        {!payload && [0, 1, 2, 3].map((value) => <div key={value} className="h-24 animate-pulse rounded-lg border border-[#263449] bg-[#162033]" />)}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#64748B]">
        <span>Source: {payload?.results.find((item): item is Snapshot => !('unavailable' in item))?.provider ?? 'Yahoo Finance chart API (unofficial); cached dataset fallback'}</span>
        <span>Retrieved: {lastRefresh ? new Date(lastRefresh).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</span>
      </div>
      <p className="text-[10px] leading-relaxed text-[#64748B]">Market snapshots may be delayed, unavailable or served from the packaged historical dataset. They are not guaranteed real-time exchange quotes and are not tick-level streaming data. Indicative session status does not account for exchange holidays.</p>
    </section>
  );
}
