import { Metadata } from 'next';
import PyqSamagra, { type Tab } from '@/components/practice/PyqSamagra';
import { samagraOverview } from './overview';

const TABS: Tab[] = ['questions', 'papers', 'trends', 'hot'];

export const metadata: Metadata = {
  title: { absolute: 'PYQ Samagra — Previous Year Questions by Topic and Year | Final Attempt' },
  description: 'Previous year questions of UPSC, BPSC, UPPSC and other state PCS exams sorted by subject, topic and year, with answers, explanations and topic trends.',
  alternates: { canonical: 'https://finalattemptias.com/pyq-samagra' },
  openGraph: {
    title: 'PYQ Samagra | Final Attempt',
    description: 'Previous year questions by subject, topic and year, with answers, explanations and topic trends.',
    url: 'https://finalattemptias.com/pyq-samagra',
    siteName: 'Final Attempt',
    locale: 'en_IN',
    images: [{ url: '/og-image.jpg', width: 1200, height: 630 }],
  },
};

export default async function PyqSamagraPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const initialTab = TABS.find(t => t === tab);
  return <PyqSamagra initialTab={initialTab} initialOverview={await samagraOverview(null)} />;
}
