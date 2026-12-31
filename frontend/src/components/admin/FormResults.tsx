'use client';

// The answers to one form: a summary for each question, then every response.
import { useEffect, useState } from 'react';
import { ArrowLeft, Download, Loader2, RefreshCw, Trash2, UserPlus } from 'lucide-react';
import { notify } from '@/utils/notify';
import { BTN, formsApi, formsDownload, PANEL, StatusTag } from './FormsAdmin';

interface Answered { id: string; label: string; type: string; value: string }
interface Item { id: number; name: string; mobile: string; email: string; loggedIn: boolean; createdAt: string; inLeads: boolean; answers: Answered[] }
interface Part { id: string; label: string; type: string; gone: boolean; answered: number; bars?: { label: string; count: number }[]; average?: number | null; least?: number | null; most?: number | null; samples?: string[] }
interface Results { form: { slug: string; title: string; status: 'DRAFT' | 'LIVE' | 'CLOSED' }; total: number; page: number; pages: number; summary: Part[]; items: Item[] }
const FIELD = 'px-3 min-h-9 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white';
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function AnswerList({ answers }: { answers: Answered[] }) {
  return <dl className="space-y-2">{answers.map(a => <div key={a.id}><dt className="text-xs text-slate-500 dark:text-slate-400">{a.label}</dt><dd className="text-sm text-slate-900 dark:text-white whitespace-pre-line break-words">{a.type === 'RATING' ? `${a.value} out of 5` : a.value}</dd></div>)}</dl>;
}

export default function FormResults({ id, onBack, onEdit }: { id: string; onBack: () => void; onEdit: () => void }) {
  const [days, setDays] = useState('0');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ key: string; data: Results | null; error: string }>({ key: '', data: null, error: '' });
  const [busy, setBusy] = useState('');

  const filter = `days=${days}&search=${encodeURIComponent(search)}`, key = `${filter}|${page}|${reload}`;
  useEffect(() => { const t = setTimeout(() => { setSearch(typed.trim()); setPage(1); }, 400); return () => clearTimeout(t); }, [typed]);
  useEffect(() => {
    let off = false;
    formsApi<Results>(`/${id}/results?${filter}&page=${page}`).then(data => { if (!off) setResult({ key, data, error: '' }); }, (e: Error) => { if (!off) setResult(r => ({ key, data: r.data, error: e.message })); });
    return () => { off = true; };
  }, [id, key, filter, page]);

  const d = result.data, loading = result.key !== key;
  const run = async (k: string, work: () => Promise<unknown>, said: string) => {
    setBusy(k);
    try { await work(); if (said) notify.success(said); setReload(n => n + 1); } catch (e) { notify.error((e as Error).message); } finally { setBusy(''); }
  };
  const remove = (x: Item) => { if (confirm('Delete this response? It cannot be brought back. A lead made from it stays in Leads.')) void run(`d${x.id}`, () => formsApi(`/responses/${x.id}`, 'DELETE'), 'Response deleted.'); };

  return (
    <div className="space-y-4">
      <div className={`${PANEL} flex flex-col lg:flex-row lg:items-center justify-between gap-3`}>
        <div className="flex items-center gap-3 min-w-0">
          <button type="button" onClick={onBack} className={BTN}><ArrowLeft className="w-4 h-4" /> All forms</button>
          {d && <><b className="text-sm text-slate-900 dark:text-white truncate">{d.form.title}</b><StatusTag status={d.form.status} /></>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" aria-label="Search the answers" placeholder="Search the answers" value={typed} onChange={e => setTyped(e.target.value)} className={FIELD} />
          <select aria-label="Period" value={days} onChange={e => { setDays(e.target.value); setPage(1); }} className={FIELD}><option value="0">All time</option><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select>
          <button type="button" onClick={onEdit} className={BTN}>Edit form</button>
          <button type="button" disabled={!!busy || !d?.total} onClick={async () => { setBusy('csv'); await formsDownload(`/${id}/csv?${filter}`, `${d!.form.slug}-responses.csv`); setBusy(''); }} className={BTN}>{busy === 'csv' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} CSV</button>
          <button type="button" onClick={() => setReload(n => n + 1)} aria-label="Refresh" className={BTN}><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
        </div>
      </div>
      {result.error && <p role="alert" className="text-sm text-red-600">{result.error}</p>}
      {d && !d.total && <p className={`${PANEL} text-sm text-slate-500 text-center`}>{search || days !== '0' ? 'No responses match this search and period.' : 'No responses yet. Share the link of the form with students.'}</p>}
      {d && d.total > 0 && (
        <>
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
            {d.summary.filter(p => !p.gone || p.answered).map(p => {
              const most = p.type === 'MULTI' ? d.total : Math.max(1, p.answered);
              return (
                <section key={p.id} className={PANEL}>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white break-words">{p.label}</h4>
                  <p className="text-xs text-slate-500 mb-3">{p.answered} of {d.total} answered{p.gone ? ' · Removed from the form' : ''}{p.average != null ? ` · Average ${p.average}` : ''}{p.least != null ? ` · From ${p.least} to ${p.most}` : ''}</p>
                  {p.bars && <ul className="space-y-2">{p.bars.map((b, i) => (
                    <li key={i} className="text-xs"><div className="flex justify-between gap-2 text-slate-700 dark:text-slate-300"><span className="break-words min-w-0">{b.label}</span><span className="tabular-nums whitespace-nowrap">{b.count} ({Math.round(b.count / most * 100)}%)</span></div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-white/10 mt-1"><div className="h-full rounded-full bg-blue-700" style={{ width: `${Math.min(100, b.count / most * 100)}%` }} /></div></li>
                  ))}</ul>}
                  {!!p.samples?.length && <ul className="space-y-1.5">{p.samples.map((s, i) => <li key={i} className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2 break-words border-l-2 border-slate-200 dark:border-white/15 pl-2">{s}</li>)}</ul>}
                </section>
              );
            })}
          </div>
          <h4 className="text-sm font-extrabold text-slate-900 dark:text-white pt-2">Responses ({d.total})</h4>
          <ul className="space-y-3">
            {d.items.map(x => (
              <li key={x.id} className={PANEL}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <p className="text-xs text-slate-600 dark:text-slate-400"><b className="text-sm text-slate-900 dark:text-white">{x.name || 'No name'}</b> · {when(x.createdAt)}{x.loggedIn ? ' · Logged in' : ''}</p>
                  <div className="flex items-center gap-2">
                    {x.mobile && <a href={`https://wa.me/91${x.mobile}`} target="_blank" rel="noopener noreferrer" className={BTN}>WhatsApp</a>}
                    {x.inLeads ? <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">In Leads</span> : x.mobile && <button type="button" disabled={!!busy} onClick={() => run(`l${x.id}`, () => formsApi(`/responses/${x.id}/lead`, 'POST'), 'Added to Leads.')} className={BTN}><UserPlus className="w-4 h-4" /> Add to Leads</button>}
                    <button type="button" disabled={!!busy} onClick={() => remove(x)} aria-label="Delete this response" className={`${BTN} hover:text-red-600`}><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
                <AnswerList answers={x.answers} />
              </li>
            ))}
          </ul>
          {d.pages > 1 && <div className="flex items-center justify-end gap-2 text-xs"><button type="button" disabled={loading || d.page <= 1} onClick={() => setPage(d.page - 1)} className={BTN}>Previous</button><span>Page {d.page} of {d.pages}</span><button type="button" disabled={loading || d.page >= d.pages} onClick={() => setPage(d.page + 1)} className={BTN}>Next</button></div>}
        </>
      )}
    </div>
  );
}
