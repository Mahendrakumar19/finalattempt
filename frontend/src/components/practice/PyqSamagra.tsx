'use client';

// PYQ Samagra: previous year questions by exam, subject, topic and year. The trend table is public;
// the questions with answers and explanations need a free login.

import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpen, ChevronDown, ChevronLeft, ChevronRight, Eye, Loader2, Target, X } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTranslation } from '@/context/LocaleContext';
import FormattedExplanation from '@/components/FormattedExplanation';
import { getSamagraOverview, getSamagraQuestions } from '@/services/auth';
import { prefillBuilder } from './smartTests';

interface Count { total: number; byYear: Record<string, number> }
interface Topic extends Count { id: string; en: string; hi: string }
interface Subject extends Topic { topics: Topic[] }
interface Overview { exam: string | null; total: number; years: number[]; subjects: Subject[]; exams: { code: string; en: string; hi: string; count: number }[] }
interface Item {
  id: string; exam: string | null; year: number;
  topic: { id: string; en: string; hi: string } | null; microTopic: { id: string; en: string; hi: string } | null;
  questionText: string; questionTextHi: string | null; questionImageUrl: string | null;
  options: Record<string, string>; optionsHi: Record<string, string | null>;
  correctAnswer: string; explanation: string | null; explanationHi: string | null;
}
interface Page { total: number; page: number; pages: number; items: Item[] }

const YEAR_COLS = 12;

const TEXT = {
  en: {
    badge: 'PYQ Samagra', title: 'Previous year questions by topic and year',
    lead: 'See which topics each exam asks about year after year, then read the questions with answers and explanations, or turn any topic into a timed practice test.',
    allExams: 'All exams', questions: 'questions', trend: 'Questions by subject and year', subject: 'Subject', total: 'Total',
    hint: 'Click a subject to see its topics. Click a number to open those questions.',
    browse: 'Questions', filters: 'Showing', any: 'All years, all topics', clear: 'Clear',
    login: 'Log in (free) to read the questions with answers and explanations.', loginBtn: 'Log in to read',
    show: 'Show answer', hide: 'Hide answer', answer: 'Answer', explanation: 'Explanation',
    practise: 'Practise this topic', prev: 'Previous', next: 'Next', page: 'Page',
    empty: 'Previous year questions are being added. Please check back soon.', none: 'No questions match.',
    error: 'PYQ Samagra could not load. Please refresh the page.', practiceLink: 'Build a practice test',
  },
  hi: {
    badge: 'पीवाईक्यू समग्र', title: 'टॉपिक और वर्ष के अनुसार पिछले वर्षों के प्रश्न',
    lead: 'देखें कि हर परीक्षा किन टॉपिक से साल-दर-साल प्रश्न पूछती है, फिर उत्तर और व्याख्या के साथ प्रश्न पढ़ें, या किसी भी टॉपिक का समयबद्ध अभ्यास टेस्ट बनाएँ।',
    allExams: 'सभी परीक्षाएँ', questions: 'प्रश्न', trend: 'विषय और वर्ष के अनुसार प्रश्न', subject: 'विषय', total: 'कुल',
    hint: 'टॉपिक देखने के लिए विषय पर क्लिक करें। प्रश्न खोलने के लिए किसी संख्या पर क्लिक करें।',
    browse: 'प्रश्न', filters: 'दिखाए जा रहे हैं', any: 'सभी वर्ष, सभी टॉपिक', clear: 'हटाएँ',
    login: 'उत्तर और व्याख्या के साथ प्रश्न पढ़ने के लिए लॉग इन करें (निःशुल्क)।', loginBtn: 'पढ़ने के लिए लॉग इन करें',
    show: 'उत्तर देखें', hide: 'उत्तर छिपाएँ', answer: 'उत्तर', explanation: 'व्याख्या',
    practise: 'इस टॉपिक का अभ्यास करें', prev: 'पिछला', next: 'अगला', page: 'पृष्ठ',
    empty: 'पिछले वर्षों के प्रश्न जोड़े जा रहे हैं। कृपया थोड़ी देर बाद देखें।', none: 'कोई प्रश्न मेल नहीं खाता।',
    error: 'पीवाईक्यू समग्र लोड नहीं हो सका। कृपया पेज दोबारा खोलें।', practiceLink: 'अभ्यास टेस्ट बनाएँ',
  },
};

export default function PyqSamagra() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading, accessToken } = useAuth();
  const { locale } = useTranslation();
  const lang: 'en' | 'hi' = locale === 'hi' ? 'hi' : 'en';
  const t = TEXT[lang];
  const name = (n: { en: string; hi: string }) => (lang === 'hi' ? n.hi : n.en);

  const [exam, setExam] = useState<string | null>(null);
  const [overview, setOverview] = useState<{ key: string; data: Overview | null; error: string }>({ key: '', data: null, error: '' });
  const [openSubject, setOpenSubject] = useState<string | null>(null);
  const [filter, setFilter] = useState<{ year: number | null; node: { id: string; en: string; hi: string } | null }>({ year: null, node: null });
  const [pageNo, setPageNo] = useState(1);
  const [list, setList] = useState<{ key: string; data: Page | null; error: string }>({ key: '', data: null, error: '' });
  const [shown, setShown] = useState<Set<string>>(new Set());

  const ovKey = exam || '';
  useEffect(() => {
    let off = false;
    getSamagraOverview(exam)
      .then(r => { if (!off) setOverview({ key: ovKey, data: r.success ? r.data : null, error: r.success ? '' : (r.error || TEXT.en.error) }); })
      .catch(() => { if (!off) setOverview({ key: ovKey, data: null, error: TEXT.en.error }); });
    return () => { off = true; };
    // ovKey holds every value the request uses
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ovKey]);

  const listKey = JSON.stringify([exam, filter.year, filter.node?.id, pageNo, accessToken]);
  useEffect(() => {
    if (!isAuthenticated) return;
    let off = false;
    getSamagraQuestions({ exam, year: filter.year, nodeId: filter.node?.id, page: pageNo }, accessToken || undefined)
      .then(r => { if (!off) setList({ key: listKey, data: r.success ? r.data : null, error: r.success ? '' : (r.error || TEXT.en.error) }); })
      .catch(() => { if (!off) setList({ key: listKey, data: null, error: TEXT.en.error }); });
    return () => { off = true; };
    // listKey holds every value the request uses
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey, isAuthenticated]);

  const data = overview.data;
  const ovLoading = overview.key !== ovKey;
  const years = (data?.years || []).slice(0, YEAR_COLS);
  const page = list.data;
  const listLoading = list.key !== listKey;

  const chooseExam = (code: string | null) => { setExam(code); setFilter({ year: null, node: null }); setOpenSubject(null); setPageNo(1); };
  const open = (year: number | null, node: { id: string; en: string; hi: string } | null) => {
    setFilter({ year, node });
    setPageNo(1);
    setShown(new Set());
    document.getElementById('samagra-questions')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const practise = (node: { id: string } | null) => { prefillBuilder(exam, node ? [node.id] : []); router.push('/practice'); };
  const login = () => router.push(`/auth/login/student?redirect=${encodeURIComponent('/pyq-samagra')}`);

  const card = 'bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl';
  const max = Math.max(1, ...(data?.subjects || []).flatMap(s => years.map(y => s.byYear[y] || 0)));
  const cell = (n: number, onClick: () => void) => (
    <td className="p-0.5">
      {n > 0 ? (
        <button type="button" onClick={onClick} className="w-full min-w-9 py-1.5 rounded-md text-xs font-bold tabular-nums cursor-pointer hover:ring-2 hover:ring-amber-500"
          style={{ backgroundColor: `rgba(245, 158, 11, ${0.12 + 0.6 * (n / max)})`, color: 'var(--text-color)' }}>{n}</button>
      ) : <span className="block text-center text-xs text-slate-400">·</span>}
    </td>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-color)] py-8 px-4 sm:px-6 lg:px-8 font-body">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="space-y-2">
          <span className="inline-block text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20">{t.badge}</span>
          <h1 className="text-2xl sm:text-3xl font-heading font-black text-[var(--text-color)] tracking-tight">{t.title}</h1>
          <p className="text-sm text-slate-500 max-w-3xl">{t.lead}</p>
          <Link href="/practice" className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600"><Target className="w-4 h-4" />{t.practiceLink}</Link>
        </header>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => chooseExam(null)} className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${exam === null ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-[var(--card-border)] text-[var(--text-color)] hover:border-amber-500'}`}>{t.allExams}</button>
          {(data?.exams || []).filter(e => e.count > 0).map(e => (
            <button key={e.code} type="button" onClick={() => chooseExam(e.code)} className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${exam === e.code ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-[var(--card-border)] text-[var(--text-color)] hover:border-amber-500'}`}>
              {name(e)} <span className="opacity-70">{e.count}</span>
            </button>
          ))}
        </div>

        {overview.error && <p className={`${card} p-4 text-sm text-red-600`}>{overview.error}</p>}
        {ovLoading && !data && <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>}
        {data && data.total === 0 && <p className={`${card} p-6 text-sm text-slate-500`}>{t.empty}</p>}

        {data && data.total > 0 && (
          <section className={`${card} p-5 space-y-3 ${ovLoading ? 'opacity-60' : ''}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text-color)]">{t.trend}</h2>
              <span className="text-xs text-slate-500">{data.total} {t.questions}</span>
            </div>
            <p className="text-xs text-slate-500">{t.hint}</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-separate border-spacing-0">
                <thead>
                  <tr className="text-xs text-slate-500">
                    <th className="text-left font-bold py-2 pr-3 sticky left-0 bg-[var(--card-bg)]">{t.subject}</th>
                    {years.map(y => <th key={y} className="font-bold px-1">{y}</th>)}
                    <th className="font-bold px-1">{t.total}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.subjects.map(s => (
                    <Fragment key={s.id}>
                      <tr className="border-t border-[var(--card-border)]">
                        <td className="py-1 pr-3 sticky left-0 bg-[var(--card-bg)]">
                          <button type="button" onClick={() => setOpenSubject(o => (o === s.id ? null : s.id))} className="inline-flex items-center gap-1 font-bold text-[var(--text-color)] cursor-pointer text-left">
                            {openSubject === s.id ? <ChevronDown className="w-4 h-4 shrink-0" /> : <ChevronRight className="w-4 h-4 shrink-0" />}{name(s)}
                          </button>
                        </td>
                        {years.map(y => <Fragment key={y}>{cell(s.byYear[y] || 0, () => open(y, s))}</Fragment>)}
                        {cell(s.total, () => open(null, s))}
                      </tr>
                      {openSubject === s.id && s.topics.map(tp => (
                        <tr key={tp.id}>
                          <td className="py-1 pr-3 pl-6 text-xs text-[var(--text-color)] sticky left-0 bg-[var(--card-bg)]">{name(tp)}</td>
                          {years.map(y => <Fragment key={y}>{cell(tp.byYear[y] || 0, () => open(y, tp))}</Fragment>)}
                          {cell(tp.total, () => open(null, tp))}
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {data && data.total > 0 && (
          <section id="samagra-questions" className="space-y-4 scroll-mt-24">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text-color)] flex items-center gap-2"><BookOpen className="w-4 h-4 text-amber-500" />{t.browse}</h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500">{t.filters}:</span>
                {!filter.year && !filter.node && <span className="text-[var(--text-color)]">{t.any}</span>}
                {filter.node && <span className="px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-[var(--text-color)]">{name(filter.node)}</span>}
                {filter.year && <span className="px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-[var(--text-color)]">{filter.year}</span>}
                {(filter.year || filter.node) && <button type="button" onClick={() => open(null, null)} className="inline-flex items-center gap-1 font-bold text-amber-600 cursor-pointer"><X className="w-3 h-3" />{t.clear}</button>}
                <button type="button" onClick={() => practise(filter.node)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-500 text-slate-950 font-black cursor-pointer"><Target className="w-3.5 h-3.5" />{t.practise}</button>
              </div>
            </div>

            {!isAuthenticated ? (
              <div className={`${card} p-6 text-center space-y-3`}>
                <p className="text-sm text-slate-500">{t.login}</p>
                <button type="button" onClick={login} disabled={authLoading} className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-black cursor-pointer">{t.loginBtn}</button>
              </div>
            ) : list.error ? <p className={`${card} p-4 text-sm text-red-600`}>{list.error}</p>
              : listLoading && !page ? <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>
              : page && page.items.length === 0 ? <p className={`${card} p-6 text-sm text-slate-500`}>{t.none}</p>
              : page && (
                <div className={`space-y-4 ${listLoading ? 'opacity-60' : ''}`}>
                  <ol className="space-y-4">
                    {page.items.map((q, i) => {
                      const hi = lang === 'hi' && !!q.questionTextHi;
                      const isShown = shown.has(q.id);
                      const explanation = (hi && q.explanationHi) || q.explanation;
                      return (
                        <li key={q.id} className={`${card} p-5 space-y-3`}>
                          <div className="flex flex-wrap gap-2 text-[10px] font-black uppercase tracking-wider">
                            <span className="px-2 py-0.5 rounded-full bg-slate-500/10 text-slate-500">{q.exam} {q.year}</span>
                            {q.topic && <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400">{name(q.topic)}</span>}
                            {q.microTopic && <span className="px-2 py-0.5 rounded-full bg-slate-500/10 text-slate-500 normal-case">{name(q.microTopic)}</span>}
                          </div>
                          <p className="text-sm font-bold text-[var(--text-color)] whitespace-pre-line">{(page.page - 1) * 20 + i + 1}. {hi ? q.questionTextHi : q.questionText}</p>
                          {/* eslint-disable-next-line @next/next/no-img-element -- question images come from the admin uploads, any size */}
                          {q.questionImageUrl && <img src={q.questionImageUrl} alt="" className="max-h-64 rounded-lg border border-[var(--card-border)]" />}
                          <ul className="grid sm:grid-cols-2 gap-2">
                            {Object.keys(q.options).map(k => {
                              const right = isShown && k === q.correctAnswer;
                              return (
                                <li key={k} className={`text-sm px-3 py-2 rounded-lg border ${right ? 'border-emerald-500 bg-emerald-500/10' : 'border-[var(--card-border)]'} text-[var(--text-color)]`}>
                                  <span className="font-black mr-1.5">{k}.</span>{(hi && q.optionsHi[k]) || q.options[k]}
                                </li>
                              );
                            })}
                          </ul>
                          <button type="button" onClick={() => setShown(s => { const x = new Set(s); if (x.has(q.id)) x.delete(q.id); else x.add(q.id); return x; })}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600 cursor-pointer"><Eye className="w-4 h-4" />{isShown ? t.hide : t.show}</button>
                          {isShown && (
                            <div className="space-y-2 pt-1">
                              <p className="text-sm text-[var(--text-color)]"><span className="font-black text-emerald-600">{t.answer}: {q.correctAnswer}</span></p>
                              {explanation && <FormattedExplanation content={explanation} />}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                  {page.pages > 1 && (
                    <div className="flex items-center justify-center gap-3 text-sm">
                      <button type="button" disabled={page.page <= 1} onClick={() => setPageNo(p => p - 1)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--card-border)] text-[var(--text-color)] disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-4 h-4" />{t.prev}</button>
                      <span className="text-slate-500 tabular-nums">{t.page} {page.page} / {page.pages}</span>
                      <button type="button" disabled={page.page >= page.pages} onClick={() => setPageNo(p => p + 1)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--card-border)] text-[var(--text-color)] disabled:opacity-40 cursor-pointer">{t.next}<ChevronRight className="w-4 h-4" /></button>
                    </div>
                  )}
                </div>
              )}
          </section>
        )}
      </div>
    </div>
  );
}
