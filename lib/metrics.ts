export type PipelineStage = 'guard' | 'search' | 'verify' | 'synthesis';

export interface RuntimeMetrics {
  calls: number;
  live_successes: number;
  safe_fallbacks: number;
  http_errors: number;
  parse_errors: number;
  tokens_in: number;
  tokens_out: number;
  latency_ms_total: number;
  latency_ms_max: number;
  last_call_at: string | null;
  model: string;
  provider_host: string;
  estimated_cost_usd: number | null;
  estimated_cost_inr: number | null;
  cost_basis: string;
  pipeline_stages: Record<PipelineStage, { avg_ms: number; last_ms: number; samples: number }>;
  claim_counts: { extracted: number; verified: number; blocked: number };
}

const USD_TO_INR = 84.5;

const pipelineState: Record<PipelineStage, { totalMs: number; lastMs: number; samples: number }> = {
  guard: { totalMs: 0, lastMs: 0, samples: 0 },
  search: { totalMs: 0, lastMs: 0, samples: 0 },
  verify: { totalMs: 0, lastMs: 0, samples: 0 },
  synthesis: { totalMs: 0, lastMs: 0, samples: 0 },
};
const claimState = { extracted: 0, verified: 0, blocked: 0 };

export function recordPipelineStage(stage: PipelineStage, latencyMs: number): void {
  if (!Number.isFinite(latencyMs) || latencyMs < 0) return;
  const current = pipelineState[stage];
  current.totalMs += latencyMs;
  current.lastMs = latencyMs;
  current.samples += 1;
}

export function recordClaimVerification(extracted: number, verified: number): void {
  const safeExtracted = Math.max(0, Math.floor(extracted));
  const safeVerified = Math.max(0, Math.min(safeExtracted, Math.floor(verified)));
  claimState.extracted += safeExtracted;
  claimState.verified += safeVerified;
  claimState.blocked += safeExtracted - safeVerified;
}

const state: RuntimeMetrics = {
  calls: 0,
  live_successes: 0,
  safe_fallbacks: 0,
  http_errors: 0,
  parse_errors: 0,
  tokens_in: 0,
  tokens_out: 0,
  latency_ms_total: 0,
  latency_ms_max: 0,
  last_call_at: null,
  model: 'deterministic-safe',
  provider_host: 'local-safe-mode',
  estimated_cost_usd: 0,
  estimated_cost_inr: 0,
  cost_basis: 'deterministic-safe (zero LLM cost)',
  pipeline_stages: {
    guard: { avg_ms: 0, last_ms: 0, samples: 0 },
    search: { avg_ms: 0, last_ms: 0, samples: 0 },
    verify: { avg_ms: 0, last_ms: 0, samples: 0 },
    synthesis: { avg_ms: 0, last_ms: 0, samples: 0 },
  },
  claim_counts: claimState,
};

function resolveRates(model: string): { input: number; output: number; basis: string } {
  const envIn = Number(process.env.LLM_INPUT_USD_PER_1M);
  const envOut = Number(process.env.LLM_OUTPUT_USD_PER_1M);
  if (Number.isFinite(envIn) && Number.isFinite(envOut) && envIn >= 0 && envOut >= 0 && process.env.LLM_INPUT_USD_PER_1M) {
    return { input: envIn, output: envOut, basis: 'configured env rates' };
  }
  const m = model.toLowerCase();
  if (m.includes('llama-3.3-70b') || m.includes('groq')) {
    return { input: 0.59, output: 0.79, basis: 'reference Groq Llama-3.3-70B rate ($0.59/$0.79 per 1M)' };
  }
  if (m.includes('gpt-4o-mini') || m.includes('gemini-2.5-flash') || m.includes('flash')) {
    return { input: 0.15, output: 0.60, basis: 'reference fast-tier rate ($0.15/$0.60 per 1M)' };
  }
  return { input: 0.50, output: 1.50, basis: 'reference standard-tier rate ($0.50/$1.50 per 1M)' };
}

export function recordLLMCall(input: {
  mode: 'live' | 'safe';
  latencyMs: number;
  tokensIn?: number;
  tokensOut?: number;
  httpError?: boolean;
  parseError?: boolean;
  model: string;
  baseUrl: string;
}): void {
  state.calls += 1;
  if (input.mode === 'live') state.live_successes += 1;
  else state.safe_fallbacks += 1;
  if (input.httpError) state.http_errors += 1;
  if (input.parseError) state.parse_errors += 1;
  const tokensIn = Math.max(0, input.tokensIn ?? 0);
  const tokensOut = Math.max(0, input.tokensOut ?? 0);
  state.tokens_in += tokensIn;
  state.tokens_out += tokensOut;
  state.latency_ms_total += Math.max(0, input.latencyMs);
  state.latency_ms_max = Math.max(state.latency_ms_max, input.latencyMs);
  state.last_call_at = new Date().toISOString();
  state.model = input.model;
  try { state.provider_host = new URL(input.baseUrl).host; } catch { state.provider_host = 'configured custom endpoint'; }

  if (input.mode === 'live' && (tokensIn > 0 || tokensOut > 0)) {
    const rates = resolveRates(input.model);
    const callCostUsd = (tokensIn * rates.input + tokensOut * rates.output) / 1_000_000;
    state.estimated_cost_usd = Number(((state.estimated_cost_usd ?? 0) + callCostUsd).toFixed(6));
    state.estimated_cost_inr = Number(((state.estimated_cost_usd ?? 0) * USD_TO_INR).toFixed(4));
    state.cost_basis = rates.basis;
  } else if (state.live_successes === 0) {
    state.estimated_cost_usd = 0;
    state.estimated_cost_inr = 0;
    state.cost_basis = 'deterministic-safe (zero LLM cost)';
  }
}

export function getRuntimeMetrics(): RuntimeMetrics & { latency_ms_avg: number; note: string } {
  return {
    ...state,
    latency_ms_avg: state.calls ? Math.round(state.latency_ms_total / state.calls) : 0,
    pipeline_stages: Object.fromEntries(Object.entries(pipelineState).map(([key, value]) => [key, {
      avg_ms: value.samples ? Math.round((value.totalMs / value.samples) * 100) / 100 : 0,
      last_ms: Math.round(value.lastMs * 100) / 100,
      samples: value.samples,
    }])) as RuntimeMetrics['pipeline_stages'],
    claim_counts: { ...claimState },
    note: `Estimated via ${state.cost_basis}. Set LLM_INPUT_USD_PER_1M & LLM_OUTPUT_USD_PER_1M for exact contract billing.`,
  };
}
