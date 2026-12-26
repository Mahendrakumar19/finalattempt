import { Metadata } from 'next';
import PracticeProgress from '@/components/practice/PracticeProgress';

export const metadata: Metadata = {
  title: { absolute: 'My PYQ Progress | Final Attempt' },
  description: 'Your accuracy and mastery by subject, topic and micro-topic across previous year question practice tests.',
  robots: { index: false, follow: false },
};

export default function PracticeProgressPage() {
  return <PracticeProgress />;
}
