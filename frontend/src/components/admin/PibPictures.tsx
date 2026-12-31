'use client';

// Articles written from a PIB release without its infographics. The AI goes through the releases and picks the useful
// ones; the admin looks at each picture, chooses its place and saves. Nothing reaches the website before that.
import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw, Save, X } from 'lucide-react';
import { notify } from '@/utils/notify';

interface Article { articleId: string; title: string; date: string; url: string; hindi: boolean; sections: string[] }
interface Picture { url: string; alt: string; section: number; hindi: boolean; on: boolean }
interface Found { pictures: Picture[]; error?: string; busy?: 'looking' | 'saving' }
type Call = (path: string, init?: { method?: string; json?: unknown }) => Promise<{ success: boolean; error?: string; data?: unknown }>;

const READY = 5; // articles kept ready to review; the search goes on as they are saved or skipped
const AT_ONCE = 2;
const BTN = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer disabled:cursor-default';
const PLAIN = 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200';

export default function PibPictures({ id, title, call, onClose }: { id: string; title: string; call: Call; onClose: () => void }) {
  const [list, setList] = useState<Article[] | null>(null);
  const [found, setFound] = useState<Record<string, Found>>({});
  const [total, setTotal] = useState(0);
  const [none, setNone] = useState(0);
  const [saved, setSaved] = useState(0);
  const [error, setError] = useState('');
  const path = `/${encodeURIComponent(id)}/pib-pictures`;

  const put = useCallback((articleId: string, d: Partial<Found>) => setFound(old => ({ ...old, [articleId]: { ...(old[articleId] || { pictures: [] }), ...d } })), []);
  const drop = useCallback((articleId: string) => setList(old => old!.filter(a => a.articleId !== articleId)), []);
  const look = useCallback(async (articleId: string) => {
    put(articleId, { busy: 'looking', error: undefined, pictures: [] });
    const r = await call(`${path}/suggest`, { method: 'POST', json: { articleId } });
    if (!r.success) { put(articleId, { busy: undefined, error: r.error || 'The pictures could not be looked for.' }); return; }
    const pictures = (r.data as Omit<Picture, 'on'>[]).map(p => ({ ...p, on: true }));
    put(articleId, { busy: undefined, pictures });
    if (!pictures.length) { setNone(n => n + 1); drop(articleId); }
  }, [call, drop, path, put]);

  useEffect(() => {
    let gone = false;
    call(path).then(r => {
      if (gone) return;
      if (r.success) { setList(r.data as Article[]); setTotal((r.data as Article[]).length); } else setError(r.error || 'The list could not be loaded.');
    });
    return () => { gone = true; };
  }, [call, path]);

  const asked = (list || []).filter(a => found[a.articleId]);
  const looking = asked.filter(a => found[a.articleId].busy === 'looking').length;
  const next = (list || []).filter(a => !found[a.articleId]).slice(0, Math.max(0, Math.min(AT_ONCE - looking, READY - asked.length))).map(a => a.articleId).join('\n');
  useEffect(() => {
    if (next) Promise.resolve().then(() => next.split('\n').forEach(look));
  }, [next, look]);

  const save = async (a: Article) => {
    put(a.articleId, { busy: 'saving' });
    const pictures = found[a.articleId].pictures.filter(p => p.on).map(({ url, section }) => ({ url, section }));
    const r = await call(path, { method: 'POST', json: { articleId: a.articleId, pictures } });
    put(a.articleId, { busy: undefined });
    if (!r.success) { notify(r.error || 'The pictures could not be saved.'); return; }
    setSaved(n => n + 1);
    drop(a.articleId);
  };
  const change = (articleId: string, url: string, d: Partial<Picture>) => put(articleId, { pictures: found[articleId].pictures.map(p => (p.url === url ? { ...p, ...d } : p)) });
  const close = () => {
    if (saved) notify(`PIB pictures added to ${saved} article${saved > 1 ? 's' : ''}. Use Make again, so that the PDFs get them too.`);
    onClose();
  };
  const waiting = (list || []).filter(a => !found[a.articleId]).length + looking;
  const shown = asked.filter(a => found[a.articleId].busy !== 'looking');
  const failed = shown.filter(a => found[a.articleId].error).length;

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-2 sm:p-6" onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <div role="dialog" aria-modal="true" aria-label={`PIB pictures for ${title}`} className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-6xl max-h-full flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-black text-slate-900 dark:text-white break-words">PIB pictures: {title}</h3>
            <p className="text-xs text-slate-500 mt-1">AI looks through the PIB releases of these articles for useful infographics. Check that each one fits its article, untick those you do not want, and save. Saving puts them after the chosen section on both websites straight away, with “Source: PIB” below.</p>
            {list && total > 0 && <p role="status" className="text-xs font-bold text-slate-700 dark:text-slate-200 mt-2">{total - waiting - failed} of {total} articles checked{none ? `, ${none} without a useful picture` : ''}{saved ? `, ${saved} saved` : ''}</p>}
          </div>
          <button autoFocus onClick={close} aria-label="Close" className={`${BTN} text-slate-600 dark:text-slate-300`}><X size={16} /></button>
        </div>

        <div className="overflow-y-auto flex-1 min-h-40 p-4 space-y-4">
          {error && <p className="text-sm text-red-600">{error}</p>}
          {!list && !error && <p className="text-center text-sm text-slate-500"><Loader2 className="inline animate-spin mr-2" size={16} />Loading…</p>}
          {list && !list.length && <p className="text-center text-sm text-slate-500">All articles are checked. Nothing is left in this list.</p>}
          {shown.map(a => {
            const d = found[a.articleId];
            return (
              <section key={a.articleId} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-slate-900 dark:text-slate-100 hover:underline break-words">{a.title}</a>
                    <p className="text-[11px] text-slate-500">{a.date}{a.hindi ? '' : ' · The Hindi text has no sections, so only the English article gets the pictures'}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {d.error && <button disabled={!!d.busy} onClick={() => look(a.articleId)} className={`${BTN} ${PLAIN}`}><RefreshCw size={13} /> Look again</button>}
                    <button disabled={!!d.busy} onClick={() => drop(a.articleId)} className={`${BTN} ${PLAIN}`}>Skip</button>
                    {!d.error && <button disabled={!!d.busy || !d.pictures.some(p => p.on)} onClick={() => save(a)} className={`${BTN} bg-emerald-600 hover:bg-emerald-700 text-white`}>{d.busy === 'saving' ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save</button>}
                  </div>
                </div>
                {d.error && <p className="text-xs text-red-600">{d.error}</p>}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {d.pictures.map(p => (
                    <div key={p.url} className={`rounded-lg border p-2 ${p.on ? 'border-emerald-500' : 'border-slate-200 dark:border-slate-800 opacity-60'}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <a href={p.url} target="_blank" rel="noopener noreferrer" title="Open the full picture"><img src={p.url} alt={p.alt} className="w-full h-auto rounded" /></a>
                      <label className="flex items-start gap-2 mt-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                        <input type="checkbox" checked={p.on} disabled={!!d.busy} onChange={e => change(a.articleId, p.url, { on: e.target.checked })} className="mt-0.5" />
                        <span>{p.alt}{p.hindi ? ' (Hindi article only)' : ''}</span>
                      </label>
                      <label className="block mt-2 text-[11px] text-slate-500">After the section
                        <select value={p.section} disabled={!!d.busy || !p.on} onChange={e => change(a.articleId, p.url, { section: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs p-1.5">
                          {a.sections.map((s, i) => <option key={i} value={i + 1}>{s}</option>)}
                        </select>
                      </label>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
          {waiting > 0 && !error && <p className="text-center text-xs text-slate-500">{looking > 0 ? <><Loader2 className="inline animate-spin mr-2" size={14} />Looking through the PIB releases…</> : 'Save or skip some of these, and the search goes on.'}</p>}
        </div>
      </div>
    </div>
  );
}
