'use client';

import React from 'react';
import { FileText, RefreshCw, ShieldAlert } from 'lucide-react';
import type { FullAnalysisResult } from '@/lib/agents';
import type { Verified } from '@/lib/types';
import BriefingStudio from '../BriefingStudio';
import {
  ErrorState,
  LoadingSkeleton,
  MetricCell,
  MetricStrip,
  SectionHeader,
  StatusIndicator,
} from './primitives';
import { QUICK_TICKERS, TICKERS } from './types';

interface ResearchDeskViewProps {
  selectedTicker: string;
  onSelectTicker: (ticker: string) => void;
  analysis: FullAnalysisResult | null;
  loadingAnalysis: boolean;
  analysisError: string | null;
  onRerun: () => void;
  onOpenCitation: (docId: string, highlightQuote?: string, claim?: Verified) => void;
}

export default function ResearchDeskView({
  selectedTicker,
  onSelectTicker,
  analysis,
  loadingAnalysis,
  analysisError,
  onRerun,
  onOpenCitation,
}: ResearchDeskViewProps) {
  const deltaPp = analysis ? (analysis.p_final - analysis.p_prior) * 100 : 0;

  const judgeTurn = analysis?.debate.find(
    (t) => t.stance === 'verdict' || t.agent.toLowerCase().includes('judge')
  );
  const councilTurns = (analysis?.debate ?? []).filter((t) => t !== judgeTurn);

  return (
    <div className="space-y-8">
      {/* Editorial Company Identity & Universe Selector */}
      <section aria-label="Company Identity and Selector" className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-sd-muted">
              <span className="font-mono text-sd-info">{selectedTicker}.NS</span>
              {analysis && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{analysis.sector}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {analysis.mode === 'live' ? 'Live LLM Synthesis' : 'Deterministic Safe Mode'}
                  </span>
                </>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-sd-text">
              {analysis?.company_name ?? selectedTicker}
            </h1>
          </div>

          {analysis && (
            <div className="flex flex-wrap items-baseline gap-6">
              <div>
                <div className="text-xs text-sd-muted">Last Close</div>
                <div className="font-mono text-2xl font-semibold tabular-nums text-sd-text">
                  ₹{analysis.last_close.toLocaleString('en-IN')}
                </div>
              </div>
              <div>
                <div className="text-xs text-sd-muted">Beta / Volatility</div>
                <div className="font-mono text-sm tabular-nums text-sd-text">
                  {analysis.beta}x · {analysis.annual_vol_pct}%
                </div>
              </div>
              <button
                type="button"
                onClick={onRerun}
                disabled={loadingAnalysis}
                className="inline-flex items-center gap-1.5 rounded-md border border-sd-border bg-sd-surface px-3 py-1.5 text-xs font-medium text-sd-text hover:bg-sd-surface-2 disabled:opacity-50 transition"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-sd-muted ${loadingAnalysis ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Rerun
              </button>
            </div>
          )}
        </div>

        {/* Inline Universe Switcher */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-sd-border-subtle">
          <label htmlFor="ticker-select" className="sr-only">
            Select NSE Company
          </label>
          <select
            id="ticker-select"
            value={selectedTicker}
            onChange={(e) => onSelectTicker(e.target.value)}
            className="rounded-md border border-sd-border bg-sd-surface px-3 py-1.5 font-mono text-xs text-sd-text"
          >
            {TICKERS.map((t) => (
              <option key={t} value={t}>
                {t}.NS
              </option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-1">
            {QUICK_TICKERS.map((quick) => {
              const active = selectedTicker === quick;
              return (
                <button
                  key={quick}
                  type="button"
                  onClick={() => onSelectTicker(quick)}
                  className={`rounded px-2.5 py-1 font-mono text-xs transition ${
                    active
                      ? 'bg-sd-surface-2 text-sd-info font-semibold'
                      : 'text-sd-muted hover:text-sd-text hover:bg-sd-surface/60'
                  }`}
                >
                  {quick}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {analysisError ? (
        <ErrorState message={analysisError} onRetry={onRerun} />
      ) : loadingAnalysis || !analysis ? (
        <LoadingSkeleton
          label={`Running multi-agent review and deterministic quote verification for ${selectedTicker}...`}
        />
      ) : (
        <>
          {/* Elevated Primary Research Verdict Band */}
          <section
            aria-label="Research Verdict"
            className="rounded-md border border-sd-border bg-sd-surface p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
              {/* Dominant Probability + Prior + Delta + Eligibility */}
              <div className="space-y-3 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-sd-muted">
                    4-Week Beat-Nifty Assessment
                  </span>
                  <StatusIndicator
                    label={analysis.direction.toUpperCase()}
                    tone={
                      analysis.direction === 'outperform'
                        ? 'positive'
                        : analysis.direction === 'underperform'
                        ? 'negative'
                        : 'neutral'
                    }
                    mono
                  />
                  <StatusIndicator
                    label={`Confidence: ${analysis.confidence}`}
                    tone={analysis.confidence === 'high' ? 'info' : 'warning'}
                  />
                  <StatusIndicator
                    label={
                      analysis.p_prior === 0.5 && deltaPp === 0
                        ? 'Neutral Abstention Prior'
                        : 'Evidence-Adjusted'
                    }
                    tone="neutral"
                  />
                </div>

                <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3">
                  <div>
                    <div className="font-mono text-4xl font-semibold tabular-nums text-sd-text">
                      {(analysis.p_final * 100).toFixed(1)}%
                    </div>
                    <div className="text-xs text-sd-muted mt-0.5">Final Probability</div>
                  </div>
                  <div>
                    <div className="font-mono text-xl font-medium tabular-nums text-sd-muted">
                      {(analysis.p_prior * 100).toFixed(1)}%
                    </div>
                    <div className="text-xs text-sd-muted mt-0.5">Walk-Forward Prior</div>
                  </div>
                  <div>
                    <div
                      className={`font-mono text-xl font-medium tabular-nums ${
                        deltaPp > 0
                          ? 'text-sd-pos'
                          : deltaPp < 0
                          ? 'text-sd-neg'
                          : 'text-sd-muted'
                      }`}
                    >
                      {deltaPp >= 0 ? '+' : ''}
                      {deltaPp.toFixed(1)} pp
                    </div>
                    <div className="text-xs text-sd-muted mt-0.5">Evidence Adjustment</div>
                  </div>
                </div>

                {/* Probability Scale */}
                <div className="max-w-xl space-y-1.5 pt-1">
                  <div className="relative h-2 rounded-full bg-sd-bg border border-sd-border-subtle overflow-hidden">
                    <div
                      className="absolute inset-y-0 left-1/2 w-px bg-sd-muted/50"
                      aria-hidden="true"
                    />
                    <div
                      className={`h-full transition-all ${
                        analysis.p_final >= 0.52
                          ? 'bg-sd-pos'
                          : analysis.p_final <= 0.48
                          ? 'bg-sd-neg'
                          : 'bg-sd-info'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, analysis.p_final * 100))}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono text-[10px] text-sd-muted">
                    <span>0% Underperform</span>
                    <span>50% Neutral</span>
                    <span>100% Outperform</span>
                  </div>
                </div>

                {analysis.thesis && (
                  <p className="text-sm leading-relaxed text-sd-text max-w-3xl pt-1">
                    {analysis.thesis}
                  </p>
                )}
              </div>
            </div>

            {/* Thesis Invalidation Criteria — Open 3-Column Hairline Layout */}
            <div className="pt-4 border-t border-sd-border space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold text-sd-warn">
                  What would invalidate this thesis?
                </h2>
                <span className="text-xs text-sd-muted">
                  Evidence-gated abstention · {analysis.company} ({analysis.sector})
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-sm text-sd-muted">
                <div className="space-y-1">
                  <div className="font-medium text-sd-text">1. Tier-1 Filing Reversal</div>
                  <p className="text-[13px] leading-relaxed">
                    An official NSE/BSE/SEBI disclosure or company IR earnings release contradicting
                    current fundamentals overrides secondary snapshots.
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="font-medium text-sd-text">2. Regulatory or RBI Shock</div>
                  <p className="text-[13px] leading-relaxed">
                    A confirmed SEBI enforcement notice against {analysis.company} (−2.0 pp) or a
                    verified RBI repo-rate decision shifts the probability immediately.
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="font-medium text-sd-text">3. Forecast Eligibility Gate</div>
                  <p className="text-[13px] leading-relaxed">
                    Until out-of-sample Brier skill beats the 0.50 baseline across walk-forward
                    folds, conviction remains capped at{' '}
                    <span className="font-mono text-sd-warn">{analysis.confidence}</span>.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Open Analytical Metric Row */}
          <MetricStrip>
            <MetricCell
              label="Citation Pass Rate"
              value={`${analysis.citation_stats.pass_rate_pct}%`}
              detail={`${analysis.citation_stats.verified} of ${analysis.citation_stats.submitted} claims verified`}
              tone={analysis.citation_stats.pass_rate_pct >= 80 ? 'positive' : 'warning'}
            />
            <MetricCell
              label="Manipulation Guard"
              value={`${analysis.quarantined_feed.length}`}
              detail="Quarantined items stripped pre-debate"
              tone={analysis.quarantined_feed.length > 0 ? 'warning' : 'neutral'}
            />
            <MetricCell
              label="Sector Classification"
              value={analysis.sector}
              detail="NSE snapshot + fundamentals + RSS"
              tone="neutral"
            />
            <MetricCell
              label="Verification Engine"
              value={analysis.mode === 'live' ? 'Live' : 'Safe'}
              detail="Deterministic quote & numeric check"
              tone={analysis.mode === 'live' ? 'positive' : 'info'}
            />
          </MetricStrip>

          {/* Structured Research Debate: Judge Hero + 3-Column Council */}
          <section aria-label="Multi-Agent Debate Council" className="space-y-6">
            <SectionHeader
              title="Structured Research Debate"
              subtitle="Judge synthesis backed by Bull, Bear, and Skeptic examination. Select any document ID to inspect forensic provenance."
            />

            {/* Judge Synthesis — Elevated Visual Authority */}
            {judgeTurn && (
              <article className="rounded-r-md border-y border-r border-sd-border border-l-2 border-l-sd-info bg-sd-surface p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-display text-base font-semibold text-sd-text">
                      {judgeTurn.agent}
                    </span>
                    <StatusIndicator label="SYNTHESIS VERDICT" tone="info" mono />
                  </div>
                  <span className="font-mono text-xs text-sd-muted">
                    {judgeTurn.claims.length} verified citation
                    {judgeTurn.claims.length === 1 ? '' : 's'}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-sd-text max-w-4xl">
                  {judgeTurn.summary}
                </p>
                {judgeTurn.claims.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {judgeTurn.claims.slice(0, 4).map((c, idx) => (
                      <button
                        key={`${c.doc_id}-${idx}`}
                        type="button"
                        onClick={() => onOpenCitation(c.doc_id, c.quote, c)}
                        className="inline-flex items-center gap-1.5 rounded border border-sd-info/35 bg-sd-info/10 px-2.5 py-1 font-mono text-xs text-sd-info hover:bg-sd-info/20 transition"
                      >
                        <FileText className="h-3 w-3" aria-hidden="true" />
                        {c.doc_id}
                      </button>
                    ))}
                  </div>
                )}
              </article>
            )}

            {/* Bull / Bear / Skeptic — Open 3-Column Editorial Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-sd-border">
              {councilTurns.map((turn) => {
                const accentBar =
                  turn.stance === 'bullish'
                    ? 'bg-sd-pos'
                    : turn.stance === 'bearish'
                    ? 'bg-sd-neg'
                    : 'bg-sd-warn';
                const stanceTone =
                  turn.stance === 'bullish'
                    ? 'positive'
                    : turn.stance === 'bearish'
                    ? 'negative'
                    : 'warning';

                return (
                  <article
                    key={turn.agent}
                    className="py-5 lg:py-1 lg:px-6 first:lg:pl-0 last:lg:pr-0 space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${accentBar}`}
                            aria-hidden="true"
                          />
                          <h3 className="font-display text-sm font-semibold text-sd-text">
                            {turn.agent}
                          </h3>
                        </div>
                        <StatusIndicator label={turn.stance} tone={stanceTone} />
                      </div>
                      <p className="text-sm leading-relaxed text-sd-muted">{turn.summary}</p>
                    </div>

                    {turn.claims.length > 0 && (
                      <div className="space-y-3 pt-2 border-t border-sd-border-subtle">
                        {turn.claims.slice(0, 3).map((c, idx) => (
                          <div key={`${c.doc_id}-${idx}`} className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-[13px] text-sd-text leading-snug">
                                {c.claim}
                              </span>
                              <button
                                type="button"
                                onClick={() => onOpenCitation(c.doc_id, c.quote, c)}
                                className="shrink-0 font-mono text-xs text-sd-info hover:underline"
                              >
                                {c.doc_id}
                              </button>
                            </div>
                            <blockquote className="border-l-2 border-sd-border pl-3 text-xs text-sd-muted leading-relaxed">
                              &ldquo;{c.quote}&rdquo;
                            </blockquote>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          {/* Premium Financial Research Evidence Ledger */}
          {(() => {
            const allClaims = analysis.debate.flatMap((turn) =>
              turn.claims.map((claim) => ({ agent: turn.agent, claim }))
            );
            if (allClaims.length === 0) return null;
            return (
              <section aria-label="Evidence Citation Ledger" className="space-y-3">
                <SectionHeader
                  title="Verified Evidence Ledger"
                  subtitle="Click or press Enter on any row to inspect document provenance, SHA-256 integrity, and highlighted passage offsets."
                />
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-sd-border text-xs text-sd-muted">
                        <th className="py-2.5 pr-4 font-medium">Document ID</th>
                        <th className="py-2.5 pr-4 font-medium">Analyst</th>
                        <th className="py-2.5 pr-4 font-medium">Verified Claim</th>
                        <th className="py-2.5 text-right font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sd-border-subtle text-[13px]">
                      {allClaims.map(({ agent, claim }, idx) => (
                        <tr
                          key={`${claim.doc_id}-${idx}`}
                          tabIndex={0}
                          role="button"
                          aria-label={`Inspect source document ${claim.doc_id} for claim: ${claim.claim}`}
                          onClick={() => onOpenCitation(claim.doc_id, claim.quote, claim)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onOpenCitation(claim.doc_id, claim.quote, claim);
                            }
                          }}
                          className="cursor-pointer hover:bg-sd-surface/70 transition"
                        >
                          <td className="py-3 pr-4 font-mono text-xs text-sd-info whitespace-nowrap">
                            {claim.doc_id}
                          </td>
                          <td className="py-3 pr-4 text-xs text-sd-muted whitespace-nowrap">
                            {agent}
                          </td>
                          <td className="py-3 pr-4 text-sd-text leading-snug">{claim.claim}</td>
                          <td className="py-3 text-right whitespace-nowrap">
                            <StatusIndicator
                              label={claim.status ?? (claim.ok ? 'VERIFIED' : 'REJECTED')}
                              tone={claim.ok ? 'positive' : 'negative'}
                              mono
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })()}

          {/* Quarantined Noise Alert List */}
          {analysis.quarantined_feed.length > 0 && (
            <section
              aria-label="Quarantined Feed Items"
              className="border-l-2 border-sd-neg pl-4 py-1 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-sd-neg">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                Quarantined noise excluded from {analysis.company} analysis
              </div>
              <div className="divide-y divide-sd-border-subtle">
                {analysis.quarantined_feed.map((q) => (
                  <div key={q.doc.doc_id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                      <span className="font-semibold text-sd-neg">
                        [{q.verdict.label.toUpperCase()}] {q.doc.doc_id} · {q.doc.source}
                      </span>
                      <span className="text-sd-muted">
                        Risk: {(q.verdict.risk * 100).toFixed(0)}%
                      </span>
                    </div>
                    <p className="text-[13px] text-sd-muted">{q.doc.text}</p>
                    <p className="text-xs text-sd-warn">
                      Reason: {q.verdict.reasons.join(' | ')}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Multilingual Investor Briefing */}
          <BriefingStudio analysis={analysis} />
        </>
      )}
    </div>
  );
}
