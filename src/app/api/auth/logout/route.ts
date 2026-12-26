import { NextResponse } from 'next/server';
import { LOCK_COOKIE } from '@/lib/lock';
import { OWNER_COOKIE } from '@/lib/owner-lock';

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(LOCK_COOKIE, '', { path: '/', maxAge: 0 });
  res.cookies.set(OWNER_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
