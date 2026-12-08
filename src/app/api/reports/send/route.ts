import { NextRequest, NextResponse } from 'next/server';
import { withAdminAuth } from '@/lib/api-auth';
import { sendReport } from '@/lib/report-notify';
import { prevMonth } from '@/lib/money-report';
import { shopToday } from '@/lib/utils';

export const maxDuration = 60;

// "Send now" from Settings: { kind: 'daily' | 'monthly', period?: 'YYYY-MM-DD' | 'YYYY-MM' }
export async function POST(req: NextRequest) {
  return withAdminAuth(req, async () => {
    const body = await req.json().catch(() => ({}));
    const kind = body.kind === 'monthly' ? 'monthly' : 'daily';
    const today = shopToday();
    const period = typeof body.period === 'string' && body.period ? body.period : kind === 'daily' ? today : prevMonth(today.slice(0, 7));
    const valid = kind === 'daily' ? /^\d{4}-\d{2}-\d{2}$/.test(period) : /^\d{4}-\d{2}$/.test(period);
    if (!valid) return NextResponse.json({ error: 'Invalid period' }, { status: 400 });
    const result = await sendReport(kind, period, true);
    return NextResponse.json(result, { status: result.status === 'sent' ? 200 : result.status === 'no-recipients' ? 400 : 502 });
  });
}
