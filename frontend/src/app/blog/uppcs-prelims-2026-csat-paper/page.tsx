import { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import ShareButton from '@/components/ShareButton';

export const metadata: Metadata = {
    title: { absolute: 'UPPCS PRELIMS 2026 CSAT (GS-2) PAPER | Final Attempt' },
    description:
        'Attempt the free UPPCS Prelims 2026 CSAT (GS-2) bilingual paper with live 2-hour exam timer, negative marking, instant scorecard, and All-UP live leaderboard.',
    openGraph: {
        title: 'UPPCS PRELIMS 2026 CSAT (GS-2) PAPER | Final Attempt',
        description:
            'Attempt the free UPPCS Prelims 2026 CSAT (GS-2) bilingual paper with live timer, instant scorecard, and live leaderboard.',
        type: 'article',
        url: 'https://finalattemptias.com/blog/uppcs-prelims-2026-csat-paper',
    },
    twitter: {
        card: 'summary_large_image',
        title: 'UPPCS PRELIMS 2026 CSAT (GS-2) PAPER | Final Attempt',
        description:
            'Free UPPCS Prelims 2026 CSAT (GS-2) Paper with live exam timer & leaderboard on Final Attempt.',
    },
};

export default function UPPCS2026PreCSATPaperPage() {
    const shareUrl = 'https://finalattemptias.com/blog/uppcs-prelims-2026-csat-paper';

    return (
        <div className="min-h-screen bg-[#0c0d11] flex flex-col">
            <div className="bg-[#161922] border-b border-white/10 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <Link
                        href="/blog"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-300 hover:text-white bg-white/5 hover:bg-white/10 px-3 py-1.5 rounded-lg transition-colors"
                    >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        Back to Blogs
                    </Link>
                    <h1 className="text-sm sm:text-base font-bold text-white truncate max-w-[260px] sm:max-w-md">
                        UPPCS PRELIMS 2026 CSAT (GS-2) PAPER
                    </h1>
                </div>

                <div className="flex items-center gap-2">
                    <ShareButton
                        title="UPPCS PRELIMS 2026 CSAT (GS-2) PAPER - Final Attempt"
                        text="Attempt the free UPPCS Prelims 2026 CSAT (GS-2) Paper with live timer and All-UP leaderboard:"
                        url={shareUrl}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                    />
                    <a
                        href="/mock-tests/uppcs-2026-pre-csat.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/20 text-white transition-colors"
                    >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Fullscreen
                    </a>
                </div>
            </div>

            <div className="flex-1 w-full">
                <iframe
                    src="/mock-tests/uppcs-2026-pre-csat.html"
                    title="UPPCS PRELIMS 2026 CSAT (GS-2) PAPER"
                    className="w-full h-[calc(100vh-56px)] min-h-[760px] border-0 bg-white"
                    allow="clipboard-write"
                />
            </div>
        </div>
    );
}
