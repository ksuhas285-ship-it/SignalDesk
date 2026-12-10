'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Menu,
  PieChart,
  RefreshCw,
  Scale,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import { StatusIndicator } from './primitives';
import type { HealthMode, WorkspaceId } from './types';

interface NavItem {
  id: WorkspaceId;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'research',
    label: 'Research Desk',
    subtitle: 'Thesis, Council & Evidence',
    icon: Scale,
  },
  {
    id: 'shock',
    label: 'Market Shock',
    subtitle: 'Provenance Gate & Guard',
    icon: Zap,
  },
  {
    id: 'portfolio',
    label: 'Portfolio & Risk',
    subtitle: 'Allocation, VaR & Stress',
    icon: PieChart,
  },
  {
    id: 'calibration',
    label: 'Calibration & Audit',
    subtitle: 'Walk-Forward Gate & Brier',
    icon: ShieldCheck,
  },
];

interface AppShellProps {
  activeTab: WorkspaceId;
  onSelectTab: (tab: WorkspaceId) => void;
  selectedTicker: string;
  healthMode: HealthMode;
  analysisMode?: 'live' | 'safe';
  loadingAnalysis: boolean;
  onRerunAnalysis: () => void;
  pulseStrip?: React.ReactNode;
  children: React.ReactNode;
}

export default function AppShell({
  activeTab,
  onSelectTab,
  selectedTicker,
  healthMode,
  analysisMode,
  loadingAnalysis,
  onRerunAnalysis,
  pulseStrip,
  children,
}: AppShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mobileCloseRef = useRef<HTMLButtonElement | null>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!mobileNavOpen) return;
    mobileCloseRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
        mobileTriggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);

  const effectiveLlm =
    analysisMode === 'live' || healthMode === 'live_verified'
      ? { label: 'LLM: Live Verified', tone: 'positive' as const }
      : healthMode === 'configured_unverified'
      ? { label: 'LLM: Configured', tone: 'warning' as const }
      : { label: 'LLM: Safe Mode', tone: 'neutral' as const };

  const renderNav = (onChoose?: () => void) => (
    <nav aria-label="SignalDesk Workspaces" className="space-y-1">
      <div className="px-2.5 pb-2 text-xs font-medium text-sd-muted">Workspaces</div>
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onSelectTab(item.id);
              onChoose?.();
            }}
            aria-current={active ? 'page' : undefined}
            className={`w-full flex items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition border-l-2 ${
              active
                ? 'border-l-sd-info bg-sd-surface text-sd-text'
                : 'border-l-transparent text-sd-muted hover:bg-sd-surface/60 hover:text-sd-text'
            }`}
          >
            <Icon
              className={`h-4 w-4 mt-0.5 shrink-0 ${
                active ? 'text-sd-info' : 'text-sd-muted'
              }`}
              aria-hidden="true"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium leading-snug">{item.label}</span>
              <span className="block text-xs text-sd-muted leading-snug">{item.subtitle}</span>
            </span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex flex-col bg-sd-bg text-sd-text">
      {/* Compact Institutional Topbar */}
      <header className="sticky top-0 z-30 h-13 border-b border-sd-border bg-sd-bg/95 backdrop-blur-sm">
        <div className="h-full max-w-[1440px] mx-auto px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={mobileTriggerRef}
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open workspace navigation"
              className="lg:hidden rounded-md border border-sd-border bg-sd-surface p-1.5 text-sd-muted hover:text-sd-text"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <Activity className="h-4 w-4 text-sd-info shrink-0" aria-hidden="true" />
              <div className="flex items-baseline gap-2.5 truncate">
                <span className="font-display text-sm font-semibold tracking-tight text-sd-text">
                  SignalDesk
                </span>
                <span className="hidden sm:inline text-xs text-sd-muted">
                  Indian Equity Research Terminal
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-2">
              <StatusIndicator label={`NSE · ${selectedTicker}`} tone="info" mono />
              <StatusIndicator label="Provenance Gate Active" tone="positive" dot />
              <StatusIndicator
                label={effectiveLlm.label}
                tone={effectiveLlm.tone}
                dot
                title="Distinguishes verified live LLM responses from configured-but-untested credentials and deterministic safe mode"
              />
            </div>

            <button
              type="button"
              onClick={onRerunAnalysis}
              disabled={loadingAnalysis}
              className="inline-flex items-center gap-1.5 rounded-md border border-sd-border bg-sd-surface px-2.5 py-1.5 text-xs font-medium text-sd-text hover:bg-sd-surface-2 disabled:opacity-50 transition"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-sd-muted ${loadingAnalysis ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Rerun</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation"
          className="fixed inset-0 z-40 lg:hidden flex"
        >
          <div
            className="fixed inset-0 bg-black/75"
            onClick={() => {
              setMobileNavOpen(false);
              mobileTriggerRef.current?.focus();
            }}
            aria-hidden="true"
          />
          <div className="relative z-10 w-68 max-w-[82vw] h-full bg-sd-bg border-r border-sd-border p-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-sd-border">
                <span className="font-display text-sm font-semibold text-sd-text">
                  SignalDesk
                </span>
                <button
                  ref={mobileCloseRef}
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    mobileTriggerRef.current?.focus();
                  }}
                  aria-label="Close navigation"
                  className="rounded p-1 text-sd-muted hover:text-sd-text"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {renderNav(() => setMobileNavOpen(false))}
            </div>
            <div className="pt-3 border-t border-sd-border space-y-1.5">
              <StatusIndicator label={effectiveLlm.label} tone={effectiveLlm.tone} dot />
            </div>
          </div>
        </div>
      )}

      {/* Workspace Body: Left Sidebar + Main Canvas */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto flex">
        <aside className="hidden lg:flex lg:w-[232px] lg:shrink-0 flex-col justify-between border-r border-sd-border px-3 py-6">
          {renderNav()}

          <div className="pt-4 border-t border-sd-border-subtle px-2 space-y-2 text-xs text-sd-muted">
            <p className="leading-relaxed">
              Tier-4 social and manual inputs are quarantined pre-debate and cannot mutate committed
              probabilities.
            </p>
            <div className="pt-1 font-mono text-[10px] text-sd-muted">
              19 NSE equities · Snapshot + RSS
            </div>
          </div>
        </aside>

        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-10 py-6 space-y-7">
          {pulseStrip}
          {children}
        </main>
      </div>

      {/* Compliance Footer */}
      <footer className="border-t border-sd-border bg-sd-bg px-4 lg:px-6 py-3.5">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-sd-muted">
          <div>
            <span className="font-semibold text-sd-text">Educational &amp; Research Use Only:</span>{' '}
            SignalDesk is not a SEBI-registered investment advisor. Paper allocations carry no
            guaranteed returns.
          </div>
          <div className="font-mono text-[10px] text-sd-muted">
            NSE / Yahoo Finance Snapshot &amp; Google News India RSS
          </div>
        </div>
      </footer>
    </div>
  );
}
