import { NextRequest, NextResponse } from 'next/server';
import { settingsRepo } from '@/lib/repo';
import { withAuth, withAdminAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get('owner') === '1') {
    return withAdminAuth(req, async () => NextResponse.json(await settingsRepo.getAll(), { headers: { 'Cache-Control': 'private, no-store' } }));
  }
  return withAuth(req, async () => {
    const settings = await settingsRepo.getAll();
    // Billing needs the receipt profile, never report recipients or private settings.
    const publicKeys = ['shopName', 'address', 'phone', 'currencySymbol', 'receiptFooter', 'lowStockThreshold', 'nearExpiryDays'];
    const visible = Object.fromEntries(publicKeys.filter((key) => key in settings).map((key) => [key, settings[key]]));
    return NextResponse.json(visible, { headers: { 'Cache-Control': 'no-store' } });
  });
}

export async function PUT(req: NextRequest) {
  return withAdminAuth(req, async () => {
    const body = await req.json();
    return NextResponse.json(await settingsRepo.update(body));
  });
}
