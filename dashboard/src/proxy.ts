import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Next.js 16 "proxy" (formerly middleware). Page requests without any session cookie are
 * redirected to /login. This is a presence check only — tokens are verified by the API
 * routes (requireAuth) and the client AuthGuard; never rely on this for authorization.
 */
const PUBLIC_PAGES = ['/login', '/register'];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PUBLIC_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next();
  }

  const hasSession =
    !!request.cookies.get('access_token')?.value || !!request.cookies.get('refresh_token')?.value;
  if (hasSession) {
    return NextResponse.next();
  }

  return NextResponse.redirect(new URL('/login', request.url));
}

export const config = {
  // Skip API routes, Next internals and any path with a file extension (static assets).
  matcher: ['/((?!api/|_next/|.*\\..*).*)'],
};
