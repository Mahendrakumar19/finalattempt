import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { Inter, Newsreader, Noto_Sans_Devanagari } from 'next/font/google';
import { dict, isLang, LANGS } from '@/lib/i18n';
import { SITE_URL } from '@/lib/api';
import '../globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const newsreader = Newsreader({ subsets: ['latin'], variable: '--font-newsreader', display: 'swap', weight: ['500', '700'] });
const deva = Noto_Sans_Devanagari({ subsets: ['devanagari'], variable: '--font-deva', display: 'swap', weight: ['400', '600', '700'] });

export const dynamicParams = false;
export function generateStaticParams() {
  return LANGS.map(lang => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<'/[lang]'>): Promise<Metadata> {
  const { lang } = await params;
  const t = dict(isLang(lang) ? lang : 'en');
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: `${t.siteName}: ${t.tagline}`, template: `%s | ${t.siteName}` },
    description: t.tagline,
    applicationName: t.siteName,
    icons: { icon: '/logo-badge.webp', apple: '/logo-badge.webp' },
    openGraph: { siteName: t.siteName, locale: lang === 'hi' ? 'hi_IN' : 'en_IN', type: 'website' },
    twitter: { card: 'summary_large_image' },
  };
}

export const viewport: Viewport = { themeColor: '#0C1E3B', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children, params }: LayoutProps<'/[lang]'>) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <html lang={lang} className={`${inter.variable} ${newsreader.variable} ${deva.variable}`}>
      <body>
        <a className="skip" href="#main">{lang === 'hi' ? 'मुख्य सामग्री पर जाएँ' : 'Skip to content'}</a>
        <link rel="alternate" type="application/rss+xml" title={lang === 'hi' ? 'Orbit360 (हिंदी)' : 'Orbit360'} href={`/rss/${lang}.xml`} />
        {children}
      </body>
    </html>
  );
}
