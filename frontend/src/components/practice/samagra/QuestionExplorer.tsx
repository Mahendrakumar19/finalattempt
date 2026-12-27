'use client';

// PYQ Samagra: the question explorer. Search and filters on the left; questions on the right, either to answer one
// by one (the answer counts in the student's record and review queue) or to read with answers shown.
import { useEffect, useMemo, useState } from 'react';
import { BookmarkCheck, Bookmark, CheckCircle2, ChevronLeft, ChevronRight, Eye, EyeOff, Filter, Loader2, Lock, Search, Target, X, XCircle } from 'lucide-react';
import FormattedExplanation from '@/components/FormattedExplanation';
import { answerSamagraQuestion, getPracticeOptions, getSamagraQuestions, saveSamagraQuestion } from '@/services/auth';
import { notify } from '@/utils/notify';
import { Filters, Item, Lang, Named, Page, Status, Text, TreeNode, nameOf } from './shared';

const MODE_KEY = 'samagra_mode';
const STATUSES: Status[] = ['all', 'new', 'wrong', 'right', 'saved'];

interface Props {
  exam: string | null; years: number[]; lang: Lang; t: Text;
  filters: Filters; setFilters: (f: Filters) => void;
  isAuthenticated: boolean; authLoading: boolean; accessToken: string | null;
  onLogin: () => void; onPractise: (node: Named | null, year: number | null) => void;
}

export default function QuestionExplorer(p: Props) {
  const { exam, lang, t, filters, setFilters } = p;
  const name = nameOf(lang);
  const [pageNo, setPageNo] = useState(1);
  const [list, setList] = useState<{ key: string; data: Page | null; error: string }>({ key: '', data: null, error: '' });
  const [qLang, setQLang] = useState<Lang>(lang);
  const [mode, setModeState] = useState<'practice' | 'read'>(() => {
    if (typeof window === 'undefined') return 'practice';
    return localStorage.getItem(MODE_KEY) === 'read' ? 'read' : 'practice';
  });
  const setMode = (m: 'practice' | 'read') => { setModeState(m); try { localStorage.setItem(MODE_KEY, m); } catch { /* private mode */ } };
  const [picked, setPicked] = useState<Record<string, { answer: string; isCorrect: boolean }>>({});
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState(filters.q);
  const [tree, setTree] = useState<{ key: string; nodes: TreeNode[] }>({ key: '', nodes: [] });
  const [showFilters, setShowFilters] = useState(false);

  // Typing waits a moment before searching.
  useEffect(() => {
    if (search === filters.q) return;
    const id = setTimeout(() => { setFilters({ ...filters, q: search }); setPageNo(1); }, 450);
    return () => clearTimeout(id);
  }, [search, filters, setFilters]);

  const treeKey = exam || '';
  useEffect(() => {
    let off = false;
    getPracticeOptions({ exam }).then(r => { if (!off && r.success) setTree({ key: treeKey, nodes: r.data.tree || [] }); }).catch(() => {});
    return () => { off = true; };
    // treeKey holds every value the request uses
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [treeKey]);

  const listKey = JSON.stringify([exam, filters.year, filters.node?.id, filters.q, filters.status, filters.sort, pageNo, p.accessToken]);
  useEffect(() => {
    if (!p.isAuthenticated) return;
    let off = false;
    getSamagraQuestions({ exam, year: filters.year, nodeId: filters.node?.id, q: filters.q, status: filters.status, sort: filters.sort, page: pageNo }, p.accessToken || undefined)
      .then(r => { if (!off) setList({ key: listKey, data: r.success ? r.data : null, error: r.success ? '' : (r.error || t.error) }); })
      .catch(() => { if (!off) setList({ key: listKey, data: null, error: t.error }); });
    return () => { off = true; };
    // listKey holds every value the request uses
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listKey, p.isAuthenticated]);

  const page = list.data;
  const loading = list.key !== listKey;
  const session = useMemo(() => {
    const v = Object.values(picked);
    return { answered: v.length, right: v.filter(x => x.isCorrect).length };
  }, [picked]);

  const update = (f: Partial<Filters>) => { setFilters({ ...filters, ...f }); setPageNo(1); };
  const goPage = (n: number) => { setPageNo(n); document.getElementById('samagra-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  const choose = async (q: Item, answer: string) => {
    if (picked[q.id]) return;
    const isCorrect = answer === q.correctAnswer;
    setPicked(x => ({ ...x, [q.id]: { answer, isCorrect } }));
    const r = await answerSamagraQuestion(q.id, answer, p.accessToken || undefined).catch(() => null);
    if (r && !r.success) notify.error(r.error || t.error);
  };

  const toggleSave = async (q: Item) => {
    const on = !(saved[q.id] ?? q.saved);
    setSaved(x => ({ ...x, [q.id]: on }));
    const r = await saveSamagraQuestion(q.id, on, p.accessToken || undefined).catch(() => null);
    if (!r?.success) { setSaved(x => ({ ...x, [q.id]: !on })); notify.error(r?.error || t.error); }
  };

  const card = 'bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl';
  const chip = (active: boolean) => `px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition-colors ${active ? 'bg-amber-500 text-slate-950 border-amber-500' : 'border-[var(--card-border)] text-[var(--text-color)] hover:border-amber-500'}`;
  const anyFilter = !!(filters.year || filters.node || filters.q || filters.status !== 'all');

  const filterPanel = (
    <div className="space-y-5">
      <label className="block space-y-1.5">
        <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">{t.year}</span>
        <select value={filters.year ?? ''} onChange={e => update({ year: e.target.value ? Number(e.target.value) : null })}
          className="w-full rounded-xl border border-[var(--card-border)] bg-[var(--bg-color)] px-3 py-2 text-sm text-[var(--text-color)]">
          <option value="">{t.allYears}</option>
          {p.years.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      </label>
      <div className="space-y-1.5">
        <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">{t.topic}</span>
        <TopicPicker nodes={tree.nodes} value={filters.node} onChange={node => update({ node })} lang={lang} allLabel={t.allTopics} />
      </div>
      <div className="space-y-1.5">
        <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">{t.langLabel}</span>
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--bg-color)] border border-[var(--card-border)]">
          {(['en', 'hi'] as const).map(l => (
            <button key={l} type="button" onClick={() => setQLang(l)} className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${qLang === l ? 'bg-amber-500 text-slate-950' : 'text-[var(--text-color)]'}`}>{l === 'en' ? 'English' : 'हिंदी'}</button>
          ))}
        </div>
      </div>
      {anyFilter && <button type="button" onClick={() => { setSearch(''); update({ year: null, node: null, q: '', status: 'all' }); }} className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 cursor-pointer"><X className="w-3.5 h-3.5" />{t.clear}</button>}
    </div>
  );

  if (!p.isAuthenticated) {
    return (
      <div className={`${card} p-8 sm:p-10 grid md:grid-cols-[1fr_auto] gap-6 items-center`}>
        <div className="space-y-3">
          <h3 className="text-xl font-heading font-black text-[var(--text-color)] flex items-center gap-2"><Lock className="w-5 h-5 text-amber-500" />{t.loginTitle}</h3>
          <ul className="grid sm:grid-cols-2 gap-2">
            {t.loginPoints.map(x => <li key={x} className="text-sm text-slate-500 flex gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />{x}</li>)}
          </ul>
        </div>
        <button type="button" onClick={p.onLogin} disabled={p.authLoading} className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-sm font-black cursor-pointer">{t.loginBtn}</button>
      </div>
    );
  }

  return (
    <div className="grid lg:grid-cols-[260px_1fr] gap-6 items-start">
      <aside className={`${card} p-5 lg:sticky lg:top-36 hidden lg:block`}>{filterPanel}</aside>

      <div className="space-y-4 min-w-0">
        {/* Search, status and mode */}
        <div className={`${card} p-4 space-y-3`}>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder={t.search}
                className="w-full rounded-xl border border-[var(--card-border)] bg-[var(--bg-color)] pl-9 pr-3 py-2.5 text-sm text-[var(--text-color)] placeholder:text-slate-400" />
            </div>
            <button type="button" onClick={() => setShowFilters(s => !s)} className="lg:hidden inline-flex items-center gap-1.5 px-3 rounded-xl border border-[var(--card-border)] text-xs font-bold text-[var(--text-color)] cursor-pointer"><Filter className="w-4 h-4" />{t.filters}</button>
          </div>
          {showFilters && <div className="lg:hidden pt-1">{filterPanel}</div>}
          <div className="flex flex-wrap items-center gap-2">
            {STATUSES.map(s => (
              <button key={s} type="button" onClick={() => update({ status: s })} className={chip(filters.status === s)}>
                {t.status[s]}{page?.counts && <span className="ml-1 opacity-60 tabular-nums">{page.counts[s]}</span>}
              </button>
            ))}
            <div className="flex-1" />
            <select value={filters.sort} onChange={e => update({ sort: e.target.value === 'old' ? 'old' : 'new' })} className="rounded-lg border border-[var(--card-border)] bg-[var(--bg-color)] px-2 py-1.5 text-xs font-bold text-[var(--text-color)]">
              <option value="new">{t.sortNew}</option><option value="old">{t.sortOld}</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[var(--card-border)]">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-color)] border border-[var(--card-border)] mt-3">
              {(['practice', 'read'] as const).map(m => (
                <button key={m} type="button" onClick={() => setMode(m)} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${mode === m ? 'bg-amber-500 text-slate-950' : 'text-[var(--text-color)]'}`}>{m === 'practice' ? t.modePractice : t.modeRead}</button>
              ))}
            </div>
            <p className="text-xs text-slate-500 mt-3">{t.modeHint[mode]}</p>
            {session.answered > 0 && (
              <span className="mt-3 text-xs font-bold px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 tabular-nums">
                {t.session}: {session.answered} {t.answered} · {session.right} {t.right}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate-500">
            {page ? <><b className="text-[var(--text-color)] tabular-nums">{page.total}</b> {t.shown}</> : ' '}
            {filters.node && <span className="ml-2 px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-bold">{name(filters.node)}</span>}
            {filters.year && <span className="ml-2 px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-bold">{filters.year}</span>}
          </p>
          <button type="button" onClick={() => p.onPractise(filters.node, filters.year)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black cursor-pointer"><Target className="w-4 h-4" />{t.practiseThese}</button>
        </div>

        {list.error ? <p className={`${card} p-4 text-sm text-red-600`}>{list.error}</p>
          : loading && !page ? <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>
          : page && page.items.length === 0 ? <p className={`${card} p-8 text-center text-sm text-slate-500`}>{t.none}</p>
          : page && (
            <div className={`space-y-4 ${loading ? 'opacity-60' : ''}`}>
              <ol className="space-y-4">
                {page.items.map((q, i) => (
                  <QuestionCard key={q.id} q={q} no={(page.page - 1) * page.pageSize + i + 1} lang={lang} qLang={qLang} t={t} mode={mode}
                    picked={picked[q.id]} revealed={revealed.has(q.id)} saved={saved[q.id] ?? q.saved}
                    onChoose={a => choose(q, a)} onSave={() => toggleSave(q)}
                    onReveal={() => setRevealed(s => { const x = new Set(s); if (x.has(q.id)) x.delete(q.id); else x.add(q.id); return x; })}
                    onTopic={node => update({ node })} />
                ))}
              </ol>
              {page.pages > 1 && (
                <div className="flex items-center justify-center gap-3 text-sm">
                  <button type="button" disabled={page.page <= 1} onClick={() => goPage(page.page - 1)} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[var(--card-border)] text-[var(--text-color)] disabled:opacity-40 cursor-pointer"><ChevronLeft className="w-4 h-4" />{t.prev}</button>
                  <span className="text-slate-500 tabular-nums">{t.page} {page.page} / {page.pages}</span>
                  <button type="button" disabled={page.page >= page.pages} onClick={() => goPage(page.page + 1)} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[var(--card-border)] text-[var(--text-color)] disabled:opacity-40 cursor-pointer">{t.next}<ChevronRight className="w-4 h-4" /></button>
                </div>
              )}
            </div>
          )}
      </div>
    </div>
  );
}

function TopicPicker({ nodes, value, onChange, lang, allLabel }: { nodes: TreeNode[]; value: Named | null; onChange: (n: Named | null) => void; lang: Lang; allLabel: string }) {
  const name = nameOf(lang);
  const subject = value ? nodes.find(s => value.id === s.id || value.id.startsWith(`${s.id}.`)) : null;
  const topic = value && subject ? subject.children?.find(t => value.id === t.id || value.id.startsWith(`${t.id}.`)) : null;
  const sel = 'w-full rounded-xl border border-[var(--card-border)] bg-[var(--bg-color)] px-3 py-2 text-sm text-[var(--text-color)]';
  const pick = (list: TreeNode[] | undefined, id: string, parent: TreeNode | null | undefined) => {
    const n = list?.find(x => x.id === id);
    onChange(n ? { id: n.id, en: n.en, hi: n.hi } : parent ? { id: parent.id, en: parent.en, hi: parent.hi } : null);
  };
  return (
    <div className="space-y-2">
      <select className={sel} value={subject?.id || ''} onChange={e => pick(nodes, e.target.value, null)}>
        <option value="">{allLabel}</option>
        {nodes.map(s => <option key={s.id} value={s.id}>{name(s)} ({s.count})</option>)}
      </select>
      {subject?.children?.length ? (
        <select className={sel} value={topic?.id || ''} onChange={e => pick(subject.children, e.target.value, subject)}>
          <option value="">—</option>
          {subject.children.map(x => <option key={x.id} value={x.id}>{name(x)} ({x.count})</option>)}
        </select>
      ) : null}
      {topic?.children?.length ? (
        <select className={sel} value={value && value.id !== topic.id ? value.id : ''} onChange={e => pick(topic.children, e.target.value, topic)}>
          <option value="">—</option>
          {topic.children.map(x => <option key={x.id} value={x.id}>{name(x)} ({x.count})</option>)}
        </select>
      ) : null}
    </div>
  );
}

interface CardProps {
  q: Item; no: number; lang: Lang; qLang: Lang; t: Text; mode: 'practice' | 'read';
  picked?: { answer: string; isCorrect: boolean }; revealed: boolean; saved: boolean;
  onChoose: (a: string) => void; onSave: () => void; onReveal: () => void; onTopic: (n: Named) => void;
}

function QuestionCard({ q, no, lang, qLang, t, mode, picked, revealed, saved, onChoose, onSave, onReveal, onTopic }: CardProps) {
  const name = nameOf(lang);
  const hi = qLang === 'hi' && !!q.questionTextHi;
  const open = mode === 'read' ? !revealed : !!picked || revealed; // in read mode the toggle hides the answer
  const explanation = (hi && q.explanationHi) || q.explanation;
  const diff = q.difficulty ? ['', 'Easy', 'Medium', 'Hard'][q.difficulty] : null;
  const diffHi = q.difficulty ? ['', 'सरल', 'मध्यम', 'कठिन'][q.difficulty] : null;
  return (
    <li className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 px-5 pt-4 text-[11px] font-bold">
        <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white dark:bg-white dark:text-slate-900 tabular-nums">{q.exam} {q.year}</span>
        {q.subject && <span className="text-slate-500">{name(q.subject)}</span>}
        {q.topic && <><span className="text-slate-300">›</span><button type="button" onClick={() => onTopic(q.topic!)} className="text-amber-700 dark:text-amber-400 hover:underline cursor-pointer">{name(q.topic)}</button></>}
        {q.microTopic && <><span className="text-slate-300">›</span><button type="button" onClick={() => onTopic(q.microTopic!)} className="text-slate-500 hover:underline cursor-pointer">{name(q.microTopic)}</button></>}
        {diff && <span className="px-2 py-0.5 rounded-md bg-slate-500/10 text-slate-500">{lang === 'hi' ? diffHi : diff}</span>}
        <div className="flex-1" />
        {q.mine && !picked && (
          <span className={`px-2 py-0.5 rounded-md ${q.mine.lastCorrect ? 'bg-emerald-500/10 text-emerald-600' : 'bg-red-500/10 text-red-600'}`}>
            {q.mine.lastCorrect ? t.lastRight : t.lastWrong} · {t.tries(q.mine.attempts)}
          </span>
        )}
        <button type="button" onClick={onSave} aria-pressed={saved} title={saved ? t.saved : t.save}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer ${saved ? 'text-amber-600' : 'text-slate-400 hover:text-amber-600'}`}>
          {saved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}<span className="hidden sm:inline">{saved ? t.saved : t.save}</span>
        </button>
      </div>

      <div className="px-5 py-4 space-y-4">
        <p className="text-[15px] leading-relaxed font-semibold text-[var(--text-color)] whitespace-pre-line"><span className="text-slate-400 mr-1.5 tabular-nums">{no}.</span>{hi ? q.questionTextHi : q.questionText}</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- question images come from the admin uploads, any size */}
        {q.questionImageUrl && <img src={q.questionImageUrl} alt="" className="max-h-72 rounded-lg border border-[var(--card-border)]" />}
        <ul className="grid sm:grid-cols-2 gap-2">
          {Object.keys(q.options).map(k => {
            const isRight = open && k === q.correctAnswer;
            const isWrongPick = !!picked && picked.answer === k && !picked.isCorrect;
            const clickable = mode === 'practice' && !picked;
            const text = (hi && q.optionsHi[k]) || q.options[k];
            return (
              <li key={k}>
                <button type="button" disabled={!clickable} onClick={() => onChoose(k)}
                  className={`w-full text-left text-sm px-3.5 py-2.5 rounded-xl border flex gap-2.5 items-start transition-colors ${isRight ? 'border-emerald-500 bg-emerald-500/10' : isWrongPick ? 'border-red-500 bg-red-500/10' : 'border-[var(--card-border)]'} ${clickable ? 'hover:border-amber-500 hover:bg-amber-500/5 cursor-pointer' : 'cursor-default'} text-[var(--text-color)]`}>
                  <span className={`shrink-0 w-6 h-6 rounded-full grid place-items-center text-xs font-black ${isRight ? 'bg-emerald-500 text-white' : isWrongPick ? 'bg-red-500 text-white' : 'bg-slate-500/10 text-slate-500'}`}>{k}</span>
                  <span className="pt-0.5">{text}</span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap items-center gap-3">
          {picked && (
            <span className={`inline-flex items-center gap-1.5 text-sm font-black ${picked.isCorrect ? 'text-emerald-600' : 'text-red-600'}`}>
              {picked.isCorrect ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}{picked.isCorrect ? t.correct : t.wrong}
            </span>
          )}
          {!picked && (
            <button type="button" onClick={onReveal} className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-600 cursor-pointer">
              {open ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}{open ? t.hide : t.show}
            </button>
          )}
        </div>

        {open && (
          <div className="rounded-xl bg-[var(--bg-color)] border border-[var(--card-border)] p-4 space-y-2">
            <p className="text-sm font-black text-emerald-600">{t.answer}: {q.correctAnswer}</p>
            {explanation ? <FormattedExplanation content={explanation} /> : <p className="text-xs text-slate-500">{t.noExplanation}</p>}
          </div>
        )}
      </div>
    </li>
  );
}
