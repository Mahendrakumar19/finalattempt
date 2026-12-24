import type { Metadata } from "next";
import { sectionMetadata } from '@/utils/seo';

const meta: Metadata = {
  title: { absolute: "BPSC Exam Syllabus & Strategy Breakdown | Final Attempt", template: '%s | Final Attempt' },
  description: "Detailed syllabus breakdown, marking schemes, and preparation roadmap for BPSC Prelims, Mains, and Essay papers.",
  keywords: ["BPSC syllabus breakdown", "BPSC mains marking scheme", "BPSC essay strategy", "Bihar civil services syllabus"],
  openGraph: {
    title: "BPSC Exam Syllabus & Strategy Breakdown | Final Attempt",
    description: "Detailed syllabus breakdown, marking schemes, and preparation roadmap for BPSC Prelims, Mains, and Essay papers.",
    siteName: "Final Attempt",
    locale: "en_IN",
    images: [{ url: "/og-image.jpg", width: 1200, height: 630 }],
  },
};

// Shared title for the section; each page keeps a canonical URL of its own
export async function generateMetadata(): Promise<Metadata> {
  return sectionMetadata(meta);
}

export default function SyllabusStrategyLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
