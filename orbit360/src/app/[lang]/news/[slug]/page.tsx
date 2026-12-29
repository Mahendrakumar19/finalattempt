import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dict, formatDate, href, isLang, type Lang } from '@/lib/i18n';
import { getNews, getQuizList, quizForDate, NotFound, SITE_URL, type NewsPage } from '@/lib/api';
import { cleanHtml, fieldHtml, plain } from '@/lib/html';
import { Header, Footer } from '@/components/Header';
import { StoryCard, Tags } from '@/components/Cards';
import { LensTabs, type Lens } from '@/components/LensTabs';
import { ArticleTools } from '@/components/Account';
import { ViewCount } from '@/components/ViewCount';
import { JsonLd, ORG, breadcrumbs } from '@/components/JsonLd';

async function load(slug: string, lang: Lang): Promise<NewsPage> {
  try { return await getNews(slug, lang); } catch (e) { if (e instanceof NotFound) notFound(); throw e; }
}

/** The localizer keeps English in *_en when it swaps Hindi in; a missing Hindi title means English only. */
const hasHindi = (a: NewsPage['article']) => Boolean(a.title_hi && String(a.title_hi).trim());

export async function generateMetadata({ params }: PageProps<'/[lang]/news/[slug]'>): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!isLang(lang)) return {};
  const { article } = await load(slug, lang);
  const description = plain(article.summary).slice(0, 160);
  const path = `/news/${article.slug}`;
  const languages: Record<string, string> = { en: path, 'x-default': path };
  if (hasHindi(article)) languages.hi = `/hi${path}`;
  return {
    title: article.title,
    description,
    alternates: { canonical: lang === 'hi' && !hasHindi(article) ? path : href(lang, path), languages },
    openGraph: { title: article.title, description, type: 'article', publishedTime: article.publishedDate || undefined },
    robots: lang === 'hi' && !hasHindi(article) ? { index: false, follow: true } : undefined,
  };
}

const LENS_KEYS = ['importantFacts', 'examRelevance', 'background', 'previousContext', 'wayForward', 'keyTakeaways'];

export default async function NewsArticle({ params }: PageProps<'/[lang]/news/[slug]'>) {
  const { lang, slug } = await params;
  if (!isLang(lang)) notFound();
  const t = dict(lang);
  const [{ article: a, previous, next, related, topicQuiz }, quizzes] = await Promise.all([load(slug, lang), getQuizList(lang).catch(() => null)]);
  const dayQuiz = quizForDate(quizzes, a.editionDate);
  const path = `/news/${a.slug}`;
  const why = fieldHtml(a.whyInNews || a.context);
  const highlights = fieldHtml(a.keyHighlights);
  const lenses: Lens[] = LENS_KEYS.map(k => ({ key: k, label: t.lenses[k], html: fieldHtml(a[k]) })).filter(l => l.html);
  const body = cleanHtml(a.content);
  const share = `https://wa.me/?text=${encodeURIComponent(`${a.title} ${SITE_URL}${href(lang, path)}`)}`;
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'NewsArticle', headline: a.title, description: plain(a.summary).slice(0, 300),
    datePublished: a.publishedDate || a.editionDate || undefined, dateModified: a.updatedAt || undefined, inLanguage: lang === 'hi' && hasHindi(a) ? 'hi' : 'en',
    mainEntityOfPage: `${SITE_URL}${href(lang, path)}`, publisher: ORG, author: ORG, isAccessibleForFree: true,
    image: a.imageUrl || a.media?.[0]?.url || `${SITE_URL}${href(lang, path)}/opengraph-image`,
    articleSection: t.sections[a.section] || undefined,
  };
  const trail = breadcrumbs(lang, [
    ...(a.editionDate ? [[formatDate(lang, a.editionDate), href(lang, `/daily/${a.editionDate}`)] as [string, string]] : []),
    [a.title, href(lang, path)],
  ]);

  return (
    <>
      <Header lang={lang} path={path} />
      <main id="main" className="wrap">
        <article className="article" lang={lang === 'hi' && !hasHindi(a) ? 'en' : undefined}>
          <div className="crumb">
            {a.editionDate ? <Link href={href(lang, `/daily/${a.editionDate}`)}>{formatDate(lang, a.editionDate)}</Link> : null}
            {a.editionDate ? ' · ' : ''}{t.sections[a.section] || a.category}
            <ViewCount slug={a.slug} lang={lang} />
          </div>
          <h1>{a.title}</h1>
          <Tags lang={lang} card={a as any} />
          {lang === 'hi' && !hasHindi(a) && <p className="notice" lang="hi">{t.englishOnly}</p>}
          {a.summary && <p className="lede">{plain(a.summary)}</p>}
          {why && (
            <section className="panel sun" aria-labelledby="why">
              <h2 id="why">{t.whyInNews}</h2>
              <div dangerouslySetInnerHTML={{ __html: why }} />
            </section>
          )}
          <LensTabs title={t.view360} lenses={lenses} />
          {body ? (
            <div className="panel prose" dangerouslySetInnerHTML={{ __html: body }} />
          ) : highlights ? (
            <section className="panel" aria-labelledby="hl">
              <h2 id="hl">{t.keyHighlights}</h2>
              <div className="prose" dangerouslySetInnerHTML={{ __html: highlights }} />
            </section>
          ) : null}
          <div className="actions">
            <ArticleTools lang={lang} articleId={a.id} />
            <a className="btn ghost" href={share} target="_blank" rel="noopener noreferrer">{t.shareWhatsApp}</a>
            {(lang === 'en' ? hasHindi(a) : true) && (
              <Link className="btn ghost" href={href(lang === 'en' ? 'hi' : 'en', path)} hrefLang={lang === 'en' ? 'hi' : 'en'}>{t.readOther}</Link>
            )}
            {a.editionDate && <Link className="btn ghost" href={href(lang, `/daily/${a.editionDate}`)}>{t.backToEdition}</Link>}
            {topicQuiz && <Link className="btn" href={href(lang, `/quiz/${topicQuiz.id}`)}>{t.quizOfTopic(topicQuiz.totalQuestions)}</Link>}
            {dayQuiz && a.editionDate && <Link className={topicQuiz ? 'btn ghost' : 'btn'} href={href(lang, `/quiz/${dayQuiz.slug || dayQuiz.id}`)}>{t.quizOfDay(formatDate(lang, a.editionDate))}</Link>}
          </div>
          {(previous || next) && (
            <nav className="near" aria-label={t.moreToday}>
              {previous && <Link href={href(lang, `/news/${previous.slug}`)} rel="prev"><small>← {t.previousStory}</small>{previous.title}</Link>}
              {next && <Link className="next" href={href(lang, `/news/${next.slug}`)} rel="next"><small>{t.nextStory} →</small>{next.title}</Link>}
            </nav>
          )}
          {related.length > 0 && (
            <section className="group" aria-labelledby="rel">
              <h2 id="rel" className="group-title">{t.related}</h2>
              <div className="cards">{related.map(c => <StoryCard key={c.id} lang={lang} card={c} />)}</div>
            </section>
          )}
        </article>
        <JsonLd data={jsonLd} />
        <JsonLd data={trail} />
      </main>
      <Footer lang={lang} />
    </>
  );
}
