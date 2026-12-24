import { dict, isLang } from '@/lib/i18n';
import { OG_SIZE, shareImage } from '@/components/ShareImage';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Orbit360';

// The default share card for every page that has no card of its own
export default async function Image({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: raw } = await params;
  const lang = isLang(raw) ? raw : 'en';
  const t = dict(lang);
  return shareImage({
    kicker: lang === 'hi' ? 'हर दिन का करेंट अफेयर्स' : 'Daily current affairs',
    title: t.tagline,
    footer: lang === 'hi' ? 'फ़ाइनल अटेम्प्ट की पहल' : 'A Final Attempt initiative',
    lang,
  });
}
