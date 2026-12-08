import { NextRequest, NextResponse } from 'next/server';
import { LOCK_COOKIE, isUnlocked } from '@/lib/lock';

// Paths reachable without signing in.
const PUBLIC = new Set(['/login', '/api/auth/login', '/api/auth/logout', '/api/cron/reports']);

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.has(pathname) || isUnlocked(req.cookies.get(LOCK_COOKIE)?.value)) {
    return NextResponse.next();
  }
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Locked — please sign in' }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  if (pathname !== '/') url.searchParams.set('next', pathname + req.nextUrl.search);
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except Next's static assets and public files.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
