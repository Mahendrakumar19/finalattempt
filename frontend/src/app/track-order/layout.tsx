import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Track Your Book Order',
  description: 'Track the delivery status of your Final Attempt book or study material order with your order ID or mobile number.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
