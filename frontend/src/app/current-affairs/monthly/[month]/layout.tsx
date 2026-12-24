import type { Metadata } from 'next';

const label = (raw: string) => decodeURIComponent(raw).replace(/[-_]+/g, ' ').trim();

export async function generateMetadata({ params: p }: { params: Promise<{ month: string }> }): Promise<Metadata> {
  const params = await p;
  return {
    title: `Current Affairs ${label(params.month)} — Monthly Compilation`,
    description: `Current affairs of ${label(params.month)} for UPSC, BPSC and State PCS, compiled from Final Attempt's daily editions.`,
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
