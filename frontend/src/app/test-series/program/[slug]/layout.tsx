import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { backendLookup, siteUrl, summarise } from '@/utils/seo';
import { shortSeriesSlug } from '@/utils/slug';

interface Series {
  id: string;
  slug?: string;
  title?: string;
  description?: string;
  exam?: string;
  bannerUrl?: string;
  thumbnailUrl?: string;
}

/** The series for a link, by saved slug, id or the short slug used in links. */
async function findSeries(slug: string): Promise<{ missing: boolean; series: Series | null }> {
  const direct = await backendLookup<Series>(`/api/test-series/${encodeURIComponent(slug)}`);
  if (direct.data) return { missing: false, series: direct.data };
  if (!direct.missing) return { missing: false, series: null };
  const list = await backendLookup<Series[]>('/api/test-series');
  if (!Array.isArray(list.data)) return { missing: false, series: null };
  const series = list.data.find(s => s.slug === slug || s.id === slug || shortSeriesSlug(s.slug || s.id) === slug) || null;
  return { missing: !series, series };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const slug = decodeURIComponent((await params).slug);
  const { missing, series } = await findSeries(slug);
  if (missing) notFound();
  if (!series?.title) return {};

  const title = `${series.title} — ${series.exam ? `${series.exam} ` : ''}Test Series`;
  const description = summarise(series.description)
    || `${series.title}: mock tests with detailed solutions, All India Rank and performance analysis at Final Attempt.`;
  const url = siteUrl(`/test-series/program/${shortSeriesSlug(series.slug || series.id)}`);
  const image = series.bannerUrl || series.thumbnailUrl || '/og-image.jpg';
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: 'Final Attempt', locale: 'en_IN', type: 'website', images: [{ url: image, alt: series.title }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
