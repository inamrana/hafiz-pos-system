import { NextRequest, NextResponse } from 'next/server';
import { withAdminAuth } from '@/lib/api-auth';
import { monthlyNetTotal, reconcileMonthlyNet, NetChangedError, validMonth } from '@/lib/net-total';
import { shopToday } from '@/lib/utils';

const headers = { 'Cache-Control': 'no-store' };

export async function GET(req: NextRequest) {
  return withAdminAuth(req, async () => {
    const month = req.nextUrl.searchParams.get('month') || shopToday().slice(0, 7);
    if (!validMonth(month)) return NextResponse.json({ error: 'Invalid month' }, { status: 400 });
    return NextResponse.json(await monthlyNetTotal(month), { headers });
  });
}

export async function POST(req: NextRequest) {
  return withAdminAuth(req, async () => {
    const body = await req.json().catch(() => null);
    const validAmount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1e12 && Math.abs(n * 100 - Math.round(n * 100)) < 0.02;
    if (!body || !validMonth(body.month) || !validAmount(body.expected) || !validAmount(body.actual) ||
        typeof body.reason !== 'string' || !body.reason.trim() || body.reason.length > 400 ||
        typeof body.clientRef !== 'string' || !/^[a-zA-Z0-9-]{16,100}$/.test(body.clientRef)) {
      return NextResponse.json({ error: 'Enter a valid amount (up to two decimals) and correction reason.' }, { status: 400 });
    }
    try {
      const summary = await reconcileMonthlyNet({ month: body.month, expected: body.expected, actual: body.actual, reason: body.reason.trim(), clientRef: body.clientRef });
      return NextResponse.json(summary, { headers });
    } catch (error) {
      if (error instanceof NetChangedError) return NextResponse.json({ error: error.message }, { status: 409, headers });
      throw error;
    }
  });
}
