import { NextResponse, type NextRequest } from 'next/server';
import { AT, clearTokens, fromThisSite, logoutBackend, safeNext } from '@/lib/session';
import { SITE_URL } from '@/lib/api';

// A form on this site posts here; the backend session ends and the cookies go
export async function POST(req: NextRequest) {
  if (!fromThisSite(req)) return NextResponse.json({ success: false }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const next = safeNext(form?.get('next'));
  const at = req.cookies.get(AT)?.value;
  if (at) await logoutBackend(at);
  const res = NextResponse.redirect(new URL(next, SITE_URL), 303);
  clearTokens(res);
  return res;
}
