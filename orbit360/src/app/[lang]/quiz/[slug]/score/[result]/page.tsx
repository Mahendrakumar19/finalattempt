import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dict, href, isLang, type Lang } from '@/lib/i18n';
import { startQuiz, NotFound } from '@/lib/api';
import { parseScore } from '@/lib/score';
import { Header, Footer } from '@/components/Header';

// The page a shared score link opens. Its preview card shows the score; the page invites the reader to take the quiz.
async function load(slug: string, lang: Lang) {
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(slug)) notFound();
  try { return (await startQuiz(slug, lang)).quiz; } catch (e) { if (e instanceof NotFound) notFound(); throw e; }
}

export async function generateMetadata({ params }: PageProps<'/[lang]/quiz/[slug]/score/[result]'>): Promise<Metadata> {
  const { lang, slug, result } = await params;
  const score = parseScore(result);
  if (!isLang(lang) || !score) return {};
  const t = dict(lang);
  const quiz = await load(slug, lang);
  return {
    title: `${t.scoreTitle(score.s, score.n)}: ${quiz.title}`,
    description: t.scoreBody,
    // Every score has its own address; only the quiz itself belongs in search
    robots: { index: false, follow: true },
    alternates: { canonical: href(lang, `/quiz/${slug}`) },
  };
}

export default async function ScorePage({ params }: PageProps<'/[lang]/quiz/[slug]/score/[result]'>) {
  const { lang, slug, result } = await params;
  const score = parseScore(result);
  if (!isLang(lang) || !score) notFound();
  const t = dict(lang);
  const quiz = await load(slug, lang);
  return (
    <>
      <Header lang={lang} path={`/quiz/${slug}/score/${result}`} />
      <main id="main" className="wrap">
        <div className="article">
          <div className="crumb"><Link href={href(lang, '/quiz')}>{t.quizTitle}</Link></div>
          <h1>{quiz.title}</h1>
          <div className="panel sun">
            <div className="score">{score.s} / {score.n}</div>
            <p>{t.scoreBody}</p>
          </div>
          <p className="actions"><Link className="btn" href={href(lang, `/quiz/${quiz.slug || quiz.id}`)}>{t.takeThisQuiz}</Link></p>
        </div>
      </main>
      <Footer lang={lang} />
    </>
  );
}
