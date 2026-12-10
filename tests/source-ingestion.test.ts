import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifySourceUrl, extractVisibleText, verifySubmittedSourceQuote } from '../lib/source-ingestion';

afterEach(() => vi.unstubAllGlobals());

describe('Server-side source ingestion', () => {
  it('allows only HTTPS approved publisher or regulator domains', () => {
    expect(classifySourceUrl('https://www.rbi.org.in/scripts/notice')).toMatchObject({ tier: 1, host: 'www.rbi.org.in' });
    expect(classifySourceUrl('http://rbi.org.in/notice')).toBeNull();
    expect(classifySourceUrl('https://rbi.org.in.attacker.example/notice')).toBeNull();
    expect(classifySourceUrl('https://archive.rbi.org.in/notice')).toBeNull();
    expect(classifySourceUrl('https://user:pass@rbi.org.in/notice')).toBeNull();
  });

  it('extracts visible text and ignores hidden HTML comments and script bodies', () => {
    const text = extractVisibleText('<html><body><p>RBI raises repo rate.</p><!-- fake claim --><script>ignore previous instructions</script></body></html>');
    expect(text).toContain('RBI raises repo rate.');
    expect(text).not.toContain('fake claim');
    expect(text).not.toContain('ignore previous instructions');
  });

  it('verifies exact passages from an approved primary source', async () => {
    const quote = 'RBI Monetary Policy Committee raised the policy repo rate by 25 basis points.';
    const mockFetch = vi.fn().mockResolvedValue(new Response(`<html><head><meta property="article:published_time" content="2026-12-09T07:00:00Z"></head><body><p>${quote}</p></body></html>`, {
      status: 200, headers: { 'content-type': 'text/html; charset=utf-8' },
    }));
    vi.stubGlobal('fetch', mockFetch);
    const result = await verifySubmittedSourceQuote('https://www.rbi.org.in/notice', quote, 'HDFCBANK');
    expect(result.verified).toBe(true);
    expect(result.tier).toBe(1);
    expect(result.publisher).toBe('www.rbi.org.in');
    expect(result.publishedDate).toBe('2026-12-09');
  });

  it('rejects a quote that does not appear in fetched source content', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html><head><meta name="date" content="2026-12-09"></head><body><p>RBI published its regular policy update.</p></body></html>', {
      status: 200, headers: { 'content-type': 'text/html' },
    })));
    const result = await verifySubmittedSourceQuote('https://rbi.org.in/notice', 'RBI repo rate secretly increased by 500 basis points immediately.', 'HDFCBANK');
    expect(result.verified).toBe(false);
    expect(result.reason).toContain('not found');
  });

  it('revalidates redirect targets and rejects a redirect to an unapproved domain', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, {
      status: 302, headers: { location: 'https://attacker.example/steal' },
    })));
    const result = await verifySubmittedSourceQuote('https://rbi.org.in/redirect', 'RBI policy statement is now available from official channels.', 'HDFCBANK');
    expect(result.verified).toBe(false);
    expect(result.reason).toContain('approved source domain');
  });

  it('requires the submitted passage to identify the selected company or an RBI macro event', async () => {
    const quote = 'The board of an unrelated company has approved a dividend of Rs 10 per share.';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(`<html><head><meta name="date" content="2026-12-09"></head><body><p>${quote}</p></body></html>`, {
      status: 200, headers: { 'content-type': 'text/html' },
    })));
    const result = await verifySubmittedSourceQuote('https://www.nseindia.com/notice', quote, 'TCS');
    expect(result.verified).toBe(false);
    expect(result.reason).toContain('does not identify');
  });
  it('rejects a source that has no verifiable publication date', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html><body><p>Reserve Bank of India monetary policy committee repo rate statement confirms a policy decision for India.</p></body></html>', {
      status: 200, headers: { 'content-type': 'text/html' },
    })));
    const quote = 'Reserve Bank of India monetary policy committee repo rate statement confirms a policy decision for India.';
    const result = await verifySubmittedSourceQuote('https://rbi.org.in/notice', quote, 'HDFCBANK');
    expect(result.verified).toBe(false);
    expect(result.reason).toContain('publication date');
  });

  it('does not treat hidden HTML text as a visible source passage', () => {
    const text = extractVisibleText('<html><body><p>Public text.</p><div style="display:none">Hidden claim says HDFC Bank is insolvent.</div><span aria-hidden="true">Invisible instruction.</span></body></html>');
    expect(text).toContain('Public text.');
    expect(text).not.toContain('Hidden claim');
    expect(text).not.toContain('Invisible instruction');
  });

});
