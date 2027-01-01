'use client';

// Review of weekly, monthly and yearly compilations. Each site (Final Attempt, Orbit360) has its own PDFs and its
// own approval. Readers see nothing of a new compilation until it is approved here for their site.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, FileText, FileType2, Heading, Highlighter, ImagePlus, Languages, ListChecks, ListOrdered, Loader2, Map as MapIcon, RefreshCw, Undo2, Upload, Workflow } from 'lucide-react';
import { adminHeaders, warnIfRefused } from '@/utils/adminAuth';
import { notify } from '@/utils/notify';
import ArticleChallenges from './ArticleChallenges';
import ArticleNotes from './ArticleNotes';
import ArticleDiagrams from './ArticleDiagrams';
import CompilationTopics from './CompilationTopics';
import HindiTitles from './HindiTitles';
import MonthMap from './MonthMap';
import PibFacts from './PibFacts';
import PibPictures from './PibPictures';
import PointSubheads from './PointSubheads';
import WrongLetters from './WrongLetters';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
const API = `${BACKEND_URL}/api/admin/compilations`;
const BTN = 'inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-default';
const PLAIN = 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200';
const TAG = 'text-[10px] font-bold px-2 py-0.5 rounded-full';

type Lang = 'en' | 'hi';
type Site = 'FA' | 'ORBIT';
interface PdfFile {
  fileId: string | null; status: 'GENERATING' | 'READY' | 'FAILED'; source: 'SYSTEM' | 'UPLOAD'; fileName: string | null;
  pages: number | null; bytes: number | null; englishOnly: number | null; error: string | null; madeAt: string | null;
  hasDraft: boolean; outdated: boolean; publicUrl: string | null; isLive: boolean;
}
interface SiteState { live: boolean; newVersion: boolean; approvedAt: string | null; files: Record<Lang, PdfFile | null> }
interface Row {
  id: string; type: 'WEEKLY' | 'MONTHLY' | 'YEARLY'; title: string; fromDate: string; toDate: string; articleCount: number; version: string;
  sites: Record<Site, SiteState>;
  /** Quizzes made from single articles; their QR codes are printed beside the topics. */
  quizzes: { total: number; ready: number; lastMadeAt: string | null; running: boolean; waiting: number; error: string | null };
  /** Places on the Map of the Month; only a monthly compilation has it. */
  mapPlaces?: number;
  /** Articles with no key line and no glossary. Only those printed in full are offered. */
  withoutNotes?: number;
  withoutDiagrams?: number;
  /** Articles about a PIB release that have none of its infographics and were not looked at yet. */
  withoutPibPictures?: number;
  /** Articles with a Way Forward but no challenges section. */
  withoutChallenges?: number;
  /** Articles whose points have no bold subheads. */
  withoutSubheads?: number;
  /** Saved PIB news, the first chapter of the magazine. */
  pibFacts?: number;
}

const LANGS: Lang[] = ['en', 'hi'];
const SITES: Site[] = ['FA', 'ORBIT'];
const LANG_NAME: Record<Lang, string> = { en: 'English', hi: 'Hindi' };
const SITE_NAME: Record<Site, string> = { FA: 'Final Attempt', ORBIT: 'Orbit360' };
const when = (s: string | null) => (s ? new Date(s).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const size = (b: number | null) => (b ? (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`) : '');

/** A PDF that can go live: finished, and not made from an older version of the compilation. */
const usable = (f: PdfFile | null) => Boolean(f && f.status === 'READY' && f.fileId && !(f.source === 'SYSTEM' && f.outdated));
/** Something here is not what readers see yet. */
const needsApproval = (s: SiteState) => !s.live || s.newVersion || LANGS.some(l => usable(s.files[l]) && !s.files[l]!.isLive);

async function call(path: string, init: { method?: string; json?: unknown; form?: FormData } = {}) {
  try {
    const res = await fetch(`${API}${path}`, {
      method: init.method || 'GET',
      headers: { ...adminHeaders(), ...(init.json ? { 'Content-Type': 'application/json' } : {}) },
      body: init.form || (init.json ? JSON.stringify(init.json) : undefined),
    });
    const data = await res.json().catch(() => null);
    if (res.status === 401 || res.status === 403) warnIfRefused(res.status);
    return data || { success: false, error: res.status === 413 ? 'The file is too large for the server.' : `The server answered with error ${res.status}.` };
  } catch {
    return { success: false, error: 'The server could not be reached.' };
  }
}

export default function CompilationReviewAdmin() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [type, setType] = useState<'ALL' | Row['type']>('ALL');
  const [topicsOf, setTopicsOf] = useState<Row | null>(null);
  const [picturesOf, setPicturesOf] = useState<Row | null>(null);
  const [challengesOf, setChallengesOf] = useState<Row | null>(null);
  const [mapOf, setMapOf] = useState<Row | null>(null);
  const [notesOf, setNotesOf] = useState<Row | null>(null);
  const [diagramsOf, setDiagramsOf] = useState<Row | null>(null);
  const [factsOf, setFactsOf] = useState<Row | null>(null);
  const [subheadsOf, setSubheadsOf] = useState<Row | null>(null);
  const [titlesOf, setTitlesOf] = useState<Row | null>(null);
  const [wrongLetters, setWrongLetters] = useState(0);
  const [fixing, setFixing] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const target = useRef<{ row: Row; site: Site; lang: Lang } | null>(null);

  const load = useCallback(async () => {
    const r = await call('');
    if (r.success) { setRows(r.data); setError(''); } else { setRows(old => old || []); setError(r.error || 'Could not load the list.'); }
  }, []);
  useEffect(() => { Promise.resolve().then(load); }, [load]);
  const countWrong = useCallback(() => call('/wrong-letters').then(r => { if (r.success) setWrongLetters(r.data.count); }), []);
  useEffect(() => { Promise.resolve().then(countWrong); }, [countWrong]);
  // While a PDF is being made, check again every few seconds
  const making = (rows || []).some(r => SITES.some(s => LANGS.some(l => r.sites[s].files[l]?.status === 'GENERATING')));
  useEffect(() => {
    if (!making) return;
    const t = setTimeout(load, 5000);
    return () => clearTimeout(t);
  }, [making, rows, load]);

  // Quizzes take longer, so look less often
  const writing = (rows || []).some(r => r.quizzes?.running);
  useEffect(() => {
    if (!writing || making) return;
    const t = setTimeout(load, 20_000);
    return () => clearTimeout(t);
  }, [writing, making, rows, load]);

  const run = async (key: string, path: string, init: Parameters<typeof call>[1]) => {
    setBusy(key);
    const r = await call(path, init);
    setBusy('');
    if (!r.success) notify(r.error || 'That did not work.');
    await load();
    return Boolean(r.success);
  };
  const at = (row: Row, site: Site, lang?: Lang) => `/${encodeURIComponent(row.id)}/${site}${lang ? `/${lang}` : ''}`;

  const make = (row: Row, site: Site, lang: Lang) => {
    const f = row.sites[site].files[lang];
    if (f?.source === 'UPLOAD' && !confirm(`Replace your uploaded ${LANG_NAME[lang]} PDF for ${SITE_NAME[site]} with one made from the articles?`)) return;
    run(`${row.id}:${site}:${lang}:make`, `${at(row, site, lang)}/make`, { method: 'POST' });
  };

  const pick = (row: Row, site: Site, lang: Lang) => { target.current = { row, site, lang }; picker.current?.click(); };
  const upload = async (file: File | undefined) => {
    const t = target.current;
    if (picker.current) picker.current.value = '';
    if (!file || !t) return;
    if (!/\.pdf$/i.test(file.name)) { notify('Only a PDF can be uploaded here. In Word, use File > Save As > PDF first.'); return; }
    const form = new FormData();
    form.append('file', file);
    if (await run(`${t.row.id}:${t.site}:${t.lang}:upload`, `${at(t.row, t.site, t.lang)}/upload`, { method: 'POST', form })) {
      notify(`${LANG_NAME[t.lang]} PDF added for ${SITE_NAME[t.site]}, with the watermark. Open it to check, then approve.`);
    }
  };

  const approve = (row: Row, site: Site) => {
    const s = row.sites[site];
    const ready = LANGS.filter(l => usable(s.files[l]));
    const missing = LANGS.filter(l => !ready.includes(l));
    const lines = [
      `Show "${row.title}" on ${SITE_NAME[site]}? Readers get the ${ready.map(l => LANG_NAME[l]).join(' and ')} PDF straight away.`,
      ...missing.map(l => `There will be no ${LANG_NAME[l]} PDF.${s.files[l]?.publicUrl ? ` The ${LANG_NAME[l]} PDF that is live now will be removed.` : ''}`),
      ...ready.filter(l => s.files[l]!.source === 'UPLOAD' && s.files[l]!.outdated).map(l => `Your ${LANG_NAME[l]} PDF was uploaded before the compilation was last combined.`),
    ];
    if (!confirm(lines.join('\n\n'))) return;
    run(`${row.id}:${site}:approve`, `${at(row, site)}/approve`, {
      method: 'POST', json: { version: row.version, files: Object.fromEntries(ready.map(l => [l, s.files[l]!.fileId])) },
    });
  };
  const takeDown = (row: Row, site: Site) => {
    if (!confirm(`Hide "${row.title}" and its PDFs from ${SITE_NAME[site]}? You can approve it again later.`)) return;
    run(`${row.id}:${site}:down`, `${at(row, site)}/take-down`, { method: 'POST' });
  };

  const makeQuizzes = async (row: Row) => {
    if (await run(`${row.id}:quizzes`, `/${encodeURIComponent(row.id)}/quizzes`, { method: 'POST' })) {
      notify('The missing quizzes are being written, about one a minute. You can leave this page. Then use Make again, so that the PDF gets their QR codes.');
    }
  };

  // These files need the admin login, so they are fetched here and opened from memory
  const open = async (row: Row, site: Site, lang: Lang, kind: 'word' | 'pdf') => {
    const tab = kind === 'pdf' ? window.open('', '_blank') : null;
    setBusy(`${row.id}:${site}:${lang}:${kind}`);
    try {
      const res = await fetch(`${API}${at(row, site, lang)}/${kind}`, { headers: adminHeaders() });
      if (!res.ok) { tab?.close(); const j = await res.json().catch(() => null); notify(j?.error || 'The file could not be opened.'); return; }
      const url = URL.createObjectURL(await res.blob());
      if (tab) tab.location.href = url;
      else {
        const a = document.createElement('a');
        a.href = url;
        a.download = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1]
          || `${site === 'FA' ? 'final-attempt' : 'orbit360'}-${row.id}-${lang}.${kind === 'word' ? 'docx' : 'pdf'}`;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
    } catch {
      tab?.close();
      notify('The server could not be reached.');
    } finally { setBusy(''); }
  };

  const icon = (key: string, I: typeof Eye) => (busy === key ? <Loader2 size={12} className="animate-spin" /> : <I size={12} />);
  const shown = (rows || []).filter(r => type === 'ALL' || r.type === type);
  const waiting = (rows || []).reduce((n, r) => n + SITES.filter(s => needsApproval(r.sites[s])).length, 0);

  const renderFile = (row: Row, site: Site, lang: Lang) => {
    const f = row.sites[site].files[lang];
    const key = `${row.id}:${site}:${lang}`;
    const off = !!busy || f?.status === 'GENERATING';
    return (
      <div key={lang} className="border-t border-slate-200 dark:border-slate-800 pt-2.5 mt-2.5">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <span className="text-xs font-black text-slate-800 dark:text-slate-100">{LANG_NAME[lang]}</span>
          {!f && <span className={`${TAG} bg-slate-100 text-slate-600`}>No PDF yet</span>}
          {f?.status === 'GENERATING' && <span className={`${TAG} bg-blue-100 text-blue-700`}>Being made</span>}
          {f?.status === 'FAILED' && <span className={`${TAG} bg-red-100 text-red-700`}>Failed</span>}
          {f?.status === 'READY' && (f.isLive ? <span className={`${TAG} bg-emerald-100 text-emerald-700`}>Live</span> : <span className={`${TAG} bg-amber-100 text-amber-800`}>To check</span>)}
          {f?.status === 'READY' && <span className={`${TAG} bg-slate-100 text-slate-600`}>{f.source === 'UPLOAD' ? 'Your upload' : 'Made from articles'}</span>}
          {f?.status === 'READY' && f.source === 'SYSTEM' && f.madeAt && row.quizzes?.lastMadeAt && row.quizzes.lastMadeAt > f.madeAt && <span className={`${TAG} bg-orange-100 text-orange-700`}>New quizzes since: make again for their QR codes</span>}
          {f?.status === 'READY' && f.outdated && <span className={`${TAG} bg-orange-100 text-orange-700`}>From an older version</span>}
        </div>
        {f && (
          <p className="text-[11px] text-slate-500 mb-2 break-words">
            {f.status === 'READY' && [f.source === 'UPLOAD' && f.fileName, f.pages && `${f.pages} pages`, size(f.bytes), f.madeAt && when(f.madeAt)].filter(Boolean).join(' · ')}
            {f.status === 'READY' && lang === 'hi' && f.englishOnly ? <span className="block text-amber-700 mt-0.5">{f.englishOnly} stories have their title or text in English. Use Hindi titles above to add the missing titles.</span> : null}
            {f.status === 'FAILED' && <span className="block text-red-600">{f.error}</span>}
          </p>
        )}
        <div className="flex flex-wrap gap-1.5">
          <button disabled={!!busy} onClick={() => open(row, site, lang, 'word')} title="The full magazine design as an editable Word file" className={`${BTN} ${PLAIN}`}>{icon(`${key}:word`, FileType2)} Download Word</button>
          {f?.hasDraft && f.status === 'READY' && <button disabled={!!busy} onClick={() => open(row, site, lang, 'pdf')} className={`${BTN} bg-slate-800 text-white`}>{icon(`${key}:pdf`, Eye)} Open PDF</button>}
          <button disabled={off} onClick={() => pick(row, site, lang)} className={`${BTN} ${PLAIN}`}>{icon(`${key}:upload`, Upload)} Upload PDF</button>
          <button disabled={off} onClick={() => make(row, site, lang)} className={`${BTN} ${PLAIN}`}>{icon(`${key}:make`, RefreshCw)} {f ? 'Make again' : 'Make PDF'}</button>
        </div>
      </div>
    );
  };

  const renderSite = (row: Row, site: Site) => {
    const s = row.sites[site];
    const canApprove = LANGS.some(l => usable(s.files[l])) && !LANGS.some(l => s.files[l]?.status === 'GENERATING');
    return (
      <div key={site} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-black text-slate-900 dark:text-white">{SITE_NAME[site]}</span>
          {s.live ? <span className={`${TAG} bg-emerald-100 text-emerald-700`}>{s.newVersion ? 'Older version live' : 'Live'}</span> : <span className={`${TAG} bg-amber-100 text-amber-800`}>Not visible to readers</span>}
          {s.approvedAt && <span className="text-[11px] text-slate-500">approved {when(s.approvedAt)}</span>}
        </div>
        {LANGS.map(l => renderFile(row, site, l))}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200 dark:border-slate-800 pt-2.5 mt-2.5">
          {needsApproval(s) && (
            <button disabled={!!busy || !canApprove} onClick={() => approve(row, site)} className={`${BTN} bg-emerald-600 hover:bg-emerald-700 text-white`}>
              {icon(`${row.id}:${site}:approve`, CheckCircle2)} Approve for {SITE_NAME[site]}
            </button>
          )}
          {s.live && <button disabled={!!busy} onClick={() => takeDown(row, site)} className={`${BTN} text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10`}>{icon(`${row.id}:${site}:down`, Undo2)} Take down</button>}
          {needsApproval(s) && !canApprove && <span className="text-[11px] text-slate-500">You can approve once a PDF is ready.</span>}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <input ref={picker} type="file" accept="application/pdf,.pdf" className="hidden" aria-label="PDF to upload" onChange={e => upload(e.target.files?.[0])} />
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2"><FileText size={18} /> Compilation Review</h2>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl">
              A new weekly, monthly or yearly compilation stays hidden until you approve it, separately for each site. To change a file, use Download Word: it has the same design as the PDF, with text, tables and pictures you can edit. Then
              save it as PDF from Word and upload it; the page numbers in the contents fill in when you save. Use Choose topics to decide which articles are printed in full and in which chapter. Every PDF gets the site&apos;s watermark. Edits in Word change only the PDF, not the articles on the website.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {waiting > 0 && <span className="text-[11px] font-bold px-2 py-1 rounded-full bg-amber-100 text-amber-800">{waiting} waiting for approval</span>}
            <button onClick={load} className={`${BTN} ${PLAIN}`}><RefreshCw size={13} /> Refresh</button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 mt-4">
          {(['ALL', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const).map(t => (
            <button key={t} onClick={() => setType(t)} className={`${BTN} ${type === t ? 'bg-blue-700 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}`}>
              {t === 'ALL' ? 'All' : t[0] + t.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs font-bold">{error}</div>}
      {wrongLetters > 0 && (
        <div className="p-3 rounded-xl bg-amber-50 text-amber-900 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
          <span>{wrongLetters === 1 ? 'One published text has' : `${wrongLetters} published texts have`} letters of another language inside a word.</span>
          <button onClick={() => setFixing(true)} className={`${BTN} bg-amber-600 hover:bg-amber-700 text-white`}><Languages size={12} /> Correct the words</button>
        </div>
      )}
      {rows === null && <div className="p-6 text-center text-slate-500 text-sm"><Loader2 className="inline animate-spin mr-2" size={16} />Loading…</div>}
      {rows && !error && shown.length === 0 && <div className="p-6 text-center text-slate-500 text-sm">No compilations yet. Combine one in Current Affairs first.</div>}

      <div className="grid gap-3">
        {shown.map(row => (
          <div key={row.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-wide text-blue-700 dark:text-blue-400 mr-2">{row.type.toLowerCase()}</span>
                <span className="font-bold text-sm text-slate-900 dark:text-white break-words">{row.title}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-500">{row.fromDate} to {row.toDate} · {row.articleCount} stories</span>
                <button disabled={!!busy} onClick={() => setTopicsOf(row)} className={`${BTN} ${PLAIN}`}><ListChecks size={12} /> Choose topics</button>
                {SITES.some(s => row.sites[s].files.hi?.englishOnly) && <button disabled={!!busy} onClick={() => setTitlesOf(row)} className={`${BTN} ${PLAIN}`}><Languages size={12} /> Hindi titles</button>}
                {row.pibFacts !== undefined && <button disabled={!!busy} onClick={() => setFactsOf(row)} title="The first chapter: important PIB news in 3 to 4 lines each" className={`${BTN} ${PLAIN}`}><ListOrdered size={12} /> {row.pibFacts ? `PIB-${row.pibFacts} Orbit` : 'Add PIB-50 Orbit'}</button>}
                {row.mapPlaces !== undefined && <button disabled={!!busy} onClick={() => setMapOf(row)} title="A world map and an India map with the places in the news" className={`${BTN} ${PLAIN}`}><MapIcon size={12} /> {row.mapPlaces ? 'Map of the Month' : 'Add Map of the Month'}</button>}
                {!!row.withoutDiagrams && <button disabled={!!busy} onClick={() => setDiagramsOf(row)} title="Flowcharts, tables and timelines for the articles printed in full that have none" className={`${BTN} ${PLAIN}`}><Workflow size={12} /> Add flowcharts and tables</button>}
                {!!row.withoutNotes && <button disabled={!!busy} onClick={() => setNotesOf(row)} title="One key line in large type, and a small glossary, for the articles printed in full" className={`${BTN} ${PLAIN}`}><Highlighter size={12} /> Add key lines and terms</button>}
                {!!row.withoutSubheads && <button disabled={!!busy} onClick={() => setSubheadsOf(row)} title="Articles whose points have no bold subheads" className={`${BTN} ${PLAIN}`}><Heading size={12} /> Add subheads ({row.withoutSubheads})</button>}
                {!!row.withoutPibPictures && <button disabled={!!busy} onClick={() => setPicturesOf(row)} title="Articles about a PIB release, to look for useful infographics on its page" className={`${BTN} ${PLAIN}`}><ImagePlus size={12} /> Add PIB pictures ({row.withoutPibPictures})</button>}
                {!!row.withoutChallenges && <button disabled={!!busy} onClick={() => setChallengesOf(row)} title="Articles with a Way Forward but no challenges section" className={`${BTN} ${PLAIN}`}><AlertTriangle size={12} /> Add challenges ({row.withoutChallenges})</button>}
              </div>
            </div>
            {row.quizzes && (
              <div className="flex flex-wrap items-center gap-2 mb-3 text-[11px] text-slate-600 dark:text-slate-300">
                <span><b>Topic quizzes:</b> {row.quizzes.ready} of {row.quizzes.total} ready</span>
                {row.quizzes.ready < row.quizzes.total && <button disabled={!!busy} onClick={() => makeQuizzes(row)} className={`${BTN} ${PLAIN}`}>{icon(`${row.id}:quizzes`, ListChecks)} Make missing quizzes</button>}
                {writing && row.quizzes.ready < row.quizzes.total && <span className="text-blue-700 dark:text-blue-400">Writing quizzes{row.quizzes.waiting > 0 ? `, ${row.quizzes.waiting} waiting` : ''}</span>}
                {row.quizzes.error && row.quizzes.ready < row.quizzes.total && <span className="text-red-600">Last try stopped: {row.quizzes.error}</span>}
              </div>
            )}
            <div className="grid lg:grid-cols-2 gap-3">{SITES.map(site => renderSite(row, site))}</div>
          </div>
        ))}
      </div>
      {fixing && <WrongLetters call={call} onClose={() => { setFixing(false); countWrong(); load(); }} />}
      {factsOf && <PibFacts key={factsOf.id} id={factsOf.id} title={factsOf.title} call={call} onClose={() => { setFactsOf(null); load(); }} />}
      {mapOf && <MonthMap key={mapOf.id} id={mapOf.id} title={mapOf.title} call={call} onClose={() => { setMapOf(null); load(); }} />}
      {diagramsOf && <ArticleDiagrams key={diagramsOf.id} id={diagramsOf.id} title={diagramsOf.title} call={call} onClose={() => { setDiagramsOf(null); load(); }} />}
      {notesOf && <ArticleNotes key={notesOf.id} id={notesOf.id} title={notesOf.title} call={call} onClose={() => { setNotesOf(null); load(); }} />}
      {subheadsOf && <PointSubheads key={subheadsOf.id} id={subheadsOf.id} title={subheadsOf.title} call={call} onClose={() => { setSubheadsOf(null); load(); }} />}
      {picturesOf && <PibPictures key={picturesOf.id} id={picturesOf.id} title={picturesOf.title} call={call} onClose={() => { setPicturesOf(null); load(); }} />}
      {challengesOf && <ArticleChallenges key={challengesOf.id} id={challengesOf.id} title={challengesOf.title} call={call} onClose={() => { setChallengesOf(null); load(); }} />}
      {titlesOf && <HindiTitles key={titlesOf.id} id={titlesOf.id} title={titlesOf.title} call={call} onClose={() => { setTitlesOf(null); load(); }} />}
      {topicsOf && <CompilationTopics key={topicsOf.id} id={topicsOf.id} title={topicsOf.title} call={call} onClose={() => setTopicsOf(null)} onSaved={() => { setTopicsOf(null); load(); }} />}
    </div>
  );
}
