'use client';

import React from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { PortfolioPlan } from '@/lib/portfolio';
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  MetricCell,
  MetricStrip,
  SectionHeader,
  StatusIndicator,
} from './primitives';

interface PortfolioRiskViewProps {
  portfolio: PortfolioPlan | null;
  loadingPortfolio: boolean;
  portfolioError: string | null;
  capitalInr: number;
  onChangeCapitalInr: (capital: number) => void;
  onRebalance: (capital: number) => void;
}

export default function PortfolioRiskView({
  portfolio,
  loadingPortfolio,
  portfolioError,
  capitalInr,
  onChangeCapitalInr,
  onRebalance,
}: PortfolioRiskViewProps) {
  return (
    <div className="space-y-8">
      {portfolioError && (
        <ErrorState message={portfolioError} onRetry={() => onRebalance(capitalInr)} />
      )}

      {/* Header & Capital Control */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-sd-text">
            Portfolio Allocation &amp; Risk Diagnostics
          </h1>
          <p className="text-sm text-sd-muted">
            Inverse-volatility paper allocation with hard limits: 15% single-stock, 35% sector, and
            20% minimum cash reserve.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="cap-input" className="text-xs text-sd-muted">
            Capital (INR)
          </label>
          <input
            id="cap-input"
            type="number"
            value={capitalInr}
            step={100000}
            min={100000}
            onChange={(e) => onChangeCapitalInr(Number(e.target.value))}
            className="w-36 rounded-md border border-sd-border bg-sd-surface px-3 py-1.5 font-mono text-xs text-sd-text"
          />
          <button
            type="button"
            onClick={() => onRebalance(capitalInr)}
            disabled={loadingPortfolio}
            className="rounded-md bg-sd-info hover:bg-sd-info/90 px-3.5 py-1.5 text-xs font-semibold text-sd-bg transition disabled:opacity-50"
          >
            {loadingPortfolio ? 'Optimizing...' : 'Rebalance'}
          </button>
        </div>
      </header>

      {!portfolio ? (
        <LoadingSkeleton label="Evaluating portfolio allocations and historical tail risk..." />
      ) : (
        <>
          {/* Capital & Exposure Summary Strip */}
          <MetricStrip>
            <MetricCell
              label="Deployed Capital"
              value={`${portfolio.invested_pct}%`}
              detail={`${portfolio.positions.length} active holdings`}
              tone={portfolio.positions.length > 0 ? 'positive' : 'neutral'}
            />
            <MetricCell
              label="Cash Reserve"
              value={`${portfolio.cash_pct}%`}
              detail={`₹${portfolio.cash_inr.toLocaleString('en-IN')}`}
              tone="info"
            />
            <MetricCell
              label="Portfolio Beta"
              value={`${portfolio.portfolio_beta}x`}
              detail="Weighted vs NIFTY 50"
              tone="neutral"
            />
            <MetricCell
              label="Pre-Trade Guardrails"
              value={`${portfolio.guardrails.checks.filter((c) => c.ok).length}/${
                portfolio.guardrails.checks.length
              } Passed`}
              detail="Concentration & liquidity checks"
              tone={portfolio.guardrails.checks.every((c) => c.ok) ? 'positive' : 'negative'}
            />
          </MetricStrip>

          {/* Active Holdings */}
          <section aria-label="Active Paper Allocations" className="space-y-4">
            <SectionHeader
              title="Active Paper Allocations"
              subtitle={`Deployed ${portfolio.invested_pct}% · Cash ${portfolio.cash_pct}% (₹${portfolio.cash_inr.toLocaleString(
                'en-IN'
              )})`}
              action={
                <span className="font-mono text-xs text-sd-muted">
                  Beta: {portfolio.portfolio_beta}x
                </span>
              }
            />

            {portfolio.positions.length === 0 ? (
              <EmptyState
                title="100% Cash Preservation Active"
                description="All evaluated stocks currently sit below the 52% conviction threshold because the walk-forward calibration gate enforces a neutral 50% prior. Capital remains preserved in cash."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-sd-border text-xs text-sd-muted">
                      <th className="py-2.5 pr-4 font-medium">Ticker</th>
                      <th className="py-2.5 pr-4 font-medium">Sector</th>
                      <th className="py-2.5 pr-4 font-medium text-right">Weight</th>
                      <th className="py-2.5 pr-4 font-medium text-right">Allocation</th>
                      <th className="py-2.5 pr-4 font-medium text-right">Qty</th>
                      <th className="py-2.5 pr-4 font-medium text-right">Prob</th>
                      <th className="py-2.5 font-medium text-right">Beta / Vol</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sd-border-subtle font-mono text-[13px]">
                    {portfolio.positions.map((pos) => (
                      <tr key={pos.company} className="hover:bg-sd-surface/60 transition">
                        <td className="py-3 pr-4 font-semibold text-sd-info">{pos.company}</td>
                        <td className="py-3 pr-4 font-sans text-sd-muted">{pos.sector}</td>
                        <td className="py-3 pr-4 text-right tabular-nums text-sd-text">
                          {pos.weight_pct}%
                        </td>
                        <td className="py-3 pr-4 text-right tabular-nums text-sd-text">
                          ₹{pos.capital_inr.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 pr-4 text-right tabular-nums text-sd-muted">
                          {pos.shares}
                        </td>
                        <td className="py-3 pr-4 text-right tabular-nums text-sd-pos">
                          {(pos.p_final * 100).toFixed(1)}%
                        </td>
                        <td className="py-3 text-right tabular-nums text-sd-muted">
                          {pos.beta}x / {pos.annual_vol_pct}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Guardrails Inline Compliance Row */}
          <section aria-label="Portfolio Risk Guardrails" className="space-y-3">
            <SectionHeader
              title="Pre-Trade Risk Guardrails"
              subtitle="Deterministic compliance checks enforced before every paper rebalance."
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-sd-border-subtle border-b border-sd-border-subtle">
              {portfolio.guardrails.checks.map((chk) => (
                <div
                  key={chk.rule}
                  className="py-3 sm:px-4 first:sm:pl-0 last:sm:pr-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs text-sd-muted truncate">{chk.rule}</div>
                    <div className="mt-0.5 font-mono text-sm font-medium text-sd-text">
                      {chk.status}
                    </div>
                  </div>
                  {chk.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-sd-pos" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-sd-neg" aria-hidden="true" />
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Risk Diagnostics: Clean Comparative Table instead of 11 Cards */}
          <section aria-label="Portfolio Tail Risk Diagnostics" className="space-y-4">
            <SectionHeader
              title="Tail Risk Diagnostics"
              subtitle="Empirical historical returns compared against parametric normal-distribution assumptions."
              action={
                <StatusIndicator
                  label={
                    portfolio.historical_risk.status === 'available'
                      ? `${portfolio.historical_risk.sample_size} common sessions`
                      : 'Insufficient History'
                  }
                  tone={portfolio.historical_risk.status === 'available' ? 'info' : 'warning'}
                  mono
                />
              }
            />

            {portfolio.historical_risk.status === 'available' ? (
              <div className="space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full max-w-3xl text-left border-collapse">
                    <thead>
                      <tr className="border-b border-sd-border text-xs text-sd-muted">
                        <th className="py-2.5 pr-4 font-medium">Daily Tail Risk Metric</th>
                        <th className="py-2.5 pr-4 font-medium text-right">
                          Historical (Empirical)
                        </th>
                        <th className="py-2.5 font-medium text-right">
                          Parametric (Normal Assumption)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sd-border-subtle text-sm">
                      {[
                        [
                          '95% Daily VaR',
                          portfolio.historical_risk.historical_var_95_daily_pct,
                          portfolio.historical_risk.parametric_var_95_daily_pct,
                        ],
                        [
                          '99% Daily VaR',
                          portfolio.historical_risk.historical_var_99_daily_pct,
                          portfolio.historical_risk.parametric_var_99_daily_pct,
                        ],
                        [
                          '95% Daily CVaR (Expected Shortfall)',
                          portfolio.historical_risk.historical_cvar_95_daily_pct,
                          portfolio.historical_risk.parametric_cvar_95_daily_pct,
                        ],
                        [
                          '99% Daily CVaR (Expected Shortfall)',
                          portfolio.historical_risk.historical_cvar_99_daily_pct,
                          portfolio.historical_risk.parametric_cvar_99_daily_pct,
                        ],
                      ].map(([label, hist, param]) => (
                        <tr key={String(label)}>
                          <td className="py-2.5 pr-4 text-sd-text">{String(label)}</td>
                          <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-sd-text">
                            {hist === null ? 'N/A' : `${Number(hist).toFixed(2)}%`}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-sd-muted">
                            {param === null ? 'N/A' : `${Number(param).toFixed(2)}%`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap gap-x-10 gap-y-2 pt-2 text-sm">
                  <div>
                    <span className="text-xs text-sd-muted block">Annualized Volatility</span>
                    <span className="font-mono font-semibold text-sd-text">
                      {portfolio.historical_risk.annualized_volatility_pct === null
                        ? 'N/A'
                        : `${portfolio.historical_risk.annualized_volatility_pct.toFixed(2)}%`}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-sd-muted block">Historical Max Drawdown</span>
                    <span className="font-mono font-semibold text-sd-text">
                      {portfolio.historical_risk.historical_max_drawdown_pct === null
                        ? 'N/A'
                        : `${portfolio.historical_risk.historical_max_drawdown_pct.toFixed(2)}%`}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-sd-muted block">Annualized Sharpe (Rf 0%)</span>
                    <span className="font-mono font-semibold text-sd-text">
                      {portfolio.historical_risk.annualized_sharpe_zero_risk_free === null
                        ? 'N/A'
                        : portfolio.historical_risk.annualized_sharpe_zero_risk_free.toFixed(2)}
                    </span>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-sd-muted max-w-4xl">
                  Common-date historical portfolio returns from the packaged Yahoo Finance snapshot (
                  {portfolio.historical_risk.start_date} to {portfolio.historical_risk.end_date}).
                  Historical CVaR is the mean of the worst 5% or 1% of daily observations.
                  Parametric VaR/CVaR assumes normally distributed daily returns. Sharpe assumes a
                  0% risk-free rate. These estimates do not predict future losses.
                </p>
              </div>
            ) : (
              <p className="border-l-2 border-sd-warn pl-4 py-1 text-sm text-sd-muted">
                Historical VaR/CVaR are withheld because the active holdings do not have enough
                aligned price history. No placeholder risk values are fabricated.
              </p>
            )}
          </section>

          {/* 4 Macro Stress Scenarios — Clean Divided Grid */}
          <section aria-label="Stress Scenario Simulations" className="space-y-4">
            <SectionHeader
              title="Macro Stress Scenario Simulations"
              subtitle="Estimated beta-weighted portfolio impact across historical tail-event shocks."
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 divide-y md:divide-y-0 border-b border-sd-border-subtle">
              {portfolio.stress_tests.map((st) => (
                <article
                  key={st.id}
                  className="py-4 md:border-b md:border-sd-border-subtle space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-sd-text">{st.name}</h3>
                    <StatusIndicator
                      label={`Index ${st.market_shock_pct}%`}
                      tone="negative"
                      mono
                    />
                  </div>
                  <p className="text-[13px] text-sd-muted leading-relaxed">{st.description}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 font-mono text-xs">
                    <span className="text-sd-muted">
                      Est. P&amp;L:{' '}
                      <strong className="text-sd-neg">
                        {st.portfolio_pnl_pct}% (₹{st.portfolio_pnl_inr.toLocaleString('en-IN')})
                      </strong>
                    </span>
                    <span className="text-sd-muted">Worst: {st.worst_holding}</span>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
