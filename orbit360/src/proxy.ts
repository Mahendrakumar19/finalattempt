import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// English lives at the root (/daily/…), Hindi under /hi (/hi/daily/…).
// Inside the app every route sits under app/[lang], so the root is rewritten to /en/….
const FILE = /\.(?:webp|png|jpe?g|svg|ico|txt|xml|webmanifest|js|css|map|woff2?)$/i;

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (FILE.test(pathname) || pathname.startsWith('/api/')) return NextResponse.next();

  // Share images keep the address Next gives them (/en/…/opengraph-image): link previews often do not follow redirects
  if (/^\/en(\/.*)?\/opengraph-image$/.test(pathname)) return NextResponse.next();

  // /en/… is never a public address: send it to the root form
  if (pathname === '/en' || pathname.startsWith('/en/')) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(3) || '/';
    return NextResponse.redirect(url, 308);
  }

  // The address as the visitor sees it, for pages that get no params (such as the 404 page)
  const headers = new Headers(request.headers);
  headers.set('x-orbit-path', pathname);

  if (pathname === '/hi' || pathname.startsWith('/hi/')) return NextResponse.next({ request: { headers } });

  const url = request.nextUrl.clone();
  url.pathname = `/en${pathname === '/' ? '' : pathname}`;
  return NextResponse.rewrite(url, { request: { headers } });
}

export const config = {
  matcher: ['/((?!_next/).*)'],
};
