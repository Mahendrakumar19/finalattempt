import { NextResponse, type NextRequest } from 'next/server';
import { addView } from '@/lib/api';

// The story page reports a read here once it has loaded in a browser; this server passes it on with the reader's address.
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|headless|lighthouse/i;

export async function POST(request: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const noStore = { 'cache-control': 'no-store' };
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(slug)) return NextResponse.json({ success: false }, { status: 404, headers: noStore });
  if (BOT.test(request.headers.get('user-agent') || '')) return NextResponse.json({ success: true, data: { views: null } }, { headers: noStore });
  const ip = (request.headers.get('x-forwarded-for')?.split(',')[0] || request.headers.get('x-real-ip') || '').trim();
  const views = await addView(slug, ip).catch(() => null);
  return NextResponse.json({ success: true, data: { views } }, { headers: noStore });
}
