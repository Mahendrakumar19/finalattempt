import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PyqSamagra from '@/components/practice/PyqSamagra';
import { samagraPath } from '@/components/practice/samagra/shared';
import { SITE, examFromSlug, samagraOverview } from '../overview';

interface PageProps { params: Promise<{ exam: string }> }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { exam: slug } = await params;
  const data = await samagraOverview(slug.toUpperCase());
  const exam = examFromSlug(data, slug);
  if (data && !exam) notFound();
  const name = exam?.en || slug.toUpperCase();
  const years = data?.years || [];
  const span = years.length > 1 ? ` (${years[years.length - 1]}–${years[0]})` : years.length ? ` (${years[0]})` : '';
  const title = `${name} Previous Year Questions${span} by Topic, with Answers | PYQ Samagra`;
  const description = `${data?.total ? `${data.total} ` : ''}${name} Prelims previous year questions with official answers, sorted by subject, topic and year. Answer them one by one, take full year papers as timed tests, and see the topics asked most often. Free on Final Attempt.`;
  const url = `${SITE}${samagraPath(exam?.code || slug)}`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: 'Final Attempt', locale: 'en_IN', images: [{ url: '/og-image.jpg', width: 1200, height: 630 }] },
  };
}

export default async function SamagraExamPage({ params }: PageProps) {
  const { exam: slug } = await params;
  const data = await samagraOverview(slug.toUpperCase());
  const exam = examFromSlug(data, slug);
  // An exam without questions (or a wrong address) is not a page; when the backend is down, the browser loads it.
  if (data && !exam) notFound();
  return <PyqSamagra initialExam={exam?.code || slug.toUpperCase()} initialOverview={data} />;
}
