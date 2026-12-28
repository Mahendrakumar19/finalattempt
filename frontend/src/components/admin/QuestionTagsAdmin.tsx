'use client';

// Question bank tags (Practice Lab, phase 1): run the AI tagger, then check and fix its tags.
// Each question gets subject → topic → micro-topic, source (own test, PYQ, NCERT, current affairs), PYQ year,
// difficulty and skill. Tags the AI is not sure of are listed as "Needs review".
import { useEffect, useMemo, useState } from 'react';
import { CheckCheck, Loader2, Play, RefreshCw, Save, Tags } from 'lucide-react';
import { adminHeaders, warnIfRefused } from '@/utils/adminAuth';
import { notify } from '@/utils/notify';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
const API = `${BACKEND_URL}/api/question-tags`;

type Node = { id: string; level: 1 | 2 | 3; en: string; hi: string; exams: string[]; children?: Node[] };
type Tag = {
  questionId: string; exam: string | null; subjectId: string | null; topicId: string | null; microTopicId: string | null;
  sourceType: string; pyqYear: number | null; difficulty: number | null; skill: string | null; qtype?: string | null; aiAnswer?: boolean;
  confidence: number | null; status: string; taggedBy: string | null; note: string | null;
};
type Item = { id: string; quizId: string; quizTitle: string; questionText: string; questionTextHi: string | null; options: string[]; correctAnswer: string | null; tag: Tag | null };
type Job = { running: boolean; total: number; done: number; auto: number; needsReview: number; failed: number; error: string | null; finishedAt: string | null };
type Stats = { total: number; byStatus: Record<string, number>; bySubject: Record<string, number>; quizzes: { quizId: string; title: string; total: number; tagged: number }[]; job: Job };

const STATUS_LABEL: Record<string, string> = {
  UNTAGGED: 'Not tagged', AUTO: 'Tagged by AI', NEEDS_REVIEW: 'Needs review', REVIEWED: 'Checked', FAILED: 'AI could not tag',
};
const STATUS_STYLE: Record<string, string> = {
  UNTAGGED: 'bg-slate-100 text-slate-600', AUTO: 'bg-blue-50 text-blue-700', NEEDS_REVIEW: 'bg-amber-50 text-amber-700',
  REVIEWED: 'bg-emerald-50 text-emerald-700', FAILED: 'bg-red-50 text-red-700',
};
const SOURCE_LABEL: Record<string, string> = { FA_TEST: 'Final Attempt test', PYQ: 'Previous year paper', NCERT: 'NCERT', CA: 'Current affairs', DAILY_QUIZ: 'Daily quiz' };
const SKILL_LABEL: Record<string, string> = { FACT: 'Fact recall', CONCEPT: 'Concept', APPLICATION: 'Application' };
// How the question is asked: PYQ Samagra tells students which kind they slip on most.
const QTYPE_LABEL: Record<string, string> = {
  DIRECT: 'Direct question', STATEMENT: 'Statement based', ASSERTION_REASON: 'Assertion and reason', MATCH: 'Match the lists',
  CHRONOLOGY: 'Chronology', NUMERICAL: 'Numerical / reasoning', MAP: 'Map based',
};
const DIFF_LABEL: Record<number, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };

const INPUT = 'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-white';
const CARD = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5';
const BTN = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50';

async function call(path: string, init?: RequestInit) {
  const res = await fetch(`${API}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...adminHeaders(), ...(init?.headers || {}) } });
  warnIfRefused(res.status);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.success) throw new Error(body.error || `Request failed (${res.status}).`);
  return body.data;
}

function flatten(nodes: Node[], out = new Map<string, Node>()) {
  for (const n of nodes) { out.set(n.id, n); if (n.children) flatten(n.children, out); }
  return out;
}

export default function QuestionTagsAdmin() {
  const [tree, setTree] = useState<Node[]>([]);
  const [exams, setExams] = useState<string[]>(['UPSC', 'BPSC']);
  const [stats, setStats] = useState<Stats | null>(null);
  const [list, setList] = useState<{ key: string; items: Item[]; total: number }>({ key: '', items: [], total: 0 });
  const [error, setError] = useState('');
  const [filter, setFilter] = useState({ status: 'NEEDS_REVIEW', subjectId: '', quizId: '', search: '', page: 1 });
  const [reload, setReload] = useState(0); // bump to fetch counters and the list again
  const [runLimit, setRunLimit] = useState(100);
  const [runQuiz, setRunQuiz] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const byId = useMemo(() => flatten(tree), [tree]);
  const pageSize = 20;
  const refresh = () => setReload(n => n + 1);

  const listKey = `${JSON.stringify(filter)}#${reload}`;
  const loading = list.key !== listKey;
  const items = list.items;
  const total = list.total;

  useEffect(() => {
    fetch(`${API}/taxonomy`).then(r => r.json()).then(b => { if (b.success) setTree(b.data); }).catch(() => {});
    fetch(`${API}/exams`).then(r => r.json()).then(b => { if (b.success) setExams(b.data.map((e: { code: string }) => e.code)); }).catch(() => {});
  }, []);

  useEffect(() => {
    let off = false;
    call('/admin/stats')
      .then(d => { if (!off) { setStats(d); setError(''); } })
      .catch((e: Error) => { if (!off) setError(e.message); });
    return () => { off = true; };
  }, [reload]);

  useEffect(() => {
    let off = false;
    const q = new URLSearchParams({ page: String(filter.page), pageSize: String(pageSize) });
    if (filter.status) q.set('status', filter.status);
    if (filter.subjectId) q.set('subjectId', filter.subjectId);
    if (filter.quizId) q.set('quizId', filter.quizId);
    if (filter.search.trim()) q.set('search', filter.search.trim());
    call(`/admin/questions?${q}`)
      .then(d => { if (!off) { setList({ key: listKey, items: d.items, total: d.total }); setSelected(new Set()); } })
      .catch((e: Error) => { if (!off) { setError(e.message); setList({ key: listKey, items: [], total: 0 }); } });
    return () => { off = true; };
  }, [filter, listKey]);

  // While a run is going, refresh the counters every few seconds.
  const running = !!stats?.job?.running;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(async () => {
      const job: Job | null = await call('/admin/run').catch(() => null);
      if (!job) return;
      setStats(s => (s ? { ...s, job } : s));
      if (!job.running) {
        setReload(n => n + 1);
        notify(`Tagging completed: ${job.auto} tagged, ${job.needsReview} need review, ${job.failed} failed.`);
      }
    }, 4000);
    return () => clearInterval(t);
  }, [running]);

  const startRun = async (retag = false) => {
    try {
      const job = await call('/admin/run', { method: 'POST', body: JSON.stringify({ limit: runLimit, quizId: runQuiz || undefined, retag }) });
      setStats(s => (s ? { ...s, job } : s));
      if (job.total === 0) notify('Nothing to tag: every question in this selection already has a tag.');
    } catch (e) { notify((e as Error).message); }
  };

  const acceptSelected = async () => {
    const ids = [...selected];
    if (ids.length === 0) return;
    try {
      const { accepted } = await call('/admin/accept', { method: 'POST', body: JSON.stringify({ ids }) });
      notify(`${accepted} tags approved.`);
      refresh();
    } catch (e) { notify((e as Error).message); }
  };

  const subjects = tree;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const job = stats?.job;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Tags className="w-5 h-5 text-blue-700" />
        <h2 className="text-lg font-black text-slate-900 dark:text-white">Question Tags</h2>
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-300 -mt-3">
        Tags every question with its subject, topic and micro-topic, source, year, difficulty and skill, so students can later build their own practice tests and PYQ Samagra can sort past papers by topic.
      </p>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm p-3">{error}</div>}

      {/* Counters */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <div className={CARD}><div className="text-xs text-slate-500">Questions</div><div className="text-2xl font-black">{stats.total}</div></div>
          {['UNTAGGED', 'AUTO', 'NEEDS_REVIEW', 'REVIEWED', 'FAILED'].map(s => (
            <button key={s} onClick={() => setFilter(f => ({ ...f, status: s, page: 1 }))}
              className={`${CARD} text-left hover:border-blue-400 ${filter.status === s ? 'ring-2 ring-blue-500' : ''}`}>
              <div className="text-xs text-slate-500">{STATUS_LABEL[s]}</div>
              <div className="text-2xl font-black">{stats.byStatus[s] || 0}</div>
            </button>
          ))}
        </div>
      )}

      {/* AI run */}
      <div className={`${CARD} space-y-3`}>
        <div className="font-bold text-slate-900 dark:text-white">Tag with AI</div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-bold text-slate-600">How many questions
            <input type="number" min={1} max={2000} value={runLimit} onChange={e => setRunLimit(Math.max(1, Math.min(2000, Number(e.target.value) || 1)))} className={`${INPUT} w-28 mt-1`} />
          </label>
          <label className="text-xs font-bold text-slate-600 min-w-[260px]">Test (optional)
            <select value={runQuiz} onChange={e => setRunQuiz(e.target.value)} className={`${INPUT} mt-1`}>
              <option value="">All tests</option>
              {stats?.quizzes.map(z => <option key={z.quizId} value={z.quizId}>{z.title || z.quizId} ({z.tagged}/{z.total} tagged)</option>)}
            </select>
          </label>
          <button disabled={!!job?.running} onClick={() => startRun(false)} className={`${BTN} bg-blue-700 text-white`}>
            {job?.running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />} Tag untagged questions
          </button>
          <button disabled={!!job?.running} onClick={() => startRun(true)} className={`${BTN} border border-slate-300 text-slate-700`}
            title="Sends AI-tagged questions again too. Checked tags are never changed.">
            <RefreshCw className="w-4 h-4" /> Tag again (not checked ones)
          </button>
        </div>
        {job && (job.running || job.finishedAt) && (
          <div className="text-sm text-slate-700 dark:text-slate-300">
            {job.running ? 'Running' : 'Last run'}: {job.done} of {job.total} done · {job.auto} tagged · {job.needsReview} need review · {job.failed} failed
            {job.error && <span className="text-red-600"> · Stopped: {job.error}</span>}
            {job.running && <div className="h-2 bg-slate-100 rounded-full mt-2 overflow-hidden"><div className="h-full bg-blue-600" style={{ width: `${job.total ? (job.done / job.total) * 100 : 0}%` }} /></div>}
          </div>
        )}
        <p className="text-[11px] text-slate-500">The AI sends 10 questions at a time. A tag below 75% confidence, or with only a topic and no micro-topic, goes to “Needs review”.</p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-end">
        <label className="text-xs font-bold text-slate-600">Status
          <select value={filter.status} onChange={e => setFilter(f => ({ ...f, status: e.target.value, page: 1 }))} className={`${INPUT} mt-1`}>
            <option value="">All</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600">Subject
          <select value={filter.subjectId} onChange={e => setFilter(f => ({ ...f, subjectId: e.target.value, page: 1 }))} className={`${INPUT} mt-1`}>
            <option value="">All subjects</option>
            {subjects.map(s => <option key={s.id} value={s.id}>{s.en}{stats?.bySubject[s.id] ? ` (${stats.bySubject[s.id]})` : ''}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600 min-w-[220px]">Test
          <select value={filter.quizId} onChange={e => setFilter(f => ({ ...f, quizId: e.target.value, page: 1 }))} className={`${INPUT} mt-1`}>
            <option value="">All tests</option>
            {stats?.quizzes.map(z => <option key={z.quizId} value={z.quizId}>{z.title || z.quizId}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600 flex-1 min-w-[200px]">Search question text
          <input value={filter.search} onChange={e => setFilter(f => ({ ...f, search: e.target.value, page: 1 }))} className={`${INPUT} mt-1`} placeholder="Type a word from the question" />
        </label>
        <button disabled={selected.size === 0} onClick={acceptSelected} className={`${BTN} bg-emerald-600 text-white`}>
          <CheckCheck className="w-4 h-4" /> Approve selected ({selected.size})
        </button>
      </div>

      {/* List */}
      <div className="space-y-3">
        {loading && <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Loading questions…</div>}
        {!loading && items.length === 0 && <div className={`${CARD} text-sm text-slate-500`}>No questions match these filters.</div>}
        {items.map(item => (
          <QuestionCard key={item.id} item={item} tree={tree} byId={byId} exams={exams}
            checked={selected.has(item.id)}
            onCheck={on => setSelected(s => { const n = new Set(s); if (on) n.add(item.id); else n.delete(item.id); return n; })}
            onSaved={tag => setList(l => ({ ...l, items: l.items.map(i => (i.id === item.id ? { ...i, tag } : i)) }))} />
        ))}
      </div>

      {total > pageSize && (
        <div className="flex items-center gap-3 text-sm">
          <button disabled={filter.page <= 1} onClick={() => setFilter(f => ({ ...f, page: f.page - 1 }))} className={`${BTN} border border-slate-300`}>Previous</button>
          <span>Page {filter.page} of {pages} · {total} questions</span>
          <button disabled={filter.page >= pages} onClick={() => setFilter(f => ({ ...f, page: f.page + 1 }))} className={`${BTN} border border-slate-300`}>Next</button>
        </div>
      )}
    </div>
  );
}

function QuestionCard({ item, tree, byId, exams, checked, onCheck, onSaved }: {
  exams: string[];
  item: Item; tree: Node[]; byId: Map<string, Node>; checked: boolean; onCheck: (on: boolean) => void; onSaved: (t: Tag) => void;
}) {
  const t = item.tag;
  const [subjectId, setSubjectId] = useState(t?.subjectId || '');
  const [topicId, setTopicId] = useState(t?.topicId || '');
  const [microId, setMicroId] = useState(t?.microTopicId || '');
  const [sourceType, setSourceType] = useState(t?.sourceType || 'FA_TEST');
  const [pyqYear, setPyqYear] = useState<string>(t?.pyqYear ? String(t.pyqYear) : '');
  const [exam, setExam] = useState(t?.exam || '');
  const [difficulty, setDifficulty] = useState<string>(t?.difficulty ? String(t.difficulty) : '');
  const [skill, setSkill] = useState(t?.skill || '');
  const [qtype, setQtype] = useState(t?.qtype || '');
  const [aiAnswer, setAiAnswer] = useState(!!t?.aiAnswer);
  const [saving, setSaving] = useState(false);

  const subject = byId.get(subjectId);
  const topic = byId.get(topicId);
  const status = t?.status || 'UNTAGGED';
  const path = [t?.subjectId, t?.topicId, t?.microTopicId].filter(Boolean).map(id => byId.get(id as string)?.en || id).join(' › ');

  const save = async () => {
    const nodeId = microId || topicId || subjectId || null;
    if (!nodeId) { notify('Choose at least a subject.'); return; }
    setSaving(true);
    try {
      const tag = await call(`/admin/questions/${encodeURIComponent(item.id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          nodeId, sourceType, exam: exam || null,
          pyqYear: sourceType === 'PYQ' && pyqYear ? Number(pyqYear) : null,
          difficulty: difficulty ? Number(difficulty) : null, skill: skill || null,
          qtype: qtype || null, aiAnswer,
        }),
      });
      onSaved(tag);
      notify('Tag saved.');
    } catch (e) { notify((e as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <div className={`${CARD} space-y-3`}>
      <div className="flex items-start gap-3">
        <input type="checkbox" className="mt-1" checked={checked} disabled={!t?.subjectId} onChange={e => onCheck(e.target.checked)} aria-label="Select for approval" />
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] mb-1">
            <span className={`px-2 py-0.5 rounded-full font-bold ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>
            {t?.confidence != null && status !== 'REVIEWED' && <span className="text-slate-500">AI confidence {Math.round(t.confidence * 100)}%</span>}
            <span className="text-slate-500 truncate">{item.quizTitle}</span>
          </div>
          <p className="text-sm text-slate-900 dark:text-white whitespace-pre-line">{item.questionText || item.questionTextHi}</p>
          {item.options.length > 0 && (
            <ol className="mt-1 text-xs text-slate-600 dark:text-slate-400 grid md:grid-cols-2 gap-x-4">
              {item.options.map((o, i) => (
                <li key={i} className={item.correctAnswer === String.fromCharCode(65 + i) ? 'font-bold text-emerald-700' : ''}>({String.fromCharCode(97 + i)}) {o}</li>
              ))}
            </ol>
          )}
          {path && <div className="text-xs text-blue-700 mt-2">Current tag: {path}{t?.sourceType ? ` · ${SOURCE_LABEL[t.sourceType] || t.sourceType}` : ''}{t?.pyqYear ? ` ${t.pyqYear}` : ''}{t?.difficulty ? ` · ${DIFF_LABEL[t.difficulty]}` : ''}{t?.qtype ? ` · ${QTYPE_LABEL[t.qtype] || t.qtype}` : ''}{t?.aiAnswer ? ' · Answer by AI' : ''}</div>}
          {t?.note && <div className="text-xs text-red-600 mt-1">{t.note}</div>}
        </div>
      </div>

      <div className="grid md:grid-cols-4 gap-2">
        <select value={subjectId} onChange={e => { setSubjectId(e.target.value); setTopicId(''); setMicroId(''); }} className={INPUT} aria-label="Subject">
          <option value="">Subject</option>
          {tree.map(s => <option key={s.id} value={s.id}>{s.en}</option>)}
        </select>
        <select value={topicId} onChange={e => { setTopicId(e.target.value); setMicroId(''); }} className={INPUT} disabled={!subject} aria-label="Topic">
          <option value="">Topic</option>
          {subject?.children?.map(n => <option key={n.id} value={n.id}>{n.en}</option>)}
        </select>
        <select value={microId} onChange={e => setMicroId(e.target.value)} className={`${INPUT} md:col-span-2`} disabled={!topic} aria-label="Micro-topic">
          <option value="">Micro-topic</option>
          {topic?.children?.map(n => <option key={n.id} value={n.id}>{n.en}</option>)}
        </select>
        <select value={sourceType} onChange={e => setSourceType(e.target.value)} className={INPUT} aria-label="Source">
          {Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {sourceType === 'PYQ'
          ? <input value={pyqYear} onChange={e => setPyqYear(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="Paper year, if known" className={INPUT} aria-label="Paper year" />
          : <select value={exam} onChange={e => setExam(e.target.value)} className={INPUT} aria-label="Exam">
              <option value="">Any exam</option>{exams.map(x => <option key={x} value={x}>{x}</option>)}
            </select>}
        <select value={difficulty} onChange={e => setDifficulty(e.target.value)} className={INPUT} aria-label="Difficulty">
          <option value="">Difficulty</option>
          {[1, 2, 3].map(d => <option key={d} value={d}>{DIFF_LABEL[d]}</option>)}
        </select>
        <div className="flex gap-2">
          <select value={skill} onChange={e => setSkill(e.target.value)} className={INPUT} aria-label="Skill">
            <option value="">Skill</option>
            {Object.entries(SKILL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button onClick={save} disabled={saving} className={`${BTN} bg-blue-700 text-white shrink-0`}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {sourceType === 'PYQ' && (
          <select value={exam} onChange={e => setExam(e.target.value)} className={`${INPUT} md:w-48`} aria-label="Exam of the paper">
            <option value="">Exam of the paper</option>{exams.map(x => <option key={x} value={x}>{x}</option>)}
          </select>
        )}
        <select value={qtype} onChange={e => setQtype(e.target.value)} className={`${INPUT} md:w-56`} aria-label="Question type">
          <option value="">Question type</option>
          {Object.entries(QTYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300" title="Tick when there is no official answer key for this question and the answer was worked out by AI. Students see a note under the answer.">
          <input type="checkbox" checked={aiAnswer} onChange={e => setAiAnswer(e.target.checked)} />
          Answer worked out by AI (no official key)
        </label>
      </div>
    </div>
  );
}
