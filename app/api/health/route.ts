import { NextResponse } from 'next/server';
import { getAllDocs } from '@/lib/search';

export async function GET() {
  const docs = getAllDocs();
  const companies = Array.from(
    new Set(docs.map((d) => d.company).filter((c): c is string => Boolean(c)))
  );
  return NextResponse.json({
    ok: true,
    docs: docs.length,
    companies: companies.length,
    mode: process.env.LLM_API_KEY ? 'live' : 'safe',
  });
}