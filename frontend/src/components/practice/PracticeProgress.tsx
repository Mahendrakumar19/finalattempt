'use client';

// The student's progress in PYQ practice: totals, weak topics, review queue, recent scores and mastery by topic.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BookOpen, ChevronDown, ChevronRight, History, Loader2, Target } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTranslation } from '@/context/LocaleContext';
import { getPracticeOptions, getPracticeProgress } from '@/services/auth';
import { createSmartTest, MASTERY_LABEL, MASTERY_STYLE, prefillBuilder } from './smartTests';

type Mastery = 'NEW' | 'STARTED' | 'WEAK' | 'FAIR' | 'STRONG';
interface Node { id: string; level: number; en: string; hi: string; answered: number; available: number; accuracy: number | null; mastery: Mastery; children?: Node[] }
interface Progress {
  exam: string | null;
  totals: { answered: number; attempts: number; correct: number; accuracy: number | null; testsDone: number; dueForReview: number; learnt: number };
  weakTopics: { id: string; en: string; hi: string; answered: number; accuracy: number }[];
  tree: Node[];
  recent: { id: string; title: string; titleHi: string | null; submittedAt: string; percentage: number }[];
}

const TEXT = {
  en: {
    back: 'Back to Practice', title: 'My PYQ progress',
    lead: 'Built from every practice test you submit. A topic counts as strong when you get at least 75% of its questions right.',
    allExams: 'All exams', answered: 'Questions answered', accuracy: 'Accuracy', tests: 'Tests done', due: 'Due for review', learnt: 'Mistakes fixed',
    review: 'Start review', weak: 'Weak topics', weakTest: 'Practise weak topics', practise: 'Practise',
    noWeak: 'No weak topics yet. Topics where you get less than 60% right show up here after 3 questions.',
    recent: 'Recent scores', noRecent: 'Your scores appear here after your first test.',
    mastery: 'Mastery by topic', of: 'of', noData: 'No previous year questions in the bank for this exam yet.',
    start: 'Build a practice test', loginNeeded: 'Please log in to see your progress.', error: 'Your progress could not load. Please refresh the page.',
  },
  hi: {
    back: 'अभ्यास पर लौटें', title: 'मेरी पीवाईक्यू प्रगति',
    lead: 'आपके हर जमा किए गए अभ्यास टेस्ट से बनती है। जिस टॉपिक के कम से कम 75% प्रश्न सही हों, वह मज़बूत माना जाता है।',
    allExams: 'सभी परीक्षाएँ', answered: 'उत्तर दिए प्रश्न', accuracy: 'सटीकता', tests: 'दिए गए टेस्ट', due: 'दोहराव बाकी', learnt: 'सुधारी गई गलतियाँ',
    review: 'दोहराव शुरू करें', weak: 'कमज़ोर टॉपिक', weakTest: 'कमज़ोर टॉपिक का अभ्यास करें', practise: 'अभ्यास करें',
    noWeak: 'अभी कोई कमज़ोर टॉपिक नहीं। 3 प्रश्नों के बाद जिन टॉपिक में 60% से कम सही हों, वे यहाँ दिखेंगे।',
    recent: 'हाल के अंक', noRecent: 'पहला टेस्ट देने के बाद आपके अंक यहाँ दिखेंगे।',
    mastery: 'टॉपिक के अनुसार पकड़', of: 'में से', noData: 'इस परीक्षा के पिछले वर्षों के प्रश्न अभी बैंक में नहीं हैं।',
    start: 'अभ्यास टेस्ट बनाएँ', loginNeeded: 'अपनी प्रगति देखने के लिए कृपया लॉग इन करें।', error: 'आपकी प्रगति लोड नहीं हो सकी। कृपया पेज दोबारा खोलें।',
  },
};

export default function PracticeProgress() {
  const router = useRouter();
  const { isAuthenticated, isLoading, accessToken } = useAuth();
  const { locale } = useTranslation();
  const lang: 'en' | 'hi' = locale === 'hi' ? 'hi' : 'en';
  const t = TEXT[lang];
  const name = (n: { en: string; hi: string }) => (lang === 'hi' ? n.hi : n.en);

  const [exam, setExam] = useState<string | null>(null);
  const [exams, setExams] = useState<{ code: string; en: string; hi: string; count: number }[]>([]);
  const [state, setState] = useState<{ key: string; data: Progress | null; error: string }>({ key: '', data: null, error: '' });
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'' | 'WEAK' | 'REVIEW'>('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace(`/auth/login/student?redirect=${encodeURIComponent('/practice/progress')}`);
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    let off = false;
    getPracticeOptions({}).then(r => { if (!off && r.success) setExams((r.data?.exams || []).filter((e: { count: number }) => e.count > 0)); }).catch(() => {});
    return () => { off = true; };
  }, []);

  const key = `${exam || ''}|${accessToken || ''}`;
  useEffect(() => {
    if (!isAuthenticated) return;
    let off = false;
    getPracticeProgress(exam, accessToken || undefined)
      .then(r => { if (!off) setState({ key, data: r.success ? r.data : null, error: r.success ? '' : (r.error || TEXT.en.error) }); })
      .catch(() => { if (!off) setState({ key, data: null, error: TEXT.en.error }); });
    return () => { off = true; };
    // key holds every value the request uses
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, isAuthenticated]);

  const smart = async (mode: 'WEAK' | 'REVIEW') => {
    setBusy(mode);
    setMessage('');
    const r = await createSmartTest(mode, exam, accessToken || undefined);
    if (r.success && r.data) { router.push(`/practice/${r.data.id}`); return; }
    setBusy('');
    setMessage(r.error || t.error);
  };
  const practise = (nodeId: string) => { prefillBuilder(exam, [nodeId]); router.push('/practice'); };

  const data = state.data;
  const loading = state.key !== key;
  const card = 'bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl';

  const renderNode = (n: Node, depth: number) => {
    const kids = n.children?.length ? n.children : null;
    const expanded = open.has(n.id);
    const share = n.available ? Math.min(100, Math.round((n.answered / n.available) * 100)) : 0;
    return (
      <li key={n.id}>
        <div className="flex items-center gap-2 py-2" style={{ paddingLeft: depth * 22 }}>
          {kids ? (
            <button type="button" aria-label={expanded ? 'Collapse' : 'Expand'} onClick={() => setOpen(s => { const x = new Set(s); if (x.has(n.id)) x.delete(n.id); else x.add(n.id); return x; })}
              className="w-6 h-6 flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-500/10 cursor-pointer">
              {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          ) : <span className="w-6" />}
          <div className="flex-1 min-w-0">
            <p className={`text-sm truncate text-[var(--text-color)] ${depth === 0 ? 'font-bold' : ''}`}>{name(n)}</p>
            <div className="mt-1 h-1.5 rounded-full bg-slate-500/10 overflow-hidden max-w-xs"><span className="block h-full bg-amber-500" style={{ width: `${share}%` }} /></div>
          </div>
          <span className="text-xs text-slate-500 tabular-nums w-24 text-right">{n.answered} {t.of} {n.available}</span>
          <span className="text-xs tabular-nums w-10 text-right text-[var(--text-color)]">{n.accuracy == null ? '–' : `${n.accuracy}%`}</span>
          <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full w-24 text-center ${MASTERY_STYLE[n.mastery]}`}>{MASTERY_LABEL[lang][n.mastery]}</span>
        </div>
        {kids && expanded && <ul>{kids.map(c => renderNode(c, depth + 1))}</ul>}
      </li>
    );
  };

  if (!isAuthenticated) {
    return <div className="min-h-screen bg-[var(--bg-color)] flex items-center justify-center text-sm text-slate-500">{isLoading ? <Loader2 className="w-6 h-6 animate-spin text-amber-500" /> : t.loginNeeded}</div>;
  }

  const stats = data ? [
    [t.answered, data.totals.answered], [t.accuracy, data.totals.accuracy == null ? '–' : `${data.totals.accuracy}%`],
    [t.tests, data.totals.testsDone], [t.due, data.totals.dueForReview], [t.learnt, data.totals.learnt],
  ] : [];

  return (
    <div className="min-h-screen bg-[var(--bg-color)] py-8 px-4 sm:px-6 lg:px-8 font-body">
      <div className="max-w-5xl mx-auto space-y-6">
        <Link href="/practice" className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600"><ArrowLeft className="w-4 h-4" />{t.back}</Link>
        <header className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-heading font-black text-[var(--text-color)] tracking-tight">{t.title}</h1>
          <p className="text-sm text-slate-500 max-w-3xl">{t.lead}</p>
        </header>

        <div className="flex flex-wrap gap-2">
          {[{ code: null as string | null, en: t.allExams, hi: t.allExams }, ...exams].map(e => (
            <button key={e.code || 'all'} type="button" onClick={() => setExam(e.code)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${exam === e.code ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-[var(--card-border)] text-[var(--text-color)] hover:border-amber-500'}`}>
              {e.code || t.allExams}
            </button>
          ))}
        </div>

        {state.error && <p className={`${card} p-4 text-sm text-red-600`}>{state.error}</p>}
        {loading && !data && <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>}

        {data && (
          <div className={`space-y-6 ${loading ? 'opacity-60' : ''}`}>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {stats.map(([label, value]) => (
                <div key={label as string} className={`${card} p-4`}>
                  <p className="text-xs text-slate-500">{label}</p>
                  <p className="text-2xl font-black tabular-nums text-[var(--text-color)]">{value}</p>
                </div>
              ))}
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <section className={`${card} p-5 space-y-3`}>
                <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text-color)]">{t.weak}</h2>
                {data.weakTopics.length === 0 ? <p className="text-sm text-slate-500">{t.noWeak}</p> : (
                  <ul className="divide-y divide-[var(--card-border)]">
                    {data.weakTopics.map(w => (
                      <li key={w.id} className="py-2 flex items-center justify-between gap-3">
                        <span className="text-sm text-[var(--text-color)]">{name(w)} <span className="text-xs text-red-500 font-bold">{w.accuracy}%</span></span>
                        <button type="button" onClick={() => practise(w.id)} className="text-xs font-bold text-amber-600 cursor-pointer">{t.practise}</button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <button type="button" onClick={() => smart('WEAK')} disabled={busy !== '' || data.weakTopics.length === 0}
                    className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-1.5">
                    {busy === 'WEAK' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Target className="w-4 h-4" />}{t.weakTest}
                  </button>
                  <button type="button" onClick={() => smart('REVIEW')} disabled={busy !== '' || data.totals.dueForReview === 0}
                    className="flex-1 py-2.5 rounded-xl border border-[var(--card-border)] text-[var(--text-color)] text-xs font-black disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-1.5">
                    {busy === 'REVIEW' ? <Loader2 className="w-4 h-4 animate-spin" /> : <History className="w-4 h-4 text-amber-500" />}{t.review} ({data.totals.dueForReview})
                  </button>
                </div>
                {message && <p className="text-xs text-red-600">{message}</p>}
              </section>

              <section className={`${card} p-5 space-y-3`}>
                <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text-color)]">{t.recent}</h2>
                {data.recent.length === 0 ? (
                  <div className="space-y-3">
                    <p className="text-sm text-slate-500">{t.noRecent}</p>
                    <Link href="/practice" className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600"><BookOpen className="w-4 h-4" />{t.start}</Link>
                  </div>
                ) : (
                  <>
                    <div className="flex items-end gap-1.5 h-28" aria-hidden="true">
                      {[...data.recent].reverse().map(r => (
                        <span key={r.id} title={`${r.percentage}%`} className={`flex-1 rounded-t ${r.percentage >= 60 ? 'bg-emerald-500' : r.percentage >= 40 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ height: `${Math.max(4, r.percentage)}%` }} />
                      ))}
                    </div>
                    <ul className="divide-y divide-[var(--card-border)]">
                      {data.recent.slice(0, 5).map(r => (
                        <li key={r.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                          <Link href={`/practice/${r.id}`} className="truncate text-[var(--text-color)] hover:text-amber-600">{(lang === 'hi' && r.titleHi) || r.title}</Link>
                          <span className="font-bold tabular-nums text-[var(--text-color)]">{r.percentage}%</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
            </div>

            <section className={`${card} p-5 space-y-2`}>
              <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text-color)]">{t.mastery}</h2>
              {data.tree.length === 0 ? <p className="text-sm text-slate-500">{t.noData}</p> : <ul className="divide-y divide-[var(--card-border)]">{data.tree.map(n => renderNode(n, 0))}</ul>}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
