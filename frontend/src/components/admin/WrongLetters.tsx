'use client';

// Words of published articles with letters of another script in them, a mistake of the AI. It suggests the right
// words here; the admin corrects, unticks or saves them.
import { useCallback, useEffect, useState } from 'react';
import { Loader2, Save, X } from 'lucide-react';
import { notify } from '@/utils/notify';

interface Piece { articleId: string; title: string; date: string; url: string; field: string; text: string; line: string; fixed: string }
type Call = (path: string, init?: { method?: string; json?: unknown }) => Promise<{ success: boolean; error?: string; data?: unknown }>;

/** Letters of other scripts; the same list as STRAY_SCRIPT on the server. */
const STRAY = /[\u0400-\u04FF\u0590-\u06FF\u0980-\u0E7F\u3001-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uFB50-\uFDFF\uFE70-\uFEFC]/;
const BTN = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer disabled:cursor-default';
const key = (p: Piece) => `${p.articleId}|${p.field}|${p.text}`;

export default function WrongLetters({ call, onClose }: { call: Call; onClose: () => void }) {
  const [list, setList] = useState<Piece[] | null>(null);
  const [left, setLeft] = useState(0);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const suggest = useCallback(() => call('/wrong-letters/suggest', { method: 'POST' }).then(r => {
    const d = r.data as { pieces: Piece[]; left: number } | undefined;
    if (r.success && d) { setList(d.pieces); setLeft(d.left); setSkip(new Set()); } else setError(r.error || 'The corrections could not be written.');
  }), [call]);
  useEffect(() => { Promise.resolve().then(suggest); }, [suggest]);

  const ready = (list || []).filter(p => !skip.has(key(p)) && p.fixed.trim() && !STRAY.test(p.fixed));
  const close = () => { if (saving) return; if (!ready.length || confirm('Close without saving these corrections?')) onClose(); };
  const save = async () => {
    setSaving(true);
    const r = await call('/wrong-letters', { method: 'POST', json: { fixes: ready.map(({ articleId, field, text, fixed }) => ({ articleId, field, text, fixed })) } });
    setSaving(false);
    if (!r.success) { notify(r.error || 'The corrections could not be saved.'); return; }
    if (left > 0) { notify('Saved. Here are the next ones.'); setList(null); suggest(); return; }
    notify('The words are corrected on both websites. Use Make again, so that the PDFs get them too.');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-2 sm:p-6" onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <div role="dialog" aria-modal="true" aria-label="Words with wrong letters" className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-4xl max-h-full flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-black text-slate-900 dark:text-white">Words with wrong letters</h3>
            <p className="text-xs text-slate-500 mt-1">These published articles have letters of another language, such as Urdu or Bengali, inside a word. The wrong word is marked in red in its line, and the box below has the corrected part of that line. Read each one before you save.</p>
          </div>
          <button autoFocus onClick={close} aria-label="Close" className={`${BTN} text-slate-600 dark:text-slate-300`}><X size={16} /></button>
        </div>

        <div className="overflow-y-auto flex-1 min-h-40">
          {error && <p className="p-6 text-sm text-red-600">{error}</p>}
          {!list && !error && <p className="p-6 text-center text-sm text-slate-500"><Loader2 className="inline animate-spin mr-2" size={16} />Correcting the words. This can take half a minute.</p>}
          {list && !list.length && <p className="p-6 text-center text-sm text-slate-500">No wrong letters are left.</p>}
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {!error && (list || []).map(p => (
              <li key={key(p)} className="px-4 py-3 flex items-start gap-3">
                <input type="checkbox" aria-label={`Save the correction in ${p.title}`} checked={!skip.has(key(p))} className="w-4 h-4 mt-0.5 shrink-0"
                  onChange={() => setSkip(old => { const s = new Set(old); if (!s.delete(key(p))) s.add(key(p)); return s; })} />
                <div className="flex-1 min-w-0">
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:underline break-words">{p.title}</a>
                  <p className="text-[11px] text-slate-500">{p.date} · {p.field.endsWith('_hi') ? 'Hindi' : 'English'} {p.field.startsWith('title') ? 'title' : p.field.startsWith('summary') ? 'summary' : 'text'}</p>
                  <p lang="hi" className="text-sm text-slate-700 dark:text-slate-300 my-1.5 break-words">
                    {p.line.split(/(\s+)/).map((w, i) => (STRAY.test(w) ? <mark key={i} className="bg-red-100 text-red-700 rounded px-0.5">{w}</mark> : w))}
                  </p>
                  <textarea lang="hi" rows={p.fixed.length > 110 ? 3 : 1} aria-label={`Corrected text in ${p.title}`} value={p.fixed}
                    onChange={e => setList(old => old!.map(x => (key(x) === key(p) ? { ...x, fixed: e.target.value } : x)))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm px-2.5 py-2" />
                  {STRAY.test(p.fixed) && <p className="text-[11px] text-red-600 mt-1">This still has a wrong letter. Type the word again to save it.</p>}
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
          {list && list.length > 0 && <span className="text-xs text-slate-500 mr-auto">{ready.length} of {list.length} will be saved{left > 0 ? `. ${left} more come after these.` : ''}</span>}
          <button disabled={!ready.length || saving} onClick={save} className={`${BTN} bg-emerald-600 hover:bg-emerald-700 text-white`}>{saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save corrections</button>
        </div>
      </div>
    </div>
  );
}
