import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ExternalLink, Award } from 'lucide-react';
import ShareButton from '@/components/ShareButton';

export const metadata: Metadata = {
  title: { absolute: 'UPPCS PRELIMS 2026 GS-1 PAPER | Final Attempt' },
  description:
    'Free bilingual (Hindi + English) UPPCS PRELIMS 2026 GS-1 PAPER with 150 questions, 1/3 negative marking, detailed explanations, and live leaderboard.',
  alternates: {
    canonical: 'https://finalattemptias.com/blog/uppcs-prelims-2026-gs-1-paper',
  },
  openGraph: {
    type: 'website',
    url: 'https://finalattemptias.com/blog/uppcs-prelims-2026-gs-1-paper',
    title: 'UPPCS PRELIMS 2026 GS-1 PAPER — Attempt Online (Hindi + English)',
    description:
      'Attempt 150-question UPPCS PRELIMS 2026 GS-1 PAPER (Hindi + English) with timer, 1/3 negative marking, detailed explanations & live All-India ranking.',
    images: [{ url: '/og-image.jpg', width: 1200, height: 630, alt: 'UPPCS PRELIMS 2026 GS-1 PAPER — Final Attempt' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'UPPCS PRELIMS 2026 GS-1 PAPER — Attempt Online (Hindi + English)',
    description:
      'Attempt 150-question UPPCS PRELIMS 2026 GS-1 PAPER (Hindi + English) with timer, explanations & live leaderboard.',
    images: ['/og-image.jpg'],
  },
};

export default function UppscPreMockTest2026Page() {
  return (
    <div className="min-h-screen bg-[#070d1f] flex flex-col">
      <div className="bg-slate-950/95 border-b border-slate-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/blog"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-bold transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Blogs</span>
          </Link>
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-400 hidden sm:block" />
            <h1 className="text-sm sm:text-base font-heading font-extrabold text-white">
              UPPCS PRELIMS 2026 GS-1 PAPER
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ShareButton
            title="UPPCS PRELIMS 2026 GS-1 PAPER — Attempt Online (Hindi + English)"
            text="Attempt UPPCS PRELIMS 2026 GS-1 PAPER (150 Qs, Hindi + English) with live timer, detailed explanations & All-India Leaderboard on Final Attempt:"
            path="/blog/uppcs-prelims-2026-gs-1-paper"
            variant="button"
            size="sm"
          />
          <a
            href="/mock-tests/uppcs-2026-pre-gs1.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 border border-amber-500/30 text-xs font-bold transition-colors"
          >
            <span>Open Fullscreen</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      <iframe
        src="/mock-tests/uppcs-2026-pre-gs1.html"
        title="UPPCS PRELIMS 2026 GS-1 PAPER"
        className="w-full flex-1 min-h-[calc(100dvh-56px)] border-0 bg-[#070d1f]"
      />
    </div>
  );
}
