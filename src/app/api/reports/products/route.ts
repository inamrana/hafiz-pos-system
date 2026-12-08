import { NextRequest, NextResponse } from 'next/server';
import { reportsRepo } from '@/lib/repo';
import { withAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  return withAuth(req, async () => {
    const p = req.nextUrl.searchParams;
    const from = p.get('from') || undefined;
    const to = p.get('to') || undefined;
    // ?buyers=1&itemId=12 (or &name=... for custom lines): who bought this product, and when.
    if (p.get('buyers')) {
      const itemId = Number(p.get('itemId')) || null;
      return NextResponse.json(await reportsRepo.productBuyers({ itemId, name: p.get('name') || '', from, to }));
    }
    return NextResponse.json(await reportsRepo.products({ from, to }));
  });
}
