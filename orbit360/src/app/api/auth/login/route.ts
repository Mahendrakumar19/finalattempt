import { NextResponse, type NextRequest } from 'next/server';
import { CALLBACK_URL, FA_PUBLIC_URL, STATE, newState, safeNext } from '@/lib/session';
import { SITE_URL } from '@/lib/api';

// "Sign in" sends the reader to Final Attempt with a fresh state that only this browser holds
export function GET(req: NextRequest) {
  const lang = req.nextUrl.searchParams.get('lang') === 'hi' ? 'hi' : 'en';
  const next = safeNext(req.nextUrl.searchParams.get('next'));
  const state = newState();
  const target = new URL(`${FA_PUBLIC_URL}/connect/orbit360`);
  target.searchParams.set('redirect_uri', CALLBACK_URL);
  target.searchParams.set('state', state);
  target.searchParams.set('lang', lang);
  const res = NextResponse.redirect(target, 302);
  res.cookies.set(STATE, `${state}|${lang}|${encodeURIComponent(next)}`, {
    httpOnly: true, secure: SITE_URL.startsWith('https://'), sameSite: 'lax', path: '/api/auth', maxAge: 10 * 60,
  });
  res.headers.set('cache-control', 'no-store');
  return res;
}
