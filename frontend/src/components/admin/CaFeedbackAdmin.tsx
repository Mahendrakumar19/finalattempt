'use client';

// What students say about the current affairs articles and magazines: averages, counts and their suggestions.
import { useEffect, useState } from 'react';
import { Copy, Download, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { adminHeaders, warnIfRefused } from '@/utils/adminAuth';
import { notify } from '@/utils/notify';

const API = `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000'}/api/current-affairs-feedback/admin`;
interface Item { id: number; source: string; lang: string; overall: number; comment: string; name: string; mobile: string; loggedIn: boolean; createdAt: string; ratings: Record<string, number>; diagrams: string | null; length: string | null; improve: string[] }
interface Summary {
  total: number; average: number | null; overall: number[]; ratings: { key: string; average: number | null; count: number }[];
  diagrams: Record<string, number>; length: Record<string, number>; improve: { key: string; count: number }[]; listed: number; page: number; pages: number; items: Item[];
}
const SOURCES: Record<string, string> = { DAILY: 'Daily articles', WEEKLY: 'Weekly magazine', MONTHLY: 'Monthly magazine', YEARLY: 'Yearly magazine' };
const PARTS: Record<string, string> = { chapters: 'Chapter names and order', headings: 'Headings and subheadings', pib50: 'PIB-50 Orbit', aids: 'Map, key lines, Know the Term', language: 'Language', quizzes: 'Topic quizzes' };
const CHAPTERS: Record<string, string> = { POLITY: 'Polity and Governance', IR: 'International Relations', ECONOMY: 'Economy', SECURITY: 'Security and Defence', ENVIRONMENT: 'Environment and Geography', SOCIAL: 'Social Issues', SCIENCE: 'Science and Technology', CULTURE: 'History, Art and Culture', ETHICS: 'Ethics', SCHEMES: 'Schemes in News', STATE: 'State Special', PLACES: 'Places in News', PERSONALITIES: 'Personalities in News' };
const DIAGRAMS: Record<string, string> = { LESS: 'Too few', RIGHT: 'Just right', MORE: 'Too many' };
const LENGTH: Record<string, string> = { LESS: 'Too short', RIGHT: 'Just right', MORE: 'Too long' };
const BTN = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-bold disabled:opacity-50 cursor-pointer disabled:cursor-default';
const BOX = 'rounded-2xl border border-slate-200 dark:border-white/10 p-4';
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function Bars({ title, rows, most, empty }: { title: string; rows: { label: string; value: number; text: string }[]; most: number; empty?: string }) {
  return (
    <section className={BOX}>
      <h4 className="text-xs font-extrabold text-slate-900 dark:text-white mb-3">{title}</h4>
      {!rows.length && <p className="text-xs text-slate-500">{empty}</p>}
      <ul className="space-y-2">
        {rows.map(r => (
          <li key={r.label} className="text-xs">
            <div className="flex justify-between gap-2 text-slate-700 dark:text-slate-300"><span>{r.label}</span><span className="tabular-nums whitespace-nowrap">{r.text}</span></div>
            <div className="h-1.5 rounded-full bg-slate-100 dark:bg-white/10 mt-1"><div className="h-full rounded-full bg-blue-700" style={{ width: `${most ? Math.min(100, r.value / most * 100) : 0}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function CaFeedbackAdmin() {
  const [source, setSource] = useState('');
  const [days, setDays] = useState('0');
  const [comments, setComments] = useState(false);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ key: string; data: Summary | null; error: string }>({ key: '', data: null, error: '' });
  const [busy, setBusy] = useState('');

  const filter = `source=${source}&days=${days}&comments=${comments ? 1 : 0}`, key = `${filter}|${page}|${reload}`;
  useEffect(() => {
    let off = false;
    fetch(`${API}?${filter}&page=${page}`, { headers: adminHeaders() }).then(async res => {
      warnIfRefused(res.status);
      const body = await res.json().catch(() => ({}));
      if (!off) setResult(res.ok && body.success ? { key, data: body.data, error: '' } : { key, data: null, error: body.error || `Request failed (${res.status}).` });
    }).catch(() => { if (!off) setResult({ key, data: null, error: 'Could not reach the server.' }); });
    return () => { off = true; };
  }, [key, filter, page]);

  const d = result.data, loading = result.key !== key;
  const pick = (fn: () => void) => { fn(); setPage(1); };
  const link = () => `${window.location.origin}/current-affairs/feedback`;
  const copy = () => navigator.clipboard.writeText(link()).then(() => notify('The link to the form is copied. Share it with students.'), () => notify(`Copy this link: ${link()}`));
  const download = async () => {
    setBusy('csv');
    try {
      const res = await fetch(`${API}?${filter}&format=csv`, { headers: adminHeaders() });
      warnIfRefused(res.status);
      if (!res.ok) throw new Error(`Request failed (${res.status}).`);
      const url = URL.createObjectURL(await res.blob()), a = document.createElement('a');
      a.href = url; a.download = `current-affairs-feedback-${new Date().toLocaleDateString('en-CA')}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { notify((e as Error).message); } finally { setBusy(''); }
  };
  const remove = async (x: Item) => {
    if (!confirm('Delete this feedback? It cannot be brought back.')) return;
    setBusy(`d${x.id}`);
    try {
      const res = await fetch(`${API}/${x.id}`, { method: 'DELETE', headers: adminHeaders() });
      warnIfRefused(res.status);
      if (!res.ok) notify((await res.json().catch(() => ({}))).error || 'It could not be deleted.');
      setReload(n => n + 1);
    } catch { notify('Could not reach the server.'); } finally { setBusy(''); }
  };
  const select = 'px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-800 text-xs';
  const choice = (words: Record<string, string>, counts: Record<string, number>) => Object.keys(words).map(k => ({ label: words[k], value: counts[k] || 0, text: String(counts[k] || 0) }));
  const sum = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-5 rounded-3xl shadow-xs space-y-4">
      <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-3">
        <div>
          <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">Current affairs feedback</h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">What students say about the articles and magazines. Names and numbers are optional and not verified.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="What they read" value={source} onChange={e => pick(() => setSource(e.target.value))} className={select}><option value="">All</option>{Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select aria-label="Period" value={days} onChange={e => pick(() => setDays(e.target.value))} className={select}><option value="0">All time</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select>
          <button type="button" onClick={copy} className={BTN}><Copy className="w-4 h-4" /> Copy form link</button>
          <button type="button" onClick={download} disabled={!!busy || !d?.total} className={BTN}>{busy === 'csv' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} CSV</button>
          <button type="button" onClick={() => setReload(n => n + 1)} aria-label="Refresh" className={BTN}><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
        </div>
      </div>
      {result.error && <p className="text-xs text-red-600">{result.error}</p>}
      {d && !d.total && <p className="text-sm text-slate-500 text-center py-8">No feedback here yet. Copy the form link and share it with students.</p>}
      {d && d.total > 0 && (
        <>
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
            <Bars title={`Overall: ${d.average} out of 5, from ${d.total} ${d.total === 1 ? 'student response' : 'student responses'}`} most={d.total} rows={[5, 4, 3, 2, 1].map(n => ({ label: `${n} out of 5`, value: d.overall[n - 1], text: String(d.overall[n - 1]) }))} />
            <Bars title="Average for each part, out of 5" most={5} rows={d.ratings.map(r => ({ label: PARTS[r.key] || r.key, value: r.average || 0, text: r.average === null ? 'No answers' : `${r.average} (${r.count})` }))} />
            <Bars title="Chapters that should be better" most={d.improve[0]?.count || 0} rows={d.improve.map(r => ({ label: CHAPTERS[r.key] || r.key, value: r.count, text: String(r.count) }))} empty="No chapter was chosen." />
            <Bars title="Diagrams and flowcharts" most={sum(d.diagrams)} rows={choice(DIAGRAMS, d.diagrams)} />
            <Bars title="Length of the articles" most={sum(d.length)} rows={choice(LENGTH, d.length)} />
          </div>
          <div className="flex items-center justify-between gap-2 pt-2">
            <h4 className="text-xs font-extrabold text-slate-900 dark:text-white">Responses ({d.listed})</h4>
            <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={comments} onChange={e => pick(() => setComments(e.target.checked))} className="w-4 h-4" /> Only with a suggestion</label>
          </div>
          <ul className="space-y-2">
            {d.items.map(x => (
              <li key={x.id} className={`${BOX} text-xs`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-slate-600 dark:text-slate-400"><b className="text-slate-900 dark:text-white">{x.overall} out of 5</b> · {SOURCES[x.source] || x.source} · {x.name || 'No name'}{x.mobile && <> · <a href={`tel:+91${x.mobile}`} className="hover:underline tabular-nums">{x.mobile}</a></>}{x.loggedIn ? ' · Logged in' : ''} · {when(x.createdAt)}</p>
                  <button type="button" disabled={!!busy} onClick={() => remove(x)} aria-label="Delete this feedback" className="p-1.5 rounded-md text-slate-500 hover:text-red-600 cursor-pointer shrink-0"><Trash2 className="w-4 h-4" /></button>
                </div>
                {x.comment && <p className="text-sm text-slate-900 dark:text-white whitespace-pre-line break-words mt-2">{x.comment}</p>}
                <p className="text-slate-500 mt-2">{[
                  ...Object.entries(x.ratings).map(([k, n]) => `${PARTS[k] || k}: ${n}`), x.diagrams && `Diagrams: ${DIAGRAMS[x.diagrams]}`, x.length && `Length: ${LENGTH[x.length]}`,
                  x.improve.length > 0 && `Better: ${x.improve.map(k => CHAPTERS[k] || k).join(', ')}`,
                ].filter(Boolean).join(' · ')}</p>
              </li>
            ))}
          </ul>
          {d.pages > 1 && (
            <div className="flex items-center justify-end gap-2 text-xs">
              <button type="button" disabled={loading || d.page <= 1} onClick={() => setPage(d.page - 1)} className={BTN}>Previous</button>
              <span>Page {d.page} of {d.pages}</span>
              <button type="button" disabled={loading || d.page >= d.pages} onClick={() => setPage(d.page + 1)} className={BTN}>Next</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
