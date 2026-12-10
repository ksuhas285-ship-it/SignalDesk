import { NextResponse } from 'next/server';
import { getAllDocs } from '@/lib/search';
import { getLlmRuntimeStatus } from '@/lib/llm';

export async function GET() {
  const docs = getAllDocs();
  const companies = Array.from(
    new Set(docs.map((d) => d.company).filter((c): c is string => Boolean(c)))
  );
  const llm = getLlmRuntimeStatus();
  return NextResponse.json({
    ok: true,
    docs: docs.length,
    companies: companies.length,
    llm_configured: llm.configured,
    llm_live_verified: llm.live_verified,
    llm_model: llm.model,
    llm_last_live_success_at: llm.last_live_success_at,
    llm_last_live_error: llm.last_live_error,
    mode: llm.mode,
  });
}