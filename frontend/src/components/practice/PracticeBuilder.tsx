'use client';

// The practice test builder: exam → topics (subject, topic, micro-topic) → size. Free for every logged-in student.
// Questions come only from previous year papers tagged in the question bank.

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BarChart3, BookOpen, Check, ChevronDown, ChevronRight, Clock, History, ListChecks, Loader2, RotateCcw, SlidersHorizontal, Target, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTranslation } from '@/context/LocaleContext';
import { createPracticeTest, getMyPracticeTests, getPracticeOptions, getPracticeProgress, retakePracticeTest } from '@/services/auth';
import { BUILDER_CHOICE_KEY, createSmartTest } from './smartTests';

interface TreeNode { id: string; level: number; en: string; hi: string; count: number; children?: TreeNode[] }
interface Exam { code: string; en: string; hi: string; count: number }
interface Options {
  total: number;
  allExamsTotal: number;
  exams: Exam[];
  tree: TreeNode[];
  years: { min: number; max: number } | null;
  presets: { questions: number; minutes: number }[];
  limits: { minQuestions: number; maxQuestions: number; maxMinutes: number };
}
interface MyTest {
  id: string; title: string; titleHi: string | null; questions: number; timeLimitMins: number;
  status: 'READY' | 'IN_PROGRESS' | 'SUBMITTED'; score: number | null; maxScore: number | null;
  correctCount: number | null; incorrectCount: number | null; createdAt: string;
}

const TEXT = {
  en: {
    badge: 'Free · Previous year questions',
    title: 'Build your own PYQ practice test',
    lead: 'Choose an exam, pick subjects, topics or micro-topics, and get a timed test made only of previous year questions. Answers and explanations open as soon as you submit.',
    step1: 'Exam', step2: 'Topics', step3: 'Size and time',
    allExams: 'All exams', questions: 'questions', soon: 'Coming soon',
    pickTopics: 'Pick one or more. Leave empty to practise every subject.',
    selected: 'Selected', clear: 'Clear', everything: 'All subjects',
    filters: 'More filters', years: 'Paper years', from: 'From', to: 'To',
    difficulty: 'Difficulty', easy: 'Easy', medium: 'Medium', hard: 'Hard',
    skill: 'Type of question', fact: 'Fact recall', concept: 'Concept', application: 'Application',
    available: 'questions match your choice',
    custom: 'Custom', minutes: 'minutes', mins: 'min',
    start: 'Start practice test', starting: 'Preparing your test…', loginToStart: 'Log in to start (free)',
    fewer: (n: number, asked: number) => `Only ${n} questions match, so the test will have ${n} instead of ${asked}.`,
    none: 'No previous year questions match these choices yet. Choose more topics or remove a filter.',
    empty: 'Previous year questions are being added to the bank. Please check back soon.',
    mine: 'My practice tests', noTests: 'Your practice tests will appear here.',
    result: 'View result', resume: 'Continue', open: 'Start', again: 'Take again',
    inProgress: 'In progress', notStarted: 'Not started',
    loadError: 'The practice builder could not load. Please refresh the page.',
    smart: 'Smart practice', review: (n: number) => `Review ${n} mistake${n === 1 ? '' : 's'}`, noReview: 'Nothing to review today',
    weak: 'Practise my weak topics', weakList: 'Weak topics', noWeak: 'Weak topics appear after a few tests.',
    progress: 'My progress', samagra: 'Browse PYQ Samagra',
  },
  hi: {
    badge: 'निःशुल्क · पिछले वर्षों के प्रश्न',
    title: 'अपना पीवाईक्यू अभ्यास टेस्ट स्वयं बनाएँ',
    lead: 'परीक्षा चुनें, विषय, टॉपिक या सूक्ष्म-टॉपिक चुनें और केवल पिछले वर्षों के प्रश्नों से बना समयबद्ध टेस्ट पाएँ। जमा करते ही उत्तर और व्याख्या खुल जाती है।',
    step1: 'परीक्षा', step2: 'टॉपिक', step3: 'प्रश्न संख्या और समय',
    allExams: 'सभी परीक्षाएँ', questions: 'प्रश्न', soon: 'शीघ्र उपलब्ध',
    pickTopics: 'एक या अधिक चुनें। सभी विषयों का अभ्यास करने के लिए खाली छोड़ दें।',
    selected: 'चुने गए', clear: 'हटाएँ', everything: 'सभी विषय',
    filters: 'और फ़िल्टर', years: 'प्रश्नपत्र के वर्ष', from: 'से', to: 'तक',
    difficulty: 'कठिनाई', easy: 'सरल', medium: 'मध्यम', hard: 'कठिन',
    skill: 'प्रश्न का प्रकार', fact: 'तथ्य आधारित', concept: 'अवधारणा आधारित', application: 'अनुप्रयोग आधारित',
    available: 'प्रश्न आपके चयन से मेल खाते हैं',
    custom: 'अपनी पसंद', minutes: 'मिनट', mins: 'मिनट',
    start: 'अभ्यास टेस्ट शुरू करें', starting: 'आपका टेस्ट तैयार हो रहा है…', loginToStart: 'शुरू करने के लिए लॉग इन करें (निःशुल्क)',
    fewer: (n: number, asked: number) => `केवल ${n} प्रश्न मेल खाते हैं, इसलिए टेस्ट में ${asked} के स्थान पर ${n} प्रश्न होंगे।`,
    none: 'इन विकल्पों से मेल खाते पिछले वर्षों के प्रश्न अभी उपलब्ध नहीं हैं। अधिक टॉपिक चुनें या कोई फ़िल्टर हटाएँ।',
    empty: 'पिछले वर्षों के प्रश्न जोड़े जा रहे हैं। कृपया थोड़ी देर बाद देखें।',
    mine: 'मेरे अभ्यास टेस्ट', noTests: 'आपके अभ्यास टेस्ट यहाँ दिखेंगे।',
    result: 'परिणाम देखें', resume: 'जारी रखें', open: 'शुरू करें', again: 'फिर से दें',
    inProgress: 'जारी है', notStarted: 'शुरू नहीं हुआ',
    loadError: 'अभ्यास टेस्ट बनाने का पेज लोड नहीं हो सका। कृपया पेज दोबारा खोलें।',
    smart: 'स्मार्ट अभ्यास', review: (n: number) => `${n} गलत प्रश्न दोहराएँ`, noReview: 'आज दोहराने के लिए कुछ नहीं',
    weak: 'कमज़ोर टॉपिक का अभ्यास करें', weakList: 'कमज़ोर टॉपिक', noWeak: 'कुछ टेस्ट देने के बाद कमज़ोर टॉपिक यहाँ दिखेंगे।',
    progress: 'मेरी प्रगति', samagra: 'पीवाईक्यू समग्र देखें',
  },
};

const SAVED_KEY = BUILDER_CHOICE_KEY;

interface Choice {
  exam: string | null;
  nodeIds: string[];
  yearFrom: number | null;
  yearTo: number | null;
  difficulty: number[];
  skill: string[];
  questions: number;
  minutes: number;
}

const DEFAULT_CHOICE: Choice = { exam: null, nodeIds: [], yearFrom: null, yearTo: null, difficulty: [], skill: [], questions: 25, minutes: 30 };

function savedChoice(): Choice | null {
  try {
    const raw = sessionStorage.getItem(SAVED_KEY);
    return raw ? { ...DEFAULT_CHOICE, ...JSON.parse(raw) } : null;
  } catch { return null; }
}

function flatten(nodes: TreeNode[], out = new Map<string, TreeNode>()): Map<string, TreeNode> {
  for (const n of nodes) { out.set(n.id, n); if (n.children) flatten(n.children, out); }
  return out;
}

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);

export default function PracticeBuilder() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading, accessToken } = useAuth();
  const { locale } = useTranslation();
  const lang: 'en' | 'hi' = locale === 'hi' ? 'hi' : 'en';
  const t = TEXT[lang];

  const [choice, setChoice] = useState<Choice>(DEFAULT_CHOICE);
  const [restored, setRestored] = useState(false);
  const [opts, setOpts] = useState<{ key: string; data: Options | null; error: string }>({ key: '', data: null, error: '' });
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [mine, setMine] = useState<MyTest[] | null>(null);
  const [progress, setProgress] = useState<{ due: number; weak: { id: string; en: string; hi: string; accuracy: number }[] } | null>(null);
  const [smartBusy, setSmartBusy] = useState<'' | 'WEAK' | 'REVIEW'>('');

  const set = (patch: Partial<Choice>) => { setMessage(''); setChoice(c => ({ ...c, ...patch })); };

  // The choice survives the trip to the login page and back (kept for this browser tab only).
  useEffect(() => {
    queueMicrotask(() => {
      const saved = savedChoice();
      if (saved) setChoice(saved);
      setRestored(true);
    });
  }, []);
  useEffect(() => {
    if (!restored) return;
    try { sessionStorage.setItem(SAVED_KEY, JSON.stringify(choice)); } catch { /* private mode */ }
  }, [choice, restored]);

  const optKey = JSON.stringify([choice.exam, choice.yearFrom, choice.yearTo, choice.difficulty, choice.skill]);
  useEffect(() => {
    let off = false;
    getPracticeOptions({ exam: choice.exam, yearFrom: choice.yearFrom, yearTo: choice.yearTo, difficulty: choice.difficulty, skill: choice.skill })
      .then(r => { if (!off) setOpts({ key: optKey, data: r.success ? r.data : null, error: r.success ? '' : (r.error || TEXT.en.loadError) }); })
      .catch(() => { if (!off) setOpts({ key: optKey, data: null, error: TEXT.en.loadError }); });
    return () => { off = true; };
    // optKey holds every value the request uses
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [optKey]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let off = false;
    getMyPracticeTests(accessToken || undefined).then(r => { if (!off && r.success) setMine(r.data || []); }).catch(() => {});
    return () => { off = true; };
  }, [isAuthenticated, accessToken]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let off = false;
    getPracticeProgress(choice.exam, accessToken || undefined)
      .then(r => { if (!off && r.success && r.data) setProgress({ due: r.data.totals.dueForReview, weak: r.data.weakTopics || [] }); })
      .catch(() => {});
    return () => { off = true; };
  }, [isAuthenticated, accessToken, choice.exam]);

  const smart = async (mode: 'WEAK' | 'REVIEW') => {
    setSmartBusy(mode);
    setMessage('');
    const r = await createSmartTest(mode, choice.exam, accessToken || undefined);
    if (r.success && r.data) { router.push(`/practice/${r.data.id}`); return; }
    setSmartBusy('');
    setMessage(r.error || t.loadError);
  };

  const data = opts.data;
  const loading = opts.key !== optKey;
  const byId = useMemo(() => flatten(data?.tree || []), [data]);
  // Chosen topics that no longer have questions under the new filters are dropped from the count, not from the choice.
  const chosen = choice.nodeIds.filter(id => byId.has(id));
  const available = chosen.length ? chosen.reduce((s, id) => s + (byId.get(id)?.count || 0), 0) : (data?.total || 0);
  const name = (n: { en: string; hi: string }) => (lang === 'hi' ? n.hi : n.en);

  const pick = (id: string) => {
    // Choosing a node replaces any choice inside it, and a choice above it.
    const rest = choice.nodeIds.filter(x => !x.startsWith(`${id}.`) && !id.startsWith(`${x}.`));
    set({ nodeIds: choice.nodeIds.includes(id) ? rest.filter(x => x !== id) : [...rest, id] });
  };
  const isPicked = (id: string) => choice.nodeIds.includes(id);
  const insidePicked = (id: string) => choice.nodeIds.some(x => id.startsWith(`${x}.`));

  const start = async () => {
    if (!isAuthenticated) {
      router.push(`/auth/login/student?redirect=${encodeURIComponent('/practice')}`);
      return;
    }
    setBusy(true);
    setMessage('');
    const r = await createPracticeTest({ ...choice, nodeIds: chosen }, accessToken || undefined);
    if (r.success && r.data) {
      router.push(`/practice/${r.data.id}`);
      return;
    }
    setBusy(false);
    setMessage(r.code === 'TOO_FEW' && available === 0 ? t.none : (r.error || t.loadError));
  };

  const again = async (id: string) => {
    const r = await retakePracticeTest(id, accessToken || undefined);
    if (r.success && r.data) router.push(`/practice/${r.data.id}`);
    else setMessage(r.error || t.loadError);
  };

  const card = 'bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl';
  const chip = (on: boolean) => `px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${on ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-[var(--card-border)] text-[var(--text-color)] hover:border-amber-500'}`;
  const stepHead = (n: number, label: string) => (
    <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-[var(--text-color)]">
      <span className="w-6 h-6 rounded-full bg-amber-500 text-slate-950 text-xs flex items-center justify-center">{n}</span>{label}
    </h2>
  );

  const renderNode = (n: TreeNode, depth: number) => {
    const hasKids = !!n.children?.length;
    const expanded = open.has(n.id);
    const covered = insidePicked(n.id);
    return (
      <li key={n.id}>
        <div className={`flex items-center gap-2 py-1.5 ${depth === 0 ? 'px-2' : ''}`} style={{ paddingLeft: depth ? depth * 22 + 8 : undefined }}>
          {hasKids ? (
            <button type="button" aria-label={expanded ? 'Collapse' : 'Expand'} onClick={() => setOpen(s => { const x = new Set(s); if (x.has(n.id)) x.delete(n.id); else x.add(n.id); return x; })}
              className="w-6 h-6 flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-500/10 cursor-pointer">
              {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          ) : <span className="w-6" />}
          <label className={`flex-1 flex items-center gap-2.5 cursor-pointer ${covered ? 'opacity-60' : ''}`}>
            <input type="checkbox" className="w-4 h-4 accent-amber-500" checked={isPicked(n.id) || covered} disabled={covered} onChange={() => pick(n.id)} />
            <span className={`text-sm ${depth === 0 ? 'font-bold' : ''} text-[var(--text-color)]`}>{name(n)}</span>
          </label>
          <span className="text-xs text-slate-500 tabular-nums">{n.count}</span>
        </div>
        {hasKids && expanded && <ul>{n.children!.map(c => renderNode(c, depth + 1))}</ul>}
      </li>
    );
  };

  const presets = data?.presets || [];
  const isPreset = presets.some(p => p.questions === choice.questions && p.minutes === choice.minutes);
  const limits = data?.limits || { minQuestions: 5, maxQuestions: 100, maxMinutes: 180 };
  const tooFew = !loading && data && available < limits.minQuestions;

  return (
    <div className="min-h-screen bg-[var(--bg-color)] py-8 px-4 sm:px-6 lg:px-8 font-body">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="space-y-2">
          <span className="inline-block text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">{t.badge}</span>
          <h1 className="text-2xl sm:text-3xl font-heading font-black text-[var(--text-color)] tracking-tight">{t.title}</h1>
          <p className="text-sm text-slate-500 max-w-3xl">{t.lead}</p>
        </header>

        <nav className="flex flex-wrap gap-2 text-xs font-bold">
          <Link href="/pyq-samagra" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--card-border)] text-[var(--text-color)] hover:border-amber-500"><BookOpen className="w-3.5 h-3.5 text-amber-500" />{t.samagra}</Link>
          {isAuthenticated && <Link href="/practice/progress" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--card-border)] text-[var(--text-color)] hover:border-amber-500"><BarChart3 className="w-3.5 h-3.5 text-amber-500" />{t.progress}</Link>}
        </nav>

        {isAuthenticated && progress && (
          <section className={`${card} p-5 space-y-3`}>
            <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text-color)]">{t.smart}</h2>
            <div className="flex flex-col sm:flex-row gap-3">
              <button type="button" onClick={() => smart('REVIEW')} disabled={progress.due === 0 || smartBusy !== ''}
                className="flex-1 py-3 px-4 rounded-xl border border-[var(--card-border)] text-sm font-bold text-[var(--text-color)] hover:border-amber-500 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-2">
                {smartBusy === 'REVIEW' ? <Loader2 className="w-4 h-4 animate-spin" /> : <History className="w-4 h-4 text-amber-500" />}
                {progress.due > 0 ? t.review(progress.due) : t.noReview}
              </button>
              <button type="button" onClick={() => smart('WEAK')} disabled={progress.weak.length === 0 || smartBusy !== ''}
                className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-black disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-2">
                {smartBusy === 'WEAK' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Target className="w-4 h-4" />}{t.weak}
              </button>
            </div>
            <p className="text-xs text-slate-500">
              {progress.weak.length === 0 ? t.noWeak : <>{t.weakList}: {progress.weak.slice(0, 4).map(w => `${lang === 'hi' ? w.hi : w.en} (${w.accuracy}%)`).join(', ')}</>}
            </p>
          </section>
        )}

        {opts.error && <p className={`${card} p-4 text-sm text-red-600`}>{opts.error}</p>}
        {data && data.allExamsTotal === 0 && <p className={`${card} p-6 text-sm text-slate-500`}>{t.empty}</p>}

        <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
          <div className="space-y-6">
            {/* Step 1: exam */}
            <section className={`${card} p-5 space-y-4`}>
              {stepHead(1, t.step1)}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <button type="button" onClick={() => set({ exam: null })} className={`text-left p-3 rounded-xl border cursor-pointer ${choice.exam === null ? 'border-amber-500 bg-amber-500/10' : 'border-[var(--card-border)] hover:border-amber-500'}`}>
                  <span className="block text-sm font-bold text-[var(--text-color)]">{t.allExams}</span>
                  <span className="text-xs text-slate-500">{data?.allExamsTotal ?? '…'} {t.questions}</span>
                </button>
                {(data?.exams || []).map(e => (
                  <button key={e.code} type="button" disabled={e.count === 0} onClick={() => set({ exam: e.code })}
                    className={`text-left p-3 rounded-xl border ${e.count === 0 ? 'opacity-50 cursor-not-allowed border-[var(--card-border)]' : choice.exam === e.code ? 'border-amber-500 bg-amber-500/10 cursor-pointer' : 'border-[var(--card-border)] hover:border-amber-500 cursor-pointer'}`}>
                    <span className="block text-sm font-bold text-[var(--text-color)]">{name(e)}</span>
                    <span className="text-xs text-slate-500">{e.count === 0 ? t.soon : `${e.count} ${t.questions}`}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Step 2: topics */}
            <section className={`${card} p-5 space-y-4`}>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                {stepHead(2, t.step2)}
                <button type="button" onClick={() => setShowFilters(v => !v)} className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600 cursor-pointer">
                  <SlidersHorizontal className="w-4 h-4" />{t.filters}
                </button>
              </div>
              <p className="text-xs text-slate-500">{t.pickTopics}</p>

              {showFilters && (
                <div className="grid sm:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-500/5">
                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-slate-500">{t.years}</span>
                    <div className="flex gap-2">
                      {(['yearFrom', 'yearTo'] as const).map(k => (
                        <input key={k} type="number" inputMode="numeric" placeholder={k === 'yearFrom' ? `${t.from} ${data?.years?.min ?? ''}` : `${t.to} ${data?.years?.max ?? ''}`}
                          value={choice[k] ?? ''} onChange={e => set({ [k]: e.target.value ? Number(e.target.value) : null })}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--card-border)] bg-transparent text-sm text-[var(--text-color)]" aria-label={k === 'yearFrom' ? t.from : t.to} />
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-slate-500">{t.difficulty}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {[[1, t.easy], [2, t.medium], [3, t.hard]].map(([v, l]) => (
                        <button key={v} type="button" className={chip(choice.difficulty.includes(v as number))} onClick={() => set({ difficulty: toggle(choice.difficulty, v as number) })}>{l}</button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-slate-500">{t.skill}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {[['FACT', t.fact], ['CONCEPT', t.concept], ['APPLICATION', t.application]].map(([v, l]) => (
                        <button key={v} type="button" className={chip(choice.skill.includes(v))} onClick={() => set({ skill: toggle(choice.skill, v) })}>{l}</button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {loading && !data ? (
                <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>
              ) : (
                <ul className={`divide-y divide-[var(--card-border)] ${loading ? 'opacity-60' : ''}`}>{(data?.tree || []).map(n => renderNode(n, 0))}</ul>
              )}
            </section>

            {/* Step 3: size */}
            <section className={`${card} p-5 space-y-4`}>
              {stepHead(3, t.step3)}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {presets.map(p => {
                  const on = p.questions === choice.questions && p.minutes === choice.minutes;
                  return (
                    <button key={p.questions} type="button" onClick={() => set({ questions: p.questions, minutes: p.minutes })}
                      className={`p-3 rounded-xl border text-left cursor-pointer ${on ? 'border-amber-500 bg-amber-500/10' : 'border-[var(--card-border)] hover:border-amber-500'}`}>
                      <span className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-color)]"><ListChecks className="w-4 h-4 text-amber-500" />{p.questions} {t.questions}</span>
                      <span className="flex items-center gap-1.5 text-xs text-slate-500"><Clock className="w-3.5 h-3.5" />{p.minutes} {t.mins}</span>
                    </button>
                  );
                })}
              </div>
              <div className={`flex flex-wrap items-end gap-3 p-3 rounded-xl border ${isPreset ? 'border-transparent' : 'border-amber-500 bg-amber-500/5'}`}>
                <span className="text-xs font-bold text-slate-500 w-full">{t.custom}</span>
                <label className="text-xs text-slate-500 space-y-1">
                  <span className="block">{t.questions}</span>
                  <input type="number" min={limits.minQuestions} max={limits.maxQuestions} value={choice.questions}
                    onChange={e => set({ questions: Math.max(1, Math.min(limits.maxQuestions, Number(e.target.value) || 0)) })}
                    className="w-24 px-2.5 py-1.5 rounded-lg border border-[var(--card-border)] bg-transparent text-sm text-[var(--text-color)]" />
                </label>
                <label className="text-xs text-slate-500 space-y-1">
                  <span className="block">{t.minutes}</span>
                  <input type="number" min={1} max={limits.maxMinutes} value={choice.minutes}
                    onChange={e => set({ minutes: Math.max(1, Math.min(limits.maxMinutes, Number(e.target.value) || 0)) })}
                    className="w-24 px-2.5 py-1.5 rounded-lg border border-[var(--card-border)] bg-transparent text-sm text-[var(--text-color)]" />
                </label>
              </div>
            </section>
          </div>

          {/* Summary and start */}
          <aside className={`${card} p-5 space-y-4 lg:sticky lg:top-24`}>
            <div className="flex items-center gap-2 text-[var(--text-color)]">
              <Target className="w-5 h-5 text-amber-500" />
              <span className="text-3xl font-black tabular-nums">{loading ? '…' : available}</span>
            </div>
            <p className="text-xs text-slate-500 -mt-2">{t.available}</p>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">{t.selected}</span>
                {choice.nodeIds.length > 0 && <button type="button" onClick={() => set({ nodeIds: [] })} className="text-xs font-bold text-amber-600 cursor-pointer">{t.clear}</button>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {choice.nodeIds.length === 0 && <span className="text-xs text-[var(--text-color)]">{t.everything}</span>}
                {choice.nodeIds.map(id => {
                  const n = byId.get(id);
                  return (
                    <span key={id} className={`inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full text-xs border ${n ? 'border-amber-500/40 bg-amber-500/10 text-[var(--text-color)]' : 'border-[var(--card-border)] text-slate-400 line-through'}`}>
                      {n ? name(n) : id}
                      <button type="button" aria-label={t.clear} onClick={() => pick(id)} className="p-0.5 rounded-full hover:bg-slate-500/20 cursor-pointer"><X className="w-3 h-3" /></button>
                    </span>
                  );
                })}
              </div>
            </div>

            <p className="text-sm text-[var(--text-color)] flex items-center gap-3">
              <span className="inline-flex items-center gap-1"><ListChecks className="w-4 h-4 text-amber-500" />{choice.questions}</span>
              <span className="inline-flex items-center gap-1"><Clock className="w-4 h-4 text-amber-500" />{choice.minutes} {t.mins}</span>
            </p>
            {!tooFew && !loading && available > 0 && available < choice.questions && <p className="text-xs text-amber-700 dark:text-amber-400">{t.fewer(available, choice.questions)}</p>}
            {tooFew && <p className="text-xs text-red-600">{t.none}</p>}
            {message && <p className="text-xs text-red-600">{message}</p>}

            <button type="button" onClick={start} disabled={busy || authLoading || !!tooFew || loading || choice.questions < limits.minQuestions}
              className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-black text-sm cursor-pointer inline-flex items-center justify-center gap-2">
              {busy ? <><Loader2 className="w-4 h-4 animate-spin" />{t.starting}</> : isAuthenticated ? t.start : t.loginToStart}
            </button>
          </aside>
        </div>

        {/* My practice tests */}
        {isAuthenticated && (
          <section className={`${card} p-5 space-y-3`}>
            <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text-color)]">{t.mine}</h2>
            {mine === null ? <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
              : mine.length === 0 ? <p className="text-sm text-slate-500">{t.noTests}</p>
              : (
                <ul className="divide-y divide-[var(--card-border)]">
                  {mine.map(m => (
                    <li key={m.id} className="py-3 flex flex-wrap items-center gap-3 justify-between">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--text-color)] truncate">{(lang === 'hi' && m.titleHi) || m.title}</p>
                        <p className="text-xs text-slate-500">
                          {new Date(m.createdAt).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                          {' · '}{m.questions} {t.questions}
                          {m.status === 'SUBMITTED' && m.score != null && <> · <span className="font-bold text-[var(--text-color)]">{Math.round(m.score * 100) / 100}/{m.maxScore}</span> · <Check className="inline w-3 h-3 text-emerald-500" /> {m.correctCount} · <X className="inline w-3 h-3 text-red-500" /> {m.incorrectCount}</>}
                          {m.status === 'IN_PROGRESS' && <> · {t.inProgress}</>}
                          {m.status === 'READY' && <> · {t.notStarted}</>}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Link href={`/practice/${m.id}`} className="px-3 py-1.5 rounded-lg text-xs font-bold border border-[var(--card-border)] text-[var(--text-color)] hover:border-amber-500">
                          {m.status === 'SUBMITTED' ? t.result : m.status === 'IN_PROGRESS' ? t.resume : t.open}
                        </Link>
                        {m.status === 'SUBMITTED' && (
                          <button type="button" onClick={() => again(m.id)} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500/10 text-amber-700 dark:text-amber-400 inline-flex items-center gap-1 cursor-pointer">
                            <RotateCcw className="w-3.5 h-3.5" />{t.again}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
          </section>
        )}
      </div>
    </div>
  );
}
