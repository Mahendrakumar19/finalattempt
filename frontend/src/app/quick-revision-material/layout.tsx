import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Quick Revision Material — UPSC, BPSC & State PCS',
  description: 'Short, exam-focused quick revision notes for UPSC, BPSC and State PCS prelims and mains, free to read and download.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
