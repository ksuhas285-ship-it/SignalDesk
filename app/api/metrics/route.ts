import { connection, NextResponse } from 'next/server';
import { getRuntimeMetrics } from '@/lib/metrics';

export async function GET() {
  await connection();
  return NextResponse.json(getRuntimeMetrics(), { headers: { 'Cache-Control': 'no-store' } });
}
