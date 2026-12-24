import type { Metadata } from 'next';

const label = (raw: string) => decodeURIComponent(raw).replace(/[-_]+/g, ' ').trim();

export async function generateMetadata({ params: p }: { params: Promise<{ year: string }> }): Promise<Metadata> {
  const params = await p;
  return {
    title: `Current Affairs ${label(params.year)} — Yearly Compilation`,
    description: `Current affairs of ${label(params.year)} for UPSC, BPSC and State PCS prelims and mains revision.`,
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
