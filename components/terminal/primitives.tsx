import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export type Tone = 'neutral' | 'positive' | 'negative' | 'warning' | 'info';

const TONE_MAP: Record<Tone, string> = {
  neutral: 'border-sd-border bg-sd-surface-2 text-sd-muted',
  positive: 'border-sd-pos/35 bg-sd-pos/10 text-sd-pos',
  negative: 'border-sd-neg/35 bg-sd-neg/10 text-sd-neg',
  warning: 'border-sd-warn/35 bg-sd-warn/10 text-sd-warn',
  info: 'border-sd-info/35 bg-sd-info/10 text-sd-info',
};

const DOT_MAP: Record<Tone, string> = {
  neutral: 'bg-sd-muted',
  positive: 'bg-sd-pos',
  negative: 'bg-sd-neg',
  warning: 'bg-sd-warn',
  info: 'bg-sd-info',
};

export function StatusIndicator({
  label,
  tone = 'neutral',
  dot = false,
  mono = false,
  title,
}: {
  label: string;
  tone?: Tone;
  dot?: boolean;
  mono?: boolean;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium leading-tight ${
        mono ? 'font-mono' : ''
      } ${TONE_MAP[tone]}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${DOT_MAP[tone]}`} aria-hidden="true" />}
      {label}
    </span>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-sd-border">
      <div>
        <h2 className="font-display text-base font-semibold tracking-tight text-sd-text">
          {title}
        </h2>
        {subtitle && <p className="mt-0.5 text-sm text-sd-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function MetricCell({
  label,
  value,
  detail,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: Tone;
}) {
  const valColor =
    tone === 'positive'
      ? 'text-sd-pos'
      : tone === 'negative'
      ? 'text-sd-neg'
      : tone === 'warning'
      ? 'text-sd-warn'
      : tone === 'info'
      ? 'text-sd-info'
      : 'text-sd-text';

  return (
    <div className="py-3.5 sm:px-5 first:sm:pl-0 last:sm:pr-0">
      <div className="text-xs font-medium text-sd-muted">{label}</div>
      <div className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${valColor}`}>
        {value}
      </div>
      {detail && <div className="mt-1 text-xs text-sd-muted">{detail}</div>}
    </div>
  );
}

export function MetricStrip({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-y border-sd-border divide-y sm:divide-y-0 sm:divide-x divide-sd-border-subtle">
      {children}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="border-l-2 border-sd-border py-4 pl-4 space-y-1.5">
      <div className="text-sm font-semibold text-sd-text">{title}</div>
      <p className="text-sm text-sd-muted max-w-xl leading-relaxed">{description}</p>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 border-l-2 border-sd-neg bg-sd-neg/10 px-4 py-3 text-sm text-sd-text"
    >
      <div className="flex items-center gap-2.5">
        <AlertTriangle className="h-4 w-4 shrink-0 text-sd-neg" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded border border-sd-neg/40 bg-sd-surface px-3 py-1 text-xs font-medium text-sd-text hover:bg-sd-surface-2 transition"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </button>
      )}
    </div>
  );
}

export function LoadingSkeleton({ label }: { label: string }) {
  return (
    <div aria-live="polite" className="py-8 space-y-5">
      <div className="flex items-center gap-2.5 text-sm text-sd-muted">
        <span className="h-2 w-2 rounded-full bg-sd-info animate-pulse" aria-hidden="true" />
        <span>{label}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 border-y border-sd-border py-5">
        <div className="h-12 rounded bg-sd-surface animate-pulse" />
        <div className="h-12 rounded bg-sd-surface animate-pulse" />
        <div className="h-12 rounded bg-sd-surface animate-pulse" />
      </div>
      <div className="h-24 rounded bg-sd-surface animate-pulse" />
    </div>
  );
}
