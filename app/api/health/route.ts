import { connection, NextResponse } from 'next/server';
import { getAllDocs } from '@/lib/search';

export async function GET() {
  await connection();
  const docs = getAllDocs();
  const companies = Array.from(
    new Set(docs.map((d) => d.company).filter((c): c is string => Boolean(c)))
  );
  return NextResponse.json({
    ok: true,
    docs: docs.length,
    companies: companies.length,
    llm_mode: process.env.LLM_API_KEY ? 'configured' : 'deterministic-safe-mode',
    market_data: 'live-on-demand; provider status is returned by /api/analyze',
    organizer_dataset_required: false,
  });
}