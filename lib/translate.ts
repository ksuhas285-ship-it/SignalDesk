export type SupportedLanguage = 'en' | 'hi' | 'kn' | 'mr';

export const SUPPORTED_LANGUAGES: ReadonlyArray<SupportedLanguage> = ['en', 'hi', 'kn', 'mr'];
const MAX_CACHE_ENTRIES = 500;
const MAX_TRANSLATION_CHARS = 12_000;
const CHUNK_LIMIT = 1_100;
const TRANSLATE_ENDPOINT = 'https://translate.googleapis.com/translate_a/single';

const cache = new Map<string, string>();

const PROTECTED_PATTERN = /\[DOC-[A-Z0-9_-]+\]|\b(?:RELIANCE|TCS|HDFCBANK|ICICIBANK|INFY|BHARTIARTL|SBIN|LICI|ITC|HINDUNILVR|BAJFINANCE|HCLTECH|MARUTI|SUNPHARMA|ADANIENT|KOTAKBANK|TITAN|ULTRACEMCO|TATAMOTORS|LT|NIFTYBANK|NIFTY50)(?:\.NS)?\b|(?:₹|\$)\s?-?\d[\d,]*(?:\.\d+)?|\b(?:Nifty\s?50|Sensex|NIFTY|RBI|MPC|repo rate|EBITDA|YoY|QoQ|FII|DII|SEBI|NSE|BSE|VaR|CVaR)\b|(?<![A-Za-z0-9])[-+]?\d[\d,]*(?:\.\d+)?(?:\s?(?:%|bps?|basis points?))?(?![A-Za-z0-9])/gi;

function touchCache(key: string, value?: string): string | undefined {
  const existing = cache.get(key);
  if (existing !== undefined) {
    cache.delete(key);
    cache.set(key, existing);
    return existing;
  }
  if (value !== undefined) {
    cache.set(key, value);
    while (cache.size > MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }
  return undefined;
}

export function getTranslationCacheSize(): number {
  return cache.size;
}

export function clearTranslationCache(): void {
  cache.clear();
}

export function maskProtectedTokens(input: string): { masked: string; tokens: Map<string, string> } {
  const tokens = new Map<string, string>();
  let index = 0;
  const masked = input.replace(PROTECTED_PATTERN, (match) => {
    const token = `ZXQKEEP${String(index).padStart(4, '0')}QXZ`;
    tokens.set(token, match);
    index += 1;
    return token;
  });
  return { masked, tokens };
}

export function restoreProtectedTokens(input: string, tokens: Map<string, string>): string {
  let output = input;
  for (const [token, value] of tokens) {
    output = output.replaceAll(token, value);
  }
  return output;
}

export function assertProtectedTokenIntegrity(input: string, tokens: Map<string, string>): void {
  const expectedTokens = [...tokens.keys()];
  const actualTokens = input.match(/ZXQKEEP\d{4}QXZ/g) ?? [];
  if (actualTokens.length !== expectedTokens.length || actualTokens.some((token, index) => token !== expectedTokens[index])) {
    throw new Error('PROTECTED_TOKEN_INTEGRITY: translation provider removed, duplicated, or reordered a protected citation, ticker, numeric, or market token');
  }
}

function splitAtSafeBoundary(value: string, maxChars: number): string[] {
  const chunks: string[] = [];
  let remaining = value.trim();
  while (remaining.length > maxChars) {
    let split = remaining.lastIndexOf(' ', maxChars);
    if (split < Math.floor(maxChars * 0.55)) split = remaining.indexOf(' ', maxChars);
    if (split < 1 || split > remaining.length - 1) split = maxChars;
    // Never cut a sentinel in half; the provider must see each protected token atomically.
    const tokenStart = remaining.lastIndexOf('ZXQKEEP', split);
    if (tokenStart >= 0) {
      const tokenEndAt = remaining.indexOf('QXZ', tokenStart);
      const tokenEnd = tokenEndAt >= 0 ? tokenEndAt + 3 : -1;
      if (tokenEnd > split) split = tokenStart > 0 ? tokenStart : tokenEnd;
    }
    chunks.push(remaining.slice(0, split).trim());
    remaining = remaining.slice(split).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

function parseGoogleTranslation(payload: unknown): string {
  if (!Array.isArray(payload) || !Array.isArray(payload[0])) {
    throw new Error('Translation provider returned an unexpected response');
  }
  const translated = (payload[0] as unknown[])
    .map((segment) => Array.isArray(segment) && typeof segment[0] === 'string' ? segment[0] : '')
    .join('');
  if (!translated.trim()) throw new Error('Translation provider returned empty text');
  return translated;
}

async function translateChunk(chunk: string, language: Exclude<SupportedLanguage, 'en'>): Promise<string> {
  const key = `${language}:${chunk}`;
  const cached = touchCache(key);
  if (cached !== undefined) return cached;

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const url = new URL(TRANSLATE_ENDPOINT);
      url.searchParams.set('client', 'gtx');
      url.searchParams.set('sl', 'en');
      url.searchParams.set('tl', language);
      url.searchParams.set('dt', 't');
      url.searchParams.set('q', chunk);
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'SignalDesk/1.0 (translation)' },
        cache: 'no-store',
      });
      if (!response.ok) {
        if (attempt === 0 && (response.status === 429 || response.status >= 500)) {
          await new Promise((resolve) => setTimeout(resolve, 350));
          continue;
        }
        throw new Error(`Translation provider returned HTTP ${response.status}`);
      }
      const translated = parseGoogleTranslation(await response.json());
      touchCache(key, translated);
      return translated;
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 250));
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Translation failed');
}

export async function translateText(input: string, language: SupportedLanguage): Promise<string> {
  if (typeof input !== 'string' || input.length > MAX_TRANSLATION_CHARS) {
    throw new Error(`Text must be a string of at most ${MAX_TRANSLATION_CHARS} characters`);
  }
  if (language === 'en' || !input.trim()) return input;

  const key = `${language}:${input}`;
  const cached = touchCache(key);
  if (cached !== undefined) return cached;

  const { masked, tokens } = maskProtectedTokens(input);
  const chunks = splitAtSafeBoundary(masked, CHUNK_LIMIT);
  const translatedChunks: string[] = [];
  for (const chunk of chunks) {
    translatedChunks.push(await translateChunk(chunk, language));
  }

  // Light register smoothing. Protected finance vocabulary and all numeric tokens are restored after this.
  let translated = translatedChunks.join(' ')
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/([।!?])\s*/g, '$1 ')
    .trim();
  assertProtectedTokenIntegrity(translated, tokens);
  translated = restoreProtectedTokens(translated, tokens);
  touchCache(key, translated);
  return translated;
}

export async function translateSegments(
  segments: Record<string, string>,
  language: SupportedLanguage
): Promise<Record<string, string>> {
  const entries = Object.entries(segments);
  if (entries.length > 80) throw new Error('A maximum of 80 translation segments is allowed');
  const aggregateChars = entries.reduce((sum, [, value]) => sum + value.length, 0);
  if (aggregateChars > 24_000) throw new Error('A maximum of 24,000 aggregate translation characters is allowed');
  const output: Record<string, string> = {};
  // Bound concurrency to avoid hammering the public unauthenticated endpoint.
  for (let i = 0; i < entries.length; i += 4) {
    const batch = entries.slice(i, i + 4);
    const translated = await Promise.all(batch.map(async ([key, value]) => [key, await translateText(value, language)] as const));
    for (const [key, value] of translated) output[key] = value;
  }
  return output;
}
