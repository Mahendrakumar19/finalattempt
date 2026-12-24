import type { Metadata } from 'next';

const label = (raw: string) => decodeURIComponent(raw).replace(/[-_]+/g, ' ').trim();

export async function generateMetadata({ params: p }: { params: Promise<{ week: string }> }): Promise<Metadata> {
  const params = await p;
  return {
    title: `Weekly Current Affairs ${label(params.week)}`,
    description: `The most important current affairs of ${label(params.week)} for UPSC, BPSC and State PCS revision.`,
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
