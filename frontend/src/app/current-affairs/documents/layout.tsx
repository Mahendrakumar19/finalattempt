import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Current Affairs Magazines and Practice PDFs for UPSC, BPSC & State PCS',
  description: 'Download current affairs magazines, practice PDFs and notes for UPSC, BPSC and State PCS in English and Hindi.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
