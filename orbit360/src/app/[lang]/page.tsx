import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dict, formatDate, formatMonth, href, isLang, toExam } from '@/lib/i18n';
import { getHome } from '@/lib/api';
import { Header, ExamLens, Footer } from '@/components/Header';
import { StoryCard } from '@/components/Cards';
import { StreakBox } from '@/components/Account';
import { JsonLd, siteJsonLd } from '@/components/JsonLd';

const STATE_SLUG: Record<string, string> = { BIHAR: 'bihar', UP: 'uttar-pradesh', ARUNACHAL: 'arunachal-pradesh' };

export async function generateMetadata({ params }: PageProps<'/[lang]'>): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  return { alternates: { canonical: href(lang, '/'), languages: { en: '/', hi: '/hi', 'x-default': '/' } } };
}

export default async function HomePage({ params, searchParams }: PageProps<'/[lang]'>) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const exam = toExam((await searchParams).exam);
  const t = dict(lang);
  const home = await getHome(lang, exam);
  const today = home.today;

  return (
    <>
      <Header lang={lang} path="/" exam={exam} />
      <ExamLens lang={lang} path="/" exam={exam} />
      <main id="main" className="wrap">
        <div className="g2">
          <div className="stack">
            {today ? (
              <section className="hero" aria-labelledby="today">
                <svg className="orbit" width="220" height="220" viewBox="0 0 220 220" aria-hidden="true">
                  <ellipse cx="110" cy="110" rx="100" ry="40" fill="none" stroke="#FBB12E" strokeWidth="2" transform="rotate(-25 110 110)" />
                  <circle cx="110" cy="110" r="60" fill="none" stroke="#3A4A80" strokeWidth="2" />
                </svg>
                <small>{t.latestEdition} · {formatDate(lang, today.date, true)}</small>
                <h1 id="today">{t.editionHeadline(today.count)}</h1>
                {today.summary && <p>{today.summary.replace(/<[^>]+>/g, ' ').trim()}</p>}
                <div className="actions">
                  <Link className="btn" href={href(lang, `/daily/${today.date}`, exam)}>{t.startReading}</Link>
                  <Link className="btn ghost" href={href(lang, '/quiz')}>{t.quizTitle}</Link>
                </div>
              </section>
            ) : (
              <p className="empty">{t.noEdition}</p>
            )}
            {today && today.articles.length > 0 && (
              <section className="cards" aria-label={t.moreToday}>
                {today.articles.slice(0, 6).map(c => <StoryCard key={c.id} lang={lang} card={c} />)}
              </section>
            )}
            {today && today.articles.length === 0 && <p className="empty">{t.noStoriesForExam}</p>}
          </div>

          <aside className="side">
            <StreakBox lang={lang} />
            <section className="box" aria-labelledby="recent">
              <h2 id="recent">{t.recentDays}</h2>
              <ul className="list">
                {home.recentDays.map(d => (
                  <li key={d.date}>
                    <Link href={href(lang, `/daily/${d.date}`, exam)}>{formatDate(lang, d.date)} <span>{t.storiesCount(d.count)}</span></Link>
                  </li>
                ))}
              </ul>
            </section>
            <section className="box" aria-labelledby="states">
              <h2 id="states">{t.stateCorner}</h2>
              <div className="tags">
                {Object.entries(home.stateCounts).map(([k, n]) => (
                  <Link key={k} className="st chip-link" href={href(lang, `/state/${STATE_SLUG[k] || k.toLowerCase()}`)}>{t.states[k] || k} · {n}</Link>
                ))}
              </div>
            </section>
            {home.latestMonthly && (
              <section className="box" aria-labelledby="monthly">
                <h2 id="monthly">{t.monthly}: {formatMonth(lang, home.latestMonthly.periodKey)}</h2>
                <p>{t.monthlyBody(home.latestMonthly.articleCount)}</p>
                <p style={{ marginTop: 10 }}><Link className="btn ghost" href={href(lang, `/monthly/${home.latestMonthly.periodKey}`)}>{t.readOnline}</Link></p>
              </section>
            )}
          </aside>
        </div>
      </main>
      <JsonLd data={siteJsonLd(lang)} />
      <Footer lang={lang} />
    </>
  );
}
