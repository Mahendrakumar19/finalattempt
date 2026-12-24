import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dict, formatDate, formatMonth, href, isLang, type Lang } from '@/lib/i18n';
import { getCompilation, NotFound, type Compilation, type CompilationFull } from '@/lib/api';
import { Header, Footer } from './Header';
import { Grouped } from './Cards';

export type CompType = 'weekly' | 'monthly' | 'yearly';

export function periodLabel(lang: Lang, c: Pick<Compilation, 'type' | 'periodKey' | 'fromDate' | 'toDate'>): string {
  const type = String(c.type).toUpperCase();
  if (type === 'MONTHLY' && /^\d{4}-\d{2}$/.test(c.periodKey)) return formatMonth(lang, c.periodKey);
  if (type === 'YEARLY') return c.periodKey;
  return dict(lang).period(formatDate(lang, String(c.fromDate).slice(0, 10)), formatDate(lang, String(c.toDate).slice(0, 10)));
}

export const compPath = (c: Pick<Compilation, 'type' | 'periodKey'>) => `/${String(c.type).toLowerCase()}/${c.periodKey}`;

async function load(type: CompType, period: string, lang: Lang): Promise<CompilationFull> {
  try { return await getCompilation(type, period, lang); } catch (e) { if (e instanceof NotFound) notFound(); throw e; }
}

export async function compilationMetadata(type: CompType, params: Promise<{ lang: string; period: string }>): Promise<Metadata> {
  const { lang, period } = await params;
  if (!isLang(lang)) return {};
  const t = dict(lang);
  const c = await load(type, period, lang);
  const label = periodLabel(lang, c);
  const title = t.compTitle(t.compTypes[c.type], label);
  const path = compPath(c);
  return {
    title, description: t.compMeta(label, c.articleCount),
    alternates: { canonical: href(lang, path), languages: { en: path, hi: `/hi${path}`, 'x-default': path } },
    openGraph: { title, description: t.compMeta(label, c.articleCount) },
  };
}

export async function CompilationPage({ type, params }: { type: CompType; params: Promise<{ lang: string; period: string }> }) {
  const { lang, period } = await params;
  if (!isLang(lang)) notFound();
  const t = dict(lang);
  const c = await load(type, period, lang);
  const label = periodLabel(lang, c);
  return (
    <>
      <Header lang={lang} path={compPath(c)} />
      <main id="main" className="wrap stack">
        <div className="crumb"><Link href={href(lang, '/archive')}>{t.archiveTitle}</Link></div>
        <div className="page-head">
          <div>
            <h1>{t.compTitle(t.compTypes[c.type], label)}</h1>
            <span className="meta">{t.storiesCount(c.articles.length)}</span>
          </div>
          {c.pdfUrl
            ? <a className="btn" href={c.pdfUrl} target="_blank" rel="noopener" type="application/pdf">{t.downloadPdf}</a>
            : c.pdfOtherLang
              ? <><a className="btn" href={c.pdfOtherLang.url} target="_blank" rel="noopener" hrefLang={c.pdfOtherLang.lang} type="application/pdf">{t.pdfOther}</a> <span className="meta">{t.pdfOtherNote}</span></>
              : <span className="meta">{t.pdfLater}</span>}
        </div>
        {c.articles.length === 0 ? <p className="empty">{t.noStories}</p> : <Grouped lang={lang} cards={c.articles} />}
      </main>
      <Footer lang={lang} />
    </>
  );
}
