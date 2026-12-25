import { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import ArticleDetailClient from './ArticleDetailClient';
import { articlePath } from '@/utils/caArticles';
import { backendLookup } from '@/utils/seo';

interface Props {
  params: Promise<{
    date: string;
    category: string;
    slug: string;
  }>;
  searchParams: Promise<{ lang?: string | string[] }>;
}

/** Route params arrive percent-encoded, so a Hindi slug must be decoded before it can match an article. */
function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function formatSlugToTitle(slug: string): string {
  if (!slug) return 'Daily Current Affairs';
  // Strip date prefixes like "2026-08-26-bihar-" or similar if present
  const cleaned = slug.replace(/^\d{4}-\d{2}-\d{2}-[a-zA-Z0-9]+-/, '').replace(/-/g, ' ');
  return cleaned
    .split(' ')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

interface ArticleMeta {
  title?: string;
  summary?: string;
  category?: string;
  slug?: string;
  publishedDate?: string;
  seo?: { seoTitle?: string; seoDescription?: string; seoKeywords?: string; canonicalUrl?: string };
}

/** The article's own title and SEO fields. Null when the API cannot be reached: the URL is used instead. */
async function fetchArticleMeta(slug: string): Promise<ArticleMeta | null> {
  const apiBase = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
  try {
    const res = await fetch(`${apiBase}/api/dynamic-current-affairs/article/${encodeURIComponent(slug)}`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.data || null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { date, category, slug } = await params;
  const article = await fetchArticleMeta(decodeParam(slug));
  const readableTitle = article?.title || formatSlugToTitle(decodeParam(slug));
  const formattedCategory = (article?.category || decodeParam(category) || 'General').toUpperCase().replace(/_/g, ' ');
  const title = article?.seo?.seoTitle?.trim() || `${readableTitle} | ${formattedCategory} — Final Attempt`;
  const description = article?.seo?.seoDescription?.trim()
    || article?.summary?.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 155)
    || `Read ${readableTitle} (${date}) under ${formattedCategory} current affairs for UPSC Civil Services, BPSC and State PCS preparation on Final Attempt.`;
  // The article's real address, so old links to a moved article point search engines at one page
  const url = article?.slug
    ? `https://finalattemptias.com${articlePath({ publishedDate: article.publishedDate || date, category: article.category, slug: article.slug })}`
    : `https://finalattemptias.com/current-affairs/daily/${date}/${category}/${slug}`;
  const keywords = article?.seo?.seoKeywords?.trim();

  return {
    title,
    description,
    ...(keywords ? { keywords } : {}),
    alternates: {
      canonical: url,
    },
    openGraph: {
      title,
      description,
      url,
      siteName: 'Final Attempt',
      type: 'article',
      locale: 'en_IN',
      images: [
        {
          url: '/og-image.jpg',
          width: 1200,
          height: 630,
          alt: readableTitle,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: ['/og-image.jpg'],
    },
  };
}

export default async function ArticleDetailPage({ params, searchParams }: Props) {
  const { date, category, slug } = await params;
  const { lang } = await searchParams;
  // Links shared before slugs were shortened: send them to the article's present address
  const article = await fetchArticleMeta(decodeParam(slug));
  // An address with no article shows the 404 page (and is kept out of search), but only when the
  // API itself says so: a slow or unreachable API must not hide a real article
  if (!article && (await backendLookup(`/api/dynamic-current-affairs/article/${encodeURIComponent(decodeParam(slug))}`)).missing) {
    notFound();
  }
  if (article?.slug && article.slug !== decodeParam(slug)) {
    const path = articlePath({ publishedDate: article.publishedDate || date, category: article.category, slug: article.slug });
    permanentRedirect(lang === 'hi' || lang === 'en' ? `${path}?lang=${lang}` : path);
  }
  return <ArticleDetailClient slug={decodeParam(slug)} dateStr={date} categoryStr={category} />;
}
