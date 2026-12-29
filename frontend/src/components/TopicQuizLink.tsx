'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ListChecks } from 'lucide-react';
import { db } from '@/services/db';

/** Link to the quiz made from this article. Shows nothing while the article has none. */
export default function TopicQuizLink({ articleId, lang }: { articleId: string; lang: 'en' | 'hi' }) {
  const [quiz, setQuiz] = useState<{ id: string; totalQuestions: number } | null>(null);
  useEffect(() => {
    let on = true;
    db.getTopicQuiz(articleId).then(q => { if (on) setQuiz(q); }).catch(() => {});
    return () => { on = false; };
  }, [articleId]);
  if (!quiz) return null;
  const hi = lang === 'hi';
  return (
    <div lang={lang} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 sm:p-5">
      <div className="min-w-0">
        <p className="font-black text-slate-900 dark:text-white">{hi ? 'इस विषय की क्विज़' : 'Quiz on this topic'}</p>
        <p className="text-sm text-slate-600 dark:text-slate-300">{hi ? `${quiz.totalQuestions} प्रश्न, व्याख्या सहित` : `${quiz.totalQuestions} questions with explanations`}</p>
      </div>
      <Link href={`/daily-quiz/${encodeURIComponent(quiz.id)}`} className="inline-flex items-center gap-2 rounded-xl bg-[#0C1E3B] hover:bg-[#142C55] px-5 py-2.5 text-sm font-bold text-white transition-colors">
        <ListChecks className="w-4 h-4" /> {hi ? 'क्विज़ शुरू करें' : 'Start quiz'}
      </Link>
    </div>
  );
}
