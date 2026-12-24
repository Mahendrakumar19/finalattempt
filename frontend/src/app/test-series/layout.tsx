import type { Metadata } from "next";
import { sectionMetadata } from '@/utils/seo';

const meta: Metadata = {
  title: { absolute: "BPSC Prelims & Mains Mock Test Series | Final Attempt", template: '%s | Final Attempt' },
  description: "Enroll in high-quality BPSC mock tests with sectional checks, All India Ranks, and detailed video solutions.",
  keywords: ["BPSC test series", "BPSC prelims mock test", "Bihar PCS mains mock tests", "Final Attempt test series"],
  openGraph: {
    title: "BPSC Prelims & Mains Mock Test Series | Final Attempt",
    description: "Enroll in high-quality BPSC mock tests with sectional checks, All India Ranks, and detailed video solutions.",
    siteName: "Final Attempt",
    locale: "en_IN",
    images: [{ url: "/og-image.jpg", width: 1200, height: 630 }],
  },
};

// Shared title for the section; each page keeps a canonical URL of its own
export async function generateMetadata(): Promise<Metadata> {
  return sectionMetadata(meta);
}

export default function TestSeriesLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
