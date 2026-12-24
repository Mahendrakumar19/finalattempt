import { getDay, type Card } from '@/lib/api';
import { dict, type Lang } from '@/lib/i18n';
import { plain } from '@/lib/html';
import { abs, langPath, xmlResponse, xmlText } from '@/lib/seo';

// RSS for the last three editions: /rss/en.xml and /rss/hi.xml
export async function GET(_req: Request, ctx: RouteContext<'/rss/[file]'>) {
  const { file } = await ctx.params;
  const m = /^(en|hi)\.xml$/.exec(file);
  if (!m) return new Response('Not found', { status: 404 });
  const lang = m[1] as Lang;
  const t = dict(lang);

  const items: { card: Card; date: string }[] = [];
  try {
    let day = await getDay('latest', lang);
    for (let i = 0; i < 3 && day; i++) {
      for (const card of day.articles) items.push({ card, date: day.date });
      day = day.previousDate ? await getDay(day.previousDate, lang) : (null as any);
    }
  } catch {
    if (!items.length) return new Response('Feed is not available right now.', { status: 503, headers: { 'retry-after': '300' } });
  }

  // Editions are published in the morning, India time
  const pubDate = (d: string) => new Date(`${d}T07:00:00+05:30`).toUTCString();
  const home = abs(langPath(lang, '/'));
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${xmlText(t.siteName)}</title>
<link>${xmlText(home)}</link>
<description>${xmlText(t.tagline)}</description>
<language>${lang === 'hi' ? 'hi-IN' : 'en-IN'}</language>
<atom:link href="${xmlText(abs(`/rss/${lang}.xml`))}" rel="self" type="application/rss+xml"/>
${items[0] ? `<lastBuildDate>${pubDate(items[0].date)}</lastBuildDate>` : ''}
${items.map(({ card, date }) => {
    const link = abs(langPath(lang, `/news/${card.slug}`));
    return `<item><title>${xmlText(card.title)}</title><link>${xmlText(link)}</link><guid isPermaLink="true">${xmlText(link)}</guid><pubDate>${pubDate(date)}</pubDate><description>${xmlText(plain(card.summary))}</description>${card.section && t.sections[card.section] ? `<category>${xmlText(t.sections[card.section])}</category>` : ''}</item>`;
  }).join('\n')}
</channel>
</rss>
`;
  const res = xmlResponse(body);
  res.headers.set('content-type', 'application/rss+xml; charset=utf-8');
  return res;
}
