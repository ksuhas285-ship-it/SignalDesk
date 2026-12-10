'use client';

import React from 'react';
import type { CalibrationData } from '@/lib/portfolio';
import {
  LoadingSkeleton,
  MetricCell,
  MetricStrip,
  SectionHeader,
  StatusIndicator,
} from './primitives';

interface CalibrationAuditViewProps {
  calibration: CalibrationData | null;
}

export default function CalibrationAuditView({ calibration }: CalibrationAuditViewProps) {
  if (!calibration) {
    return (
      <LoadingSkeleton label="Loading walk-forward calibration metrics and reliability bins..." />
    );
  }

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-sd-text">
          Walk-Forward Calibration &amp; Eligibility Audit
        </h1>
        <p className="text-sm text-sd-muted max-w-3xl">
          Out-of-sample evaluation across 4 purged development folds and an untouched chronological
          holdout. SignalDesk only emits directional priors when out-of-sample Brier skill beats the
          0.50 neutral baseline.
        </p>
      </header>

      {/* Elevated Forecast Eligibility Gate Banner */}
      <section
        aria-live="polite"
        className={`rounded-r-md border-y border-r border-sd-border border-l-2 bg-sd-surface p-5 sm:p-6 ${
          calibration.forecast_eligible ? 'border-l-sd-pos' : 'border-l-sd-warn'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-medium text-sd-muted">Forecast Eligibility Gate</span>
              <StatusIndicator
                label={
                  calibration.forecast_eligible
                    ? 'VALIDATION GATE PASSED'
                    : 'ABSTAINING · NO PREDICTIVE EDGE'
                }
                tone={calibration.forecast_eligible ? 'positive' : 'warning'}
                mono
              />
            </div>
            <p className="max-w-3xl text-sm leading-relaxed text-sd-text">
              {calibration.forecast_eligible
                ? 'The selected model beat the neutral baseline on development and untouched holdout data, with consistent positive development folds.'
                : 'No candidate model beat the 0.50 neutral Brier baseline out-of-sample (selected shrinkage α = 0.00). SignalDesk therefore enforces a neutral 50.0% prior instead of fabricating directional conviction.'}
            </p>
          </div>

          <div className="shrink-0 sm:border-l sm:border-sd-border sm:pl-6 text-left sm:text-right">
            <div className="text-xs text-sd-muted">Active Application Prior</div>
            <div className="font-mono text-3xl font-semibold tabular-nums text-sd-text mt-0.5">
              {calibration.forecast_eligible ? 'MODEL' : '50.0%'}
            </div>
            <div className="text-xs text-sd-muted mt-0.5">
              {calibration.forecast_eligible
                ? calibration.selected_model ?? 'Eligible model'
                : 'Neutral abstention'}
            </div>
          </div>
        </div>
      </section>

      {/* Open 4-Metric Evaluation Strip */}
      <MetricStrip>
        <MetricCell
          label="Final Holdout Brier"
          value={calibration.brier_score.toFixed(6)}
          detail={`Skill vs 0.50 baseline: ${
            calibration.brier_skill_pct >= 0 ? '+' : ''
          }${calibration.brier_skill_pct.toFixed(3)}%`}
          tone={calibration.brier_skill_pct > 0 ? 'positive' : 'neutral'}
        />
        <MetricCell
          label="Development OOF Brier"
          value={(calibration.development_metrics?.brier_score ?? 0).toFixed(6)}
          detail={`${calibration.development_positive_folds ?? 0}/${
            calibration.walk_forward_folds ?? 0
          } folds beat neutral`}
          tone="neutral"
        />
        <MetricCell
          label="Final Holdout Log Loss"
          value={(calibration.log_loss ?? 0).toFixed(6)}
          detail={`ROC-AUC: ${(calibration.roc_auc ?? 0).toFixed(3)}`}
          tone="neutral"
        />
        <MetricCell
          label="Expected Calibration Error"
          value={(calibration.ece ?? 0).toFixed(6)}
          detail={`${calibration.test_samples.toLocaleString('en-IN')} untouched holdout rows`}
          tone="info"
        />
      </MetricStrip>

      {/* Reliability Diagram + Open Protocol Summary */}
      <section aria-label="Reliability Diagram and Protocol" className="space-y-4">
        <SectionHeader
          title="Reliability Diagram & Validation Protocol"
          subtitle="Predicted probability versus observed empirical frequency. The dashed diagonal represents perfect calibration."
          action={
            <StatusIndicator
              label={`FINAL · ${calibration.test_start_date ?? 'HOLDOUT'}`}
              tone="neutral"
              mono
            />
          }
        />

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
          <div className="min-w-0 py-2 flex items-center justify-center">
            <svg
              viewBox="0 0 340 270"
              role="img"
              aria-label="Reliability diagram comparing predicted confidence with observed empirical accuracy"
              className="h-auto w-full max-w-[540px] overflow-visible"
            >
              {[0, 25, 50, 75, 100].map((tick) => (
                <g key={tick}>
                  <line
                    x1="44"
                    y1={220 - tick * 1.8}
                    x2="296"
                    y2={220 - tick * 1.8}
                    stroke="var(--sd-border)"
                    strokeDasharray="3 4"
                  />
                  <line
                    x1={44 + tick * 2.52}
                    y1="40"
                    x2={44 + tick * 2.52}
                    y2="220"
                    stroke="var(--sd-border)"
                    strokeDasharray="3 4"
                  />
                  <text
                    x="36"
                    y={224 - tick * 1.8}
                    fill="var(--sd-muted)"
                    fontSize="9"
                    textAnchor="end"
                  >
                    {tick}
                  </text>
                  <text
                    x={44 + tick * 2.52}
                    y="236"
                    fill="var(--sd-muted)"
                    fontSize="9"
                    textAnchor="middle"
                  >
                    {tick}
                  </text>
                </g>
              ))}
              <line
                x1="44"
                y1="220"
                x2="296"
                y2="40"
                stroke="var(--sd-muted)"
                strokeWidth="1.5"
                strokeDasharray="5 4"
              />
              {calibration.reliability_bins.map((bin) => (
                <g key={bin.bin}>
                  <line
                    x1={44 + bin.predicted * 252}
                    y1={220 - bin.predicted * 180}
                    x2={44 + bin.predicted * 252}
                    y2={220 - bin.observed * 180}
                    stroke="var(--sd-pos)"
                    strokeWidth="2"
                  />
                  <circle
                    cx={44 + bin.predicted * 252}
                    cy={220 - bin.observed * 180}
                    r="5"
                    fill="var(--sd-info)"
                    stroke="var(--sd-text)"
                    strokeWidth="1.5"
                  >
                    <title>{`${bin.bin}: predicted ${(bin.predicted * 100).toFixed(
                      1
                    )}%, observed ${(bin.observed * 100).toFixed(1)}%, n=${bin.count}`}</title>
                  </circle>
                </g>
              ))}
              <text x="170" y="260" fill="var(--sd-muted)" fontSize="10" textAnchor="middle">
                Predicted probability (%)
              </text>
              <text
                x="11"
                y="130"
                fill="var(--sd-muted)"
                fontSize="10"
                textAnchor="middle"
                transform="rotate(-90 11 130)"
              >
                Observed frequency (%)
              </text>
            </svg>
          </div>

          <dl className="divide-y divide-sd-border-subtle border-t lg:border-t-0 lg:border-l border-sd-border lg:pl-6">
            <div className="py-3.5 first:pt-0 space-y-1">
              <dt className="text-xs font-medium text-sd-muted">Validation Protocol</dt>
              <dd className="text-sm font-semibold text-sd-text">4 purged development folds</dd>
              <dd className="text-xs leading-relaxed text-sd-muted">
                Plus an untouched final 30% chronological holdout. Each forward label matures before
                the next evaluation period.
              </dd>
            </div>

            <div className="py-3.5 space-y-1">
              <dt className="text-xs font-medium text-sd-muted">Sample Boundaries</dt>
              <dd className="font-mono text-xs text-sd-text">
                Train through {calibration.split_date}
              </dd>
              <dd className="font-mono text-xs text-sd-muted">
                Last label matures {calibration.train_max_label_end_date ?? '—'}
              </dd>
              <dd className="font-mono text-xs text-sd-muted">
                Holdout starts {calibration.test_start_date ?? '—'} (
                {calibration.purge_sessions ?? 0}-session purge)
              </dd>
            </div>

            <div className="py-3.5 space-y-1">
              <dt className="text-xs font-medium text-sd-muted">Model Selection</dt>
              <dd className="text-sm font-semibold text-sd-text">
                {calibration.selected_model ?? 'Not selected'}
              </dd>
              <dd className="font-mono text-xs text-sd-muted">
                Shrinkage α = {(calibration.selected_shrinkage_alpha ?? 0).toFixed(2)}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Development Fold Results */}
      <section aria-label="Development Fold Results" className="space-y-4">
        <SectionHeader
          title="Development Fold Results"
          subtitle="Out-of-fold walk-forward Brier scores and skill against the neutral 0.50 baseline."
        />
        <div className="space-y-6">
          {Object.entries(calibration.candidate_development_results ?? {}).map(
            ([model, result]) => (
              <div key={model} className="overflow-x-auto">
                <div className="mb-2 font-mono text-xs font-semibold text-sd-info">{model}</div>
                <table className="w-full min-w-[520px] text-[13px] border-collapse">
                  <thead>
                    <tr className="border-b border-sd-border text-xs text-sd-muted">
                      <th className="py-2 text-left font-medium">Fold</th>
                      <th className="py-2 text-left font-medium">Dates</th>
                      <th className="py-2 text-right font-medium">Observations</th>
                      <th className="py-2 text-right font-medium">Brier</th>
                      <th className="py-2 text-right font-medium">Skill</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sd-border-subtle font-mono">
                    {(result.folds ?? []).map((fold) => (
                      <tr key={fold.fold} className="text-sd-text hover:bg-sd-surface/60">
                        <td className="py-2.5">{fold.fold}</td>
                        <td className="text-sd-muted">
                          {fold.test_start_date} – {fold.test_end_date}
                        </td>
                        <td className="text-right tabular-nums">{fold.observations}</td>
                        <td className="text-right tabular-nums">{fold.brier_score.toFixed(5)}</td>
                        <td
                          className={`text-right tabular-nums ${
                            fold.brier_skill_vs_neutral_pct > 0
                              ? 'text-sd-pos'
                              : fold.brier_skill_vs_neutral_pct < 0
                              ? 'text-sd-neg'
                              : 'text-sd-muted'
                          }`}
                        >
                          {fold.brier_skill_vs_neutral_pct.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </div>
      </section>
    </div>
  );
}
