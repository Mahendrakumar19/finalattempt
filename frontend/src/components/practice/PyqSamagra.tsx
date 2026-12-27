'use client';

// PYQ Samagra: previous year questions by exam, subject, topic and year.
// Public: the overview (numbers, year papers, topic trends, most asked topics). Free login: the questions with
// answers and explanations, answering them one by one, saving them, and taking a whole year paper as a test.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BarChart3, BookOpen, CalendarRange, Flame, Layers, Loader2, Target, TrendingUp } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTranslation } from '@/context/LocaleContext';
import { createPracticeTest, getSamagraOverview } from '@/services/auth';
import { notify } from '@/utils/notify';
import { prefillBuilder } from './smartTests';
import QuestionExplorer from './samagra/QuestionExplorer';
import { MostAsked, TopicTrends, YearPapers } from './samagra/Sections';
import { Filters, NO_FILTERS, Named, Overview, Paper, TEXT, nameOf, paperMinutes, samagraPath } from './samagra/shared';

export type Tab = 'questions' | 'papers' | 'trends' | 'hot';
const YEAR_COLS = 12;

/**
 * initialExam and initialYear come from the page address (/pyq-samagra/upsc, /pyq-samagra/upsc/2026);
 * initialOverview is read on the server so the page's numbers are in its HTML.
 */
export default function PyqSamagra({ initialTab = 'questions', initialExam = null, initialYear = null, initialOverview = null }: {
  initialTab?: Tab; initialExam?: string | null; initialYear?: number | null; initialOverview?: Overview | null;
}) {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading, accessToken } = useAuth();
  const { locale } = useTranslation();
  const lang = locale === 'hi' ? 'hi' : 'en';
  const t = TEXT[lang];
  const name = nameOf(lang);

  const exam = initialExam;
  const [tab, setTab] = useState<Tab>(initialTab);
  const [overview, setOverview] = useState<{ key: string; data: Overview | null; error: string }>(
    initialOverview ? { key: initialExam || '', data: initialOverview, error: '' } : { key: '', data: null, error: '' });
  const [filters, setFiltersState] = useState<Filters>(initialYear ? { ...NO_FILTERS, year: initialYear } : NO_FILTERS);
  const fromServer = useRef(!!initialOverview);
  const [starting, setStarting] = useState<string | null>(null);
  const setFilters = useCallback((f: Filters) => setFiltersState(f), []);

  const ovKey = exam || '';
  useEffect(() => {
    // The server already read this exam's numbers.
    if (fromServer.current) { fromServer.current = false; return; }
    let off = false;
    getSamagraOverview(exam)
      .then(r => { if (!off) setOverview({ key: ovKey, data: r.success ? r.data : null, error: r.success ? '' : (r.error || TEXT.en.error) }); })
      .catch(() => { if (!off) setOverview({ key: ovKey, data: null, error: TEXT.en.error }); });
    return () => { off = true; };
    // ovKey holds every value the request uses
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ovKey]);

  const data = overview.data;
  const ovLoading = overview.key !== ovKey;
  const years = data?.years || [];
  const papers = data?.papers || [];
  const hot = data?.hot || [];
  const login = () => router.push(`/auth/login/student?redirect=${encodeURIComponent(samagraPath(exam, initialYear))}`);
  const toQuestions = (f: Partial<Filters>) => {
    setFiltersState({ ...NO_FILTERS, ...f });
    setTab('questions');
    document.getElementById('samagra-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const practise = (node: Named | null, year: number | null = null) => {
    prefillBuilder(exam, node ? [node.id] : [], year);
    router.push('/practice');
  };
  const takePaper = async (p: Paper) => {
    if (!isAuthenticated) { notify.error(t.loginToTake); login(); return; }
    const key = `${p.exam}|${p.year}`;
    setStarting(key);
    try {
      const r = await createPracticeTest({ mode: 'PAPER', exam: p.exam, yearFrom: p.year, yearTo: p.year, questions: 200, minutes: paperMinutes(p.exam, p.count) }, accessToken || undefined);
      if (r.success && r.data) router.push(`/practice/${r.data.id}`);
      else notify.error(r.error || t.error);
    } catch { notify.error(t.error); }
    finally { setStarting(null); }
  };

  const examsWithQuestions = (data?.exams || []).filter(e => e.count > 0);
  // The exam and year pages say which exam and year they are about.
  const examRow = exam ? (data?.exams || []).find(e => e.code === exam) : null;
  const examName = examRow ? name(examRow) : exam;
  const heading = examName && initialYear ? t.yearTitle(examName, initialYear) : examName ? t.examTitle(examName) : t.title;
  const lead = examName && initialYear ? t.yearLead(examName, initialYear) : examName ? t.examLead(examName) : t.lead;
  const stats = [
    { icon: BookOpen, value: data?.total ?? 0, label: t.statQuestions },
    { icon: CalendarRange, value: papers.length, label: t.statPapers },
    { icon: Layers, value: data?.topicCount ?? 0, label: t.statTopics },
    { icon: BarChart3, value: exam ? 1 : examsWithQuestions.length, label: t.statExams },
  ];
  const tabs: { id: Tab; label: string; icon: typeof BookOpen }[] = [
    { id: 'questions', label: t.tabs.questions, icon: BookOpen },
    { id: 'papers', label: t.tabs.papers, icon: CalendarRange },
    { id: 'trends', label: t.tabs.trends, icon: TrendingUp },
    { id: 'hot', label: t.tabs.hot, icon: Flame },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg-color)] font-body">
      {/* Hero: a dark band with a faint grid of years, the page's numbers and the exam switch */}
      <section className="relative overflow-hidden bg-slate-950 text-white">
        <div aria-hidden className="absolute inset-0 opacity-[0.07] select-none pointer-events-none font-heading font-black text-[64px] leading-none tracking-tighter text-amber-400 flex flex-wrap gap-x-10 gap-y-2 p-6 rotate-[-6deg] scale-110">
          {Array.from({ length: 40 }, (_, i) => <span key={i}>{2025 - (i % 15)}</span>)}
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/90 to-slate-950/40" aria-hidden />
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-8 space-y-6">
          <div className="space-y-3 max-w-3xl">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-amber-400"><span className="w-6 h-px bg-amber-400" />{t.badge}</span>
            <h1 className="text-3xl sm:text-4xl font-heading font-black tracking-tight leading-tight">{heading}</h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">{lead}</p>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {stats.map(s => (
              <div key={s.label} className="rounded-2xl bg-white/5 border border-white/10 px-4 py-3 flex items-center gap-3">
                <s.icon className="w-5 h-5 text-amber-400 shrink-0" />
                <div>
                  <p className="text-xl font-heading font-black tabular-nums leading-none">{ovLoading && !data ? '—' : s.value.toLocaleString('en-IN')}</p>
                  <p className="text-[11px] text-slate-400 mt-1">{s.label}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {[{ code: null as string | null, label: t.allExams, count: null as number | null }, ...examsWithQuestions.map(e => ({ code: e.code, label: name(e), count: e.count }))].map(e => (
              <Link key={e.code ?? 'all'} href={samagraPath(e.code)} scroll={false} aria-current={exam === e.code ? 'page' : undefined}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors ${exam === e.code ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-white/20 text-white hover:border-amber-400'}`}>
                {e.label}{e.count != null && <span className="ml-1 opacity-70 tabular-nums">{e.count}</span>}
              </Link>
            ))}
            <div className="flex-1" />
            <Link href="/practice" className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400 hover:text-amber-300"><Target className="w-4 h-4" />{t.builder}</Link>
            <Link href="/practice/progress" className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-white"><BarChart3 className="w-4 h-4" />{t.progress}</Link>
          </div>
        </div>
      </section>

      {/* Section tabs */}
      <div id="samagra-top" className="sticky top-16 z-20 bg-[var(--bg-color)]/95 backdrop-blur border-b border-[var(--card-border)] scroll-mt-16">
        <nav className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex gap-1 overflow-x-auto">
          {tabs.map(x => (
            <button key={x.id} type="button" onClick={() => setTab(x.id)} aria-current={tab === x.id ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 px-4 py-3.5 text-sm font-bold whitespace-nowrap border-b-2 -mb-px cursor-pointer transition-colors ${tab === x.id ? 'border-amber-500 text-[var(--text-color)]' : 'border-transparent text-slate-500 hover:text-[var(--text-color)]'}`}>
              <x.icon className="w-4 h-4" />{x.label}
            </button>
          ))}
        </nav>
      </div>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {overview.error && <p className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl p-4 text-sm text-red-600">{overview.error}</p>}
        {ovLoading && !data && <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>}
        {data && data.total === 0 && <p className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl p-8 text-center text-sm text-slate-500">{t.empty}</p>}
        {data && data.total > 0 && (
          <div className={ovLoading ? 'opacity-60 transition-opacity' : ''}>
            {tab === 'questions' && (
              <QuestionExplorer key={exam || 'all'} exam={exam} years={years} lang={lang} t={t} filters={filters} setFilters={setFilters}
                isAuthenticated={isAuthenticated} authLoading={authLoading} accessToken={accessToken} onLogin={login} onPractise={practise} />
            )}
            {tab === 'papers' && <YearPapers papers={papers} t={t} starting={starting} onTake={takePaper} />}
            {tab === 'trends' && <TopicTrends data={data} years={years.slice(0, YEAR_COLS)} lang={lang} t={t} onOpen={(year, node) => toQuestions({ year, node })} />}
            {tab === 'hot' && <MostAsked hot={hot} years={years} lang={lang} t={t} onRead={n => toQuestions({ node: n })} onPractise={n => practise(n)} />}
          </div>
        )}
      </main>
    </div>
  );
}
