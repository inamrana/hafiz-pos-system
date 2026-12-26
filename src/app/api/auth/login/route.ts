import { NextRequest, NextResponse } from 'next/server';
import { OWNER_COOKIE } from '@/lib/owner-lock';
import { LOCK_COOKIE, LOCK_COOKIE_OPTIONS, lockPassword, passwordMatches, unlockToken } from '@/lib/lock';

export async function POST(req: NextRequest) {
  const { password } = await req.json().catch(() => ({ password: '' }));
  const configured = lockPassword();
  if (!configured) return NextResponse.json({ ok: true, unlocked: 'no-password-set' });
  if (typeof password !== 'string' || !passwordMatches(password)) {
    // Slow down guessing.
    await new Promise((r) => setTimeout(r, 1000));
    return NextResponse.json({ error: 'Wrong password' }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(LOCK_COOKIE, unlockToken(configured), LOCK_COOKIE_OPTIONS);
  res.cookies.set(OWNER_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
