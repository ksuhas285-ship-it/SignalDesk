import type { VerificationMetricsSnapshot } from './types';

interface MetricsState {
  verificationCalls: number;
  verificationFailures: number;
  totalVerificationLatencyMs: number;
  externalFetches: number;
  totalExternalFetchLatencyMs: number;
  cacheHits: number;
  cacheMisses: number;
  rejectedSourceCount: number;
  quarantinedSourceCount: number;
  apiErrorCount: number;
  llmCallsAvoided: number;
}

const state: MetricsState = {
  verificationCalls: 0,
  verificationFailures: 0,
  totalVerificationLatencyMs: 0,
  externalFetches: 0,
  totalExternalFetchLatencyMs: 0,
  cacheHits: 0,
  cacheMisses: 0,
  rejectedSourceCount: 0,
  quarantinedSourceCount: 0,
  apiErrorCount: 0,
  llmCallsAvoided: 0,
};

export function recordVerification(latencyMs: number, passed: boolean): void {
  state.verificationCalls++;
  state.totalVerificationLatencyMs += Math.max(0, latencyMs);
  if (!passed) state.verificationFailures++;
}

export function recordExternalFetch(latencyMs: number): void {
  state.externalFetches++;
  state.totalExternalFetchLatencyMs += Math.max(0, latencyMs);
}

export function recordCacheAccess(hit: boolean): void {
  if (hit) state.cacheHits++;
  else state.cacheMisses++;
}

export function recordRejectedSource(): void {
  state.rejectedSourceCount++;
}

export function recordQuarantinedSource(): void {
  state.quarantinedSourceCount++;
}

export function recordApiError(): void {
  state.apiErrorCount++;
}

export function recordLlmCallsAvoided(count = 1): void {
  state.llmCallsAvoided += Math.max(0, count);
}

export function getVerificationMetricsSnapshot(): VerificationMetricsSnapshot {
  const cacheTotal = state.cacheHits + state.cacheMisses;
  return {
    verificationCalls: state.verificationCalls,
    verificationFailures: state.verificationFailures,
    avgVerificationLatencyMs:
      state.verificationCalls === 0
        ? 0
        : Number((state.totalVerificationLatencyMs / state.verificationCalls).toFixed(3)),
    externalFetches: state.externalFetches,
    avgExternalFetchLatencyMs:
      state.externalFetches === 0
        ? 0
        : Number((state.totalExternalFetchLatencyMs / state.externalFetches).toFixed(3)),
    cacheHits: state.cacheHits,
    cacheMisses: state.cacheMisses,
    cacheHitRatio: cacheTotal === 0 ? 0 : Number((state.cacheHits / cacheTotal).toFixed(4)),
    rejectedSourceCount: state.rejectedSourceCount,
    quarantinedSourceCount: state.quarantinedSourceCount,
    apiErrorCount: state.apiErrorCount,
    llmCallsAvoided: state.llmCallsAvoided,
  };
}

export function resetVerificationMetrics(): void {
  state.verificationCalls = 0;
  state.verificationFailures = 0;
  state.totalVerificationLatencyMs = 0;
  state.externalFetches = 0;
  state.totalExternalFetchLatencyMs = 0;
  state.cacheHits = 0;
  state.cacheMisses = 0;
  state.rejectedSourceCount = 0;
  state.quarantinedSourceCount = 0;
  state.apiErrorCount = 0;
  state.llmCallsAvoided = 0;
}
