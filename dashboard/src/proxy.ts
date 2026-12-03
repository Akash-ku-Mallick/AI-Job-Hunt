// Copyright (c) 2026 Akash Kumar Mallick. All Rights Reserved.
// SPDX-License-Identifier: LicenseRef-AIJobHunt-Personal-NonCommercial
// See LICENSE and NOTICE in the repository root for attribution and usage terms.

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Next.js 16 "proxy" (formerly middleware).
 * Handles host-based routing for the `admin.*` subdomain and performs cookie presence checks.
 * Full token & live role verification happens in API routes (requireAuth / requireAdmin) and AuthGuard.
 */
const PUBLIC_PAGES = ['/login', '/register'];

function isAdminSubdomain(request: NextRequest): boolean {
  const rawHost =
    request.headers.get('x-forwarded-host') ||
    request.headers.get('host') ||
    '';
  const hostname = rawHost.split(',')[0].trim().split(':')[0].toLowerCase();
  const prefix = (process.env.ADMIN_SUBDOMAIN_PREFIX || 'admin').trim().toLowerCase() || 'admin';
  return hostname.startsWith(`${prefix}.`);
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const adminHost = isAdminSubdomain(request);

  if (adminHost) {
    const isAdminPublic =
      pathname === '/login' ||
      pathname === '/admin/login' ||
      pathname.startsWith('/login/') ||
      pathname.startsWith('/admin/login/');

    const hasAdminSession =
      !!request.cookies.get('admin_access_token')?.value ||
      !!request.cookies.get('admin_refresh_token')?.value;

    if (!isAdminPublic && !hasAdminSession) {
      return NextResponse.redirect(new URL('/login', request.url));
    }

    // Rewrite clean subdomain URLs (/ -> /admin, /users -> /admin/users, /login -> /admin/login)
    if (!pathname.startsWith('/admin')) {
      const targetPath = pathname === '/' ? '/admin' : `/admin${pathname}`;
      const rewriteUrl = request.nextUrl.clone();
      rewriteUrl.pathname = targetPath;
      return NextResponse.rewrite(rewriteUrl);
    }

    return NextResponse.next();
  }

  // On the main domain, block /admin/* unless explicit local fallback is enabled
  const allowPathFallback = process.env.ADMIN_ALLOW_PATH_FALLBACK === 'true';
  if (!allowPathFallback && (pathname === '/admin' || pathname.startsWith('/admin/'))) {
    return NextResponse.redirect(new URL('/', request.url));
  }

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
