import 'server-only';
import { SITE_URL } from './api';
import type { Lang } from './i18n';

/** Only the real site is indexed. Staging, previews and local copies tell crawlers to stay away. */
export const IS_LIVE = /^https:\/\/(www\.)?orbit360\.in$/.test(SITE_URL);

export const xmlEscape = (s: unknown) => String(s ?? '').replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);
/** XML 1.0 forbids most control characters; article text pasted from elsewhere sometimes has them. */
export const xmlText = (s: unknown) => xmlEscape(String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, ''));

export const abs = (path: string) => `${SITE_URL}${path === '/' ? '' : path}` || SITE_URL;
export const langPath = (lang: Lang, path: string) => (lang === 'hi' ? (path === '/' ? '/hi' : `/hi${path}`) : path);

/** Date for lastmod: a full time when known, else the plain day. Bad values are dropped. */
export function lastmod(...values: (string | null | undefined)[]): string | undefined {
  for (const v of values) {
    if (!v) continue;
    const s = String(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const d = new Date(s.includes('T') || s.includes(' ') ? s.replace(' ', 'T') : s);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return undefined;
}

export function xmlResponse(body: string, maxAge = 300) {
  return new Response(body, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': `public, max-age=${maxAge}, s-maxage=${maxAge}, stale-while-revalidate=600`,
      ...(IS_LIVE ? {} : { 'x-robots-tag': 'noindex' }),
    },
  });
}

/** One <url> with hreflang links. `hi` false means the page exists in English only. */
export function urlEntry(path: string, opts: { hi?: boolean; lastmod?: string } = {}) {
  const hasHi = opts.hi !== false;
  const alt = hasHi
    ? `<xhtml:link rel="alternate" hreflang="en" href="${xmlEscape(abs(path))}"/><xhtml:link rel="alternate" hreflang="hi" href="${xmlEscape(abs(langPath('hi', path)))}"/><xhtml:link rel="alternate" hreflang="x-default" href="${xmlEscape(abs(path))}"/>`
    : '';
  const mod = opts.lastmod ? `<lastmod>${opts.lastmod}</lastmod>` : '';
  const one = (p: string) => `<url><loc>${xmlEscape(abs(p))}</loc>${mod}${alt}</url>`;
  return hasHi ? one(path) + one(langPath('hi', path)) : one(path);
}

export const urlset = (entries: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join('\n')}\n</urlset>\n`;
