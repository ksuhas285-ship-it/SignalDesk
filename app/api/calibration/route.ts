import { NextResponse } from 'next/server';
import { getCalibrationData } from '@/lib/portfolio';

export async function GET() {
  const cal = getCalibrationData();
  return NextResponse.json(cal);
}