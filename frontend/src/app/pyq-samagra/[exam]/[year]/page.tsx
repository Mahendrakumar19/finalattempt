import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PyqSamagra from '@/components/practice/PyqSamagra';
import { samagraPath } from '@/components/practice/samagra/shared';
import { SITE, examFromSlug, samagraOverview } from '../../overview';

interface PageProps { params: Promise<{ exam: string; year: string }> }

function yearOf(s: string): number | null {
  const y = Number(s);
  return Number.isInteger(y) && y >= 1990 && y <= 2100 ? y : null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { exam: slug, year: ys } = await params;
  const year = yearOf(ys);
  if (!year) notFound();
  const data = await samagraOverview(slug.toUpperCase());
  const exam = examFromSlug(data, slug);
  if (data && (!exam || !data.years.includes(year))) notFound();
  const name = exam?.en || slug.toUpperCase();
  const count = (data?.papers || []).find(p => p.exam === exam?.code && p.year === year)?.count;
  const title = `${name} Prelims ${year} Questions with Answers, by Topic | PYQ Samagra`;
  const description = `${count ? `All ${count} questions` : 'Questions'} of the ${name} Prelims ${year} paper with official answers, sorted by subject and topic. Answer them one by one or take the whole ${year} paper as a free timed test.`;
  const url = `${SITE}${samagraPath(exam?.code || slug, year)}`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: 'Final Attempt', locale: 'en_IN', images: [{ url: '/og-image.jpg', width: 1200, height: 630 }] },
  };
}

export default async function SamagraYearPage({ params }: PageProps) {
  const { exam: slug, year: ys } = await params;
  const year = yearOf(ys);
  if (!year) notFound();
  const data = await samagraOverview(slug.toUpperCase());
  const exam = examFromSlug(data, slug);
  if (data && (!exam || !data.years.includes(year))) notFound();
  return <PyqSamagra initialExam={exam?.code || slug.toUpperCase()} initialYear={year} initialOverview={data} />;
}
