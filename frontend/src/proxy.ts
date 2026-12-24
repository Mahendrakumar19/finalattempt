import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { LOCALE_COOKIE, toLocale } from '@/i18n/index';
import { shortSeriesSlug } from '@/utils/slug';

export function proxy(request: NextRequest) {
  // Read locale from cookie and forward as x-locale request header.
  // This allows any future server-side rendering to be locale-aware.
  const localeCookie = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale = toLocale(localeCookie);

  // Set x-locale header on the forwarded request so layouts/pages
  // can read it server-side if needed in the future.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-locale', locale);
  // Lets layouts give each page a canonical URL of its own
  requestHeaders.set('x-pathname', request.nextUrl.pathname);

  const hasAuthCookie = Boolean(
    request.cookies.get('accessToken')?.value || request.cookies.get('refreshToken')?.value
  );
  const { pathname, search } = request.nextUrl;

  // Test series links shared before their slugs were shortened
  const seriesLink = pathname.match(/^\/test-series\/program\/([^/]+)(\/.*)?$/);
  if (seriesLink && shortSeriesSlug(seriesLink[1]) !== seriesLink[1]) {
    const url = request.nextUrl.clone();
    url.pathname = `/test-series/program/${shortSeriesSlug(seriesLink[1])}${seriesLink[2] || ''}`;
    return NextResponse.redirect(url, 308);
  }

  if (!hasAuthCookie) {
    if (pathname === '/student' || pathname.startsWith('/student/')) {
      const loginUrl = new URL('/auth/login/student', request.url);
      loginUrl.searchParams.set('redirect', `${pathname}${search}`);
      return NextResponse.redirect(loginUrl);
    }
    if (pathname.startsWith('/admin/')) {
      return NextResponse.redirect(new URL('/admin', request.url));
    }
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  // Propagate x-locale to response headers for client consumption
  response.headers.set('x-locale', locale);

  return response;
}

export const config = {
  matcher: [
    // Run on all paths except static assets
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js)$).*)',
  ],
};
