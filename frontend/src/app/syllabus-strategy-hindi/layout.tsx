import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'BPSC सिलेबस और तैयारी रणनीति (हिन्दी)',
  description: 'BPSC प्रारंभिक और मुख्य परीक्षा का पूरा सिलेबस, अंक योजना और तैयारी की रणनीति हिन्दी में।',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
