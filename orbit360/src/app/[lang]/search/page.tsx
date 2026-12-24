import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { dict, href, isLang, toExam } from '@/lib/i18n';
import { search, RateLimited, type Paged } from '@/lib/api';
import { Header, ExamLens, Footer } from '@/components/Header';
import { StoryCard } from '@/components/Cards';
import { Pager, pageParam } from '@/components/Pager';

export async function generateMetadata({ params }: PageProps<'/[lang]/search'>): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  return { title: dict(lang).searchTitle, robots: { index: false, follow: true } };
}

async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get('x-forwarded-for')?.split(',')[0] || h.get('x-real-ip') || '').trim();
}

export default async function SearchPage({ params, searchParams }: PageProps<'/[lang]/search'>) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const sp = await searchParams;
  const t = dict(lang);
  const exam = toExam(sp.exam);
  const q = String(Array.isArray(sp.q) ? sp.q[0] : sp.q || '').trim().slice(0, 80);
  const page = pageParam(sp.page);
  let data: Paged | null = null;
  let busy = false;
  if (q.length >= 2) {
    try { data = await search(q, page, lang, exam, await clientIp()); } catch (e) { if (e instanceof RateLimited) busy = true; else throw e; }
  }

  return (
    <>
      <Header lang={lang} path="/search" exam={exam} />
      <ExamLens lang={lang} path={q ? `/search?q=${encodeURIComponent(q)}` : '/search'} exam={exam} />
      <main id="main" className="wrap stack">
        <h1>{t.searchTitle}</h1>
        <form className="search-form" role="search" action={href(lang, '/search')} method="get">
          {exam && <input type="hidden" name="exam" value={exam} />}
          <label htmlFor="q" className="sr-only">{t.searchTitle}</label>
          <input id="q" name="q" type="search" defaultValue={q} placeholder={t.searchPlaceholder} maxLength={80} autoComplete="off" enterKeyHint="search" />
          <button className="btn" type="submit">{t.searchButton}</button>
        </form>
        {busy && <p className="notice">{t.searchBusy}</p>}
        {q && q.length < 2 && <p className="meta">{t.searchShort}</p>}
        {data && (
          <>
            <p className="meta" aria-live="polite">{t.searchResults(data.total, q)}</p>
            {data.items.length === 0 ? <p className="empty">{t.searchNone}</p> : (
              <div className="cards">{data.items.map(c => <StoryCard key={c.id} lang={lang} card={c} />)}</div>
            )}
            <Pager lang={lang} path="/search" page={data.page} total={data.total} limit={data.limit} exam={exam} query={{ q }} />
          </>
        )}
      </main>
      <Footer lang={lang} />
    </>
  );
}
