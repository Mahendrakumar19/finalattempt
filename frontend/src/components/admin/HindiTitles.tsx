'use client';

// Articles that have no Hindi title yet. The AI suggests one for each; the admin corrects, unticks or saves them.
import { useCallback, useEffect, useState } from 'react';
import { Loader2, Save, X } from 'lucide-react';
import { notify } from '@/utils/notify';

interface Title { articleId: string; title: string; titleHi: string; url: string; date: string }
type Call = (path: string, init?: { method?: string; json?: unknown }) => Promise<{ success: boolean; error?: string; data?: { titles: Title[]; left: number } }>;

const HINDI = /[\u0900-\u097F]/;
const BTN = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer disabled:cursor-default';

export default function HindiTitles({ id, title, call, onClose }: { id: string; title: string; call: Call; onClose: () => void }) {
  const [list, setList] = useState<Title[] | null>(null);
  const [left, setLeft] = useState(0);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const path = `/${encodeURIComponent(id)}/hindi-titles`;

  const suggest = useCallback(() => call(`${path}/suggest`, { method: 'POST' }).then(r => {
    if (r.success && r.data) { setList(r.data.titles); setLeft(r.data.left); setSkip(new Set()); } else setError(r.error || 'The titles could not be written.');
  }), [call, path]);
  useEffect(() => { Promise.resolve().then(suggest); }, [suggest]);

  const ready = (list || []).filter(t => !skip.has(t.articleId) && HINDI.test(t.titleHi));
  const close = () => { if (!ready.length || confirm('Close without saving these titles?')) onClose(); };
  const save = async () => {
    setSaving(true);
    const r = await call(path, { method: 'POST', json: { titles: ready.map(t => ({ articleId: t.articleId, titleHi: t.titleHi })) } });
    setSaving(false);
    if (!r.success) { notify(r.error || 'The titles could not be saved.'); return; }
    if (left > 0) { notify('Saved. Here are the next titles.'); setList(null); suggest(); return; }
    notify('Hindi titles saved. Use Make again on both Hindi PDFs, so that they get the new titles.');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-2 sm:p-6" onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Hindi titles of ${title}`} className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-4xl max-h-full flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-black text-slate-900 dark:text-white break-words">Hindi titles: {title}</h3>
            <p className="text-xs text-slate-500 mt-1">On Hindi pages, these articles still show an English title. The suggestions are written by AI, so read them and correct any that are wrong. Saved titles appear on the Hindi pages of both websites straight away.</p>
          </div>
          <button autoFocus onClick={close} aria-label="Close" className={`${BTN} text-slate-600 dark:text-slate-300`}><X size={16} /></button>
        </div>

        <div className="overflow-y-auto flex-1 min-h-40">
          {error && <p className="p-6 text-sm text-red-600">{error}</p>}
          {!list && !error && <p className="p-6 text-center text-sm text-slate-500"><Loader2 className="inline animate-spin mr-2" size={16} />Writing Hindi titles. This can take a minute.</p>}
          {list && !list.length && <p className="p-6 text-center text-sm text-slate-500">Every article has a Hindi title. If a Hindi PDF still shows English titles, use Make again.</p>}
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {!error && (list || []).map(t => (
              <li key={t.articleId} className="px-4 py-2.5 flex items-center gap-3">
                <input type="checkbox" aria-label={`Save the Hindi title of ${t.title}`} checked={!skip.has(t.articleId)} className="w-4 h-4 shrink-0"
                  onChange={() => setSkip(old => { const s = new Set(old); if (!s.delete(t.articleId)) s.add(t.articleId); return s; })} />
                <div className="flex-1 min-w-0 grid sm:grid-cols-2 gap-x-3 gap-y-1 items-center">
                  <div className="min-w-0">
                    <a href={t.url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:underline break-words">{t.title}</a>
                    <p className="text-[11px] text-slate-500">{t.date}</p>
                  </div>
                  <input lang="hi" aria-label={`Hindi title of ${t.title}`} value={t.titleHi} maxLength={250} placeholder="Type the Hindi title"
                    onChange={e => setList(old => old!.map(x => (x.articleId === t.articleId ? { ...x, titleHi: e.target.value } : x)))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm px-2.5 py-2" />
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
          {list && list.length > 0 && <span className="text-xs text-slate-500 mr-auto">{ready.length} of {list.length} will be saved{left > 0 ? `. ${left} more come after these.` : ''}</span>}
          <button disabled={!ready.length || saving} onClick={save} className={`${BTN} bg-emerald-600 hover:bg-emerald-700 text-white`}>{saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save Hindi titles</button>
        </div>
      </div>
    </div>
  );
}
