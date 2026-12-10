import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callStructuredLLM, DEFAULT_LLM_MODEL, getEffectiveLlmModel, resetLlmRuntimeStatusForTests } from '../lib/llm';
import { GET as healthGet } from '../app/api/health/route';
import { verifyAllClaims } from '../lib/verify';
import type { Claim, Doc } from '../lib/types';

const originalEnv = { ...process.env };
const originalFetch = globalThis.fetch;

beforeEach(() => {
  process.env = { ...originalEnv };
  delete process.env.LLM_API_KEY;
  delete process.env.LLM_BASE_URL;
  delete process.env.LLM_MODEL;
  resetLlmRuntimeStatusForTests();
});

afterEach(() => {
  process.env = { ...originalEnv };
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe('Task 1 — LLM Provider Configuration & Safe-Mode Fallback', () => {
  it('uses openai/gpt-oss-120b as the default production model and respects LLM_MODEL override', () => {
    expect(DEFAULT_LLM_MODEL).toBe('openai/gpt-oss-120b');
    expect(getEffectiveLlmModel()).toBe('openai/gpt-oss-120b');

    process.env.LLM_MODEL = 'custom/override-model';
    expect(getEffectiveLlmModel()).toBe('custom/override-model');
  });

  it('activates live mode when valid API credentials and valid JSON object are returned', async () => {
    process.env.LLM_API_KEY = 'sk-test-secret-key-999';
    process.env.LLM_BASE_URL = 'https://api.example.test/v1';

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ thesis: 'Verified summary', confidence: 'medium' }) } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await callStructuredLLM<{ thesis: string; confidence: string }>(
      [{ role: 'system', content: 'sys' }, { role: 'user', content: 'usr' }],
      () => ({ thesis: 'fallback', confidence: 'low' })
    );
    expect(result.mode).toBe('live');
    expect(result.data).toEqual({ thesis: 'Verified summary', confidence: 'medium' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.example.test/v1/chat/completions');
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe('openai/gpt-oss-120b');
  });

  it('triggers safe mode on invalid credentials (HTTP 401) and never exposes API credentials', async () => {
    const secret = 'sk-super-secret-credential-do-not-leak';
    process.env.LLM_API_KEY = secret;

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(`Unauthorized for key ${secret}`, { status: 401 })
    ) as unknown as typeof fetch;

    const result = await callStructuredLLM(
      [{ role: 'user', content: 'test' }],
      () => ({ fallback: true })
    );
    expect(result.mode).toBe('safe');
    expect(result.data).toEqual({ fallback: true });
    expect(JSON.stringify(result)).not.toContain(secret);
  });

  it('triggers safe mode on provider timeout', async () => {
    process.env.LLM_API_KEY = 'sk-timeout-test';

    globalThis.fetch = vi.fn().mockRejectedValue(
      new DOMException('The operation was aborted due to timeout', 'TimeoutError')
    ) as unknown as typeof fetch;

    const result = await callStructuredLLM(
      [{ role: 'user', content: 'test' }],
      () => ({ fallback: 'timeout' })
    );
    expect(result.mode).toBe('safe');
    expect(result.data).toEqual({ fallback: 'timeout' });
  });

  it('triggers safe mode on malformed JSON or non-object JSON payload', async () => {
    process.env.LLM_API_KEY = 'sk-malformed-test';

    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ choices: [{ message: { content: '{not valid json' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const malformed = await callStructuredLLM(
      [{ role: 'user', content: 'test' }],
      () => ({ fallback: 'malformed' })
    );
    expect(malformed.mode).toBe('safe');
    expect(malformed.data).toEqual({ fallback: 'malformed' });

    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ choices: [{ message: { content: '["array", "not", "object"]' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const nonObject = await callStructuredLLM(
      [{ role: 'user', content: 'test' }],
      () => ({ fallback: 'non-object' })
    );
    expect(nonObject.mode).toBe('safe');
    expect(nonObject.data).toEqual({ fallback: 'non-object' });
  });

  it('keeps Bull/Bear/Skeptic outputs subordinate to deterministic evidence verification', () => {
    const trustedDoc: Doc = {
      doc_id: 'TCS-F-001',
      company: 'TCS',
      type: 'market_snapshot',
      date: '2026-12-09',
      source: 'Yahoo Finance (yfinance) price and volume summary (TCS.NS)',
      trust_tier: 2,
      trust_state: 'VERIFIED_SECONDARY',
      text: 'TCS closed at INR 4120.50 with 20-day return of +1.8% and annualized volatility of 18.2%.',
    };

    const docsById = new Map<string, Doc>([[trustedDoc.doc_id, trustedDoc]]);
    const candidateClaims: Claim[] = [
      {
        claim: 'TCS revenue jumped 95% overnight according to insider chat.',
        doc_id: 'FAKE-DOC-999',
        quote: 'TCS revenue jumped 95% overnight.',
      },
      {
        claim: 'TCS closed at INR 4120.50.',
        doc_id: 'TCS-F-001',
        quote: 'TCS closed at INR 4120.50 with 20-day return of +1.8% and annualized volatility of 18.2%.',
      },
      {
        claim: 'Unsupported narrative without any citation.',
        doc_id: 'TCS-F-001',
        quote: '',
      },
    ];

    const result = verifyAllClaims(candidateClaims, docsById, {
      now: new Date('2026-12-10T00:00:00Z'),
    });

    expect(result.passedCount).toBe(1);
    expect(result.droppedCount).toBe(2);
    const passed = result.verified.filter((v) => v.ok);
    expect(passed).toHaveLength(1);
    expect(passed[0].claim).toContain('4120.50');
  });

  it('distinguishes configured credentials from a successfully tested live LLM request in /api/health', async () => {
    const safeRes = await healthGet();
    const safeBody = await safeRes.json();
    expect(safeBody.mode).toBe('safe');
    expect(safeBody.llm_configured).toBe(false);
    expect(safeBody.llm_live_verified).toBe(false);
    expect(safeBody.llm_model).toBe('openai/gpt-oss-120b');

    process.env.LLM_API_KEY = 'sk-configured-but-untested';
    const unverifiedRes = await healthGet();
    const unverifiedBody = await unverifiedRes.json();
    expect(unverifiedBody.mode).toBe('configured_unverified');
    expect(unverifiedBody.llm_configured).toBe(true);
    expect(unverifiedBody.llm_live_verified).toBe(false);

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ok: true }) } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const callResult = await callStructuredLLM([{ role: 'user', content: 'ping' }], () => ({ ok: false }));
    expect(callResult.mode).toBe('live');

    const verifiedRes = await healthGet();
    const verifiedBody = await verifiedRes.json();
    expect(verifiedBody.mode).toBe('live_verified');
    expect(verifiedBody.llm_configured).toBe(true);
    expect(verifiedBody.llm_live_verified).toBe(true);
    expect(verifiedBody.llm_last_live_success_at).toBeTruthy();
  });
});
