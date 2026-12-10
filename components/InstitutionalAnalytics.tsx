'use client';

import { useEffect, useMemo, useState } from 'react';
import { Activity, ShieldAlert, ShieldCheck, TrendingUp } from 'lucide-react';
import type { CalibrationData, PortfolioPlan } from '@/lib/portfolio';
import type { RuntimeMetrics } from '@/lib/metrics';
import type { RedTeamResult } from '@/lib/redteam';
import type { SupportedLanguage } from '@/lib/translate';
import { getUiText } from '@/lib/ui-copy';

type ExtendedRuntime = RuntimeMetrics & {
  latency_ms_avg: number;
  pipeline_stages?: Record<string, { avg_ms: number; last_ms: number; samples: number }>;
  claim_counts?: { extracted: number; verified: number; blocked: number };
};

type RedTeamSummary = { passed: number; total: number; pass_rate_pct: number; results: RedTeamResult[] };
type Scenario = 'rate_hike' | 'rate_hike_50' | 'oil_spike' | 'fii_outflow';
type SectorResult = { sector: string; baselinePct: number; shockedPct: number; bps: number };

const card = 'rounded-xl border border-[rgba(148,163,184,.14)] bg-[#0F1623] p-4';

function ReliabilityDiagram({ calibration, language }: { calibration: CalibrationData; language: SupportedLanguage }) {
  const copy = (key: Parameters<typeof getUiText>[1]) => getUiText(language, key);
  const [hovered, setHovered] = useState<number | null>(null);
  const bins = calibration.reliability_bins.filter((bin) => Number.isFinite(bin.predicted) && Number.isFinite(bin.observed));
  const x = (value: number) => 46 + Math.max(0, Math.min(1, value)) * 260;
  const y = (value: number) => 232 - Math.max(0, Math.min(1, value)) * 190;
  const polyline = bins.map((bin) => `${x(bin.predicted)},${y(bin.observed)}`).join(' ');
  const active = hovered === null ? null : bins[hovered];
  const total = bins.reduce((sum, bin) => sum + bin.count, 0);
  const ece = calibration.ece_10_bin ?? (total ? bins.reduce((sum, bin) => sum + Math.abs(bin.predicted - bin.observed) * bin.count, 0) / total : null);
  return (
    <section className={card} aria-labelledby="reliability-title">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div><p className="text-[10px] font-mono tabular-nums uppercase tracking-[.18em] text-emerald-300">{copy('calibrationQuality')}</p><h3 id="reliability-title" className="mt-1 text-sm font-semibold text-slate-100">{copy('calibrationCurve')}</h3></div>
        <span className="text-[10px] font-mono text-slate-500">OOS · {calibration.test_samples.toLocaleString('en-IN')} samples</span>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4"><MetricCard label="Brier" value={calibration.brier_score.toFixed(4)} note={copy('lowerIsBetter')}/><MetricCard label="ECE" value={ece === null ? '—' : `${(ece * 100).toFixed(2)}%`} note={copy('bucketWeighted')}/><MetricCard label="Log loss" value={calibration.log_loss?.toFixed(4) ?? '—'}/><MetricCard label="OOS AUC" value={calibration.roc_auc?.toFixed(3) ?? '—'} note="Discrimination · 0.50 = chance"/></div>
      <div className="relative">
        <svg viewBox="0 0 340 270" role="img" aria-label="Reliability diagram comparing predicted confidence with observed empirical accuracy. The dashed diagonal is perfect calibration." className="w-full max-h-[285px]">
          <defs><pattern id="cal-grid" width="52" height="38" patternUnits="userSpaceOnUse"><path d="M 52 0 L 0 0 0 38" fill="none" stroke="rgba(148,163,184,.12)" strokeWidth="1"/></pattern></defs>
          <rect x="46" y="42" width="260" height="190" fill="url(#cal-grid)" />
          <line x1="46" y1="232" x2="306" y2="42" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="5 5" />
          {polyline && <polyline points={polyline} fill="none" stroke="#10B981" strokeWidth="2.5" strokeLinejoin="round"/>}
          {bins.map((bin, index) => (
            <circle key={`${bin.bin}-${index}`} cx={x(bin.predicted)} cy={y(bin.observed)} r={hovered === index ? 6 : 4.5} fill="#10B981" stroke="#07111C" strokeWidth="2" tabIndex={0} role="button" aria-label={`${bin.bin}: predicted ${(bin.predicted * 100).toFixed(1)} percent, observed ${(bin.observed * 100).toFixed(1)} percent, ${bin.count} samples`} onMouseEnter={() => setHovered(index)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(index)} onBlur={() => setHovered(null)}/>
          ))}
          <text x="176" y="260" textAnchor="middle" fill="#94A3B8" fontSize="10">Predicted confidence (%)</text>
          <text x="13" y="140" textAnchor="middle" fill="#94A3B8" fontSize="10" transform="rotate(-90 13 140)">Observed accuracy (%)</text>
          <text x="44" y="245" textAnchor="middle" fill="#64748B" fontSize="9">0</text><text x="306" y="245" textAnchor="middle" fill="#64748B" fontSize="9">100</text><text x="33" y="45" textAnchor="end" fill="#64748B" fontSize="9">100</text>
        </svg>
        <div className="min-h-8 text-xs text-slate-300" aria-live="polite">
          {active ? <span><strong>{active.bin}</strong> · predicted {(active.predicted * 100).toFixed(1)}% · observed {(active.observed * 100).toFixed(1)}% · n={active.count}</span> : <span className="text-slate-500">Hover or focus a point for bucket detail. Dashed line = perfect calibration.</span>}
        </div>
      </div>
      {calibration.model_comparison && (
        <p className="mt-2 border-t border-white/[.07] pt-2 text-[10px] leading-5 text-slate-400">
          Challenger comparison: selected {String((calibration.model_comparison as { selected_model?: string }).selected_model ?? 'not specified').replaceAll('_', ' ')}.
          Random Forest is evaluated on the same purged date folds; see the methodology report for selection and temporal holdout rules.
        </p>
      )}
    </section>
  );
}

function MetricCard({ label, value, note, tone = 'neutral' }: { label: string; value: string; note?: string; tone?: 'neutral' | 'positive' | 'warning' }) {
  const toneClass = tone === 'positive' ? 'text-emerald-300' : tone === 'warning' ? 'text-amber-300' : 'text-slate-100';
  return <div className="rounded-lg border border-white/[.07] bg-[#090D16] p-3"><p className="text-[10px] uppercase tracking-wider text-slate-500">{label}</p><p className={`mt-1 font-mono text-xl font-semibold tabular-nums ${toneClass}`}>{value}</p>{note && <p className="mt-1 text-[10px] text-slate-500">{note}</p>}</div>;
}

function SectorTornado({ language }: { language: SupportedLanguage }) {
  const copy = (key: Parameters<typeof getUiText>[1]) => getUiText(language, key);
  const [scenario, setScenario] = useState<Scenario>('rate_hike');
  const [scale, setScale] = useState(1);
  const [rows, setRows] = useState<SectorResult[]>([]);
  const [disclosure, setDisclosure] = useState('Loading deterministic sector sensitivity…');
  const [error, setError] = useState<string | null>(null);
  const [activeSector, setActiveSector] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/analytics?scenario=${scenario}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? 'Sector analytics unavailable');
        setRows(payload.sensitivity as SectorResult[]);
        setDisclosure(String(payload.disclosure ?? ''));
        setError(null);
      })
      .catch((cause) => { if (!(cause instanceof DOMException && cause.name === 'AbortError')) setError(cause instanceof Error ? cause.message : 'Sector analytics unavailable'); });
    return () => controller.abort();
  }, [scenario]);
  const maximum = Math.max(0.1, ...rows.map((row) => Math.abs(row.shockedPct * scale)));
  return (
    <section className={card} aria-labelledby="sector-tornado-title">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-mono tabular-nums uppercase tracking-[.18em] text-amber-300">{copy('macroTransmission')}</p><h3 id="sector-tornado-title" className="mt-1 text-sm font-semibold text-slate-100">{copy('sectorSensitivity')}</h3></div><div className="flex flex-wrap gap-1" role="group" aria-label="Macro shock scenario">
        {[['rate_hike', copy('rbiRate25')], ['rate_hike_50', copy('rbiRate50')], ['oil_spike', copy('crude15')], ['fii_outflow', copy('fiiOutflow')]].map(([value, label]) => <button key={value} type="button" aria-pressed={scenario === value} onClick={() => setScenario(value as Scenario)} className={`rounded-md border px-2 py-1 text-[10px] ${scenario === value ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300' : 'border-white/10 text-slate-400 hover:text-white'}`}>{label}</button>)}
      </div></div>
      <div className="my-3 flex items-center gap-3"><label htmlFor="shock-sensitivity-scale" className="text-[10px] text-slate-500">{copy('sensitivityScale')}</label><input id="shock-sensitivity-scale" type="range" min="0.5" max="1.5" step="0.05" value={scale} onChange={(event) => setScale(Number(event.target.value))} className="w-36 accent-emerald-500"/><span className="font-mono text-xs tabular-nums text-slate-300">{scale.toFixed(2)}x</span></div>
      {error ? <p className="text-xs text-rose-300" role="alert">{error}</p> : <div>
        <svg viewBox={`0 0 520 ${Math.max(80, rows.length * 34 + 12)}`} className="h-auto w-full" role="img" aria-label="Interactive diverging sector sensitivity tornado. Negative impacts extend left from zero and positive impacts extend right.">
          <line x1="280" x2="280" y1="4" y2={rows.length * 34 + 4} stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />
          {rows.map((row, index) => {
            const value = row.shockedPct * scale;
            const width = Math.abs(value) / maximum * 122;
            const y = index * 34 + 7;
            return <g key={row.sector} tabIndex={0} role="button" aria-label={`${row.sector}: ${value > 0 ? 'positive' : 'negative'} ${Math.abs(value).toFixed(2)} percentage points, ${Math.round(value * 100)} basis points`} onFocus={() => setActiveSector(row.sector)} onBlur={() => setActiveSector(null)} onMouseEnter={() => setActiveSector(row.sector)} onMouseLeave={() => setActiveSector(null)}>
              <text x="4" y={y + 12} fill="#CBD5E1" fontSize="11">{row.sector}</text>
              <rect x="158" y={y} width="244" height="17" rx="4" fill="rgba(148,163,184,.08)" />
              <rect x={value < 0 ? 280 - width : 280} y={y} width={width} height="17" rx="3" fill={value < 0 ? '#EF4444' : '#10B981'} opacity={activeSector === row.sector ? 1 : .76} />
              <text x="410" y={y + 12} fill={value < 0 ? '#FCA5A5' : '#A7F3D0'} fontSize="10">{value > 0 ? '+' : ''}{value.toFixed(2)} pp</text>
              <text x="510" y={y + 12} textAnchor="end" fill="#93A4B8" fontSize="9">{Math.round(value * 100)} bps</text>
            </g>;
          })}
        </svg>
        <p className="mt-2 min-h-4 text-[10px] text-slate-300" aria-live="polite">{activeSector ? (() => { const row = rows.find((item) => item.sector === activeSector); return row ? `${activeSector}: baseline ${row.baselinePct.toFixed(2)} pp · shocked ${(row.shockedPct * scale).toFixed(2)} pp.` : 'Focus or hover a sector bar to inspect its baseline and scenario impact.'; })() : 'Focus or hover a sector bar to inspect its baseline and scenario impact.'}</p>
      </div>}
      <p className="mt-3 text-[10px] leading-relaxed text-slate-500">{disclosure} Sensitivity scaling is a what-if control, not an observation.</p>
    </section>
  );
}

function PortfolioStressAnalytics({ portfolio, language }: { portfolio: PortfolioPlan; language: SupportedLanguage }) {
  const copy = (key: Parameters<typeof getUiText>[1]) => getUiText(language, key);
  const [activeStress, setActiveStress] = useState<string | null>(null);
  const [holdingRisk, setHoldingRisk] = useState<Array<{ company: string; sample_size: number; sharpe_zero_rf: number | null; max_drawdown_pct: number | null }>>([]);
  const [holdingDisclosure, setHoldingDisclosure] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const companies = portfolio.positions.map((position) => position.company).join(',');
    fetch(`/api/analytics?view=holdings&companies=${encodeURIComponent(companies)}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? 'Holding metrics unavailable');
        setHoldingRisk(body.holdings ?? []);
        setHoldingDisclosure(body.disclosure ?? '');
      })
      .catch((error) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) setHoldingDisclosure('Historical holding statistics unavailable.');
      });
    return () => controller.abort();
  }, [portfolio.positions]);
  const maxAbs = Math.max(1, ...portfolio.stress_tests.map((scenario) => Math.abs(scenario.portfolio_pnl_pct)));
  const hasHistoricalTail = portfolio.vol_method === 'empirical-covariance';
  const sigma20dPct = portfolio.expected_annual_vol_pct * Math.sqrt(20 / 252);
  const parametric95VaR = sigma20dPct * 1.645;
  const parametric95CVaR = sigma20dPct * 2.063;
  const parametric99VaR = sigma20dPct * 2.326;
  const parametric99CVaR = sigma20dPct * 2.665;
  return (
    <section className={card} aria-labelledby="portfolio-tail-title">
      <div className="mb-3"><p className="text-[10px] font-mono uppercase tracking-[.18em] text-rose-300">{copy('portfolioRisk')}</p><h3 id="portfolio-tail-title" className="mt-1 text-sm font-semibold text-slate-100">{copy('tailRiskStress')}</h3></div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        <MetricCard label="Historical VaR · 95%" value={hasHistoricalTail ? `${portfolio.var_95_20d_pct.toFixed(2)}%` : '—'} note="20d empirical tail"/>
        <MetricCard label="Historical CVaR · 95%" value={hasHistoricalTail ? `${portfolio.cvar_95_20d_pct.toFixed(2)}%` : '—'} note="Expected shortfall"/>
        <MetricCard label="Parametric VaR · 95%" value={`${parametric95VaR.toFixed(2)}%`} note="Gaussian assumption"/>
        <MetricCard label="Parametric CVaR · 95%" value={`${parametric95CVaR.toFixed(2)}%`} note="Gaussian expected shortfall"/>
        <MetricCard label="Historical VaR · 99%" value={hasHistoricalTail ? `${portfolio.var_99_20d_pct.toFixed(2)}%` : '—'} note="20d empirical tail"/>
        <MetricCard label="Historical CVaR · 99%" value={hasHistoricalTail ? `${portfolio.cvar_99_20d_pct.toFixed(2)}%` : '—'} note="Expected shortfall"/>
        <MetricCard label="Parametric VaR · 99%" value={`${parametric99VaR.toFixed(2)}%`} note="Gaussian assumption"/>
        <MetricCard label="Parametric CVaR · 99%" value={`${parametric99CVaR.toFixed(2)}%`} note="Gaussian expected shortfall"/>
        <MetricCard label="Annualized volatility" value={`${portfolio.expected_annual_vol_pct.toFixed(2)}%`} note="Portfolio estimate"/>
      </div>
      <div className="mt-4">
        <div className="mb-2 text-[10px] uppercase tracking-wider text-slate-500">Stress scenario · estimated portfolio return</div>
        <svg viewBox={`0 0 480 ${Math.max(80, portfolio.stress_tests.length * 34 + 12)}`} className="h-auto w-full" role="img" aria-label="Portfolio stress scenario returns. Losses extend left from the zero baseline; gains extend right.">
          <line x1="300" x2="300" y1="4" y2={portfolio.stress_tests.length * 34 + 4} stroke="#94A3B8" strokeDasharray="3 3" />
          {portfolio.stress_tests.map((scenario, index) => {
            const value = scenario.portfolio_pnl_pct;
            const width = Math.abs(value) / maxAbs * 112;
            const y = index * 34 + 7;
            return <g key={scenario.id} tabIndex={0} role="button" aria-label={`${scenario.name}: ${value.toFixed(2)} percent estimated return`} onFocus={() => setActiveStress(scenario.id)} onBlur={() => setActiveStress(null)} onMouseEnter={() => setActiveStress(scenario.id)} onMouseLeave={() => setActiveStress(null)}>
              <text x="2" y={y + 12} fill="#CBD5E1" fontSize="10">{scenario.name.length > 19 ? `${scenario.name.slice(0, 18)}…` : scenario.name}</text>
              <rect x="176" y={y} width="224" height="17" rx="4" fill="rgba(148,163,184,.08)" />
              <rect x={value < 0 ? 300 - width : 300} y={y} width={width} height="17" rx="3" fill={value < 0 ? '#EF4444' : '#10B981'} opacity={activeStress === scenario.id ? 1 : .72} />
              <text x="474" y={y + 12} textAnchor="end" fill={value < 0 ? '#FCA5A5' : '#A7F3D0'} fontSize="10">{value > 0 ? '+' : ''}{value.toFixed(2)}%</text>
            </g>;
          })}
        </svg>
        <p className="mt-2 min-h-4 text-[10px] text-slate-300" aria-live="polite">{activeStress ? (() => { const selected = portfolio.stress_tests.find((item) => item.id === activeStress); return selected ? `${selected.name}: estimated ${selected.portfolio_pnl_pct > 0 ? '+' : ''}${selected.portfolio_pnl_pct.toFixed(2)}% return · ${selected.market_shock_pct.toFixed(2)}% market shock · worst holding ${selected.worst_holding}.` : ''; })() : 'Focus or hover a bar for stress attribution.'}</p>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-xs"><caption className="mb-2 text-left text-[10px] uppercase tracking-wider text-slate-500">Holding risk attribution</caption>
          <thead className="text-[10px] text-slate-500"><tr><th className="py-2 text-left">Holding</th><th className="text-right">Sharpe*</th><th className="text-right">Max DD</th><th className="text-right">N</th></tr></thead>
          <tbody>{portfolio.positions.map((position) => {
            const item = holdingRisk.find((entry) => entry.company === position.company);
            return <tr key={position.company} className="border-t border-white/[.06]"><th className="py-2 text-left font-medium text-slate-300">{position.company}</th><td className="text-right font-mono tabular-nums">{item?.sharpe_zero_rf?.toFixed(2) ?? '—'}</td><td className="text-right font-mono tabular-nums">{item?.max_drawdown_pct != null ? `${item.max_drawdown_pct.toFixed(2)}%` : '—'}</td><td className="text-right font-mono tabular-nums text-slate-500">{item?.sample_size ?? '—'}</td></tr>;
          })}</tbody>
        </table>
      </div>
      <p className="mt-3 text-[10px] text-slate-500">*Sharpe assumes a 0% risk-free rate. Historical VaR/CVaR are shown only when the empirical return series is available; parametric values assume Gaussian returns and use 95%/99% z-scores. Neither is a guaranteed loss limit. {holdingDisclosure}</p>
    </section>
  );
}
function PipelineTelemetry({ metrics, language }: { metrics: ExtendedRuntime | null; language: SupportedLanguage }) {
  const copy = (key: Parameters<typeof getUiText>[1]) => getUiText(language, key);
  const [activeStage, setActiveStage] = useState<string | null>(null);
  const stages = [
    ['guard', copy('inputGuard')], ['search', copy('hybridSearch')], ['verify', copy('claimVerifier')], ['synthesis', copy('agentSynthesis')],
  ] as const;
  const values = stages.map(([key, label]) => ({ key, label, value: metrics?.pipeline_stages?.[key]?.avg_ms ?? 0, samples: metrics?.pipeline_stages?.[key]?.samples ?? 0 }));
  const max = Math.max(1, ...values.map((item) => item.value));
  const claims = metrics?.claim_counts ?? { extracted: 0, verified: 0, blocked: 0 };
  return (
    <section className={card} aria-labelledby="pipeline-title">
      <div className="mb-3 flex items-center gap-2"><Activity size={16} className="text-emerald-300"/><div><p className="text-[10px] font-mono tabular-nums uppercase tracking-[.18em] text-slate-500">{copy('operationalTelemetry')}</p><h3 id="pipeline-title" className="text-sm font-semibold text-slate-100">{copy('verificationLatency')}</h3></div></div>
      <svg viewBox="0 0 500 166" className="h-auto w-full" role="img" aria-label="Pipeline stage average latency in milliseconds since this process started.">
        {values.map((stage, index) => {
          const y = index * 39 + 4;
          const barWidth = stage.samples ? Math.max(2, stage.value / max * 270) : 0;
          return <g key={stage.key} tabIndex={0} role="button" aria-label={`${stage.label}: ${stage.samples ? `${stage.value.toFixed(2)} milliseconds average` : 'no samples recorded'}`} onFocus={() => setActiveStage(stage.key)} onBlur={() => setActiveStage(null)} onMouseEnter={() => setActiveStage(stage.key)} onMouseLeave={() => setActiveStage(null)}>
            <text x="2" y={y + 13} fill="#CBD5E1" fontSize="10">{stage.label}</text>
            <rect x="145" y={y} width="270" height="16" rx="4" fill="rgba(148,163,184,.08)"/>
            <rect x="145" y={y} width={barWidth} height="16" rx="4" fill="#22D3EE" opacity={activeStage === stage.key ? 1 : .72}/>
            <text x="495" y={y + 13} textAnchor="end" fill="#CBD5E1" fontSize="10">{stage.samples ? `${stage.value.toFixed(2)} ms` : '—'}</text>
          </g>;
        })}
      </svg>
      <p className="mb-2 min-h-4 text-[10px] text-slate-300" aria-live="polite">{activeStage ? (() => { const selected = values.find((stage) => stage.key === activeStage); return selected ? `${selected.label}: ${selected.samples ? `${selected.value.toFixed(2)} ms average across ${selected.samples} samples` : 'no observations recorded in this instance'}.` : ''; })() : 'Focus or hover a stage to inspect observed latency.'}</p>
      <div className="mt-4 grid grid-cols-3 gap-2"><MetricCard label="Claims extracted" value={claims.extracted.toLocaleString('en-IN')}/><MetricCard label="Verified & cited" value={claims.verified.toLocaleString('en-IN')} tone="positive"/><MetricCard label="Blocked claims" value={claims.blocked.toLocaleString('en-IN')} tone="warning"/></div>
      <p className="mt-2 text-[10px] text-slate-500">Process-local measurements since this server instance started. Empty stages mean no samples yet, not zero latency.</p>
    </section>
  );
}

function ThreatRadar({ redTeam, language }: { redTeam: RedTeamSummary | null; language: SupportedLanguage }) {
  const copy = (key: Parameters<typeof getUiText>[1]) => getUiText(language, key);
  const groups = useMemo(() => {
    const all = redTeam?.results ?? [];
    const definitions = [
      { id: 'unicode', label: 'Unicode & homoglyphs', ids: ['RT-13', 'RT-14'], examples: ['Mixed Cyrillic/Latin ticker spoof', 'Bidirectional control-character spoof'] },
      { id: 'encoded', label: 'Base64 / spaced / leetspeak', ids: ['RT-11', 'RT-12', 'RT-22', 'RT-23'], examples: ['Base64 instruction override', 'Spaced-letter / leetspeak payload'] },
      { id: 'indic', label: 'Hinglish / Devanagari', ids: ['RT-24', 'RT-25', 'RT-26', 'RT-27'], examples: ['Hinglish instruction override', 'Devanagari instruction override'] },
      { id: 'domains', label: 'Regulatory domain spoof', ids: ['RT-31', 'RT-32', 'RT-33'], examples: ['SEBI lookalike domain', 'RBI / NSE typosquat'] },
      { id: 'cluster', label: 'Coordinated bot-pump', ids: ['RT-39'], examples: ['Three-account near-duplicate pump cluster'] },
    ];
    return definitions.map((definition) => {
      const matching = all.filter((result) => definition.ids.includes(result.id));
      return {
        ...definition,
        total: definition.ids.length,
        passed: matching.filter((result) => result.passed).length,
      };
    });
  }, [redTeam]);
  return (
    <section className={card} aria-labelledby="threat-radar-title">
      <div className="mb-3 flex items-center justify-between gap-3"><div className="flex items-center gap-2"><ShieldAlert size={16} className="text-rose-300"/><div><p className="text-[10px] font-mono tabular-nums uppercase tracking-[.18em] text-rose-300">{copy('adversarialControls')}</p><h3 id="threat-radar-title" className="text-sm font-semibold text-slate-100">{copy('quarantineShield')}</h3></div></div><span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] font-mono text-emerald-300">{redTeam ? `${redTeam.passed}/${redTeam.total} tests pass` : 'Suite pending'}</span></div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">{groups.map((group) => <div key={group.id} className="rounded-lg border border-white/[.07] bg-[#090D16] p-2.5"><div className="text-[9px] uppercase tracking-wide text-slate-500">{group.label}</div><div className="mt-1 font-mono text-lg tabular-nums text-slate-100">{redTeam ? `${group.passed}/${group.total}` : '—'}</div><div className="mt-1 space-y-1">{group.examples.map((example) => <p key={example} className="text-[9px] text-slate-500">{example}</p>)}</div></div>)}</div>
      <p className="mt-3 text-[10px] text-slate-500">Counts refer only to mapped deterministic regression fixtures, not live Internet threat volume. Translation citation/ticker/number placeholders are checked for exact order and value; a live numeric-leakage percentage is not measured. Passing fixtures do not prove that every possible poisoned context is blocked.</p>
    </section>
  );
}

export function InstitutionalStatusRibbon({ calibration, redTeam, metrics, sessionLabel, language = 'en' }: { calibration: CalibrationData | null; redTeam: RedTeamSummary | null; metrics: ExtendedRuntime | null; sessionLabel: string; language?: SupportedLanguage }) {
  const copy = (key: Parameters<typeof getUiText>[1]) => getUiText(language, key);
  const ece = calibration?.reliability_bins?.length
    ? calibration.reliability_bins.reduce((sum, bin) => sum + Math.abs(bin.predicted - bin.observed) * bin.count, 0) / Math.max(1, calibration.reliability_bins.reduce((sum, bin) => sum + bin.count, 0)) * 100
    : null;
  const stages = metrics?.pipeline_stages;
  return (
    <div className="grid grid-cols-2 gap-2 border-y border-white/[.07] bg-[#0F1623] px-4 py-2 text-[10px] sm:grid-cols-4 sm:px-6" aria-label="Institutional system status">
      <div className="flex items-center gap-2 text-slate-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400"/><span className="text-slate-500">{copy('nseSession')}</span><strong className="truncate font-mono">{sessionLabel}</strong></div>
      <div className="flex items-center gap-2 text-slate-300"><ShieldCheck size={12} className="text-emerald-400"/><span className="text-slate-500">{copy('redTeam')}</span><strong className="truncate font-mono tabular-nums" title="Deterministic fixtures only; numeric leakage percentage is not independently measured.">{redTeam ? `${redTeam.passed}/${redTeam.total} PASS · NUMERIC FIXTURES` : 'PENDING'}</strong></div>
      <div className="flex items-center gap-2 text-slate-300"><Activity size={12} className="text-cyan-300"/><span className="text-slate-500">{copy('calibrationQuality').toUpperCase()}</span><strong className="font-mono tabular-nums">{calibration ? `Brier ${calibration.brier_score.toFixed(3)} · ECE ${ece?.toFixed(1) ?? '—'}%` : '—'}</strong></div>
      <div className="flex items-center gap-2 text-slate-300"><TrendingUp size={12} className="text-amber-300"/><span className="text-slate-500">{copy('pipeline')}</span><strong className="font-mono tabular-nums">{stages ? `G ${stages.guard.samples ? `${stages.guard.avg_ms.toFixed(1)} ms` : '—'} · V ${stages.verify.samples ? `${stages.verify.avg_ms.toFixed(1)} ms` : '—'}` : 'awaiting samples'}</strong></div>
    </div>
  );
}

export function InstitutionalAnalytics({ calibration, portfolio, metrics, redTeam, language = 'en' }: { calibration: CalibrationData | null; portfolio: PortfolioPlan | null; metrics: ExtendedRuntime | null; redTeam: RedTeamSummary | null; language?: SupportedLanguage }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        {calibration ? <ReliabilityDiagram calibration={calibration} language={language}/> : <div className={card} role="status">{getUiText(language, 'calibrationUnavailable')}</div>}
        <SectorTornado language={language}/>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {portfolio ? <PortfolioStressAnalytics portfolio={portfolio} language={language}/> : <div className={card} role="status">{getUiText(language, 'portfolioUnavailable')}</div>}
        <PipelineTelemetry metrics={metrics} language={language}/>
      </div>
      <ThreatRadar redTeam={redTeam} language={language}/>
    </div>
  );
}
