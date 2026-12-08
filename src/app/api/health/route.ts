import { NextResponse } from 'next/server';
import scheme from '@/data/example-scheme.json';

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    schemeSource: 'file',
    schemeId: scheme.schemeId,
    schemeLoaded: true,
    timestamp: new Date().toISOString(),
  });
}
