'use client';

// Articles whose points have no bold subheads. The AI suggests one for each point, a few articles at a time; the
// admin reads, corrects and saves them. Saving adds the subheads and changes nothing else in the article.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, Save, X } from 'lucide-react';
import { notify } from '@/utils/notify';

interface Article { articleId: string; title: string; date: string; url: string; full: boolean }
interface Point { heading: string; text: string; label: string }
type Lang = 'en' | 'hi';
interface Draft { en: Point[]; hi: Point[]; error?: string; busy?: 'writing' | 'saving' }
type Call = (path: string, init?: { method?: string; json?: unknown }) => Promise<{ success: boolean; error?: string; data?: unknown }>;

const SHOWN = 4; // drafts kept ready, so that the AI does not write a hundred nobody reads
const BTN = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer disabled:cursor-default';
const PLAIN = 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200';
const GREEN = 'bg-emerald-600 hover:bg-emerald-700 text-white';
const EMPTY: Draft = { en: [], hi: [] };
const written = (d?: Draft) => Boolean(d && !d.busy && [...d.en, ...d.hi].some(p => p.label.trim()));

export default function PointSubheads({ id, title, call, onClose }: { id: string; title: string; call: Call; onClose: () => void }) {
  const [list, setList] = useState<Article[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saved, setSaved] = useState(0);
  const [savingAll, setSavingAll] = useState(false);
  const [error, setError] = useState('');
  const asked = useRef(new Set<string>());
  const path = `/${encodeURIComponent(id)}/subheads`;

  const put = useCallback((articleId: string, d: Partial<Draft>) => setDrafts(old => ({ ...old, [articleId]: { ...(old[articleId] || EMPTY), ...d } })), []);
  const write = useCallback(async (articleId: string) => {
    put(articleId, { busy: 'writing', error: undefined });
    const r = await call(`${path}/suggest`, { method: 'POST', json: { articleId } });
    const d = r.data as { en: Point[]; hi: Point[] } | undefined;
    put(articleId, r.success && d ? { en: d.en, hi: d.hi, busy: undefined } : { busy: undefined, error: r.error || 'The subheads could not be written.' });
  }, [call, path, put]);

  useEffect(() => {
    let gone = false;
    call(path).then(r => { if (gone) return; if (r.success) setList(r.data as Article[]); else setError(r.error || 'The list could not be loaded.'); });
    return () => { gone = true; };
  }, [call, path]);
  // As articles are saved or skipped, the next ones move up and are written
  useEffect(() => {
    const next = (list || []).slice(0, SHOWN).filter(a => !asked.current.has(a.articleId));
    next.forEach(a => asked.current.add(a.articleId));
    Promise.resolve().then(() => next.forEach(a => write(a.articleId)));
  }, [list, write]);

  const drop = (articleId: string) => setList(old => old!.filter(a => a.articleId !== articleId));
  const save = async (a: Article) => {
    const d = drafts[a.articleId];
    const strip = (ps: Point[]) => ps.map(({ text, label }) => ({ text, label }));
    put(a.articleId, { busy: 'saving', error: undefined });
    const r = await call(path, { method: 'POST', json: { articleId: a.articleId, en: strip(d.en), hi: strip(d.hi) } });
    put(a.articleId, { busy: undefined, error: r.success ? undefined : r.error || 'The subheads could not be saved.' });
    if (!r.success) return;
    setSaved(n => n + 1);
    drop(a.articleId);
  };
  const shown = (list || []).slice(0, SHOWN);
  const ready = shown.filter(a => written(drafts[a.articleId]));
  const saveAll = async () => {
    setSavingAll(true);
    for (const a of ready) await save(a);
    setSavingAll(false);
  };
  const close = () => {
    if (saved) notify(`Subheads added to ${saved} article${saved > 1 ? 's' : ''}. Use Make again, so that the PDFs get them too.`);
    onClose();
  };
  const edit = (articleId: string, lang: Lang, i: number, label: string) =>
    setDrafts(old => ({ ...old, [articleId]: { ...old[articleId], [lang]: old[articleId][lang].map((p, k) => (k === i ? { ...p, label } : p)) } }));
  const full = (list || []).filter(a => a.full).length;

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-2 sm:p-6" onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Subheads for ${title}`} className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-6xl max-h-full flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-black text-slate-900 dark:text-white break-words">Subheads: {title}</h3>
            <p className="text-xs text-slate-500 mt-1">The points of these articles have no bold subheads. The suggestions are written by AI, so read and correct them; leave a box empty for a point that needs none. Saving adds them on both websites straight away. The points themselves do not change.</p>
            {list && <p className="text-xs font-bold text-slate-700 dark:text-slate-200 mt-2">{list.length} left{full ? `, ${full} of them printed in full in the magazine (these come first)` : ''}{saved ? `. ${saved} saved` : ''}</p>}
          </div>
          <button autoFocus onClick={close} aria-label="Close" className={`${BTN} text-slate-600 dark:text-slate-300`}><X size={16} /></button>
        </div>

        <div className="overflow-y-auto flex-1 min-h-40 p-4 space-y-4">
          {error && <p className="text-sm text-red-600">{error}</p>}
          {!list && !error && <p className="text-center text-sm text-slate-500"><Loader2 className="inline animate-spin mr-2" size={16} />Loading…</p>}
          {list && !list.length && <p className="text-center text-sm text-slate-500">No articles are left in this list.</p>}
          {shown.map(a => {
            const d = drafts[a.articleId] || { ...EMPTY, busy: 'writing' as const };
            return (
              <section key={a.articleId} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-slate-900 dark:text-slate-100 hover:underline break-words">{a.title}</a>
                    <p className="text-[11px] text-slate-500">{a.date}{a.full ? ' · Printed in full' : ''}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button disabled={!!d.busy || savingAll} onClick={() => write(a.articleId)} className={`${BTN} ${PLAIN}`}><RefreshCw size={13} /> Write again</button>
                    <button disabled={!!d.busy || savingAll} onClick={() => drop(a.articleId)} className={`${BTN} ${PLAIN}`}>Skip</button>
                    <button disabled={!written(d) || savingAll} onClick={() => save(a)} className={`${BTN} ${GREEN}`}>{d.busy === 'saving' ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save</button>
                  </div>
                </div>
                {d.error && <p className="text-xs text-red-600 mb-2">{d.error}</p>}
                {d.busy === 'writing' ? <p className="text-xs text-slate-500 py-6 text-center"><Loader2 className="inline animate-spin mr-2" size={14} />Writing the subheads…</p> : (
                  <div className={`grid gap-4 ${d.hi.length && d.en.length ? 'lg:grid-cols-2' : ''}`}>
                    {(['en', 'hi'] as const).filter(lang => d[lang].length).map(lang => (
                      <ul key={lang} lang={lang} className="space-y-2">
                        {d[lang].map((p, i) => (
                          <li key={i}>
                            {p.heading !== d[lang][i - 1]?.heading && <p className="text-xs font-black text-slate-900 dark:text-white mt-2 mb-1">{p.heading}</p>}
                            <input value={p.label} maxLength={60} placeholder="No subhead" aria-label={`Subhead for: ${p.text.slice(0, 80)}`} onChange={e => edit(a.articleId, lang, i, e.target.value)}
                              className="w-full max-w-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs font-bold px-2 py-1.5" />
                            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 mt-0.5">{p.text}</p>
                          </li>
                        ))}
                      </ul>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        {shown.length > 0 && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex justify-end">
            <button disabled={!ready.length || savingAll} onClick={saveAll} className={`${BTN} ${GREEN}`}>{savingAll ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save all {ready.length || ''} shown</button>
          </div>
        )}
      </div>
    </div>
  );
}
