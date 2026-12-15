import type { Metadata } from 'next';
import DailyArchiveClient from './DailyArchiveClient';

const url = 'https://finalattemptias.com/current-affairs/daily/archive';

export const metadata: Metadata = {
  title: 'Daily Current Affairs Archive — Month & Date Wise',
  description: 'Browse every Final Attempt daily current affairs edition by year, month and date for UPSC, BPSC, UPPSC and State PCS revision.',
  alternates: { canonical: url },
};

export default function DailyArchivePage() {
  return <DailyArchiveClient />;
}
