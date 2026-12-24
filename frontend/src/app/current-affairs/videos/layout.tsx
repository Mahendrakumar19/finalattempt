import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Current Affairs Video Lectures — UPSC, BPSC & State PCS',
  description: 'Current affairs video lectures and news analysis for UPSC, BPSC and State PCS aspirants.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
