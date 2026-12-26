'use client';

// The practice result's topic breakdown, shown by the test player between the scorecard and the solutions.

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BarChart3, Loader2, Target } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTranslation } from '@/context/LocaleContext';
import type { QuizResults, ResultTheme } from '@/components/lms/QuizEngine';
import { createSmartTest } from './smartTests';

interface TopicRow { id: string; en: string; hi: string; total: number; correct: number; wrong: number }

const TEXT = {
  en: {
    head: 'How you did by topic', right: 'right', wrong: 'wrong', skipped: 'skipped',
    weak: 'Practise my weak topics', progress: 'See my progress',
    note: 'Questions you got wrong come back for review after a day.',
    busy: 'Preparing…',
  },
  hi: {
    head: 'टॉपिक के अनुसार आपका प्रदर्शन', right: 'सही', wrong: 'गलत', skipped: 'छोड़े',
    weak: 'कमज़ोर टॉपिक का अभ्यास करें', progress: 'मेरी प्रगति देखें',
    note: 'जिन प्रश्नों के उत्तर गलत रहे, वे एक दिन बाद दोहराव के लिए फिर आएँगे।',
    busy: 'तैयार हो रहा है…',
  },
};

export default function PracticeResultExtra({ results, theme, exam }: { results: QuizResults; theme: ResultTheme; exam: string | null }) {
  const router = useRouter();
  const { accessToken } = useAuth();
  const { locale } = useTranslation();
  const lang: 'en' | 'hi' = locale === 'hi' ? 'hi' : 'en';
  const t = TEXT[lang];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const topics: TopicRow[] = Array.isArray(results.topics) ? results.topics : [];

  const weak = async () => {
    setBusy(true);
    setError('');
    const r = await createSmartTest('WEAK', exam, accessToken || undefined);
    if (r.success && r.data) { router.push(`/practice/${r.data.id}`); return; }
    setBusy(false);
    setError(r.error || 'Please try again.');
  };

  return (
    <div className="rounded-3xl p-5 sm:p-6 space-y-4" style={{ backgroundColor: theme.surface, border: `1px solid ${theme.border}` }}>
      {topics.length > 0 && (
        <>
          <h3 className="flex items-center gap-2 font-heading font-black text-base" style={{ color: theme.text }}>
            <BarChart3 className="w-5 h-5" style={{ color: theme.accent }} />{t.head}
          </h3>
          <ul className="space-y-3">
            {topics.map(row => {
              const skipped = row.total - row.correct - row.wrong;
              const pct = (n: number) => `${(n / row.total) * 100}%`;
              return (
                <li key={row.id} className="space-y-1">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="font-bold" style={{ color: theme.text }}>{lang === 'hi' ? row.hi : row.en}</span>
                    <span className="tabular-nums text-xs" style={{ color: theme.textSec }}>
                      {row.correct} {t.right} · {row.wrong} {t.wrong} · {skipped} {t.skipped}
                    </span>
                  </div>
                  <div className="flex h-2 rounded-full overflow-hidden" style={{ backgroundColor: theme.border }}>
                    <span className="bg-emerald-500" style={{ width: pct(row.correct) }} />
                    <span className="bg-red-500" style={{ width: pct(row.wrong) }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <p className="text-xs" style={{ color: theme.textSec }}>{t.note}</p>
      <div className="flex flex-col sm:flex-row gap-3">
        <button type="button" onClick={weak} disabled={busy}
          className="flex-1 py-3 rounded-xl font-black text-xs uppercase tracking-widest inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          style={{ backgroundColor: theme.accent, color: '#0B0B0B' }}>
          {busy ? <><Loader2 className="w-4 h-4 animate-spin" />{t.busy}</> : <><Target className="w-4 h-4" />{t.weak}</>}
        </button>
        <Link href="/practice/progress" className="flex-1 py-3 rounded-xl font-black text-xs uppercase tracking-widest text-center"
          style={{ border: `2px solid ${theme.border}`, color: theme.textSec }}>
          {t.progress}
        </Link>
      </div>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}
