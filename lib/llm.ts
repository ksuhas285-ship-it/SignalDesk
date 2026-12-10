export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export const DEFAULT_LLM_MODEL = 'openai/gpt-oss-120b';

export interface LlmRuntimeStatus {
  configured: boolean;
  model: string;
  live_verified: boolean;
  last_live_success_at: string | null;
  last_live_error: string | null;
  mode: 'live_verified' | 'configured_unverified' | 'safe';
}

let lastLiveSuccessAt: string | null = null;
let lastLiveError: string | null = null;

export function getEffectiveLlmModel(): string {
  const configured = process.env.LLM_MODEL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_LLM_MODEL;
}

export function getLlmRuntimeStatus(): LlmRuntimeStatus {
  const configured = Boolean(process.env.LLM_API_KEY?.trim());
  const liveVerified = configured && lastLiveSuccessAt !== null && lastLiveError === null;
  const mode: LlmRuntimeStatus['mode'] = !configured
    ? 'safe'
    : liveVerified
    ? 'live_verified'
    : 'configured_unverified';
  return {
    configured,
    model: getEffectiveLlmModel(),
    live_verified: liveVerified,
    last_live_success_at: lastLiveSuccessAt,
    last_live_error: lastLiveError,
    mode,
  };
}

export function resetLlmRuntimeStatusForTests(): void {
  lastLiveSuccessAt = null;
  lastLiveError = null;
}

export async function callStructuredLLM<T>(
  messages: ChatMessage[],
  fallbackFn: () => T
): Promise<{ data: T; mode: 'live' | 'safe' }> {
  const apiKey = process.env.LLM_API_KEY?.trim();
  if (!apiKey) return { data: fallbackFn(), mode: 'safe' };

  const baseUrl = (process.env.LLM_BASE_URL?.trim() || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
  const model = getEffectiveLlmModel();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.15,
        response_format: { type: 'json_object' },
        messages,
      }),
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!response.ok) {
      lastLiveError = `http_${response.status}`;
      return { data: fallbackFn(), mode: 'safe' };
    }
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object') {
      lastLiveError = 'invalid_provider_envelope';
      return { data: fallbackFn(), mode: 'safe' };
    }
    const choices = (payload as { choices?: Array<{ message?: { content?: unknown } }> }).choices;
    const rawContent = choices?.[0]?.message?.content;
    if (typeof rawContent !== 'string' || rawContent.length === 0 || rawContent.length > 100_000) {
      lastLiveError = 'empty_or_oversized_content';
      return { data: fallbackFn(), mode: 'safe' };
    }
    try {
      const parsed: unknown = JSON.parse(rawContent);
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed) ||
        Object.getPrototypeOf(parsed) !== Object.prototype
      ) {
        lastLiveError = 'non_plain_object_json';
        return { data: fallbackFn(), mode: 'safe' };
      }
      lastLiveSuccessAt = new Date().toISOString();
      lastLiveError = null;
      return { data: parsed as T, mode: 'live' };
    } catch {
      lastLiveError = 'malformed_json';
      return { data: fallbackFn(), mode: 'safe' };
    }
  } catch {
    lastLiveError = 'timeout_or_network_error';
    return { data: fallbackFn(), mode: 'safe' };
  } finally {
    clearTimeout(timer);
  }
}
