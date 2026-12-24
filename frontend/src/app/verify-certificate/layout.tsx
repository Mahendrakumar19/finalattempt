import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Verify a Final Attempt Certificate',
  description: 'Check that a Final Attempt certificate is genuine by entering its certificate number.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
