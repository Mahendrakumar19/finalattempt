'use client';

// The key line (one sentence in large type) and "Know the Term" for the articles a magazine prints in full. The AI
// drafts a few articles at a time; the admin reads, corrects and saves each one. Nothing is published before that.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, Save, X } from 'lucide-react';
import { notify } from '@/utils/notify';

interface Article { articleId: string; title: string; date: string; url: string; hindi: boolean }
interface Term { term: string; meaning: string; term_hi: string; meaning_hi: string }
interface Note { key: string; key_hi: string; terms: Term[] }
interface Draft { key: string; key_hi: string; en: string; hi: string; error?: string; busy?: 'writing' | 'saving' }
type Call = (path: string, init?: { method?: string; json?: unknown }) => Promise<{ success: boolean; error?: string; data?: unknown }>;

const HINDI = /[\u0900-\u097F]/;
const SHOWN = 5; // drafts kept ready, so that the AI does not write a hundred nobody reads
const BTN = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer disabled:cursor-default';
const PLAIN = 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200';
const EMPTY = { key: '', key_hi: '', en: '', hi: '' };
/** "Term: meaning", one on each line. */
const read = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean).map(x => { const at = x.indexOf(':'); return at < 0 ? { term: x, meaning: '' } : { term: x.slice(0, at).trim(), meaning: x.slice(at + 1).trim() }; });
const noteOf = (d: Draft, hindi: boolean): Note => {
  const en = read(d.en), hi = hindi ? read(d.hi) : [];
  return { key: d.key.trim(), key_hi: hindi ? d.key_hi.trim() : '', terms: en.map((t, i) => ({ ...t, term_hi: hi[i]?.term || '', meaning_hi: hi[i]?.meaning || '' })) };
};

export default function ArticleNotes({ id, title, call, onClose }: { id: string; title: string; call: Call; onClose: () => void }) {
  const [list, setList] = useState<Article[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saved, setSaved] = useState(0);
  const [error, setError] = useState('');
  const asked = useRef(new Set<string>());
  const path = `/${encodeURIComponent(id)}/notes`;

  const put = useCallback((articleId: string, d: Partial<Draft>) => setDrafts(old => ({ ...old, [articleId]: { ...(old[articleId] || EMPTY), ...d } })), []);
  const write = useCallback(async (ids: string[]) => {
    ids.forEach(a => put(a, { busy: 'writing', error: undefined }));
    const r = await call(`${path}/suggest`, { method: 'POST', json: { articleIds: ids } });
    const found = (r.data || {}) as Record<string, Note>;
    ids.forEach(a => {
      const n = r.success && found[a];
      put(a, n ? { key: n.key, key_hi: n.key_hi, en: n.terms.map(t => `${t.term}: ${t.meaning}`).join('\n'), hi: n.terms.map(t => `${t.term_hi}: ${t.meaning_hi}`).join('\n'), busy: undefined }
        : { busy: undefined, error: r.success ? 'The AI could not write this one without a mistake. Write it yourself, or try Write again.' : r.error || 'The text could not be written.' });
    });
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
    if (next.length) Promise.resolve().then(() => write(next.map(a => a.articleId)));
  }, [list, write]);

  const drop = (articleId: string) => setList(old => old!.filter(a => a.articleId !== articleId));
  const save = async (a: Article) => {
    const d = drafts[a.articleId];
    put(a.articleId, { busy: 'saving' });
    const r = await call(path, { method: 'POST', json: { articleId: a.articleId, note: noteOf(d, a.hindi) } });
    put(a.articleId, { busy: undefined });
    if (!r.success) { notify(r.error || 'The key line and terms could not be saved.'); return; }
    setSaved(n => n + 1);
    drop(a.articleId);
  };
  const close = () => {
    if (saved) notify(`Key line and terms added to ${saved} article${saved > 1 ? 's' : ''}. Use Make again, so that the PDFs get them too.`);
    onClose();
  };
  const area = 'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs leading-relaxed p-2.5';

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-2 sm:p-6" onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Key lines and terms for ${title}`} className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-6xl max-h-full flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-black text-slate-900 dark:text-white break-words">Key Line and Know the Term: {title}</h3>
            <p className="text-xs text-slate-500 mt-1">For the articles printed in full. The key line stands in large type at the top of the article, and the terms in a box at its end. They are written by AI, so read and correct them: one term on each line, as “Term: meaning”, in the same order in both languages. Use **two stars** around bold words. Saving puts them on both websites straight away.</p>
            {list && <p className="text-xs font-bold text-slate-700 dark:text-slate-200 mt-2">{list.length} left{saved ? `, ${saved} saved` : ''}</p>}
          </div>
          <button autoFocus onClick={close} aria-label="Close" className={`${BTN} text-slate-600 dark:text-slate-300`}><X size={16} /></button>
        </div>

        <div className="overflow-y-auto flex-1 min-h-40 p-4 space-y-4">
          {error && <p className="text-sm text-red-600">{error}</p>}
          {!list && !error && <p className="text-center text-sm text-slate-500"><Loader2 className="inline animate-spin mr-2" size={16} />Loading…</p>}
          {list && !list.length && <p className="text-center text-sm text-slate-500">No articles are left in this list.</p>}
          {(list || []).slice(0, SHOWN).map(a => {
            const d = drafts[a.articleId] || { ...EMPTY, busy: 'writing' as const };
            const n = noteOf(d, a.hindi), hiCount = a.hindi ? read(d.hi).length : n.terms.length;
            const ok = Boolean(n.key || n.terms.length) && n.terms.length <= 4 && hiCount === n.terms.length && n.terms.every(t => t.term && t.meaning && (!a.hindi || (t.term_hi && HINDI.test(t.meaning_hi)))) && (!a.hindi || !n.key || HINDI.test(n.key_hi));
            return (
              <section key={a.articleId} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-slate-900 dark:text-slate-100 hover:underline break-words">{a.title}</a>
                    <p className="text-[11px] text-slate-500">{a.date}{a.hindi ? '' : ' · This article has no Hindi text, so only the English article gets them'}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button disabled={!!d.busy} onClick={() => write([a.articleId])} className={`${BTN} ${PLAIN}`}><RefreshCw size={13} /> Write again</button>
                    <button disabled={!!d.busy} onClick={() => drop(a.articleId)} className={`${BTN} ${PLAIN}`}>Skip</button>
                    <button disabled={!!d.busy || !ok} onClick={() => save(a)} className={`${BTN} bg-emerald-600 hover:bg-emerald-700 text-white`}>{d.busy === 'saving' ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save</button>
                  </div>
                </div>
                {d.busy === 'writing' ? <p className="text-xs text-slate-500 py-6 text-center"><Loader2 className="inline animate-spin mr-2" size={14} />Writing the key line and terms…</p> : (
                  <>
                    {d.error && <p className="text-xs text-red-600 mb-2">{d.error}</p>}
                    <div className={`grid gap-2 ${a.hindi ? 'lg:grid-cols-2' : ''}`}>
                      {([['key', 'en', 'English'], ...(a.hindi ? [['key_hi', 'hi', 'Hindi']] : [])] as ['key' | 'key_hi', 'en' | 'hi', string][]).map(([key, terms, language]) => (
                        <div key={key} lang={terms} className="space-y-2">
                          <textarea rows={3} maxLength={260} placeholder={`Key line in ${language}`} aria-label={`Key line in ${language} for ${a.title}`} value={d[key]} onChange={e => put(a.articleId, { [key]: e.target.value })} className={`${area} text-sm font-semibold`} />
                          <textarea rows={7} placeholder={`Terms in ${language}: one on each line, as "Term: meaning"`} aria-label={`Terms in ${language} for ${a.title}`} value={d[terms]} onChange={e => put(a.articleId, { [terms]: e.target.value })} className={area} />
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
