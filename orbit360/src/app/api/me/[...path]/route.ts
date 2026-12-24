import { NextResponse, type NextRequest } from 'next/server';
import { asReader, clearTokens, fromThisSite, setTokens, type BackendResult } from '@/lib/session';

// The page's own calls for the signed-in reader. Only these paths are passed on.
const ID = /^[A-Za-z0-9_.:-]{1,191}$/;

function route(method: string, parts: string[]): string | null {
  const [a, b] = parts;
  if (method === 'GET' && parts.length === 1 && a === 'session') return '/api/auth/me';
  if (method === 'GET' && parts.length === 1 && a === 'stats') return '/api/orbit/v1/me/stats';
  if (method === 'GET' && parts.length === 1 && a === 'quizzes') return '/api/orbit/v1/me/quizzes';
  if (method === 'GET' && parts.length === 1 && a === 'bookmarks') return '/api/orbit/v1/me/bookmarks';
  if ((method === 'PUT' || method === 'DELETE') && parts.length === 2 && a === 'bookmarks' && ID.test(b)) return `/api/orbit/v1/me/bookmarks/${encodeURIComponent(b)}`;
  if (method === 'POST' && parts.length === 1 && a === 'reading') return '/api/orbit/v1/me/reading';
  return null;
}

function reply(r: BackendResult, path: string) {
  // Only what the page needs about the account
  let body = r.body;
  if (path === '/api/auth/me' && body?.success) body = { success: true, data: { fullName: body.data?.fullName || '', avatarUrl: body.data?.avatarUrl || null } };
  const res = NextResponse.json(body ?? { success: false }, { status: r.status >= 500 ? 502 : r.status, headers: { 'cache-control': 'no-store' } });
  if (r.tokens) setTokens(res, r.tokens.accessToken, r.tokens.refreshToken);
  if (r.signedOut) clearTokens(res);
  return res;
}

async function handle(req: NextRequest, ctx: RouteContext<'/api/me/[...path]'>) {
  const { path } = await ctx.params;
  const target = route(req.method, path);
  if (!target) return NextResponse.json({ success: false }, { status: 404 });
  if (req.method !== 'GET' && !fromThisSite(req)) return NextResponse.json({ success: false }, { status: 403 });
  const r = await asReader(req, target, { method: req.method });
  return reply(r, target);
}

export const GET = handle;
export const PUT = handle;
export const DELETE = handle;
export const POST = handle;
