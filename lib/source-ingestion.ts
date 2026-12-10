import dns from 'node:dns/promises';
import net from 'node:net';
import { lookupRegisteredSource } from './source-registry';
import { computeContentHash } from './source-trust';
import { findExactQuoteOffsets, extractMentionedEntities } from './financial-quantities';
import {
  recordCacheAccess,
  recordExternalFetch,
  recordRejectedSource,
} from './verification-metrics';

export type SourceVerification = {
  verified: boolean;
  tier: 1 | 3 | 4;
  publisher: string;
  sourceUrl?: string;
  publishedDate?: string;
  reason: string;
  extractedText?: string;
  contentHash?: string;
  quoteStart?: number | null;
  quoteEnd?: number | null;
  retrievalTimestamp?: string;
  cached?: boolean;
};

export type DnsLookupFn = (hostname: string) => Promise<string[]>;

const MAX_SOURCE_BYTES = 1_000_000;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 6_000;
const MAX_CONCURRENT_FETCHES = 4;
const CACHE_TTL_MS = 5 * 60_000;
const MAX_CACHE_ENTRIES = 128;

interface CachedFetchRecord {
  finalUrl: string;
  tier: 1 | 3;
  publisher: string;
  visibleText: string;
  publishedDate: string;
  contentHash: string;
  retrievedAt: string;
  cachedAtMs: number;
}

const fetchCache = new Map<string, CachedFetchRecord>();
let activeFetches = 0;

export function clearSourceFetchCache(): void {
  fetchCache.clear();
}

/**
 * Returns true if an IPv4 or IPv6 address belongs to a private, loopback,
 * link-local, cloud-metadata, multicast, or unspecified range.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (net.isIPv6(clean)) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // fc00::/7 ULA
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (clean.startsWith('ff')) return true; // multicast
    // IPv4-mapped IPv6 (::ffff:127.0.0.1)
    if (clean.startsWith('::ffff:')) {
      const mapped = clean.slice('::ffff:'.length);
      if (net.isIPv4(mapped)) return isPrivateOrReservedIp(mapped);
    }
    return false;
  }

  // Unrecognized IP format: fail closed
  return true;
}

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  const records = await dns.lookup(hostname, { all: true });
  return records.map((r) => r.address);
};

async function validateHostResolution(hostname: string, dnsLookup: DnsLookupFn): Promise<void> {
  if (net.isIP(hostname) !== 0 || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('SSRF_BLOCKED: direct IP literals and local/internal hostnames are forbidden');
  }
  let addresses: string[];
  try {
    addresses = await dnsLookup(hostname);
  } catch {
    throw new Error(`SSRF_BLOCKED: DNS resolution failed for ${hostname}`);
  }
  if (!addresses || addresses.length === 0) {
    throw new Error(`SSRF_BLOCKED: DNS returned no addresses for ${hostname}`);
  }
  for (const ip of addresses) {
    if (isPrivateOrReservedIp(ip)) {
      throw new Error(`SSRF_BLOCKED: host '${hostname}' resolved to private/loopback/link-local IP (${ip})`);
    }
  }
}

export function classifySourceUrl(sourceUrl: string): { tier: 1 | 3; host: string } | null {
  const result = lookupRegisteredSource(sourceUrl, { requirePathMatch: false });
  if (!result.matched || !result.host || (result.tier !== 1 && result.tier !== 3)) return null;
  return { tier: result.tier, host: result.host };
}

function quoteReferencesCompany(quote: string, ticker: string): boolean {
  const mentioned = extractMentionedEntities(quote);
  return mentioned.includes(ticker.toUpperCase());
}

function extractPublishedDate(html: string, visibleText: string): string | null {
  const candidates: string[] = [];
  const metaPatterns = [
    /<meta[^>]+(?:property|name|itemprop)=["'](?:article:published_time|datePublished|date|pubdate|publishdate)["'][^>]+content=["']([^"']+)["'][^>]*>/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name|itemprop)=["'](?:article:published_time|datePublished|date|pubdate|publishdate)["'][^>]*>/i,
  ];
  for (const pattern of metaPatterns) {
    const match = html.match(pattern);
    if (match?.[1]) candidates.push(match[1]);
  }
  const timeMatch = html.match(/<time[^>]+datetime=["']([^"']+)["'][^>]*>/i);
  if (timeMatch?.[1]) candidates.push(timeMatch[1]);
  const labelledIsoDate = visibleText.match(/(?:published|posted|updated|date)\s*(?:on|at|:)?\s*(20\d{2}-\d{2}-\d{2})/i);
  if (labelledIsoDate?.[1]) candidates.push(labelledIsoDate[1]);
  const labelledMonthFirst = visibleText.match(
    /(?:published|posted|updated|date)\s*(?:on|at|:)?\s*((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+20\d{2})/i
  );
  if (labelledMonthFirst?.[1]) candidates.push(`${labelledMonthFirst[1].replace(/,/g, '')} UTC`);
  const labelledDayFirst = visibleText.match(
    /(?:published|posted|updated|date)\s*(?:on|at|:)?\s*(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*,?\s+20\d{2})/i
  );
  if (labelledDayFirst?.[1]) candidates.push(`${labelledDayFirst[1].replace(/,/g, '')} UTC`);
  for (const candidate of candidates) {
    const timestamp = Date.parse(candidate);
    if (!Number.isFinite(timestamp)) continue;
    const date = new Date(timestamp).toISOString().slice(0, 10);
    if (date >= '2000-01-01' && date <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)) return date;
  }
  return null;
}

export function extractVisibleText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    // Hidden nodes are not evidence visible to a reader and must not be
    // considered a source quote (prevents hidden-page-text citation laundering).
    .replace(/<(div|span|p|section|article|li|table|tr|td|th)[^>]*(?:\shidden(?:\s|=|>)|aria-hidden=["']true["']|style=["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden)[^"']*["'])[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(script|style|noscript|svg|template)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?\s*>|<\/(p|div|li|tr|h[1-6]|section|article)>/gi, '. ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, code: string) => {
      const point = Number(code);
      return Number.isFinite(point) && point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => {
      const point = Number.parseInt(code, 16);
      return Number.isFinite(point) && point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ' ';
    })
    .replace(/\s+/g, ' ').trim();
}

async function readResponseLimited(response: Response): Promise<string> {
  if (!response.body) throw new Error('Source returned an empty response body');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      length += value.byteLength;
      if (length > MAX_SOURCE_BYTES) {
        await reader.cancel();
        throw new Error('Source document exceeds the 1 MB verification limit');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export async function verifySubmittedSourceQuote(
  sourceUrl: string | undefined,
  submittedQuote: string,
  company: string,
  options?: {
    dnsLookup?: DnsLookupFn;
    skipCache?: boolean;
    requirePathMatch?: boolean;
  }
): Promise<SourceVerification> {
  const trimmedQuote = submittedQuote.trim();
  if (!sourceUrl) {
    return { verified: false, tier: 4, publisher: 'User-submitted', reason: 'No source URL supplied; item remains Tier-4 unverified.' };
  }
  if (trimmedQuote.length < 24) {
    recordRejectedSource();
    return { verified: false, tier: 4, publisher: 'Unverified', reason: 'Source quote must contain at least 24 characters.' };
  }

  let currentUrl = sourceUrl;
  const initialRegistry = lookupRegisteredSource(currentUrl, { requirePathMatch: options?.requirePathMatch ?? false });
  if (!initialRegistry.matched || !initialRegistry.host || (initialRegistry.tier !== 1 && initialRegistry.tier !== 3)) {
    recordRejectedSource();
    return {
      verified: false,
      tier: 4,
      publisher: 'Unverified',
      reason: `Source URL is not HTTPS or is outside the approved publisher/regulator domain list (${initialRegistry.reason}).`,
    };
  }

  // Enforce corporate IR issuer binding (e.g. tcs.com cannot verify HDFCBANK)
  if (initialRegistry.source?.issuerTicker && initialRegistry.source.issuerTicker !== company.toUpperCase()) {
    recordRejectedSource();
    return {
      verified: false,
      tier: 4,
      publisher: 'Unverified',
      reason: `Official IR domain ${initialRegistry.host} belongs to ${initialRegistry.source.issuerTicker}, not ${company.toUpperCase()}.`,
    };
  }

  const dnsLookup = options?.dnsLookup ?? defaultDnsLookup;

  try {
    let cached = !options?.skipCache ? fetchCache.get(currentUrl) : undefined;
    if (cached && Date.now() - cached.cachedAtMs > CACHE_TTL_MS) {
      fetchCache.delete(currentUrl);
      cached = undefined;
    }

    let visible: string;
    let publishedDate: string;
    let finalUrl: string;
    let finalTier: 1 | 3;
    let finalHost: string;
    let contentHash: string;
    let retrievedAt: string;
    let wasCached = false;

    if (cached) {
      recordCacheAccess(true);
      visible = cached.visibleText;
      publishedDate = cached.publishedDate;
      finalUrl = cached.finalUrl;
      finalTier = cached.tier;
      finalHost = cached.publisher;
      contentHash = cached.contentHash;
      retrievedAt = cached.retrievedAt;
      wasCached = true;
    } else {
      recordCacheAccess(false);
      if (activeFetches >= MAX_CONCURRENT_FETCHES) {
        throw new Error('Concurrent external source fetch limit exceeded; try again shortly');
      }
      activeFetches++;
      const fetchStart = performance.now();
      try {
        let response: Response | null = null;
        for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
          const hopLookup = lookupRegisteredSource(currentUrl, { requirePathMatch: options?.requirePathMatch ?? false });
          if (!hopLookup.matched || !hopLookup.host || (hopLookup.tier !== 1 && hopLookup.tier !== 3)) {
            throw new Error('Redirect target is outside the approved source domain list');
          }
          // DNS / Private IP SSRF defense on every hop
          await validateHostResolution(hopLookup.host, dnsLookup);

          response = await fetch(currentUrl, {
            method: 'GET',
            redirect: 'manual',
            headers: {
              Accept: 'text/html, text/plain, application/xml, text/xml',
              'User-Agent': 'SignalDeskEvidenceVerifier/1.0',
            },
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
            cache: 'no-store',
          });
          if (response.status >= 300 && response.status < 400) {
            const location = response.headers.get('location');
            if (!location || redirectCount === MAX_REDIRECTS) {
              throw new Error('Too many or invalid source redirects');
            }
            currentUrl = new URL(location, currentUrl).toString();
            continue;
          }
          break;
        }

        recordExternalFetch(performance.now() - fetchStart);

        if (!response || !response.ok) {
          throw new Error(`Source fetch failed${response ? ` (HTTP ${response.status})` : ''}`);
        }
        const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
        if (!(contentType.includes('text/html') || contentType.includes('text/plain') || contentType.includes('application/xml') || contentType.includes('text/xml'))) {
          throw new Error(`Unsupported source content type: ${contentType || 'unknown'}`);
        }

        const raw = await readResponseLimited(response);
        visible = contentType.includes('text/html') ? extractVisibleText(raw) : raw.slice(0, MAX_SOURCE_BYTES);
        const extractedDate = extractPublishedDate(raw, visible);
        if (!extractedDate) {
          throw new Error('Source has no machine-readable or labelled publication date; it cannot be promoted into current research evidence.');
        }

        const finalReg = lookupRegisteredSource(currentUrl, { requirePathMatch: options?.requirePathMatch ?? false });
        if (!finalReg.matched || !finalReg.host || (finalReg.tier !== 1 && finalReg.tier !== 3)) {
          throw new Error('Final source URL is not approved');
        }

        publishedDate = extractedDate;
        finalUrl = currentUrl;
        finalTier = finalReg.tier;
        finalHost = finalReg.host;
        contentHash = computeContentHash(visible);
        retrievedAt = new Date().toISOString();


      } finally {
        activeFetches = Math.max(0, activeFetches - 1);
      }
    }

    // Exact contiguous passage check with token & unit boundary enforcement
    const offsetMatch = findExactQuoteOffsets(visible, trimmedQuote);
    if (!offsetMatch.found) {
      throw new Error(
        offsetMatch.partialBoundaryRejected
          ? 'Submitted quote splits a word, number, or unit in the fetched source document.'
          : 'Submitted quote was not found as a contiguous normalized passage in the fetched source.'
      );
    }

    const isRbiMacroSource = finalHost === 'rbi.org.in' || finalHost === 'www.rbi.org.in';
    const quoteMatchesCompany = quoteReferencesCompany(trimmedQuote, company.toUpperCase());
    const quoteMatchesRbiMacro = isRbiMacroSource && /\b(rbi|reserve bank of india|monetary policy committee|repo rate)\b/i.test(trimmedQuote);
    if (!quoteMatchesCompany && !quoteMatchesRbiMacro) {
      throw new Error('Submitted source passage does not identify the selected company or a clearly identified RBI macro event.');
    }

    if (!wasCached && !options?.skipCache) {
      if (fetchCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = fetchCache.keys().next().value;
        if (oldestKey) fetchCache.delete(oldestKey);
      }
      fetchCache.set(sourceUrl, {
        finalUrl,
        tier: finalTier,
        publisher: finalHost,
        visibleText: visible,
        publishedDate,
        contentHash,
        retrievedAt,
        cachedAtMs: Date.now(),
      });
    }

    return {
      verified: true,
      tier: finalTier,
      publisher: finalHost,
      sourceUrl: finalUrl,
      publishedDate,
      reason: 'Exact submitted passage, token boundaries, DNS public-IP check, and publication date matched the fetched HTTPS source document.',
      extractedText: visible.slice(0, 12_000),
      contentHash,
      quoteStart: offsetMatch.start,
      quoteEnd: offsetMatch.end,
      retrievalTimestamp: retrievedAt,
      cached: wasCached,
    };
  } catch (error) {
    recordRejectedSource();
    return {
      verified: false,
      tier: 4,
      publisher: 'Unverified',
      reason: error instanceof Error ? error.message : 'Source verification failed',
    };
  }
}
