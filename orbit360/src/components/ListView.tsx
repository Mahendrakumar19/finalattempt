import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dict, href, type Exam, type Lang } from '@/lib/i18n';
import { getList } from '@/lib/api';
import { Header, ExamLens, Footer } from './Header';
import { StoryCard } from './Cards';
import { Pager } from './Pager';

export function listMetadata(lang: Lang, path: string, title: string, description: string, page: number): Metadata {
  return {
    title: page > 1 ? `${title} (${page})` : title,
    description,
    alternates: { canonical: href(lang, path) + (page > 1 ? `?page=${page}` : ''), languages: { en: path, hi: `/hi${path}`, 'x-default': path } },
    openGraph: { title, description },
  };
}

/** A paged list of story cards for one exam, state, section or "places in news". */
export async function ListView({ lang, path, title, intro, filters, exam, page, showLens = true, images = false }: {
  /** Show each story's first picture (the place map on Places in news) */
  images?: boolean;
  lang: Lang; path: string; title: string; intro?: string; filters: Record<string, string>; exam?: Exam; page: number; showLens?: boolean;
}) {
  const t = dict(lang);
  const data = await getList(lang, { ...filters, page: String(page), limit: '20' }, exam);
  if (page > 1 && data.items.length === 0) notFound();
  return (
    <>
      <Header lang={lang} path={path} exam={exam} />
      {showLens && <ExamLens lang={lang} path={path} exam={exam} />}
      <main id="main" className="wrap stack">
        <div className="page-head">
          <div>
            <h1>{title}</h1>
            {intro && <p className="meta">{intro}</p>}
          </div>
        </div>
        {data.items.length === 0 ? <p className="empty">{t.noStories}</p> : (
          <div className="cards">{data.items.map(c => <StoryCard key={c.id} lang={lang} card={c} image={images} />)}</div>
        )}
        <Pager lang={lang} path={path} page={data.page} total={data.total} limit={data.limit} exam={exam} />
      </main>
      <Footer lang={lang} />
    </>
  );
}
