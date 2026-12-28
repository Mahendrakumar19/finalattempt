'use client';

// PYQ Importer: turns the site's own Prelims PYQ papers (the PDFs under Downloads → PYQ, or a PDF uploaded here
// directly, with their official answer keys) into questions for PYQ Samagra. The scanned pages are read by AI in the background; an admin then
// checks each question, fixes what is wrong, and saves the paper to the question bank, where topic tagging starts.
import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileText, Loader2, Play, RefreshCw, Save, Trash2, UploadCloud } from 'lucide-react';
import { adminHeaders, warnIfRefused } from '@/utils/adminAuth';
import { notify } from '@/utils/notify';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
const API = `${BACKEND_URL}/api/admin/pyq-imports`;
const L = ['A', 'B', 'C', 'D'] as const;
type Letter = typeof L[number];

type Paper = {
  id: string; paperName: string; year: number; examCode: string | null; examName: string;
  questionPaper: { name: string; size: number } | null; answerKey: { name: string; size: number } | null;
  uploaded?: boolean;
  /** Place in the reading queue (1 = next), or null. */
  queued?: number | null;
  /** Why the paper could not start when its turn in the queue came. */
  queueError?: string | null;
  draft: { status: string; questions: number; included: number; savedQuizId: string | null } | null;
};
type Q = {
  number: number; questionText: string; questionTextHi: string; options: Record<Letter, string>; optionsHi: Record<Letter, string>;
  correctAnswer: Letter | null; hasFigure: boolean; include: boolean; problems: string[];
};
type Draft = {
  pyqId: string; paperName: string; exam: string | null; year: number; quizTitle: string; series: string | null; keySeries: string[];
  status: 'RUNNING' | 'READY' | 'FAILED' | 'SAVED'; progress: { done: number; total: number; step: string };
  error: string | null; pageErrors: number[]; questions: Q[]; savedQuizId: string | null; replacesQuizId?: string | null;
};

const CARD = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5';
const BTN = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer';
const INPUT = 'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-white';
const STATUS: Record<string, { label: string; cls: string }> = {
  RUNNING: { label: 'Reading', cls: 'bg-blue-50 text-blue-700' },
  READY: { label: 'Ready to check', cls: 'bg-amber-50 text-amber-700' },
  FAILED: { label: 'Failed', cls: 'bg-red-50 text-red-700' },
  SAVED: { label: 'In question bank', cls: 'bg-emerald-50 text-emerald-700' },
};

async function call(path: string, init?: RequestInit) {
  const res = await fetch(`${API}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...adminHeaders(), ...(init?.headers || {}) } });
  warnIfRefused(res.status);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.success) throw new Error(body.error || `Request failed (${res.status}).`);
  return body.data;
}

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

export default function PyqImportAdmin() {
  const [papers, setPapers] = useState<Paper[] | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  useEffect(() => {
    let off = false;
    call('').then(d => { if (!off) { setPapers(d); setError(''); } }).catch(e => { if (!off) setError(e.message); });
    return () => { off = true; };
  }, [reload]);

  // While papers are being read or wait in the queue, the list looks again every ten seconds.
  const busyList = !!papers?.some(p => p.queued || p.draft?.status === 'RUNNING');
  useEffect(() => {
    if (!busyList || openId) return;
    const t = setInterval(() => setReload(r => r + 1), 10_000);
    return () => clearInterval(t);
  }, [busyList, openId]);

  const readable = (p: Paper) => !!p.questionPaper && !p.queued && (!p.draft || p.draft.status === 'FAILED');
  const queueRead = async (ids: string[]) => {
    try {
      const r = await call('/queue', { method: 'POST', body: JSON.stringify({ ids }) });
      notify.success(r.added ? `${r.added} ${r.added === 1 ? 'paper is' : 'papers are'} in the queue. They are read one after another, about ten minutes each.` : 'Those papers are already read or in the queue.');
      setPicked(new Set());
      setReload(x => x + 1);
    } catch (e) { notify.error((e as Error).message); }
  };
  const unqueue = async (p: Paper) => {
    try { await call(`/queue/${p.id}`, { method: 'DELETE' }); setReload(x => x + 1); }
    catch (e) { notify.error((e as Error).message); }
  };

  const remove = async (p: Paper) => {
    if (!window.confirm(`Remove the uploaded paper "${p.paperName}" and its reading? This cannot be undone.`)) return;
    try { await call(`/uploaded/${p.id}`, { method: 'DELETE' }); notify.success('Paper removed.'); setReload(r => r + 1); }
    catch (e) { notify.error((e as Error).message); }
  };

  if (openId) return <DraftView pyqId={openId} onBack={() => { setOpenId(null); setReload(r => r + 1); }} />;

  const start = async (p: Paper) => {
    try {
      await call(`/${p.id}/start`, { method: 'POST', body: '{}' });
      notify.success(`Reading ${p.paperName}. This takes about ten minutes.`);
      setOpenId(p.id);
    } catch (e) { notify.error((e as Error).message); }
  };

  return (
    <div className="space-y-5">
      <div className={CARD}>
        <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2"><UploadCloud className="w-5 h-5 text-amber-500" />PYQ Importer</h2>
        <p className="text-sm text-slate-500 mt-1 max-w-3xl">
          Turns a Prelims paper from Downloads → PYQ into questions for PYQ Samagra. AI reads the scanned pages and the official answer key;
          you check the questions, then save the paper to the question bank. Topic tagging starts by itself after saving.
          Papers without an answer key can be read, but each answer must be filled in by hand.
        </p>
      </div>
      <UploadPaper onUploaded={() => setReload(r => r + 1)} />
      <BulkUpload onDone={(ids, read) => { setReload(r => r + 1); if (read && ids.length) queueRead(ids); }} />
      {error && <p className={`${CARD} text-sm text-red-600`}>{error}</p>}
      {!papers && !error && <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>}
      {papers && (
        <div className={`${CARD} overflow-x-auto`}>
          <div className="flex justify-between items-center mb-3">
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{papers.length} Prelims {papers.length === 1 ? 'paper' : 'papers'}</p>
            <div className="flex-1" />
            {picked.size > 0 && (
              <button type="button" onClick={() => queueRead([...picked])} className={`${BTN} bg-amber-500 text-slate-950 mr-2`}><Play className="w-3.5 h-3.5" />Read selected ({picked.size})</button>
            )}
            <button type="button" onClick={() => setReload(r => r + 1)} className={`${BTN} border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200`}><RefreshCw className="w-3.5 h-3.5" />Refresh</button>
          </div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <th className="py-2 pr-2 w-6">
                <input type="checkbox" aria-label="Select all papers that can be read"
                  checked={papers.some(readable) && papers.filter(readable).every(p => picked.has(p.id))}
                  onChange={e => setPicked(e.target.checked ? new Set(papers.filter(readable).map(p => p.id)) : new Set())} />
              </th>
              <th className="py-2 pr-3">Exam</th><th className="pr-3">Year</th><th className="pr-3">Paper</th><th className="pr-3">Answer key</th><th className="pr-3">Status</th><th />
            </tr></thead>
            <tbody>
              {papers.map(p => {
                const st = p.draft ? STATUS[p.draft.status] : null;
                return (
                  <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2 pr-2">
                      <input type="checkbox" disabled={!readable(p)} checked={picked.has(p.id)} aria-label={`Select ${p.paperName}`}
                        onChange={e => setPicked(prev => { const n = new Set(prev); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })} />
                    </td>
                    <td className="py-2 pr-3 font-bold text-slate-800 dark:text-slate-100">{p.examCode || p.examName || '—'}</td>
                    <td className="pr-3 tabular-nums">{p.year}</td>
                    <td className="pr-3 text-slate-700 dark:text-slate-300">{p.uploaded && <span className="mr-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">Uploaded</span>}{p.paperName}{p.questionPaper && <span className="text-xs text-slate-400"> · {mb(p.questionPaper.size)}</span>}</td>
                    <td className="pr-3">{p.answerKey ? <span className="text-emerald-600 font-bold text-xs">Yes</span> : <span className="text-slate-400 text-xs">No</span>}</td>
                    <td className="pr-3">
                      {st ? <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${st.cls}`}>{st.label}{p.draft!.questions ? ` · ${p.draft!.included}/${p.draft!.questions}` : ''}</span> : p.queued
                        ? <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">In queue #{p.queued} <button type="button" onClick={() => unqueue(p)} className="ml-1 underline">remove</button></span>
                        : p.queueError ? <span className="text-xs text-red-600" title={p.queueError}>Could not start: {p.queueError}</span>
                        : <span className="text-xs text-slate-400">Not started</span>}
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">
                      {p.draft ? (
                        <button type="button" onClick={() => setOpenId(p.id)} className={`${BTN} bg-slate-900 text-white dark:bg-white dark:text-slate-900`}><FileText className="w-3.5 h-3.5" />Open</button>
                      ) : (
                        <button type="button" disabled={!p.questionPaper || !!p.queued} onClick={() => start(p)} className={`${BTN} bg-amber-500 text-slate-950`}><Play className="w-3.5 h-3.5" />Read paper</button>
                      )}
                      {p.uploaded && p.draft?.status !== 'SAVED' && p.draft?.status !== 'RUNNING' && (
                        <button type="button" onClick={() => remove(p)} className={`${BTN} ml-1.5 text-red-600 border border-red-200 dark:border-red-900`} aria-label={`Remove ${p.paperName}`}><Trash2 className="w-3.5 h-3.5" /></button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Many PDFs at once ──

const EXAM_ALIASES: Record<string, string> = { UPPCS: 'UPPSC', RAS: 'RPSC', HCS: 'HPSC', WBCS: 'WBPSC', OAS: 'OPSC', HPAS: 'HPPSC', IAS: 'UPSC', CSE: 'UPSC', ARO: 'ROARO' };
const isKeyFile = (name: string) => /\b(key|answers?|ans|solution)\b|उत्तर/i.test(name.replace(/[_.-]+/g, ' '));

/** Exam, year and paper from a file name such as "UPSC_2024_GS1.pdf" or "70th BPSC Prelims 2024 key.pdf". */
function guessFromName(fileName: string, codes: string[]): { exam: string; year: string; csat: boolean } {
  const words = fileName.replace(/\.pdf$/i, '').replace(/[_.-]+/g, ' ').toUpperCase();
  let exam = '';
  if (/\bRO\s*ARO\b/.test(words)) exam = 'ROARO';
  for (const c of [...codes].sort((a, b) => b.length - a.length)) if (!exam && new RegExp(`\\b${c}\\b`).test(words)) exam = c;
  for (const [alias, c] of Object.entries(EXAM_ALIASES)) if (!exam && new RegExp(`\\b${alias}\\b`).test(words) && codes.includes(c)) exam = c;
  const year = words.match(/\b(19[89]\d|20[0-4]\d)\b/)?.[1] || '';
  const csat = /\bCSAT\b|PAPER\s*(II|2)\b|\bGS\s*(II|2)\b/.test(words);
  return { exam, year, csat };
}

interface BulkRow { file: File; exam: string; year: string; csat: boolean; name: string; key: File | null; include: boolean; state: '' | 'uploading' | 'done' | string }

function BulkUpload({ onDone }: { onDone: (ids: string[], read: boolean) => void }) {
  const [rows, setRows] = useState<BulkRow[] | null>(null);
  const [exams, setExams] = useState<{ code: string; en: string }[]>([]);
  const [readAfter, setReadAfter] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!rows || exams.length) return;
    fetch(`${BACKEND_URL}/api/question-tags/exams`).then(r => r.json()).then(b => { if (b.success) setExams(b.data); }).catch(() => {});
  }, [rows, exams.length]);
  const codes = exams.map(e => e.code);

  const pickFiles = (list: FileList | null) => {
    const files = [...(list || [])].filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    const keys = files.filter(f => isKeyFile(f.name));
    const papers = files.filter(f => !isKeyFile(f.name));
    const known = codes.length ? codes : ['UPSC', 'BPSC', 'UPPSC', 'MPPSC', 'RPSC', 'JPSC', 'UKPSC', 'CGPSC', 'HPSC', 'HPPSC', 'WBPSC', 'OPSC', 'GPSC', 'MPSC', 'PPSC', 'ROARO'];
    const sig = (f: File) => { const g = guessFromName(f.name, known); return `${g.exam}|${g.year}|${g.csat}`; };
    setRows(papers.map(f => {
      const g = guessFromName(f.name, known);
      const key = keys.find(k => sig(k) === sig(f)) || null;
      return { file: f, exam: g.exam, year: g.year, csat: g.csat, name: '', key, include: true, state: '' };
    }));
  };
  const nameOf = (r: BulkRow) => r.name.trim() || (r.exam && r.year ? `${r.exam} Prelims ${r.year} ${r.csat ? 'Paper II (CSAT)' : 'GS Paper I'}` : r.file.name.replace(/\.pdf$/i, ''));
  const set = (i: number, patch: Partial<BulkRow>) => setRows(rs => rs && rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const chosen = (rows || []).filter(r => r.include && r.state !== 'done');
  const missing = chosen.filter(r => !r.exam || !/^\d{4}$/.test(r.year));

  const uploadAll = async () => {
    if (!rows) return;
    if (missing.length) { notify.error('Choose the exam and year for every paper that is ticked.'); return; }
    setBusy(true);
    const ids: string[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.include || r.state === 'done') continue;
      set(i, { state: 'uploading' });
      try {
        const fd = new FormData();
        fd.append('paper', r.file);
        if (r.key) fd.append('key', r.key);
        fd.append('exam', r.exam); fd.append('year', r.year); fd.append('paperName', nameOf(r));
        const res = await fetch(`${API}/upload`, { method: 'POST', headers: adminHeaders(), body: fd });
        warnIfRefused(res.status);
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.success) throw new Error(body.error || (res.status === 413 ? 'Too large for the server.' : `Failed (${res.status}).`));
        ids.push(body.data.id);
        set(i, { state: 'done' });
      } catch (e) { set(i, { state: (e as Error).message }); }
    }
    setBusy(false);
    if (ids.length) notify.success(`${ids.length} ${ids.length === 1 ? 'paper' : 'papers'} uploaded.`);
    onDone(ids, readAfter);
  };

  if (!rows) {
    return (
      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3`}>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Many papers at once: choose all the PDFs together. Exam, year and CSAT are taken from each file name (for example <code>UPSC_2024_GS1.pdf</code>),
          and an answer key named like <code>UPSC_2024_GS1_key.pdf</code> is matched to its paper. You can correct everything before uploading.
        </p>
        <label className={`${BTN} bg-slate-900 text-white dark:bg-white dark:text-slate-900`}>
          <UploadCloud className="w-3.5 h-3.5" />Choose many PDFs
          <input type="file" multiple accept="application/pdf,.pdf" className="hidden" onChange={e => pickFiles(e.target.files)} />
        </label>
      </div>
    );
  }
  const keyFiles = rows.map(r => r.key).filter(Boolean) as File[];
  return (
    <div className={`${CARD} space-y-3 overflow-x-auto`}>
      <h3 className="text-sm font-black text-slate-900 dark:text-white">Upload {rows.length} {rows.length === 1 ? 'paper' : 'papers'}</h3>
      {!rows.length && <p className="text-sm text-slate-500">No question paper PDFs among the files chosen (files named &ldquo;key&rdquo; or &ldquo;answer&rdquo; count as answer keys).</p>}
      <table className="w-full text-xs">
        <thead><tr className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-800">
          <th className="py-2 pr-2" /><th className="pr-2">File</th><th className="pr-2">Exam</th><th className="pr-2">Year</th><th className="pr-2">CSAT</th><th className="pr-2">Paper name</th><th className="pr-2">Answer key</th><th />
        </tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-slate-100 dark:border-slate-800/60">
              <td className="py-1.5 pr-2"><input type="checkbox" checked={r.include} disabled={busy || r.state === 'done'} onChange={e => set(i, { include: e.target.checked })} aria-label={`Upload ${r.file.name}`} /></td>
              <td className="pr-2 max-w-[180px] truncate" title={r.file.name}>{r.file.name} <span className="text-slate-400">{mb(r.file.size)}</span></td>
              <td className="pr-2">
                <select value={r.exam} disabled={busy} onChange={e => set(i, { exam: e.target.value })} className={`${INPUT} ${!r.exam && r.include ? 'border-red-400' : ''}`} aria-label="Exam">
                  <option value="">Exam?</option>
                  {exams.map(x => <option key={x.code} value={x.code}>{x.code}</option>)}
                </select>
              </td>
              <td className="pr-2"><input value={r.year} disabled={busy} onChange={e => set(i, { year: e.target.value.replace(/\D/g, '').slice(0, 4) })} className={`${INPUT} w-20 ${!/^\d{4}$/.test(r.year) && r.include ? 'border-red-400' : ''}`} aria-label="Year" /></td>
              <td className="pr-2"><input type="checkbox" checked={r.csat} disabled={busy} onChange={e => set(i, { csat: e.target.checked })} aria-label="CSAT paper" /></td>
              <td className="pr-2 min-w-[200px]"><input value={r.name} disabled={busy} onChange={e => set(i, { name: e.target.value })} placeholder={nameOf({ ...r, name: '' })} className={INPUT} aria-label="Paper name" /></td>
              <td className="pr-2">
                <select value={r.key ? keyFiles.indexOf(r.key) : -1} disabled={busy} onChange={e => set(i, { key: keyFiles[Number(e.target.value)] || null })} className={INPUT} aria-label="Answer key">
                  <option value={-1}>None</option>
                  {keyFiles.map((k, j) => <option key={j} value={j}>{k.name}</option>)}
                </select>
              </td>
              <td className="pr-2 whitespace-nowrap">
                {r.state === 'uploading' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : r.state === 'done' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : r.state ? <span className="text-red-600">{r.state}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
        <input type="checkbox" checked={readAfter} onChange={e => setReadAfter(e.target.checked)} />
        Start reading them after uploading (one after another, about ten minutes each)
      </label>
      <div className="flex gap-2">
        <button type="button" disabled={busy || !chosen.length} onClick={uploadAll} className={`${BTN} bg-amber-500 text-slate-950`}>
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}Upload {chosen.length} {chosen.length === 1 ? 'paper' : 'papers'}
        </button>
        <button type="button" disabled={busy} onClick={() => setRows(null)} className={`${BTN} border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200`}>Close</button>
      </div>
    </div>
  );
}

/** Upload a paper PDF straight into the importer: it does not appear under Downloads on the site. */
function UploadPaper({ onUploaded }: { onUploaded: () => void }) {
  const [open, setOpen] = useState(false);
  const [exams, setExams] = useState<{ code: string; en: string }[]>([]);
  const [exam, setExam] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [paperName, setPaperName] = useState('');
  const [paper, setPaper] = useState<File | null>(null);
  const [key, setKey] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [formKey, setFormKey] = useState(0);

  useEffect(() => {
    if (!open || exams.length) return;
    fetch(`${BACKEND_URL}/api/question-tags/exams`).then(r => r.json()).then(b => { if (b.success) setExams(b.data); }).catch(() => {});
  }, [open, exams.length]);

  const suggested = exam && year ? `${exam} Prelims ${year} GS Paper I` : '';
  const submit = async () => {
    if (!paper) { notify.error('Choose the question paper PDF.'); return; }
    if (!exam) { notify.error('Choose the exam.'); return; }
    const fd = new FormData();
    fd.append('paper', paper);
    if (key) fd.append('key', key);
    fd.append('exam', exam);
    fd.append('year', year);
    fd.append('paperName', paperName.trim() || suggested);
    setBusy(true);
    try {
      const res = await fetch(`${API}/upload`, { method: 'POST', headers: adminHeaders(), body: fd });
      warnIfRefused(res.status);
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.success) throw new Error(body.error || (res.status === 413 ? 'The file is too large for the server.' : `Upload failed (${res.status}).`));
      notify.success('Paper uploaded. Press "Read paper" to start.');
      setPaper(null); setKey(null); setPaperName(''); setFormKey(k => k + 1); setOpen(false);
      onUploaded();
    } catch (e) { notify.error((e as Error).message); }
    finally { setBusy(false); }
  };

  if (!open) {
    return (
      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3`}>
        <p className="text-sm text-slate-600 dark:text-slate-300">A paper that is not under Downloads? Upload its PDF here. It is used only for importing and is not shown on the site.</p>
        <button type="button" onClick={() => setOpen(true)} className={`${BTN} bg-blue-700 text-white`}><UploadCloud className="w-3.5 h-3.5" />Upload a paper PDF</button>
      </div>
    );
  }
  return (
    <div className={`${CARD} space-y-3`} key={formKey}>
      <h3 className="text-sm font-black text-slate-900 dark:text-white">Upload a paper PDF</h3>
      <div className="grid md:grid-cols-3 gap-3">
        <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Exam
          <select value={exam} onChange={e => setExam(e.target.value)} className={`${INPUT} mt-1`}>
            <option value="">Choose the exam</option>
            {exams.map(x => <option key={x.code} value={x.code}>{x.en}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Year
          <input value={year} onChange={e => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" className={`${INPUT} mt-1`} />
        </label>
        <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Paper name
          <input value={paperName} onChange={e => setPaperName(e.target.value)} placeholder={suggested || 'e.g. UPSC Prelims 2025 GS Paper I'} maxLength={150} className={`${INPUT} mt-1`} />
        </label>
      </div>
      <p className="text-[11px] text-slate-500">Write &ldquo;CSAT&rdquo; or &ldquo;Paper II&rdquo; in the name for a CSAT paper; otherwise it is read as GS Paper I.</p>
      <div className="grid md:grid-cols-2 gap-3">
        <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Question paper (PDF, required)
          <input type="file" accept="application/pdf,.pdf" onChange={e => setPaper(e.target.files?.[0] || null)} className="mt-1 block w-full text-xs" />
        </label>
        <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Official answer key (PDF, if you have it)
          <input type="file" accept="application/pdf,.pdf" onChange={e => setKey(e.target.files?.[0] || null)} className="mt-1 block w-full text-xs" />
        </label>
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={submit} className={`${BTN} bg-amber-500 text-slate-950`}>
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}Upload
        </button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)} className={`${BTN} border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200`}>Cancel</button>
      </div>
    </div>
  );
}

function DraftView({ pyqId, onBack }: { pyqId: string; onBack: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [dirty, setDirty] = useState<Map<number, Partial<Q>>>(new Map());
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let off = false;
    call(`/${pyqId}`).then(d => { if (!off) { setDraft(d); setError(''); } }).catch(e => { if (!off) setError(e.message); });
    return () => { off = true; };
  }, [pyqId, tick]);

  // While the paper is being read, look again every five seconds.
  const running = draft?.status === 'RUNNING';
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setTick(x => x + 1), 5000);
    return () => clearInterval(t);
  }, [running]);

  const questions = useMemo(() => (draft?.questions || []).map(q => ({ ...q, ...(dirty.get(q.number) || {}) }) as Q), [draft, dirty]);
  const shown = onlyProblems ? questions.filter(q => q.problems.length || !q.include) : questions;
  const included = questions.filter(q => q.include).length;

  const edit = (n: number, patch: Partial<Q>) => setDirty(m => {
    const x = new Map(m);
    const prev = x.get(n) || {};
    const cur = questions.find(q => q.number === n)!;
    const merged: Partial<Q> = { ...prev, ...patch };
    if (patch.options) merged.options = { ...cur.options, ...patch.options };
    if (patch.optionsHi) merged.optionsHi = { ...cur.optionsHi, ...patch.optionsHi };
    x.set(n, merged);
    return x;
  });

  const saveEdits = async (extra: Record<string, unknown> = {}) => {
    setBusy(true);
    try {
      const d = await call(`/${pyqId}`, { method: 'PATCH', body: JSON.stringify({ ...extra, questions: [...dirty.entries()].map(([number, p]) => ({ number, ...p, problems: undefined, hasFigure: undefined })) }) });
      setDraft(d);
      setDirty(new Map());
      return true;
    } catch (e) { notify.error((e as Error).message); return false; }
    finally { setBusy(false); }
  };

  const saveToBank = async () => {
    if (dirty.size && !(await saveEdits())) return;
    const replacing = draft!.replacesQuizId ? ' The questions saved from this paper earlier will be removed and replaced by these.' : '';
    if (!window.confirm(`Save ${included} questions of ${draft!.paperName} to the question bank? They will appear in PYQ Samagra after topic tagging.${replacing}`)) return;
    setBusy(true);
    try {
      const r = await call(`/${pyqId}/save`, { method: 'POST', body: '{}' });
      notify.success(`${r.saved} questions saved${r.replaced ? `, ${r.replaced} earlier ones removed` : ''}. ${r.tagging === 'started' ? 'Topic tagging has started.' : 'Start topic tagging from Question Tags.'}`);
      setTick(x => x + 1);
    } catch (e) { notify.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const discard = async () => {
    if (!window.confirm('Discard this draft? The paper can be read again later.')) return;
    try { await call(`/${pyqId}`, { method: 'DELETE' }); onBack(); } catch (e) { notify.error((e as Error).message); }
  };

  const restart = async (replace = false) => {
    try { await call(`/${pyqId}/start`, { method: 'POST', body: JSON.stringify({ replace }) }); setTick(x => x + 1); } catch (e) { notify.error((e as Error).message); }
  };

  const readSavedAgain = () => {
    if (!window.confirm('Read this paper again? The questions already in the question bank stay until you save the new reading; saving it replaces them.')) return;
    restart(true);
  };

  if (error) return <div className="space-y-3"><button type="button" onClick={onBack} className={`${BTN} border`}>← Back</button><p className={`${CARD} text-sm text-red-600`}>{error}</p></div>;
  if (!draft) return <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-amber-500" /></div>;
  const editable = draft.status === 'READY';
  const pct = Math.round((100 * draft.progress.done) / Math.max(1, draft.progress.total));

  return (
    <div className="space-y-5">
      <div className={`${CARD} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={onBack} className={`${BTN} border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200`}>← All papers</button>
          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${STATUS[draft.status].cls}`}>{STATUS[draft.status].label}</span>
        </div>
        <h2 className="text-lg font-black text-slate-900 dark:text-white">{draft.paperName}</h2>
        {draft.status === 'RUNNING' && (
          <div className="space-y-1.5">
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div className="h-full bg-amber-500 transition-all" style={{ width: `${pct}%` }} /></div>
            <p className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" />{draft.progress.step} ({pct}%). You can leave this page; reading goes on.</p>
          </div>
        )}
        {draft.status === 'FAILED' && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-red-600">{draft.error}</p>
            <button type="button" onClick={() => restart()} className={`${BTN} bg-amber-500 text-slate-950`}><RefreshCw className="w-3.5 h-3.5" />Read again</button>
          </div>
        )}
        {draft.status === 'SAVED' && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" />Saved to the question bank as “{draft.quizTitle}”. Check the topics in Question Tags.</p>
            <div className="flex-1" />
            <button type="button" onClick={readSavedAgain} className={`${BTN} border border-amber-400 text-amber-700`}><RefreshCw className="w-3.5 h-3.5" />Read again and replace</button>
          </div>
        )}
        {draft.replacesQuizId && draft.status !== 'SAVED' && <p className="text-xs text-amber-700">This is a new reading of a saved paper. Saving it replaces the questions saved from this paper earlier.</p>}
        {draft.pageErrors.length > 0 && <p className="text-xs text-red-600">AI could not read pages {draft.pageErrors.join(', ')}. Questions on them are missing: read the paper again, or add them by hand in Test Series.</p>}
        {(editable || draft.status === 'SAVED') && (
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="text-xs font-bold text-slate-500 sm:col-span-2">Quiz title in the question bank
              <input className={`${INPUT} mt-1`} disabled={!editable} defaultValue={draft.quizTitle} onBlur={e => { if (e.target.value !== draft.quizTitle) saveEdits({ quizTitle: e.target.value }); }} />
            </label>
            <label className="text-xs font-bold text-slate-500">Booklet series (answer key)
              <select className={`${INPUT} mt-1`} disabled={!editable || draft.keySeries.length < 2} value={draft.series || ''}
                onChange={e => saveEdits({ series: e.target.value })}>
                {(draft.keySeries.length ? draft.keySeries : [draft.series || 'A']).map(s => <option key={s} value={s}>Series {s}</option>)}
              </select>
            </label>
          </div>
        )}
        {editable && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <span className="text-sm text-slate-600 dark:text-slate-300"><b>{included}</b> of {questions.length} questions chosen · {questions.filter(q => q.problems.length).length} need a look</span>
            <label className="text-xs flex items-center gap-1.5 text-slate-600 dark:text-slate-300"><input type="checkbox" checked={onlyProblems} onChange={e => setOnlyProblems(e.target.checked)} />Show only questions that need a look</label>
            <div className="flex-1" />
            <button type="button" onClick={discard} className={`${BTN} border border-red-300 text-red-600`}><Trash2 className="w-3.5 h-3.5" />Discard</button>
            <button type="button" disabled={busy || !dirty.size} onClick={() => saveEdits()} className={`${BTN} border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200`}><Save className="w-3.5 h-3.5" />Save changes{dirty.size ? ` (${dirty.size})` : ''}</button>
            <button type="button" disabled={busy || !included} onClick={saveToBank} className={`${BTN} bg-emerald-600 text-white`}>{busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}Save {included} to question bank</button>
          </div>
        )}
      </div>

      {(editable || draft.status === 'SAVED') && (
        <ol className="space-y-3">
          {shown.map(q => (
            <li key={q.number} className={`${CARD} space-y-3 ${q.include ? '' : 'opacity-70'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-black text-slate-900 dark:text-white">Q{q.number}</span>
                {q.problems.map(p => <span key={p} className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">{p}</span>)}
                <div className="flex-1" />
                <label className="text-xs font-bold flex items-center gap-1.5 text-slate-600 dark:text-slate-300">Answer
                  <select disabled={!editable} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-0.5 text-sm" value={q.correctAnswer || ''} onChange={e => edit(q.number, { correctAnswer: (e.target.value || null) as Letter | null })}>
                    <option value="">—</option>{L.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </label>
                <label className="text-xs font-bold flex items-center gap-1.5 text-slate-600 dark:text-slate-300"><input type="checkbox" disabled={!editable} checked={q.include} onChange={e => edit(q.number, { include: e.target.checked })} />Include</label>
              </div>
              <div className="grid lg:grid-cols-2 gap-4">
                {(['en', 'hi'] as const).map(lang => {
                  const textKey = lang === 'en' ? 'questionText' : 'questionTextHi';
                  const optKey = lang === 'en' ? 'options' : 'optionsHi';
                  return (
                    <div key={lang} className="space-y-2">
                      <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">{lang === 'en' ? 'English' : 'Hindi'}</p>
                      <textarea disabled={!editable} rows={Math.min(12, Math.max(3, q[textKey].split('\n').length + 1))} className={`${INPUT} font-mono text-[13px]`} value={q[textKey]} onChange={e => edit(q.number, { [textKey]: e.target.value } as Partial<Q>)} />
                      {L.map(l => (
                        <div key={l} className="flex items-center gap-2">
                          <span className={`w-6 text-center text-xs font-black ${q.correctAnswer === l ? 'text-emerald-600' : 'text-slate-400'}`}>{l}</span>
                          <input disabled={!editable} className={INPUT} value={q[optKey][l]} onChange={e => edit(q.number, { [optKey]: { [l]: e.target.value } } as Partial<Q>)} />
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
