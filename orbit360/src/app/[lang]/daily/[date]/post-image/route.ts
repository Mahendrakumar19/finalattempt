import { getDay, NotFound } from '@/lib/api';
import { dict, formatDate, isLang } from '@/lib/i18n';
import { postImage } from '@/components/ShareImage';

const RANK: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

// /daily/2026-12-24/post-image: the day's top five stories as a square picture, ready for WhatsApp and Instagram
export async function GET(_req: Request, ctx: RouteContext<'/[lang]/daily/[date]/post-image'>) {
  const { lang, date } = await ctx.params;
  if (!isLang(lang) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return new Response('Not found', { status: 404 });
  const t = dict(lang);
  let day;
  try { day = await getDay(date, lang); } catch (e) {
    return new Response(e instanceof NotFound ? 'Not found' : 'Not available right now.', { status: e instanceof NotFound ? 404 : 503 });
  }
  const top = [...day.articles].sort((a, b) => (RANK[a.importance || ''] ?? 3) - (RANK[b.importance || ''] ?? 3)).slice(0, 5);
  if (!top.length) return new Response('Not found', { status: 404 });
  const label = formatDate(lang, day.date);
  const img = await postImage({ kicker: label, title: t.postHeading, footer: t.postMore, items: top.map(c => c.title), lang });
  if (!img) return new Response('The picture could not be made. Try again in a minute.', { status: 503, headers: { 'retry-after': '60' } });
  img.headers.set('x-robots-tag', 'noindex');
  img.headers.set('content-disposition', `inline; filename="orbit360-${day.date}-${lang}.png"`);
  return img;
}
