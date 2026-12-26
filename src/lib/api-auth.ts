import { NextRequest, NextResponse } from 'next/server';
import { LOCK_COOKIE, isUnlocked } from './lock';
import { OWNER_COOKIE, ownerSessionExpiry } from './owner-lock';

type Handler = () => Promise<NextResponse> | NextResponse;

export function isOwner(req: NextRequest) {
  return !!ownerSessionExpiry(req.cookies.get(OWNER_COOKIE)?.value);
}

export async function withAuth(req: NextRequest, fn: Handler): Promise<NextResponse> {
  if (!isUnlocked(req.cookies.get(LOCK_COOKIE)?.value)) {
    return NextResponse.json({ error: 'Locked — please sign in' }, { status: 401 });
  }
  return fn();
}

export async function withAdminAuth(req: NextRequest, fn: Handler): Promise<NextResponse> {
  return withAuth(req, async () => {
    if (!isOwner(req)) {
      return NextResponse.json({ error: 'Owner password required. Unlock owner controls first.' }, { status: 403, headers: { 'Cache-Control': 'private, no-store' } });
    }
    const res = await fn();
    res.headers.set('Cache-Control', 'private, no-store');
    return res;
  });
}
