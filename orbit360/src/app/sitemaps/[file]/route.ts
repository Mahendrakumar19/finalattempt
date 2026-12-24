import { getSitemap } from '@/lib/api';
import { EXAMS } from '@/lib/i18n';
import { abs, langPath, lastmod, urlEntry, urlset, xmlResponse, xmlText } from '@/lib/seo';

const STATIC = ['/', '/archive', '/quiz', '/places-in-news', '/videos', '/about', '/privacy', '/terms'];
const LISTS = [
  ...EXAMS.map(e => `/exam/${e}`),
  '/state/bihar', '/state/uttar-pradesh', '/state/arunachal-pradesh',
  '/section/national', '/section/international', '/section/editorial',
];

function istToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

export async function GET(_req: Request, ctx: RouteContext<'/sitemaps/[file]'>) {
  const { file } = await ctx.params;
  const notFound = () => new Response('Not found', { status: 404 });
  const years = /^articles-(\d{4})\.xml$/.exec(file);
  if (file !== 'pages.xml' && file !== 'news.xml' && !years) return notFound();

  let data;
  try {
    data = await getSitemap();
  } catch {
    return new Response('Sitemap is not available right now.', { status: 503, headers: { 'retry-after': '300' } });
  }

  if (file === 'pages.xml') {
    const newest = data.days.map(d => d.date).sort().pop();
    const entries = [
      ...STATIC.map(p => urlEntry(p, { lastmod: p === '/' ? newest : undefined })),
      ...LISTS.map(p => urlEntry(p)),
      ...data.days.map(d => urlEntry(`/daily/${d.date}`, { lastmod: lastmod(d.updatedAt, d.date) })),
      ...data.compilations.map(c => urlEntry(`/${c.type.toLowerCase()}/${c.periodKey}`, { lastmod: lastmod(c.updatedAt) })),
    ];
    return xmlResponse(urlset(entries));
  }

  if (years) {
    const list = data.articles.filter(a => a.date.startsWith(years[1]));
    if (!list.length) return notFound();
    // A Hindi address of a story without Hindi text is marked noindex, so it is left out
    return xmlResponse(urlset(list.map(a => urlEntry(`/news/${a.slug}`, { hi: a.hasHindi, lastmod: lastmod(a.updatedAt, a.date) }))), 3600);
  }

  // Google News: stories of the last two days only
  const today = istToday();
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() - 86400000));
  const recent = data.articles.filter(a => a.date === today || a.date === yesterday).slice(0, 1000);
  const item = (path: string, lang: 'en' | 'hi', title: string, date: string) =>
    `<url><loc>${xmlText(abs(path))}</loc><news:news><news:publication><news:name>Orbit360</news:name><news:language>${lang}</news:language></news:publication><news:publication_date>${date}</news:publication_date><news:title>${xmlText(title)}</news:title></news:news></url>`;
  const entries = recent.flatMap(a => [
    item(`/news/${a.slug}`, 'en', a.title || a.slug, a.date),
    ...(a.hasHindi && a.titleHi ? [item(langPath('hi', `/news/${a.slug}`), 'hi', a.titleHi, a.date)] : []),
  ]);
  return xmlResponse(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${entries.join('\n')}
</urlset>
`);
}
