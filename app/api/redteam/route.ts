import { connection, NextResponse } from 'next/server';
import { runRedTeamSuite } from '@/lib/redteam';

export async function GET() {
  await connection();
  return NextResponse.json(runRedTeamSuite(), { headers: { 'Cache-Control': 'no-store' } });
}
