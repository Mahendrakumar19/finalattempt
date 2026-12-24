import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dict, formatDate, formatMonth, href, isLang, toExam } from '@/lib/i18n';
import { getHome, getSite } from '@/lib/api';
import { SitePromo, OrbitVideos, videosFor } from '@/components/SiteBits';
import { Header, ExamLens, Footer } from '@/components/Header';
import { TodayBand, TopStories, Tile, Rows, ranked } from '@/components/Home';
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
  const [home, site] = await Promise.all([getHome(lang, exam), getSite()]);
  const videos = videosFor(lang, site.videos).slice(0, 3);
  const today = home.today;

  return (
    <>
      <Header lang={lang} path="/" exam={exam} />
      <ExamLens lang={lang} path="/" exam={exam} />
      <main id="main" className="wrap wide">
        {today ? <TodayBand lang={lang} day={today} exam={exam} /> : <p className="empty">{t.noEdition}</p>}
        <div className="g2 home-g">
          <div className="stack">
            {today && today.articles.length > 0 && (() => {
              // A story the admin pinned leads, if it is in this edition (and in the reader's exam view)
              const all = ranked(today.articles);
              const pin = all.findIndex(c => c.slug === site.featuredSlug);
              const list = pin > 0 ? [all[pin], ...all.slice(0, pin), ...all.slice(pin + 1)] : all;
              return (
                <>
                  <TopStories lang={lang} cards={list.slice(0, 3)} />
                  {list.length > 3 && (
                    <section aria-labelledby="rest">
                      <h2 id="rest" className="rail-title">{t.restTitle}</h2>
                      <div className="tiles">{list.slice(3, 9).map(c => <Tile key={c.id} lang={lang} card={c} />)}</div>
                      {list.length > 9 && <Rows lang={lang} cards={list.slice(9)} start={10} />}
                      <p className="more-link"><Link href={href(lang, `/daily/${today.date}`, exam)}>{t.allStories(today.count)} →</Link></p>
                    </section>
                  )}
                </>
              );
            })()}
            {today && today.articles.length === 0 && <p className="empty">{t.noStoriesForExam}</p>}
            {videos.length > 0 && (
              <section aria-labelledby="vids">
                <h2 id="vids" className="rail-title">{t.latestVideos}</h2>
                <OrbitVideos lang={lang} videos={videos} />
                <p className="more-link"><Link href={href(lang, '/videos')}>{t.allVideos} →</Link></p>
              </section>
            )}
          </div>

          <aside className="side">
            <section className="box quiz-cta" aria-labelledby="qc">
              <h2 id="qc">{t.quizCta}</h2>
              <p>{t.quizCtaBody}</p>
              <p style={{ marginTop: 12 }}><Link className="btn" href={href(lang, '/quiz')}>{t.startQuiz}</Link></p>
            </section>
            <StreakBox lang={lang} />
            <SitePromo lang={lang} />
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
            {Object.values(home.stateCounts).some(n => n > 0) && <section className="box" aria-labelledby="states">
              <h2 id="states">{t.stateCorner}</h2>
              <div className="tags">
                {Object.entries(home.stateCounts).filter(([, n]) => n > 0).map(([k, n]) => (
                  <Link key={k} className="st chip-link" href={href(lang, `/state/${STATE_SLUG[k] || k.toLowerCase()}`)}>{t.states[k] || k} · {n}</Link>
                ))}
              </div>
            </section>}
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
