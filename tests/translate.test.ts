import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTranslationCacheSize, maskProtectedTokens, translateFact } from '../lib/translate';

afterEach(() => vi.unstubAllGlobals());

describe('financial translation protection', () => {
  it('masks citations, tickers, financial terms, numbers, currencies and dates', () => {
    const input = 'RELIANCE rose 12.5% on 2026-12-10 after RBI raised rates by 25 bps. Source [DOC-RIL-001], revenue ₹1,250 crore.';
    const masked = maskProtectedTokens(input);
    expect(masked.text).not.toContain('[DOC-RIL-001]');
    expect(masked.text).not.toContain('12.5%');
    expect(masked.text).not.toContain('RELIANCE');
    expect(masked.text).not.toContain('RBI');
    expect(masked.text).not.toContain('₹1,250 crore');
    expect(masked.restore(masked.text)).toBe(input);
  });

  it('rejects a translation response that alters a protected token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([[["RELIANCE rose 12.5 percent", "", null, null]]]), { status: 200 })));
    await expect(translateFact('RELIANCE rose 12.5%.', 'hi')).rejects.toThrow(/altered protected token/i);
  });

  it('restores exact source IDs and numbers and caches a valid response', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const q = url.searchParams.get('q') ?? '';
      return new Response(JSON.stringify([[[`यह ${q} के लिए अनुवाद है।`, '', null, null]]]), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const text = 'RELIANCE revenue rose 12.5% [DOC-RIL-001].';
    const translated = await translateFact(text, 'hi');
    expect(translated).toContain('RELIANCE');
    expect(translated).toContain('12.5%');
    expect(translated).toContain('[DOC-RIL-001]');
    await translateFact(text, 'hi');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getTranslationCacheSize()).toBeGreaterThan(0);
  });
});
