import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dict, href, isLang, type Lang } from '@/lib/i18n';
import { startQuiz, NotFound, FA_PUBLIC_URL } from '@/lib/api';
import { Header, Footer } from '@/components/Header';
import { QuizPlayer } from '@/components/QuizPlayer';

async function load(slug: string, lang: Lang) {
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(slug)) notFound();
  try { return await startQuiz(slug, lang); } catch (e) { if (e instanceof NotFound) notFound(); throw e; }
}

export async function generateMetadata({ params }: PageProps<'/[lang]/quiz/[slug]'>): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!isLang(lang)) return {};
  const { quiz } = await load(slug, lang);
  const path = `/quiz/${slug}`;
  return {
    title: quiz.title, description: quiz.description || dict(lang).quizMeta,
    alternates: { canonical: href(lang, path), languages: { en: path, hi: `/hi${path}`, 'x-default': path } },
  };
}

export default async function QuizPage({ params }: PageProps<'/[lang]/quiz/[slug]'>) {
  const { lang, slug } = await params;
  if (!isLang(lang)) notFound();
  const t = dict(lang);
  const { quiz, questions, customHtml } = await load(slug, lang);
  return (
    <>
      <Header lang={lang} path={`/quiz/${slug}`} />
      <main id="main" className="wrap">
        <div className="article">
          <div className="crumb"><Link href={href(lang, '/quiz')}>{t.quizTitle}</Link></div>
          <h1>{quiz.title}</h1>
          {quiz.description && <p className="lede">{quiz.description}</p>}
          {customHtml ? (
            // Full HTML papers run on the Final Attempt site, where their own scoring and leaderboard live
            <p><a className="btn" href={`${FA_PUBLIC_URL}/api/quizzes/daily/${encodeURIComponent(quiz.slug || quiz.id)}/html`} target="_blank" rel="noopener">{t.openPaper}</a></p>
          ) : questions.length === 0 ? (
            <p className="empty">{t.noQuiz}</p>
          ) : (
            <QuizPlayer lang={lang} slug={quiz.slug || quiz.id} title={quiz.title} questions={questions} timeLimitMins={Number(quiz.timeLimitMins) || 0} />
          )}
        </div>
      </main>
      <Footer lang={lang} />
    </>
  );
}
