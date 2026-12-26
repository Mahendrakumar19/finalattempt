'use client';

// Student dashboard card: free PYQ practice, with the review queue and weak topics when there are any.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BarChart3, BookOpen, Target } from 'lucide-react';
import { useTranslation } from '@/context/LocaleContext';
import { getPracticeProgress } from '@/services/auth';

const TEXT = {
  en: {
    head: 'Free PYQ practice', lead: 'Timed tests from previous year questions, by topic.',
    due: (n: number) => `${n} question${n === 1 ? '' : 's'} due for review`, weak: 'Weak topics',
    build: 'Build a test', progress: 'My progress', samagra: 'PYQ Samagra',
  },
  hi: {
    head: 'निःशुल्क पीवाईक्यू अभ्यास', lead: 'टॉपिक के अनुसार पिछले वर्षों के प्रश्नों से समयबद्ध टेस्ट।',
    due: (n: number) => `${n} प्रश्न दोहराव के लिए बाकी`, weak: 'कमज़ोर टॉपिक',
    build: 'टेस्ट बनाएँ', progress: 'मेरी प्रगति', samagra: 'पीवाईक्यू समग्र',
  },
};

export default function DashboardPracticeCard({ accessToken }: { accessToken: string | null }) {
  const { locale } = useTranslation();
  const lang: 'en' | 'hi' = locale === 'hi' ? 'hi' : 'en';
  const t = TEXT[lang];
  const [info, setInfo] = useState<{ due: number; weak: { id: string; en: string; hi: string }[] } | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let off = false;
    getPracticeProgress(null, accessToken)
      .then(r => { if (!off && r.success && r.data) setInfo({ due: r.data.totals.dueForReview, weak: r.data.weakTopics || [] }); })
      .catch(() => {});
    return () => { off = true; };
  }, [accessToken]);

  const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold';
  return (
    <div className="p-5 rounded-2xl bg-white dark:bg-[#0F172A] border border-gray-200 dark:border-white/10 space-y-3">
      <div>
        <h2 className="text-gray-950 dark:text-white font-extrabold text-base">{t.head}</h2>
        <p className="text-xs text-gray-600 dark:text-gray-300">{t.lead}</p>
      </div>
      {info && info.due > 0 && <p className="text-xs font-bold text-[#C46F00] dark:text-[#F28C00]">{t.due(info.due)}</p>}
      {info && info.weak.length > 0 && (
        <p className="text-xs text-gray-600 dark:text-gray-300">{t.weak}: {info.weak.slice(0, 3).map(w => (lang === 'hi' ? w.hi : w.en)).join(', ')}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Link href="/practice" className={`${btn} bg-[#F28C00] text-[#0C1220] hover:bg-[#ff9d1a]`}><Target className="w-4 h-4" />{t.build}</Link>
        <Link href="/practice/progress" className={`${btn} border border-gray-200 dark:border-white/10 text-gray-800 dark:text-gray-200`}><BarChart3 className="w-4 h-4" />{t.progress}</Link>
        <Link href="/pyq-samagra" className={`${btn} border border-gray-200 dark:border-white/10 text-gray-800 dark:text-gray-200`}><BookOpen className="w-4 h-4" />{t.samagra}</Link>
      </div>
    </div>
  );
}
