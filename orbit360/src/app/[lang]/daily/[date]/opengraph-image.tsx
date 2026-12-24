import { dict, formatDate, isLang } from '@/lib/i18n';
import { OG_SIZE, shareImage } from '@/components/ShareImage';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Orbit360';

export default async function Image({ params }: { params: Promise<{ lang: string; date: string }> }) {
  const { lang: raw, date } = await params;
  const lang = isLang(raw) ? raw : 'en';
  const t = dict(lang);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? formatDate(lang, date) : '';
  return shareImage({
    kicker: lang === 'hi' ? 'दैनिक अंक' : 'Daily edition',
    title: day ? (lang === 'hi' ? `${day} का करेंट अफेयर्स` : `Current affairs of ${day}`) : t.tagline,
    footer: t.tagline,
    lang,
  });
}
