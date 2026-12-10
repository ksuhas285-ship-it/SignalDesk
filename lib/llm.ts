import { recordLLMCall } from './metrics';

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export interface LLMCallResult<T> {
  data: T;
  mode: 'live' | 'safe';
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
}

export async function callStructuredLLM<T>(
  messages: ChatMessage[],
  fallbackFn: () => T
): Promise<LLMCallResult<T>> {
  const apiKey = process.env.LLM_API_KEY?.trim();
  const baseUrl = (process.env.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
  const model = process.env.LLM_MODEL || 'llama-3.3-70b-versatile';
  if (!apiKey) {
    recordLLMCall({ mode: 'safe', latencyMs: 0, model, baseUrl });
    return { data: fallbackFn(), mode: 'safe', tokensIn: 0, tokensOut: 0, latencyMs: 0 };
  }

  let parsedData: T | undefined;
  let hasParsedData = false;
  let totalLatencyMs = 0;
  let tokensIn = 0;
  let tokensOut = 0;
  let httpError = false;
  let parseError = false;

  for (let attempt = 0; attempt < 2 && !hasParsedData; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const started = Date.now();
    let retry = false;
    let retryDelayMs = 250;
    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          temperature: 0.15,
          response_format: { type: 'json_object' },
          messages,
        }),
        signal: controller.signal,
        cache: 'no-store',
      });

      if (response.status === 429 && attempt === 0) {
        httpError = true;
        const retryAfter = response.headers.get('retry-after');
        const retryAfterSeconds = retryAfter ? Number(retryAfter) : Number.NaN;
        const retryAfterDateMs = retryAfter ? Date.parse(retryAfter) : Number.NaN;
        const requestedDelayMs = Number.isFinite(retryAfterSeconds)
          ? retryAfterSeconds * 1000
          : Number.isFinite(retryAfterDateMs)
          ? retryAfterDateMs - Date.now()
          : 500;
        // Do not retry earlier than the provider requested. If its requested
        // wait exceeds our bounded latency budget, fall back safely instead.
        retry = requestedDelayMs <= 2500;
        if (retry) retryDelayMs = Math.max(250, requestedDelayMs);
        await response.text().catch(() => '');
      } else if (!response.ok) {
        httpError = true;
      } else {
        const payload = (await response.json()) as {
          choices?: { message?: { content?: string } }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        tokensIn += Number(payload.usage?.prompt_tokens ?? 0);
        tokensOut += Number(payload.usage?.completion_tokens ?? 0);
        const content = payload.choices?.[0]?.message?.content;
        if (!content) {
          parseError = true;
        } else {
          try {
            parsedData = JSON.parse(content) as T;
            hasParsedData = true;
          } catch {
            parseError = true;
          }
        }
      }
    } catch {
      httpError = true;
      retry = attempt === 0;
    } finally {
      clearTimeout(timer);
      totalLatencyMs += Date.now() - started;
    }
    if (!retry) break;
    await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
  }

  const mode = hasParsedData ? 'live' : 'safe';
  recordLLMCall({ mode, latencyMs: totalLatencyMs, tokensIn, tokensOut, httpError, parseError, model, baseUrl });
  return hasParsedData
    ? { data: parsedData as T, mode: 'live', tokensIn, tokensOut, latencyMs: totalLatencyMs }
    : { data: fallbackFn(), mode: 'safe', tokensIn, tokensOut, latencyMs: totalLatencyMs };
}
