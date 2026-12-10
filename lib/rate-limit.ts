/**
 * Best-effort per-process rate limiter for serverless/demo deployments.
 * This protects an individual warm instance; it is not a distributed limiter.
 * Use a shared store (Redis/Upstash/Firestore) before claiming global enforcement.
 */

type Bucket = { startedAt: number; count: number };
const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 4_096;

export function requestClientKey(request: Request): string {
  // Only trust headers that are set by supported edge platforms. The generic
  // X-Forwarded-For header is frequently client-supplied unless the deployment
  // platform is configured to overwrite it; using it here would allow bucket rotation.
  const trusted = request.headers.get('x-vercel-forwarded-for')
    ?? request.headers.get('x-real-ip')
    ?? request.headers.get('cf-connecting-ip');
  const ip = (trusted ?? 'unknown').split(',')[0].trim().slice(0, 80) || 'unknown';
  // User-Agent is attacker-controlled and must not create a fresh bucket.
  // If the platform provides no client IP, all such traffic shares one bucket.
  return ip;
}

export function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now()
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  // Opportunistic cleanup prevents unbounded map growth on a long-lived instance.
  if (buckets.size > 2_000) {
    for (const [bucketKey, bucket] of buckets) {
      if (now - bucket.startedAt >= windowMs * 2) buckets.delete(bucketKey);
    }
  }

  const current = buckets.get(key);
  if (!current || now - current.startedAt >= windowMs) {
    if (buckets.size >= MAX_BUCKETS) {
      // Keep memory bounded under high-cardinality IP churn. This remains a
      // best-effort per-process limiter, not a distributed anti-abuse service.
      const oldestKey = buckets.keys().next().value;
      if (oldestKey !== undefined) buckets.delete(oldestKey);
    }
    buckets.set(key, { startedAt: now, count: 1 });
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0 };
  }

  if (current.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((current.startedAt + windowMs - now) / 1000)),
    };
  }

  current.count++;
  return { allowed: true, remaining: Math.max(0, limit - current.count), retryAfterSeconds: 0 };
}

export class RequestBodyTooLargeError extends Error {
  constructor() {
    super('Request body exceeds the configured limit');
    this.name = 'RequestBodyTooLargeError';
  }
}

export async function readLimitedBody(request: Request, maxBytes: number): Promise<string> {
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) throw new RequestBodyTooLargeError();
  if (!request.body) return '';

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new RequestBodyTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(merged);
}
