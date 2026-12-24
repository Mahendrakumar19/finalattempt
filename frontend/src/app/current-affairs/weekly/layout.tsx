import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Weekly Current Affairs Roundup — UPSC, BPSC & State PCS',
  description: "The week's most important current affairs for UPSC, BPSC and State PCS in one place, for quick weekly revision.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
