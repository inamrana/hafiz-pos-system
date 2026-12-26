import { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/lib/api-auth';
import { OWNER_COOKIE, OWNER_COOKIE_OPTIONS, ownerPassword, ownerPasswordMatches, ownerSessionExpiry, makeOwnerSession } from '@/lib/owner-lock';

export async function GET(req: NextRequest) {
  return withAuth(req, () => NextResponse.json({
    configured: !!ownerPassword(),
    expiresAt: ownerSessionExpiry(req.cookies.get(OWNER_COOKIE)?.value),
  }, { headers: { 'Cache-Control': 'no-store' } }));
}

export async function POST(req: NextRequest) {
  return withAuth(req, async () => {
    const password = ownerPassword();
    if (!password) return NextResponse.json({ error: 'Owner password is not configured. Contact the owner.' }, { status: 503 });
    const body = await req.json().catch(() => ({}));
    if (!ownerPasswordMatches(body?.password)) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return NextResponse.json({ error: 'Wrong owner password' }, { status: 401 });
    }
    const res = NextResponse.json({ ok: true });
    res.cookies.set(OWNER_COOKIE, makeOwnerSession(password), OWNER_COOKIE_OPTIONS);
    return res;
  });
}

export async function DELETE(req: NextRequest) {
  return withAuth(req, () => {
    const res = NextResponse.json({ ok: true });
    res.cookies.set(OWNER_COOKIE, '', { ...OWNER_COOKIE_OPTIONS, maxAge: 0 });
    return res;
  });
}
