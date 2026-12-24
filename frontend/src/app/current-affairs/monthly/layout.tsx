import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Monthly Current Affairs Compilation — UPSC, BPSC & State PCS',
  description: "Month-wise current affairs compilations for UPSC, BPSC and State PCS revision, built from Final Attempt's daily editions.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
