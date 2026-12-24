import type { Metadata } from "next";
import { sectionMetadata } from '@/utils/seo';

const meta: Metadata = {
  title: { absolute: "Daily Current Affairs for UPSC, BPSC & State PCS | Final Attempt", template: '%s | Final Attempt' },
  description: "Get daily current affairs for UPSC, BPSC, and State PCS exams in Hindi & English — news analysis, editorial breakdowns, and video lectures updated daily.",
  keywords: ["Daily current affairs UPSC BPSC", "UPSC current affairs Hindi", "BPSC current affairs", "State PCS current affairs", "Daily news analysis"],
  openGraph: {
    title: "Daily Current Affairs for UPSC & BPSC | Final Attempt",
    description: "Daily current affairs in Hindi & English for UPSC, BPSC, APPSC and State PCS aspirants from Final Attempt.",
    siteName: "Final Attempt",
    locale: "en_IN",
    images: [{ url: "/og-image.jpg", width: 1200, height: 630 }],
  },
};

// hreflang pair, given only on the section's own page
const LANGUAGES = {
  en: 'https://finalattemptias.com/current-affairs',
  hi: 'https://finalattemptias.com/current-affairs-hindi',
};

// Shared title for the section; each page keeps a canonical URL of its own
export async function generateMetadata(): Promise<Metadata> {
  return sectionMetadata(meta, LANGUAGES);
}

export default function CurrentAffairsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
