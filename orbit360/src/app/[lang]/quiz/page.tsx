import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { dict, formatDate, href, isLang, type Lang } from '@/lib/i18n';
import { getQuizList, getTodayQuiz, isMegaQuiz, type Quiz } from '@/lib/api';
import { Header, Footer } from '@/components/Header';

export async function generateMetadata({ params }: PageProps<'/[lang]/quiz'>): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  const t = dict(lang);
  return { title: t.quizTitle, description: t.quizMeta, alternates: { canonical: href(lang, '/quiz'), languages: { en: '/quiz', hi: '/hi/quiz', 'x-default': '/quiz' } } };
}

const quizKey = (q: Quiz) => q.slug || q.id;

function Meta({ lang, q }: { lang: Lang; q: Quiz }) {
  const t = dict(lang);
  const bits = [q.publishDate ? formatDate(lang, String(q.publishDate).slice(0, 10)) : '', q.totalQuestions ? t.questions(q.totalQuestions) : '', q.timeLimitMins ? t.minutes(q.timeLimitMins) : ''].filter(Boolean);
  return <span className="meta">{bits.join(' · ')}</span>;
}

export default async function QuizHome({ params }: PageProps<'/[lang]/quiz'>) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  // Rendered per request (today's quiz changes daily); the API answers are still cached for a few minutes
  await connection();
  const t = dict(lang);
  const [today, list] = await Promise.all([getTodayQuiz(lang), getQuizList(lang)]);
  const all = list || [];
  const megas = all.filter(isMegaQuiz).slice(0, 6);
  const earlier = all.filter(q => !isMegaQuiz(q) && (!today || q.id !== today.id)).slice(0, 30);
  return (
    <>
      <Header lang={lang} path="/quiz" />
      <main id="main" className="wrap stack">
        <div className="page-head"><div><h1>{t.quizTitle}</h1><p className="meta">{t.quizMeta}</p></div></div>
        {!today ? <p className="empty">{t.noQuiz}</p> : (
          <section className="hero quiz-card" aria-labelledby="tq">
            <small>{t.todaysQuiz}</small>
            <h2 id="tq" style={{ color: '#fff', fontSize: 26 }}>{today.title}</h2>
            {today.description && <p>{today.description}</p>}
            <p><Meta lang={lang} q={today} /></p>
            <div className="actions"><Link className="btn" href={href(lang, `/quiz/${quizKey(today)}`)}>{t.startQuiz}</Link></div>
          </section>
        )}
        {megas.length > 0 && (
          <section className="box" aria-labelledby="mq">
            <h2 id="mq">{t.megaTitle}</h2>
            <p className="meta">{t.megaMeta}</p>
            <ul className="list">
              {megas.map(q => (
                <li key={q.id}><Link href={href(lang, `/quiz/${quizKey(q)}`)}>{q.title} <Meta lang={lang} q={q} /></Link></li>
              ))}
            </ul>
          </section>
        )}
        {earlier.length > 0 && (
          <section className="box" aria-labelledby="pq">
            <h2 id="pq">{t.pastQuizzes}</h2>
            <ul className="list">
              {earlier.map(q => (
                <li key={q.id}><Link href={href(lang, `/quiz/${quizKey(q)}`)}>{q.title} <Meta lang={lang} q={q} /></Link></li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <Footer lang={lang} />
    </>
  );
}
