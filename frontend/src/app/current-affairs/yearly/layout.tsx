import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Yearly Current Affairs Compilation — UPSC, BPSC & State PCS',
  description: 'Year-wise current affairs compilations for UPSC, BPSC and State PCS prelims and mains revision.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
