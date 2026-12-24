import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dict, formatDate, href, isLang, toExam } from '@/lib/i18n';
import { getDay, NotFound, type Day } from '@/lib/api';
import { Header, ExamLens, Footer } from '@/components/Header';
import { Grouped } from '@/components/Cards';

async function load(date: string, lang: 'en' | 'hi', exam?: ReturnType<typeof toExam>): Promise<Day> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();
  try { return await getDay(date, lang, exam); } catch (e) { if (e instanceof NotFound) notFound(); throw e; }
}

export async function generateMetadata({ params }: PageProps<'/[lang]/daily/[date]'>): Promise<Metadata> {
  const { lang, date } = await params;
  if (!isLang(lang)) return {};
  const t = dict(lang);
  const day = await load(date, lang);
  const label = formatDate(lang, day.date);
  return {
    title: t.dailyTitle(label),
    description: t.dailyMeta(label),
    alternates: { canonical: href(lang, `/daily/${date}`), languages: { en: `/daily/${date}`, hi: `/hi/daily/${date}`, 'x-default': `/daily/${date}` } },
    openGraph: { title: t.dailyTitle(label), description: t.dailyMeta(label), type: 'website' },
  };
}

export default async function DailyPage({ params, searchParams }: PageProps<'/[lang]/daily/[date]'>) {
  const { lang, date } = await params;
  if (!isLang(lang)) notFound();
  const exam = toExam((await searchParams).exam);
  const t = dict(lang);
  const day = await load(date, lang, exam);
  const path = `/daily/${day.date}`;

  return (
    <>
      <Header lang={lang} path={path} exam={exam} />
      <ExamLens lang={lang} path={path} exam={exam} />
      <main id="main" className="wrap stack">
        <div className="page-head">
          <div>
            <h1>{t.dailyTitle(formatDate(lang, day.date))}</h1>
            <span className="meta">{t.storiesCount(day.count)}</span>
          </div>
          <nav className="actions" aria-label={t.recentDays}>
            {day.previousDate && <Link className="btn ghost" rel="prev" href={href(lang, `/daily/${day.previousDate}`, exam)}>← {t.previousDay}</Link>}
            {day.nextDate && <Link className="btn ghost" rel="next" href={href(lang, `/daily/${day.nextDate}`, exam)}>{t.nextDay} →</Link>}
          </nav>
        </div>
        {day.articles.length === 0 ? (
          <p className="empty">{t.noStoriesForExam}</p>
        ) : (
          <>
            <section className="brief" aria-labelledby="brief">
              <h2 id="brief">{t.brief}</h2>
              <ol>
                {day.articles.filter(a => a.section !== 'ALSO').slice(0, 5).map(a => (
                  <li key={a.id}><Link href={href(lang, `/news/${a.slug}`)}>{a.title}</Link></li>
                ))}
              </ol>
              <p className="meta"><a href={href(lang, `/daily/${day.date}/post-image`)} target="_blank" rel="nofollow">{t.postImage}</a></p>
            </section>
            <Grouped lang={lang} cards={day.articles} />
          </>
        )}
      </main>
      <Footer lang={lang} />
    </>
  );
}
