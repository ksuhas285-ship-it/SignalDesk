'use client';

import { useMemo, useState } from 'react';
import type { BacktestPoint } from '@/lib/portfolio';

type BudgetPoint = { sector: string; weight: number };
type FoldPoint = { fold: string; period: string; accuracy: number; brier: number | null };

const fmt = (value: number, digits = 2) => Number.isFinite(value) ? value.toFixed(digits) : '—';

function linePath(values: number[], x: (index: number) => number, y: (value: number) => number) {
  return values.map((value, index) => `${index === 0 ? 'M' : 'L'} ${x(index).toFixed(2)} ${y(value).toFixed(2)}`).join(' ');
}

export function NativeEquityCurveChart({ data }: { data: BacktestPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const series = useMemo(() => data.filter((point) => Number.isFinite(point.portfolio_nav) && Number.isFinite(point.nifty_nav)), [data]);
  const allValues = series.flatMap((point) => [point.portfolio_nav, point.nifty_nav]);
  const min = Math.min(98, ...allValues);
  const max = Math.max(102, ...allValues);
  const range = Math.max(1, max - min);
  const x = (index: number) => 42 + (series.length <= 1 ? 0 : index / (series.length - 1)) * 680;
  const y = (value: number) => 212 - ((value - min) / range) * 174;
  const portfolioPath = linePath(series.map((point) => point.portfolio_nav), x, y);
  const benchmarkPath = linePath(series.map((point) => point.nifty_nav), x, y);
  const selected = active === null ? null : series[active];

  return (
    <div className="w-full" aria-label="Interactive paper portfolio and Nifty benchmark equity curve">
      <svg viewBox="0 0 750 258" role="img" aria-label="Paper portfolio net asset value and Nifty 50 benchmark, both rebased to 100. Focus a data point for details." className="h-auto max-h-72 w-full">
        {[0, 1, 2, 3].map((tick) => {
          const value = min + range * tick / 3;
          return <g key={tick}><line x1="42" x2="722" y1={y(value)} y2={y(value)} stroke="rgba(148,163,184,.14)" strokeDasharray="3 5"/><text x="35" y={y(value) + 3} textAnchor="end" fill="#93A4B8" fontSize="10">{fmt(value, 0)}</text></g>;
        })}
        <path d={portfolioPath} fill="none" stroke="#10B981" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
        <path d={benchmarkPath} fill="none" stroke="#94A3B8" strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" />
        {series.map((point, index) => <circle key={`${point.date}-${index}`} cx={x(index)} cy={y(point.portfolio_nav)} r={active === index ? 5 : 2.1} fill="#10B981" stroke="#090D16" strokeWidth="1.5" tabIndex={0} role="button" aria-label={`${point.date}: portfolio ${fmt(point.portfolio_nav)}, Nifty ${fmt(point.nifty_nav)}`} onFocus={() => setActive(index)} onBlur={() => setActive(null)} onMouseEnter={() => setActive(index)} onMouseLeave={() => setActive(null)} />)}
        {selected && <line x1={x(active ?? 0)} x2={x(active ?? 0)} y1="30" y2="212" stroke="#CBD5E1" strokeDasharray="3 3" opacity=".7"/>}
        <text x="42" y="238" fill="#93A4B8" fontSize="10">{series[0]?.date ?? '—'}</text><text x="722" y="238" textAnchor="end" fill="#93A4B8" fontSize="10">{series.at(-1)?.date ?? '—'}</text>
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-4 text-[10px] text-slate-300"><span className="inline-flex items-center gap-1.5"><i className="h-1.5 w-4 rounded bg-emerald-400"/>Risk-managed paper desk</span><span className="inline-flex items-center gap-1.5"><i className="h-1.5 w-4 border-t-2 border-dashed border-slate-400"/>NIFTY 50 benchmark</span></div>
      <p className="mt-2 min-h-5 text-xs text-slate-300" aria-live="polite">{selected ? <><strong>{selected.date}</strong> · Portfolio NAV {fmt(selected.portfolio_nav)} · NIFTY NAV {fmt(selected.nifty_nav)} · Portfolio drawdown {fmt(selected.drawdown_pct)}%</> : 'Focus or hover a green point to inspect historical values.'}</p>
    </div>
  );
}

export function NativeSectorBudgetChart({ data, cap = 35 }: { data: BudgetPoint[]; cap?: number }) {
  const [active, setActive] = useState<string | null>(null);
  const max = Math.max(cap + 5, ...data.map((row) => row.weight));
  const width = 420;
  const labelWidth = 100;
  const plotWidth = 270;
  return (
    <div className="space-y-2" role="group" aria-label="Sector risk budget horizontal bar chart">
      <svg viewBox={`0 0 ${width} ${Math.max(50, data.length * 31 + 12)}`} className="h-auto w-full" role="img" aria-label={`Sector weights compared with ${cap}% hard cap`}>
        <line x1={labelWidth + cap / max * plotWidth} x2={labelWidth + cap / max * plotWidth} y1="3" y2={data.length * 31 + 4} stroke="#EF4444" strokeDasharray="4 4" strokeWidth="1.5"/>
        {data.map((row, index) => {
          const y = index * 31 + 6;
          const barWidth = Math.max(0, Math.min(plotWidth, row.weight / max * plotWidth));
          const over = row.weight > cap;
          return <g key={row.sector} tabIndex={0} role="button" aria-label={`${row.sector}: ${fmt(row.weight)} percent of portfolio`} onFocus={() => setActive(row.sector)} onBlur={() => setActive(null)} onMouseEnter={() => setActive(row.sector)} onMouseLeave={() => setActive(null)}>
            <text x="0" y={y + 12} fill="#CBD5E1" fontSize="10">{row.sector}</text><rect x={labelWidth} y={y} width={plotWidth} height="15" rx="4" fill="rgba(148,163,184,.10)"/><rect x={labelWidth} y={y} width={barWidth} height="15" rx="4" fill={over ? '#EF4444' : '#10B981'} opacity={active === row.sector ? 1 : .76}/><text x={Math.min(width - 5, labelWidth + barWidth + 7)} y={y + 12} fill={over ? '#FCA5A5' : '#D1FAE5'} fontSize="10">{fmt(row.weight)}%</text>
          </g>;
        })}
        <text x={labelWidth + cap / max * plotWidth + 4} y="10" fill="#FCA5A5" fontSize="8">CAP</text>
      </svg>
      <p className="min-h-4 text-[10px] text-slate-300" aria-live="polite">{active ? `${active}: ${fmt(data.find((row) => row.sector === active)?.weight ?? 0)}% allocated.` : `Dashed red marker = ${cap}% sector cap.`}</p>
    </div>
  );
}

export function NativeFoldAccuracyChart({ data }: { data: FoldPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(75, ...data.map((row) => row.accuracy));
  const min = Math.min(30, ...data.map((row) => row.accuracy));
  const range = Math.max(1, max - min);
  const plotTop = 18;
  const plotBottom = 180;
  const plotHeight = plotBottom - plotTop;
  const barStep = data.length ? 680 / data.length : 0;
  const selected = active === null ? null : data[active];
  return (
    <div className="w-full">
      <svg viewBox="0 0 740 222" className="h-auto max-h-64 w-full" role="img" aria-label="Walk-forward out-of-sample directional accuracy by fold. Amber dashed line is the 50 percent chance baseline.">
        {[30, 50, 70].map((tick) => { const y = plotBottom - ((tick - min) / range) * plotHeight; return <g key={tick}><line x1="38" x2="720" y1={y} y2={y} stroke={tick === 50 ? '#F59E0B' : 'rgba(148,163,184,.14)'} strokeDasharray={tick === 50 ? '4 4' : '3 5'}/><text x="30" y={y + 3} textAnchor="end" fill="#93A4B8" fontSize="10">{tick}%</text></g>; })}
        {data.map((row, index) => { const barHeight = Math.max(1, ((row.accuracy - min) / range) * plotHeight); const x = 45 + index * barStep + Math.max(2, barStep * .18); const w = Math.max(5, barStep * .58); return <g key={`${row.fold}-${row.period}`} tabIndex={0} role="button" aria-label={`${row.fold} ${row.period}: ${fmt(row.accuracy)} percent directional accuracy, Brier ${row.brier === null ? '—' : fmt(row.brier, 4)}`} onFocus={() => setActive(index)} onBlur={() => setActive(null)} onMouseEnter={() => setActive(index)} onMouseLeave={() => setActive(null)}><rect x={x} y={plotBottom - barHeight} width={w} height={barHeight} rx="3" fill="#38BDF8" opacity={active === index ? 1 : .68}/><text x={x + w / 2} y="199" textAnchor="middle" fill="#93A4B8" fontSize="9">{row.fold}</text></g>; })}
      </svg>
      <p className="min-h-5 text-[10px] text-slate-300" aria-live="polite">{selected ? `${selected.fold} · ${selected.period} · ${fmt(selected.accuracy)}% accuracy · Brier ${selected.brier === null ? '—' : fmt(selected.brier, 4)}` : 'Focus or hover a bar for fold-level out-of-sample metrics.'}</p>
    </div>
  );
}
