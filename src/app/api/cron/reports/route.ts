import { NextRequest, NextResponse } from 'next/server';
import { runDueReports } from '@/lib/report-notify';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Sends any due daily/monthly report. Called by Vercel Cron (vercel.json). Requires
 * the CRON_SECRET env var, sent as "Authorization: Bearer <secret>" — Vercel adds it
 * automatically. This route is reachable without the app password for that reason.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return NextResponse.json({ results: await runDueReports() });
}
