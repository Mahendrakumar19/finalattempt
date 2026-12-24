import { getNews } from '@/lib/api';
import { dict, formatDate, isLang } from '@/lib/i18n';
import { OG_SIZE, shareImage } from '@/components/ShareImage';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Orbit360';

export default async function Image({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const { lang: raw, slug } = await params;
  const lang = isLang(raw) ? raw : 'en';
  const t = dict(lang);
  try {
    const { article: a } = await getNews(slug, lang);
    const kicker = [t.sections[a.section], a.editionDate ? formatDate(lang, a.editionDate) : '', a.gsPaper].filter(Boolean).join('  ·  ');
    return shareImage({ kicker, title: a.title, footer: t.tagline, lang });
  } catch {
    return shareImage({ kicker: t.siteName, title: t.tagline, footer: 'orbit360.in', lang });
  }
}
