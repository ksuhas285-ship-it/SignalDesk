import { describe, expect, it } from 'vitest';
import { readRequestTextLimited, RequestBodyTooLargeError, pruneRateLimitMap } from '../lib/read-body';

describe('bounded request body handling', () => {
  it('reads valid UTF-8 request bodies within the configured byte limit', async () => {
    const request = new Request('https://signaldesk.test/api', { method: 'POST', body: JSON.stringify({ text: 'ಕನ್ನಡ हिन्दी' }) });
    const value = await readRequestTextLimited(request, 256);
    expect(JSON.parse(value).text).toBe('ಕನ್ನಡ हिन्दी');
  });

  it('rejects oversized declared and streamed bodies', async () => {
    const declared = new Request('https://signaldesk.test/api', { method: 'POST', headers: { 'content-length': '999' }, body: 'x' });
    await expect(readRequestTextLimited(declared, 8)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
    const streamed = new Request('https://signaldesk.test/api', { method: 'POST', body: '0123456789' });
    await expect(readRequestTextLimited(streamed, 8)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
  });

  it('prunes expired and oldest rate-limit entries to bound memory', () => {
    const map = new Map<string, { resetAt: number }>();
    map.set('old', { resetAt: Date.now() - 1 });
    map.set('one', { resetAt: Date.now() + 10_000 });
    map.set('two', { resetAt: Date.now() + 10_000 });
    pruneRateLimitMap(map, 2);
    expect(map.size).toBe(1);
    expect(map.has('old')).toBe(false);
    expect(map.has('one')).toBe(false);
    expect(map.has('two')).toBe(true);
  });
});
