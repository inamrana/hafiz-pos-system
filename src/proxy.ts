import { NextRequest, NextResponse } from 'next/server';
import { LOCK_COOKIE, isUnlocked } from '@/lib/lock';
import { OWNER_COOKIE, ownerSessionExpiry } from '@/lib/owner-lock';

const OWNER_PAGES = ['/stock/manage', '/expenses', '/activity', '/net-total', '/settings'];

// Paths reachable without signing in.
const PUBLIC = new Set(['/login', '/api/auth/login', '/api/auth/logout', '/api/cron/reports']);

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.has(pathname)) return NextResponse.next();
  if (isUnlocked(req.cookies.get(LOCK_COOKIE)?.value)) {
    if (OWNER_PAGES.some((p) => pathname === p || pathname.startsWith(p + '/')) &&
        !ownerSessionExpiry(req.cookies.get(OWNER_COOKIE)?.value)) {
      const url = req.nextUrl.clone();
      url.pathname = '/owner-unlock';
      url.search = '';
      url.searchParams.set('next', pathname + req.nextUrl.search);
      return NextResponse.redirect(url);
    }
    const response = NextResponse.next();
    if (OWNER_PAGES.some((p) => pathname === p || pathname.startsWith(p + '/'))) response.headers.set('Cache-Control', 'private, no-store');
    return response;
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
