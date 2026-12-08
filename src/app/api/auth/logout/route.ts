import { NextResponse } from 'next/server';
import { LOCK_COOKIE } from '@/lib/lock';

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(LOCK_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
