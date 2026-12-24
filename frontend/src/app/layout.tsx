import type { Metadata } from "next";
import { headers } from "next/headers";
import { currentPath, siteUrl } from "@/utils/seo";
import { Plus_Jakarta_Sans, Inter, Cinzel, Noto_Sans_Devanagari } from "next/font/google";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import FloatingWhatsAppButton from "@/components/FloatingWhatsAppButton";
import { ThemeProvider } from "@/context/ThemeContext";
import { LocaleProvider } from "@/context/LocaleContext";
import LanguageSelectionModal from "@/components/LanguageSelectionModal";
import GlobalToaster from "@/components/GlobalToaster";
import SitePolicyGuard from "@/components/SitePolicyGuard";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const cinzel = Cinzel({
  subsets: ["latin"],
  variable: "--font-cinzel",
  display: "swap",
});

const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  variable: "--font-devanagari",
  display: "swap",
});

const baseMetadata: Metadata = {
  metadataBase: new URL("https://finalattemptias.com"),

  title: {
    default:
      "Final Attempt | Best Platform for UPSC & State PCS",
    template: "%s | Final Attempt",
  },

  description:
    "Final Attempt is the best platform for UPSC & State PCS prep. Get expert mentorship, daily Hindi/English current affairs, free test series & PYQ study notes.",

  applicationName: "Final Attempt",

  keywords: [
    "UPSC Preparation",
    "State PCS Preparation",
    "BPSC Preparation",
    "Best Platform for UPSC",
    "Best Platform for State PCS",
    "UPSC Mentorship",
    "State PCS Mentorship",
    "BPSC Coaching Patna",
    "Daily Current Affairs Hindi English",
    "UPSC State PCS Test Series",
    "Free PYQs Study Material",
    "Final Attempt",
  ],

  authors: [{ name: "Final Attempt", url: "https://finalattemptias.com" }],

  openGraph: {
    type: "website",
    siteName: "Final Attempt",
    title:
      "Final Attempt | Best Platform for UPSC & State PCS",
    description:
      "Final Attempt is the best platform for UPSC & State PCS prep. Get expert mentorship, daily Hindi/English current affairs, free test series & PYQ study notes.",
    images: [
      {
        url: "/og-image.jpg",
        width: 1200,
        height: 630,
        alt: "Final Attempt — Best Platform for UPSC & State PCS",
      },
    ],
    locale: "en_IN",
  },

  twitter: {
    card: "summary_large_image",
    site: "@FinalAttempt",
    title: "Final Attempt | Best Platform for UPSC & State PCS",
    description:
      "Final Attempt is the best platform for UPSC & State PCS prep. Get expert mentorship, daily Hindi/English current affairs, free test series & PYQ study notes.",
    images: ["/og-image.jpg"],
  },

  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon.png", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/favicon.png",
  },

  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

// Every page points its canonical at its own URL unless it sets one itself; a single
// site-wide canonical made Google treat inner pages as copies of the homepage.
export async function generateMetadata(): Promise<Metadata> {
  const url = siteUrl(await currentPath());
  return {
    ...baseMetadata,
    alternates: { canonical: url },
    openGraph: { ...baseMetadata.openGraph, url },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const hdrs = await headers();
  const initialLang = hdrs.get("x-locale") === "hi" ? "hi" : "en";

  return (
    <html
      lang={initialLang}
      className={`h-full antialiased ${plusJakartaSans.variable} ${inter.variable} ${cinzel.variable} ${notoDevanagari.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Google Site Name Structured Data (WebSite Schema) */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebSite",
              "name": "Final Attempt",
              "alternateName": ["Final Attempt", "FinalAttempt", "Final Attempt Learning"],
              "url": "https://finalattemptias.com"
            }),
          }}
        />
        {/* Organization Schema */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "EducationalOrganization",
              "name": "Final Attempt",
              "legalName": "Final Attempt",
              "url": "https://finalattemptias.com",
              "logo": "https://finalattemptias.com/darklogofull.png",
              "description": "Premier mentorship and coaching platform for UPSC Civil Services and State PCS examinations.",
              "address": {
                "@type": "PostalAddress",
                "addressLocality": "Patna",
                "addressRegion": "Bihar",
                "addressCountry": "IN"
              },
              "contactPoint": {
                "@type": "ContactPoint",
                "contactType": "Admissions & Student Support",
                "telephone": "+91-9234567890",
                "availableLanguage": ["English", "Hindi"]
              },
              "sameAs": [
                "https://t.me/finalattemptias",
                "https://www.youtube.com/@finalattemptias",
                "https://www.instagram.com/finalattemptias"
              ]
            }),
          }}
        />
      </head>
      <body className="min-h-full flex flex-col font-body bg-brand-neutral text-brand-primary">
        <LocaleProvider>
          <ThemeProvider>
            <SitePolicyGuard />
            <GlobalToaster />
            <LanguageSelectionModal />
            <Header />
            <main className="flex-grow">{children}</main>
            <Footer />
            <FloatingWhatsAppButton />
          </ThemeProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
