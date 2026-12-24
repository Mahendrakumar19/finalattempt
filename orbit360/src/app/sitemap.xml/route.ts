import { getSitemap } from '@/lib/api';
import { abs, xmlEscape, xmlResponse } from '@/lib/seo';

// Sitemap index: pages, the Google News list, and one file of stories per year
export async function GET() {
  let years: string[] = [];
  try {
    const data = await getSitemap();
    years = [...new Set(data.articles.map(a => a.date.slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort().reverse();
  } catch {
    // Without the backend the index still lists the files that do not depend on it
  }
  const files = ['/sitemaps/pages.xml', '/sitemaps/news.xml', ...years.map(y => `/sitemaps/articles-${y}.xml`)];
  return xmlResponse(`<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${files.map(f => `<sitemap><loc>${xmlEscape(abs(f))}</loc></sitemap>`).join('\n')}
</sitemapindex>
`);
}
