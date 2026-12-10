'use client';

import React, { useEffect, useRef } from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { FullAnalysisResult } from '@/lib/agents';
import { StatusIndicator } from './primitives';
import type { InspectedCitationState } from './types';

interface SourceInspectorDrawerProps {
  inspectedDoc: InspectedCitationState | null;
  loadingDoc: boolean;
  analysis: FullAnalysisResult | null;
  onClose: () => void;
}

export default function SourceInspectorDrawer({
  inspectedDoc,
  loadingDoc,
  analysis,
  onClose,
}: SourceInspectorDrawerProps) {
  const isOpen = Boolean(inspectedDoc || loadingDoc);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && drawerRef.current) {
        const focusables = drawerRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Source Document Inspector"
      className="fixed inset-0 z-50 flex justify-end"
    >
      <div className="fixed inset-0 bg-black/75" onClick={onClose} aria-hidden="true" />
      <div
        ref={drawerRef}
        className="relative z-10 w-full max-w-xl bg-sd-surface border-l border-sd-border h-full overflow-y-auto p-6 space-y-6"
      >
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-sd-border">
          <div className="min-w-0">
            <div className="text-xs text-sd-muted">Forensic Source Inspector</div>
            <div className="font-mono text-base font-semibold text-sd-text truncate mt-0.5">
              {loadingDoc ? 'Loading document...' : inspectedDoc?.doc.doc_id}
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close document inspector"
            className="rounded-md border border-sd-border bg-sd-surface-2 p-1.5 text-sd-muted hover:text-sd-text transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {inspectedDoc &&
          (() => {
            const prov = inspectedDoc.doc.provenance;
            const fresh = inspectedDoc.doc.freshness ?? inspectedDoc.claim?.freshness;
            const admission =
              inspectedDoc.doc.admission ??
              analysis?.admission_decisions?.[inspectedDoc.doc.doc_id];
            const trustState =
              admission?.trustState ??
              prov?.trustState ??
              inspectedDoc.doc.trust_state ??
              'UNTRUSTED';
            const isRejected = admission
              ? !admission.accepted
              : inspectedDoc.claim
              ? !inspectedDoc.claim.ok
              : false;
            const rejectionBanner =
              inspectedDoc.claim?.rejection_banner ?? admission?.rejectionBanner;
            const docConflicts = (analysis?.conflicts ?? []).filter(
              (c) =>
                c.sourceA.docId === inspectedDoc.doc.doc_id ||
                c.sourceB.docId === inspectedDoc.doc.doc_id
            );

            const fullText = inspectedDoc.doc.text;
            let qStart = inspectedDoc.claim?.quote_start ?? null;
            let qEnd = inspectedDoc.claim?.quote_end ?? null;
            if ((qStart === null || qEnd === null) && inspectedDoc.highlightQuote) {
              const idx = fullText.indexOf(inspectedDoc.highlightQuote);
              if (idx >= 0) {
                qStart = idx;
                qEnd = idx + inspectedDoc.highlightQuote.length;
              }
            }
            const hasOffsets =
              qStart !== null &&
              qEnd !== null &&
              qStart >= 0 &&
              qEnd > qStart &&
              qEnd <= fullText.length;

            return (
              <div className="space-y-6 text-sm">
                {isRejected && rejectionBanner && (
                  <div className="border-l-2 border-sd-neg bg-sd-neg/10 px-3.5 py-2.5 font-mono text-xs text-sd-neg">
                    {rejectionBanner}
                  </div>
                )}

                {docConflicts.length > 0 && (
                  <div className="border-l-2 border-sd-warn bg-sd-warn/10 px-3.5 py-2.5 space-y-1.5">
                    <div className="text-xs font-semibold text-sd-warn">
                      Cross-Source Conflict Detected
                    </div>
                    {docConflicts.map((c) => (
                      <div key={c.conflictId} className="text-xs text-sd-text space-y-0.5">
                        <div>
                          {c.entity} · {c.metric} ({c.reportingPeriod ?? 'period unspecified'})
                        </div>
                        <div className="font-mono text-sd-muted">
                          {c.sourceA.docId} ({c.sourceA.value} {c.sourceA.unit}) vs{' '}
                          {c.sourceB.docId} ({c.sourceB.value} {c.sourceB.unit}) —{' '}
                          {c.resolutionStatus}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Open Provenance Metadata Grid */}
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 pb-5 border-b border-sd-border-subtle">
                  <div>
                    <dt className="text-xs text-sd-muted">Issuer</dt>
                    <dd className="mt-0.5 font-mono text-sm text-sd-text">
                      {prov?.issuer ?? inspectedDoc.doc.company ?? 'MACRO'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-sd-muted">Trust State</dt>
                    <dd className="mt-1">
                      <StatusIndicator
                        label={trustState}
                        tone={isRejected ? 'negative' : 'positive'}
                        mono
                      />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-sd-muted">Source Name</dt>
                    <dd className="mt-0.5 text-sm text-sd-text">
                      {prov?.publisher ?? inspectedDoc.doc.source}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-sd-muted">Trust Tier</dt>
                    <dd className="mt-0.5 font-mono text-sm text-sd-text">
                      Tier {inspectedDoc.doc.trust_tier}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-sd-muted">Published</dt>
                    <dd className="mt-0.5 font-mono text-sm text-sd-text">
                      {prov?.publicationDate ?? inspectedDoc.doc.date}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-sd-muted">Reporting Period</dt>
                    <dd className="mt-0.5 font-mono text-sm text-sd-text">
                      {fresh?.reportingPeriod ?? prov?.reportingPeriod ?? 'Not specified'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-sd-muted">Freshness</dt>
                    <dd
                      className={`mt-0.5 font-mono text-xs ${
                        fresh?.suitableForCurrentClaim === false ? 'text-sd-warn' : 'text-sd-pos'
                      }`}
                    >
                      {fresh
                        ? `${fresh.freshnessState} (${fresh.temporalClassification})`
                        : 'Unassessed'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-sd-muted">Content Integrity</dt>
                    <dd
                      className={`mt-0.5 font-mono text-xs ${
                        prov?.contentIntegrityStatus === 'MODIFIED'
                          ? 'text-sd-neg'
                          : 'text-sd-pos'
                      }`}
                    >
                      {prov?.contentIntegrityStatus ?? 'UNVERIFIED'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-sd-muted">Retrieved At</dt>
                    <dd className="mt-0.5 font-mono text-xs text-sd-text">
                      {prov?.retrievalTimestamp ?? 'Corpus snapshot'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2 truncate">
                    <dt className="text-xs text-sd-muted">SHA-256</dt>
                    <dd className="mt-0.5 font-mono text-xs text-sd-muted">
                      {prov?.contentHash ? `${prov.contentHash.slice(0, 32)}...` : 'Unavailable'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2 break-all">
                    <dt className="text-xs text-sd-muted">Canonical URL</dt>
                    <dd className="mt-0.5">
                      {prov?.canonicalUrl ? (
                        <a
                          href={prov.canonicalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs text-sd-info hover:underline"
                        >
                          {prov.canonicalUrl}
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-xs text-sd-muted">
                          Curated snapshot (no external URL)
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>

                {/* Claim Verification Checks */}
                {inspectedDoc.claim?.verification_checks && (
                  <div className="pb-5 border-b border-sd-border-subtle space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-sd-muted">
                        Claim Verification Checks
                      </span>
                      <StatusIndicator
                        label={inspectedDoc.claim.status ?? 'CHECKED'}
                        tone={inspectedDoc.claim.ok ? 'positive' : 'negative'}
                        mono
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 font-mono text-xs">
                      {[
                        ['Exact Quote', inspectedDoc.claim.verification_checks.exactQuote],
                        ['Entity Match', inspectedDoc.claim.verification_checks.entityMatch],
                        ['Metric Match', inspectedDoc.claim.verification_checks.metricMatch],
                        ['Numeric / Unit', inspectedDoc.claim.verification_checks.numericMatch],
                        ['Polarity', inspectedDoc.claim.verification_checks.polarityMatch],
                        ['Temporal', inspectedDoc.claim.verification_checks.temporalMatch],
                      ].map(([label, ok]) => (
                        <div
                          key={String(label)}
                          className="flex items-center justify-between py-1 border-b border-sd-border-subtle/60"
                        >
                          <span className="text-sd-muted">{String(label)}</span>
                          <span className={ok ? 'text-sd-pos' : 'text-sd-neg'}>
                            {ok ? 'PASS' : 'FAIL'}
                          </span>
                        </div>
                      ))}
                    </div>
                    {inspectedDoc.claim.structured && (
                      <div className="font-mono text-xs text-sd-muted">
                        Parsed: entity={inspectedDoc.claim.structured.entity}, metric=
                        {inspectedDoc.claim.structured.metric ?? 'n/a'}, value=
                        {inspectedDoc.claim.structured.value ?? 'n/a'}{' '}
                        {inspectedDoc.claim.structured.unit ?? ''}{' '}
                        {inspectedDoc.claim.structured.currency ?? ''}
                      </div>
                    )}
                  </div>
                )}

                {/* Admission Decision */}
                {admission && (
                  <div className="pb-5 border-b border-sd-border-subtle space-y-1">
                    <div className="text-xs font-medium text-sd-muted">
                      Admission Decision ({admission.permittedUse})
                    </div>
                    <p className="text-sm text-sd-text leading-relaxed">{admission.reason}</p>
                    <div className="font-mono text-[10px] text-sd-muted">
                      Audit ID: {admission.auditEventId}
                    </div>
                  </div>
                )}

                {/* Cited Passage */}
                {inspectedDoc.highlightQuote && (
                  <div className="border-l-2 border-sd-info pl-3.5 space-y-1">
                    <div className="font-mono text-xs text-sd-info">
                      Cited Passage {hasOffsets ? `(chars ${qStart}–${qEnd})` : ''}
                    </div>
                    <p className="text-sm text-sd-text leading-relaxed">
                      &ldquo;{inspectedDoc.highlightQuote}&rdquo;
                    </p>
                  </div>
                )}

                {/* Full Document Text */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-sd-muted">Full Document Text</div>
                  <p className="rounded-md bg-sd-bg p-4 text-sm leading-relaxed text-sd-text whitespace-pre-wrap">
                    {hasOffsets ? (
                      <>
                        {fullText.slice(0, qStart!)}
                        <mark className="bg-sd-info/25 text-sd-text px-0.5 rounded">
                          {fullText.slice(qStart!, qEnd!)}
                        </mark>
                        {fullText.slice(qEnd!)}
                      </>
                    ) : (
                      fullText
                    )}
                  </p>
                </div>
              </div>
            );
          })()}
      </div>
    </div>
  );
}
