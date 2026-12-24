import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "BPSC Strategy Blogs & Civil Services Insights | Final Attempt" },
  description: "Read BPSC preparation strategies, study tips, editorial analysis, and topper insights from Final Attempt mentors in Patna.",
  keywords: ["BPSC strategy blog", "Civil Services preparation guides", "Topper copy analysis", "BPSC current affairs analysis"],
  alternates: { 
    canonical: "https://finalattemptias.com/blog",
    languages: {
      'en': 'https://finalattemptias.com/blog',
      'hi': 'https://finalattemptias.com/blog-hindi',
    },
  },
  openGraph: {
    title: "BPSC Strategy Blogs | Final Attempt",
    description: "Expert BPSC preparation blogs, study strategies and topper insights from Final Attempt mentors.",
    url: "https://finalattemptias.com/blog",
    siteName: "Final Attempt",
    locale: "en_IN",
    images: [{ url: "/og-image.jpg", width: 1200, height: 630 }],
  },
};

export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
