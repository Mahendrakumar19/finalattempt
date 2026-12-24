import 'server-only';
import crypto from 'crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { SITE_URL } from './api';

// Server-only sign-in plumbing. Tokens live in httpOnly cookies on this domain; the browser never sees them.
const API = (process.env.ORBIT_API_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
export const FA_PUBLIC_URL = (process.env.FA_PUBLIC_URL || 'https://finalattemptias.com').replace(/\/+$/, '');
export const CALLBACK_URL = `${SITE_URL}/api/auth/callback`;

export const AT = 'o360_at';      // access token
export const RT = 'o360_rt';      // refresh token
export const SIGNED_IN = 'o360_in'; // "1" while signed in; readable by the page so it knows to ask for the account
export const STATE = 'o360_state';

const secure = SITE_URL.startsWith('https://');
const base = { httpOnly: true, secure, sameSite: 'lax' as const, path: '/' };
const MONTH = 30 * 24 * 60 * 60;

/** Seconds until a JWT expires (read without verifying: the backend verifies). */
export function secondsLeft(token: string): number {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return Math.max(0, Math.floor(Number(payload.exp) - Date.now() / 1000));
  } catch { return 0; }
}

export function setTokens(res: NextResponse, accessToken: string, refreshToken?: string) {
  const atAge = Math.min(MONTH, secondsLeft(accessToken)) || 60 * 60;
  res.cookies.set(AT, accessToken, { ...base, maxAge: atAge });
  if (refreshToken) res.cookies.set(RT, refreshToken, { ...base, maxAge: MONTH });
  res.cookies.set(SIGNED_IN, '1', { ...base, httpOnly: false, maxAge: MONTH });
}

export function clearTokens(res: NextResponse) {
  for (const name of [AT, RT, SIGNED_IN]) res.cookies.set(name, '', { ...base, httpOnly: name !== SIGNED_IN, maxAge: 0 });
}

export const newState = () => crypto.randomBytes(24).toString('base64url');

export function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Only this site's own paths; anything else becomes the home page. */
export function safeNext(v: unknown): string {
  const s = String(v ?? '');
  return /^\/(?!\/)[^\s\\]*$/.test(s) && s.length <= 300 ? s : '/';
}

/** State-changing requests must come from this site's own pages. */
export function fromThisSite(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return req.headers.get('sec-fetch-site') === 'same-origin';
  try { return new URL(origin).host === req.nextUrl.host || origin === SITE_URL; } catch { return false; }
}

export async function exchangeCode(code: string) {
  const res = await fetch(`${API}/api/orbit/v1/auth/exchange`, {
    method: 'POST', cache: 'no-store',
    headers: { 'content-type': 'application/json', 'x-orbit-secret': process.env.ORBIT360_EXCHANGE_SECRET || '' },
    body: JSON.stringify({ code, redirectUri: CALLBACK_URL }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) return null;
  return body.data as { accessToken: string; refreshToken: string; user: { id: string; fullName: string } };
}

/** New tokens from the backend's refresh endpoint (it reads and rotates the refresh cookie). */
async function refresh(refreshToken: string): Promise<{ accessToken: string; refreshToken?: string } | null> {
  const res = await fetch(`${API}/api/auth/refresh`, {
    method: 'POST', cache: 'no-store', headers: { cookie: `refreshToken=${encodeURIComponent(refreshToken)}` },
  });
  if (!res.ok) return null;
  const body = await res.json().catch(() => null);
  if (!body?.data?.accessToken) return null;
  const rotated = res.headers.getSetCookie().map(c => c.match(/^refreshToken=([^;]+)/)?.[1]).find(Boolean);
  return { accessToken: body.data.accessToken, refreshToken: rotated ? decodeURIComponent(rotated) : undefined };
}

export type BackendResult = { status: number; body: any; tokens?: { accessToken: string; refreshToken?: string }; signedOut?: boolean };

/** Calls the backend as the signed-in reader, refreshing the access token once if it has expired. */
export async function asReader(req: NextRequest, path: string, init: { method?: string; body?: string } = {}): Promise<BackendResult> {
  let at = req.cookies.get(AT)?.value || '';
  const rt = req.cookies.get(RT)?.value || '';
  const lang = req.nextUrl.searchParams.get('lang') === 'hi' ? 'hi' : 'en';
  const call = (token: string) => fetch(`${API}${path}${path.includes('?') ? '&' : '?'}lang=${lang}`, {
    method: init.method || 'GET', cache: 'no-store', body: init.body,
    headers: { authorization: `Bearer ${token}`, 'x-locale': lang, ...(init.body ? { 'content-type': 'application/json' } : {}) },
  });
  let tokens: BackendResult['tokens'];
  if ((!at || secondsLeft(at) < 60) && rt) {
    tokens = (await refresh(rt)) || undefined;
    if (!tokens) return { status: 401, body: { success: false }, signedOut: true };
    at = tokens.accessToken;
  }
  if (!at) return { status: 401, body: { success: false }, signedOut: true };
  let res = await call(at);
  if (res.status === 401 && rt && !tokens) {
    tokens = (await refresh(rt)) || undefined;
    if (!tokens) return { status: 401, body: { success: false }, signedOut: true };
    res = await call(tokens.accessToken);
  }
  const body = await res.json().catch(() => null);
  return { status: res.status, body, tokens, signedOut: res.status === 401 };
}

export async function logoutBackend(accessToken: string) {
  await fetch(`${API}/api/auth/logout`, { method: 'POST', cache: 'no-store', headers: { authorization: `Bearer ${accessToken}` } }).catch(() => {});
}
