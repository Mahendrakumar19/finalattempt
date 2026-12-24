import { NextResponse, type NextRequest } from 'next/server';
import { STATE, exchangeCode, safeNext, sameText, setTokens } from '@/lib/session';
import { SITE_URL } from '@/lib/api';

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code') || '';
  const state = req.nextUrl.searchParams.get('state') || '';
  const [saved = '', lang = 'en', next = '%2F'] = (req.cookies.get(STATE)?.value || '').split('|');
  const home = lang === 'hi' ? '/hi' : '';
  const fail = () => {
    const res = NextResponse.redirect(new URL(`${home}/signin-error`, SITE_URL), 303);
    res.cookies.set(STATE, '', { path: '/api/auth', maxAge: 0 });
    return res;
  };
  // The state must be the one this browser was given when it left for Final Attempt
  if (!code || !saved || !state || !sameText(saved, state)) return fail();
  const data = await exchangeCode(code);
  if (!data) return fail();
  const res = NextResponse.redirect(new URL(safeNext(decodeURIComponent(next)), SITE_URL), 303);
  setTokens(res, data.accessToken, data.refreshToken);
  res.cookies.set(STATE, '', { path: '/api/auth', maxAge: 0 });
  res.headers.set('cache-control', 'no-store');
  return res;
}
