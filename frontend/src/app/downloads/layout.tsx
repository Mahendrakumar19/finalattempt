import { Metadata } from 'next';
import { sectionMetadata } from '@/utils/seo';

const meta: Metadata = {
  // Pages under /downloads name themselves; the site's name follows, as on every other page
  title: { default: 'Free Study Materials & Notes Downloads — UPSC, BPSC, State PCS', template: '%s | Final Attempt' },
  description: 'Download standard NCERT notes, Previous Year Questions (PYQ) with model solutions, topper copies, and value-added mains notes for UPSC, BPSC, and UPPSC.',
  keywords: [
    'UPSC Free Downloads',
    'BPSC PYQ Download PDF',
    'NCERT Summary Notes',
    'Topper Answer Copies',
    'UPSC Mains Value Added Notes',
    'Final Attempt Study Material'
  ],
  openGraph: {
    title: 'Free Study Materials & Notes Downloads — UPSC, BPSC, State PCS',
    description: 'Download standard NCERT notes, Previous Year Questions (PYQ) with model solutions, topper copies, and value-added mains notes.',
    siteName: 'Final Attempt',
    images: [{ url: '/og-image.jpg', alt: 'Final Attempt Downloads' }],
    type: 'website',
  },
};

// Shared title for the section; each page keeps a canonical URL of its own
export async function generateMetadata(): Promise<Metadata> {
  return sectionMetadata(meta);
}

export default function DownloadsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
