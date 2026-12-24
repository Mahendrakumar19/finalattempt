import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { backendLookup, currentPath, siteUrl, summarise } from '@/utils/seo';

interface Exam {
  id: string;
  name: string;
  code?: string;
  slug: string;
  description?: string;
}

export async function generateMetadata({ params }: { params: Promise<{ examSlug: string }> }): Promise<Metadata> {
  const examSlug = decodeURIComponent((await params).examSlug).toLowerCase();
  const { data } = await backendLookup<Exam[]>('/api/test-series/hierarchy?includeUnpublished=false');
  // Only a hierarchy that loaded can say an exam does not exist
  if (!Array.isArray(data)) return {};
  const exam = data.find(e => e.slug?.toLowerCase() === examSlug || e.id === examSlug || e.code?.toLowerCase() === examSlug);
  if (!exam) notFound();

  const title = `${exam.name} Test Series — Prelims & Mains Mock Tests`;
  const description = summarise(exam.description)
    || `${exam.name} prelims and mains mock test series with detailed solutions, All India Rank and performance analysis at Final Attempt.`;
  const url = siteUrl(await currentPath());
  return { title, description, openGraph: { title, description, url, siteName: 'Final Attempt', locale: 'en_IN', type: 'website', images: [{ url: '/og-image.jpg', width: 1200, height: 630 }] } };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
