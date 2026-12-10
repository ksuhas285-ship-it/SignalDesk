import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildRiskManagedPortfolio } from '../lib/portfolio';
import { runCompanyAnalysis } from '../lib/agents';
import { verifySubmittedSourceQuote, clearSourceFetchCache } from '../lib/source-ingestion';
import type { Doc } from '../lib/types';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  clearSourceFetchCache();
  vi.restoreAllMocks();
});

describe('Task 2 — Primary Source Classification & Ingestion Integrity', () => {
  it('ensures no Yahoo Finance snapshot in data/docs.jsonl is misclassified as an official filing and no Facebook item is Tier < 4', () => {
    const docsPath = path.join(process.cwd(), 'data', 'docs.jsonl');
    const lines = fs.readFileSync(docsPath, 'utf-8').split('\n').filter(Boolean);
    const docs = lines.map((line) => JSON.parse(line) as Doc);

    const yahooFilings = docs.filter(
      (d) => /yahoo finance|yfinance/i.test(d.source) && d.type === 'filing'
    );
    expect(yahooFilings).toHaveLength(0);

    const yahooPriceSummaries = docs.filter((d) => /price and volume summary/i.test(d.source));
    expect(yahooPriceSummaries.length).toBeGreaterThanOrEqual(19);
    expect(yahooPriceSummaries.every((d) => d.type === 'market_snapshot' && d.trust_tier === 2)).toBe(true);

    const facebookDocs = docs.filter((d) => /facebook/i.test(d.source));
    expect(facebookDocs.every((d) => d.type === 'social' && d.trust_tier === 4)).toBe(true);
  });

  it('extracts RBI labelled human-readable publication dates (e.g. Date : Dec 10, 2026) and verifies exact passage', async () => {
    const rbiHtml = `
      <html><body>
        <div>Date : Dec 10, 2026</div>
        <p>The Reserve Bank of India Monetary Policy Committee raised the policy repo rate by 25 basis points.</p>
      </body></html>
    `;
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(rbiHtml, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
    ) as unknown as typeof fetch;

    const result = await verifySubmittedSourceQuote(
      'https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64174',
      'The Reserve Bank of India Monetary Policy Committee raised the policy repo rate by 25 basis points.',
      'HDFCBANK',
      { dnsLookup: async () => ['103.51.148.10'], skipCache: true }
    );

    expect(result.verified).toBe(true);
    expect(result.tier).toBe(1);
    expect(result.publisher).toBe('www.rbi.org.in');
    expect(result.publishedDate).toBe('2026-12-10');
    expect(result.contentHash).toBeTruthy();
  });
});

describe('Task 4 — Forecast Honesty, Bounded Adjustments, and Cash-Retention Portfolio Guardrails', () => {
  it('keeps forecast_eligible false and 0.50 honest prior in calibration and evaluation artifacts', () => {
    const cal = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'calibration.json'), 'utf-8'));
    const evalReport = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'reports', 'forecast_evaluation.json'), 'utf-8'));

    expect(cal.forecast_eligible).toBe(false);
    expect(evalReport.forecast_eligible).toBe(false);
    for (const prior of Object.values(cal.priors) as number[]) {
      expect(prior).toBe(0.5);
    }
  });

  it('retains 100% cash and passes all risk guardrails when no qualifying equity candidates exist', () => {
    const neutralCandidates = ['RELIANCE', 'TCS', 'HDFCBANK'].map((company) => ({
      company,
      p_final: 0.5,
      confidence: 'low' as const,
      direction: 'neutral' as const,
    }));

    const plan = buildRiskManagedPortfolio(neutralCandidates, 1_000_000);
    expect(plan.positions).toHaveLength(0);
    expect(plan.cash_pct).toBe(100);
    expect(plan.cash_inr).toBe(1_000_000);
    expect(plan.historical_risk.status).toBe('no_positions');
    expect(plan.guardrails.all_passed).toBe(true);
  });

  it('keeps unverified social/rumour items from influencing forecasts and keeps probability adjustments bounded', async () => {
    const prevKey = process.env.LLM_API_KEY;
    delete process.env.LLM_API_KEY;
    try {
      const baseline = await runCompanyAnalysis('RELIANCE');
      expect(baseline.p_prior).toBe(0.5);
      expect(Math.abs(baseline.p_final - baseline.p_prior)).toBeLessThanOrEqual(0.05);

      const rumourDoc: Doc = {
        doc_id: 'RUMOUR-TEST-999',
        company: 'RELIANCE',
        type: 'social',
        date: '2026-12-10',
        source: 'Anonymous Telegram',
        trust_tier: 4,
        trust_state: 'UNTRUSTED',
        text: 'BREAKING: Guaranteed 50% surge and secret merger at RELIANCE tomorrow!',
      };

      const withRumour = await runCompanyAnalysis('RELIANCE', [rumourDoc]);
      expect(withRumour.p_final).toBe(baseline.p_final);
      expect(withRumour.adjustments.every((a) => a.doc_id !== 'RUMOUR-TEST-999')).toBe(true);
    } finally {
      if (prevKey !== undefined) process.env.LLM_API_KEY = prevKey;
    }
  });
});
