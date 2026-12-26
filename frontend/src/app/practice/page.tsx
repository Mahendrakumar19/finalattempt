import { Metadata } from 'next';
import PracticeBuilder from '@/components/practice/PracticeBuilder';

export const metadata: Metadata = {
  title: { absolute: 'Free PYQ Practice Tests by Topic — UPSC, BPSC, UPPSC | Final Attempt' },
  description: 'Build your own timed practice test from previous year questions of UPSC, BPSC, UPPSC and other state PCS exams. Choose subjects, topics and micro-topics; answers and explanations open when you submit.',
  alternates: { canonical: 'https://finalattemptias.com/practice' },
  openGraph: {
    title: 'Free PYQ Practice Tests by Topic | Final Attempt',
    description: 'Timed practice tests made only of previous year questions, by subject, topic and micro-topic.',
    url: 'https://finalattemptias.com/practice',
    siteName: 'Final Attempt',
    locale: 'en_IN',
    images: [{ url: '/og-image.jpg', width: 1200, height: 630 }],
  },
};

export default function PracticePage() {
  return <PracticeBuilder />;
}
