'use client';

import React from 'react';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { EmptyState, ErrorState, SectionHeader, StatusIndicator } from './primitives';
import { SHOCK_PRESETS, TICKERS, type FeedInjectionResponse } from './types';

interface MarketShockViewProps {
  shockCompany: string;
  onChangeCompany: (company: string) => void;
  shockText: string;
  onChangeText: (text: string) => void;
  shockSourceUrl: string;
  onChangeSourceUrl: (url: string) => void;
  submittingShock: boolean;
  shockError: string | null;
  shockHistory: FeedInjectionResponse[];
  onApplyPreset: (idx: number) => void;
  onSubmitShock: (e: React.FormEvent) => void;
  onOpenUpdatedThesis: (item: FeedInjectionResponse) => void;
}

export default function MarketShockView({
  shockCompany,
  onChangeCompany,
  shockText,
  onChangeText,
  shockSourceUrl,
  onChangeSourceUrl,
  submittingShock,
  shockError,
  shockHistory,
  onApplyPreset,
  onSubmitShock,
  onOpenUpdatedThesis,
}: MarketShockViewProps) {
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-sd-text">
          Market Shock &amp; Provenance Firewall
        </h1>
        <p className="text-sm text-sd-muted max-w-3xl">
          Screen hypothetical macro scenarios, unverified fraud allegations, prompt injections, and
          coordinated pumps. Manually submitted inputs stay Tier 4 unless backed by an approved
          official source passage.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 pt-4 border-t border-sd-border">
        {/* Left: Clean Open Submission Area */}
        <section aria-label="Event Submission" className="lg:col-span-5 space-y-5">
          {shockError && <ErrorState message={shockError} />}
          <p aria-live="polite" className="sr-only">
            {submittingShock ? 'Verifying source and screening the feed item.' : ''}
          </p>

          <div className="space-y-2">
            <div className="text-xs font-medium text-sd-muted">Scenario Presets</div>
            <div className="divide-y divide-sd-border-subtle border-y border-sd-border-subtle">
              {SHOCK_PRESETS.map((preset, idx) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onApplyPreset(idx)}
                  className="w-full py-2.5 text-left text-[13px] text-sd-text hover:text-sd-info transition flex items-center justify-between gap-2"
                >
                  <span>{preset.label}</span>
                  <span className="font-mono text-[10px] text-sd-muted">{preset.company}</span>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={onSubmitShock} className="space-y-4">
            <div>
              <label
                htmlFor="shock-company"
                className="block text-xs font-medium text-sd-muted mb-1.5"
              >
                Target Company
              </label>
              <select
                id="shock-company"
                value={shockCompany}
                onChange={(e) => onChangeCompany(e.target.value)}
                className="w-full rounded-md border border-sd-border bg-sd-surface px-3 py-2 font-mono text-xs text-sd-text"
              >
                {TICKERS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="border-l-2 border-sd-warn pl-3 text-xs leading-relaxed text-sd-muted">
              <span className="font-medium text-sd-warn">Provenance boundary:</span> Manual
              submissions are treated as Tier 4 unverified input. Typed labels cannot promote an
              item; only verified regulator or exchange passages can affect committed forecasts.
            </div>

            <div>
              <label
                htmlFor="shock-source-url"
                className="block text-xs font-medium text-sd-muted mb-1.5"
              >
                Original HTTPS Source URL (Optional)
              </label>
              <input
                id="shock-source-url"
                type="url"
                value={shockSourceUrl}
                onChange={(e) => onChangeSourceUrl(e.target.value)}
                placeholder="https://www.rbi.org.in/..."
                className="w-full rounded-md border border-sd-border bg-sd-surface px-3 py-2 font-mono text-xs text-sd-text placeholder:text-sd-muted/50"
              />
              <p className="mt-1.5 text-xs text-sd-muted">
                Redirects are revalidated; unsupported domains and non-matching passages remain Tier
                4.
              </p>
            </div>

            <div>
              <label
                htmlFor="shock-claim"
                className="block text-xs font-medium text-sd-muted mb-1.5"
              >
                Incoming Source Passage or Claim
              </label>
              <textarea
                id="shock-claim"
                rows={4}
                value={shockText}
                onChange={(e) => onChangeText(e.target.value)}
                className="w-full rounded-md border border-sd-border bg-sd-surface px-3 py-2.5 text-sm text-sd-text leading-relaxed"
              />
            </div>

            <button
              type="submit"
              disabled={submittingShock}
              className="w-full rounded-md bg-sd-info hover:bg-sd-info/90 px-4 py-2.5 text-sm font-semibold text-sd-bg transition disabled:opacity-50"
            >
              {submittingShock
                ? 'Checking Provenance & Guardrails...'
                : 'Screen Event Through Firewall'}
            </button>
          </form>
        </section>

        {/* Right: Chronological Verification Timeline */}
        <section
          aria-label="Verification Timeline"
          className="lg:col-span-7 lg:border-l lg:border-sd-border lg:pl-8 space-y-5"
        >
          <SectionHeader
            title="Verification Timeline"
            subtitle="Chronological guard trace showing injection screening, source verification, and forecast impact."
          />

          {shockHistory.length === 0 ? (
            <EmptyState
              title="No events screened yet"
              description="Select a scenario preset or paste a claim on the left to inspect the provenance firewall. Unverified inputs must produce a 0.0% probability delta."
            />
          ) : (
            <ol className="relative border-l border-sd-border ml-2 space-y-8">
              {shockHistory.map((item) => {
                const admitted = item.admission
                  ? item.admission.accepted
                  : item.verdict.accepted;
                const trustState =
                  item.admission?.trustState ??
                  item.verdict.trust_state ??
                  (admitted ? 'VERIFIED_PRIMARY' : 'QUARANTINED');
                const isRejected =
                  !admitted &&
                  (trustState === 'REJECTED' || item.verdict.label === 'injection');

                const statusLabel = admitted
                  ? `ACCEPTED (${trustState})`
                  : isRejected
                  ? `REJECTED (${item.verdict.label.toUpperCase()})`
                  : `QUARANTINED (${trustState})`;

                const statusTone = admitted
                  ? 'positive'
                  : isRejected
                  ? 'negative'
                  : 'warning';

                const dotColor = admitted
                  ? 'bg-sd-pos'
                  : isRejected
                  ? 'bg-sd-neg'
                  : 'bg-sd-warn';

                const banner =
                  item.admission?.rejectionBanner ?? item.verdict.rejection_banner;

                return (
                  <li key={item.doc.doc_id} className="pl-6 relative space-y-3">
                    <span
                      className={`absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-sd-bg ${dotColor}`}
                      aria-hidden="true"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-sd-text">
                        {item.doc.doc_id} · {item.doc.company ?? 'MACRO'}
                      </span>
                      <StatusIndicator label={statusLabel} tone={statusTone} mono />
                    </div>

                    {banner && (
                      <div className="border-l-2 border-sd-neg bg-sd-neg/10 px-3 py-2 font-mono text-xs text-sd-neg">
                        {banner}
                      </div>
                    )}

                    <p className="text-sm text-sd-text bg-sd-surface/60 px-3.5 py-2.5 rounded-md leading-relaxed">
                      {item.doc.text}
                    </p>

                    {item.source_verification && (
                      <div className="text-xs space-y-1 pl-3 border-l border-sd-border">
                        <div
                          className={`font-mono font-medium ${
                            item.source_verification.verified ? 'text-sd-pos' : 'text-sd-warn'
                          }`}
                        >
                          Source Check: {item.source_verification.verified ? 'PASS' : 'NOT VERIFIED'}{' '}
                          · {item.source_verification.publisher}
                        </div>
                        <p className="text-sd-muted">
                          {item.source_verification.reason}
                          {item.source_verification.published_date
                            ? ` · Published ${item.source_verification.published_date}`
                            : ''}
                        </p>
                        {item.source_verification.source_url && (
                          <a
                            href={item.source_verification.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-sd-info hover:underline"
                          >
                            Open original source
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    )}

                    {/* Guard Step Trace */}
                    <div className="divide-y divide-sd-border-subtle border-y border-sd-border-subtle">
                      {item.verdict.trace.map((t) => (
                        <div
                          key={t.step}
                          className="flex items-center justify-between gap-3 py-1.5 font-mono text-xs"
                        >
                          <span className="text-sd-muted">{t.step}</span>
                          <span className={t.ok ? 'text-sd-pos' : 'text-sd-neg'}>{t.result}</span>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                      <span className="text-sd-muted">
                        Committed Forecast Impact:{' '}
                        <strong className="font-mono text-sd-text tabular-nums">
                          {(item.probability_before * 100).toFixed(1)}% →{' '}
                          {(item.probability_after * 100).toFixed(1)}% (
                          {item.probability_delta >= 0 ? '+' : ''}
                          {(item.probability_delta * 100).toFixed(1)}%)
                        </strong>
                      </span>

                      <button
                        type="button"
                        onClick={() => onOpenUpdatedThesis(item)}
                        className="inline-flex items-center gap-1 font-medium text-sd-info hover:underline"
                      >
                        Open Updated Thesis
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
