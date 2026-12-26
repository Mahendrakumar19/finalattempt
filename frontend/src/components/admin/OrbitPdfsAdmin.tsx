'use client';

// Orbit360 compilation PDFs: every new or changed compilation gets a draft PDF in English and Hindi.
// Nothing reaches orbit360.in until someone here opens the draft, checks it and publishes it.
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Eye, FileText, Loader2, RefreshCw, Undo2, Upload } from 'lucide-react';
import { adminHeaders, warnIfRefused } from '@/utils/adminAuth';
import { notify } from '@/utils/notify';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
const API = `${BACKEND_URL}/api/orbit/v1/admin/pdfs`;
const BTN = 'inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-50';

type Lang = 'en' | 'hi';
interface PdfState {
  status: 'GENERATING' | 'DRAFT' | 'FAILED' | 'PUBLISHED';
  publicUrl: string | null; pages: number | null; bytes: number | null; articleCount: number | null; englishOnly: number | null;
  error: string | null; generatedAt: string | null; publishedAt: string | null; outdated: boolean;
}
interface Row {
  id: string; type: 'WEEKLY' | 'MONTHLY' | 'YEARLY'; periodKey: string; title: string; fromDate: string; toDate: string; articleCount: number;
  pdfs: Record<Lang, PdfState | null>;
}

const LANG_NAME: Record<Lang, string> = { en: 'English', hi: 'Hindi' };
const STATUS: Record<PdfState['status'], { label: string; cls: string }> = {
  GENERATING: { label: 'Being made', cls: 'bg-blue-100 text-blue-700' },
  DRAFT: { label: 'Draft, needs review', cls: 'bg-amber-100 text-amber-800' },
  FAILED: { label: 'Failed', cls: 'bg-red-100 text-red-700' },
  PUBLISHED: { label: 'Live', cls: 'bg-emerald-100 text-emerald-700' },
};
const when = (s: string | null) => (s ? new Date(s).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const size = (b: number | null) => (b ? (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`) : '');

async function call(path: string, method: 'GET' | 'POST' = 'GET') {
  try {
    const res = await fetch(`${API}${path}`, { method, headers: adminHeaders() });
    warnIfRefused(res.status);
    return await res.json();
  } catch {
    return { success: false, error: 'Server could not be reached.' };
  }
}

export default function OrbitPdfsAdmin() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string>('');
  const [type, setType] = useState<'ALL' | Row['type']>('ALL');

  const load = useCallback(async () => {
    const r = await call('');
    if (r.success) { setRows(r.data); setError(''); } else { setRows([]); setError(r.error || 'Could not load the list.'); }
  }, []);
  useEffect(() => { load(); }, [load]);
  // While a book is being made, check again every few seconds
  const making = (rows || []).some(r => r.pdfs.en?.status === 'GENERATING' || r.pdfs.hi?.status === 'GENERATING');
  useEffect(() => {
    if (!making) return;
    const t = setTimeout(load, 5000);
    return () => clearTimeout(t);
  }, [making, rows, load]);

  const act = async (row: Row, lang: Lang, action: 'generate' | 'publish' | 'unpublish') => {
    if (action === 'publish' && !confirm(`Publish the ${LANG_NAME[lang]} PDF of "${row.title}" on orbit360.in? Readers can download it straight away.`)) return;
    if (action === 'unpublish' && !confirm(`Take the ${LANG_NAME[lang]} PDF of "${row.title}" off orbit360.in?`)) return;
    setBusy(`${row.id}:${lang}:${action}`);
    const r = await call(`/${encodeURIComponent(row.id)}/${lang}/${action}`, 'POST');
    setBusy('');
    if (!r.success) notify(r.error || 'That did not work.');
    load();
  };

  // The draft needs the admin login, so it is fetched here and opened from memory
  const view = async (row: Row, lang: Lang) => {
    const tab = window.open('', '_blank');
    setBusy(`${row.id}:${lang}:view`);
    try {
      const res = await fetch(`${API}/${encodeURIComponent(row.id)}/${lang}/draft`, { headers: adminHeaders() });
      warnIfRefused(res.status);
      if (!res.ok) { tab?.close(); const j = await res.json().catch(() => null); notify(j?.error || 'The draft could not be opened.'); return; }
      const url = URL.createObjectURL(await res.blob());
      if (tab) tab.location.href = url; else window.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
    } finally { setBusy(''); }
  };

  const shown = (rows || []).filter(r => type === 'ALL' || r.type === type);
  const waiting = (rows || []).reduce((n, r) => n + (['en', 'hi'] as Lang[]).filter(l => r.pdfs[l]?.status === 'DRAFT').length, 0);

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2"><FileText size={18} /> Orbit360 PDFs</h2>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl">
              Each published weekly, monthly and yearly compilation gets a draft PDF in English and Hindi. Open the draft, check it, then publish it.
              Only published PDFs appear on orbit360.in. When a compilation changes, a new draft is made and the live PDF stays until you publish the new one.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {waiting > 0 && <span className="text-[11px] font-bold px-2 py-1 rounded-full bg-amber-100 text-amber-800">{waiting} waiting for review</span>}
            <button onClick={load} className={`${BTN} border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200`}><RefreshCw size={13} /> Refresh</button>
          </div>
        </div>
        <div className="flex gap-1.5 mt-4">
          {(['ALL', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const).map(t => (
            <button key={t} onClick={() => setType(t)}
              className={`${BTN} ${type === t ? 'bg-blue-700 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}`}>
              {t === 'ALL' ? 'All' : t[0] + t.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs font-bold">{error}</div>}
      {rows === null && <div className="p-6 text-center text-slate-500 text-sm"><Loader2 className="inline animate-spin mr-2" size={16} />Loading…</div>}
      {rows && !error && shown.length === 0 && <div className="p-6 text-center text-slate-500 text-sm">No published compilations yet.</div>}

      <div className="grid gap-3">
        {shown.map(row => (
          <div key={row.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-wide text-blue-700 mr-2">{row.type.toLowerCase()}</span>
                <span className="font-bold text-sm text-slate-900 dark:text-white break-words">{row.title}</span>
              </div>
              <span className="text-[11px] text-slate-500">{row.fromDate} to {row.toDate} · {row.articleCount} stories</span>
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {(['en', 'hi'] as Lang[]).map(lang => {
                const p = row.pdfs[lang];
                const key = (a: string) => busy === `${row.id}:${lang}:${a}`;
                return (
                  <div key={lang} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <span className="text-xs font-black text-slate-800 dark:text-slate-100">{LANG_NAME[lang]}</span>
                      {p ? <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span>
                        : <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">No PDF yet</span>}
                      {p?.publicUrl && p.status !== 'PUBLISHED' && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">Older version live</span>}
                      {p?.outdated && p.status !== 'GENERATING' && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-700">Compilation changed since</span>}
                    </div>
                    {p && (
                      <p className="text-[11px] text-slate-500 mb-2 break-words">
                        {[p.pages && `${p.pages} pages`, size(p.bytes), p.generatedAt && `made ${when(p.generatedAt)}`, p.publishedAt && p.publicUrl && `live since ${when(p.publishedAt)}`].filter(Boolean).join(' · ')}
                        {lang === 'hi' && p.englishOnly ? <span className="block text-amber-700 mt-0.5">{p.englishOnly} of {p.articleCount} stories have no Hindi text yet and appear in English.</span> : null}
                        {p.status === 'FAILED' && p.error && <span className="block text-red-600 mt-0.5">{p.error}</span>}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      <button disabled={!!busy || p?.status === 'GENERATING'} onClick={() => act(row, lang, 'generate')}
                        className={`${BTN} border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200`}>
                        {key('generate') ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} {p ? 'Make again' : 'Make draft'}
                      </button>
                      {p && ['DRAFT', 'PUBLISHED'].includes(p.status) && (
                        <button disabled={!!busy} onClick={() => view(row, lang)} className={`${BTN} bg-slate-800 text-white`}>
                          {key('view') ? <Loader2 size={12} className="animate-spin" /> : <Eye size={12} />} Open draft
                        </button>
                      )}
                      {p?.status === 'DRAFT' && (
                        <button disabled={!!busy} onClick={() => act(row, lang, 'publish')} className={`${BTN} bg-emerald-600 text-white`}>
                          {key('publish') ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />} Publish
                        </button>
                      )}
                      {p?.publicUrl && (
                        <>
                          <a href={p.publicUrl} target="_blank" rel="noopener noreferrer" className={`${BTN} bg-emerald-50 text-emerald-700`}><CheckCircle2 size={12} /> Live file</a>
                          <button disabled={!!busy} onClick={() => act(row, lang, 'unpublish')} className={`${BTN} text-red-600 hover:bg-red-50`}><Undo2 size={12} /> Take down</button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
