import { NextResponse } from 'next/server';
import { getScanStore } from '@/lib/scan-store';
import type { TipRecord } from '@/lib/scan-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authorized(request: Request) {
  const expected = process.env.AGENT_FEED_API_KEY;
  if (!expected) return true;
  const provided = request.headers.get('x-api-key') || request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  return provided === expected;
}

function csvCell(value: string | null) {
  return `"${String(value ?? '').replaceAll('"', '""')}"`;
}

function toCsv(tips: TipRecord[]) {
  const headers = ['id', 'source_url', 'scraped_at', 'section_heading', 'raw_text', 'fixture', 'pick', 'odds'];
  const rows = tips.map((tip) => headers.map((header) => csvCell(tip[header as keyof TipRecord] as string | null)).join(','));
  return [headers.join(','), ...rows].join('\n');
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const latest = await getScanStore().getLatest();
  const tips = latest?.tips || [];
  const format = new URL(request.url).searchParams.get('format');
  if (format === 'csv') {
    return new Response(toCsv(tips), { status: 200, headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="tipharvest-agent-feed.csv"', 'cache-control': 'no-store' } });
  }
  return NextResponse.json({ tips, generated_at: latest?.run_summary.finished_at || null, count: tips.length }, { headers: { 'Cache-Control': 'no-store' } });
}
