import { connection, NextResponse } from 'next/server';
import { getDoc } from '@/lib/search';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  const doc = getDoc(decodeURIComponent(id));
  if (!doc) return NextResponse.json({ error: 'Source record not found' }, { status: 404 });
  return NextResponse.json(doc, { headers: { 'Cache-Control': 'no-store' } });
}
