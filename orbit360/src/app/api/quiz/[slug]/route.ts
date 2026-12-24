import { NextResponse, type NextRequest } from 'next/server';
import { AT } from '@/lib/session';
import { submitQuiz, quizStanding } from '@/lib/api';

// The browser posts answers here; this server passes them on to the backend.
export async function POST(request: NextRequest, ctx: RouteContext<'/api/quiz/[slug]'>) {
  const { slug } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(slug)) return NextResponse.json({ success: false }, { status: 404 });
  const raw = await request.text();
  if (raw.length > 20_000) return NextResponse.json({ success: false }, { status: 413 });
  let body: any;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ success: false }, { status: 400 }); }
  const answers: Record<string, string> = {};
  for (const [k, v] of Object.entries(body?.answers || {}).slice(0, 300)) {
    if (typeof v === 'string' && /^[A-E]$/.test(v) && k.length <= 100) answers[k] = v;
  }
  const lang = body?.lang === 'hi' ? 'hi' : 'en';
  const secs = Math.min(86_400, Math.max(0, Number(body?.timeTakenSecs) || 0));
  // Signed-in readers have the attempt saved to their Final Attempt account
  const { status, body: out } = await submitQuiz(slug, lang, answers, secs, request.cookies.get(AT)?.value);
  // How the score compares with signed-in takers; left out when there are too few of them
  if (out?.success && out.data && Number.isFinite(Number(out.data.score))) {
    out.data.standing = await quizStanding(slug, Number(out.data.score)).catch(() => null);
  }
  return NextResponse.json(out ?? { success: false }, { status: status >= 500 ? 502 : status, headers: { 'cache-control': 'no-store' } });
}
