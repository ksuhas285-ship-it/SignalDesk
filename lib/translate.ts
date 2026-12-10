export const SUPPORTED_LANGUAGES = ['en', 'hi', 'kn', 'mr'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

const CACHE_LIMIT = 500;
const cache = new Map<string, string>();
const TRANSLATE_ENDPOINT = 'https://translate.googleapis.com/translate_a/single';

const ESCAPE_REGEX = /\[(?:DOC-)?[A-Z0-9][A-Z0-9-]{2,}\]|(?:₹|\$|€|£)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:%|bps?|basis points?|crore|cr|lakh|lakhs))?|\b\d[\d,]*(?:\.\d+)?\s?(?:%|bps?|basis points?|crore|cr|lakh|lakhs)\b|\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b|\b(?:Nifty 50|Bank Nifty|Sensex|RBI|SEBI|NSE|BSE|MPC|repo rate|reverse repo|EBITDA|YoY|QoQ|FII|DII|VaR|CVaR|NPA|ROE|ROCE|EPS|P\/E|P\/B)\b|\b(?:RELIANCE|TCS|HDFCBANK|ICICIBANK|INFY|BHARTIARTL|SBIN|LICI|ITC|HINDUNILVR|LT|BAJFINANCE|HCLTECH|MARUTI|SUNPHARMA|ADANIENT|KOTAKBANK|TITAN|ULTRACEMCO|TATAMOTORS|NIFTY50)\b|\b\d[\d,]*(?:\.\d+)?\b/gi;

function cacheGet(key: string): string | undefined {
  const value = cache.get(key);
  if (value === undefined) return undefined;
  cache.delete(key);
  cache.set(key, value);
  return value;
}

function cacheSet(key: string, value: string): void {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

export function maskProtectedTokens(input: string): { text: string; restore: (translated: string) => string } {
  const values: string[] = [];
  const text = input.replace(ESCAPE_REGEX, (match) => {
    const token = `ZXQKEEP${values.length.toString().padStart(4, '0')}ZXQ`;
    values.push(match);
    return token;
  });
  return {
    text,
    restore(translated) {
      let restored = translated;
      values.forEach((value, index) => {
        const token = `ZXQKEEP${index.toString().padStart(4, '0')}ZXQ`;
        if (!restored.includes(token)) throw new Error(`Translation provider altered protected token ${index}`);
        restored = restored.replaceAll(token, value);
      });
      return restored;
    },
  };
}

export async function translateFact(text: string, language: SupportedLanguage): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed || language === 'en') return text;
  if (trimmed.length > 6_000) throw new Error('Text exceeds the 6,000 character translation limit');
  const key = `${language}:${trimmed}`;
  const cached = cacheGet(key);
  if (cached !== undefined) return cached;

  const masked = maskProtectedTokens(text);
  const url = new URL(TRANSLATE_ENDPOINT);
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', 'en');
  url.searchParams.set('tl', language);
  url.searchParams.set('dt', 't');
  url.searchParams.set('q', masked.text);

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8_000),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(`Translation provider returned HTTP ${response.status}`);
      const payload: unknown = await response.json();
      if (!Array.isArray(payload) || !Array.isArray(payload[0])) throw new Error('Unexpected translation provider response');
      const translated = (payload[0] as unknown[])
        .map((segment) => Array.isArray(segment) && typeof segment[0] === 'string' ? segment[0] : '')
        .join('');
      if (!translated) throw new Error('Translation provider returned empty text');
      const restored = masked.restore(translated);
      cacheSet(key, restored);
      return restored;
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Translation failed');
}

export function getTranslationCacheSize(): number {
  return cache.size;
}
