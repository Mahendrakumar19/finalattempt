import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Daily Current Affairs Today — UPSC, BPSC & State PCS',
  description: "Today's current affairs for UPSC, BPSC and State PCS: national, international, Bihar and UP news with exam-focused analysis, in English and Hindi.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
