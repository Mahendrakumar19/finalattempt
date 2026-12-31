'use client';

// "PIB-50 Orbit": the first chapter of the magazine, with each important PIB news in 3 to 4 lines. The AI drafts them
// from the PIB articles of the compilation; the admin corrects, unticks, swaps or adds news. Only the ticked ones are saved and printed.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Plus, RefreshCw, Save, X } from 'lucide-react';
import { notify } from '@/utils/notify';

interface Fact { key: number; en: string; hi: string; articleId: string; title: string; url: string; score: number; on: boolean }
type Raw = Omit<Fact, 'key' | 'on'>;
interface Opened { version: string; target: number; articles: number; parts: number; facts: Raw[] }
type Call = (path: string, init?: { method?: string; json?: unknown }) => Promise<{ success: boolean; error?: string; data?: unknown }>;

const HINDI = /[\u0900-\u097F]/;
const MAX = 60;
const BTN = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer disabled:cursor-default';
const PLAIN = 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200';
const ICON = 'p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer disabled:cursor-default';

const label = (s: string) => /^\*\*(.+?):?\*\*/.exec(s)?.[1].toLowerCase() || s;
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 3 || /\d\d/.test(w)));
const shared = (a: Set<string>, b: Set<string>) => [...a].filter(w => b.has(w)).length;
/** Two entries on the same news. When their labels share a word, less of the text has to match. */
const alike = (a: string, b: string) => {
  const x = words(a), y = words(b), same = shared(x, y) / Math.min(x.size, y.size);
  return label(a) === label(b) || same >= (shared(words(label(a)), words(label(b))) ? 0.28 : 0.5);
};

/** The best facts first: no two alike, and at most two from one article until every article had its turn. */
function choose(all: Raw[], target: number): Raw[] {
  const kept: Raw[] = [];
  for (const f of [...all].sort((a, b) => b.score - a.score)) if (!kept.some(k => alike(k.en, f.en))) kept.push(f);
  const used = new Map<string, number>(), first: Raw[] = [], rest: Raw[] = [];
  for (const f of kept) {
    const n = used.get(f.articleId) || 0;
    used.set(f.articleId, n + 1);
    (n < 2 && first.length < target ? first : rest).push(f);
  }
  return [...first, ...rest];
}

export default function PibFacts({ id, title, call, onClose }: { id: string; title: string; call: Call; onClose: () => void }) {
  const [info, setInfo] = useState<Opened | null>(null);
  const [facts, setFacts] = useState<Fact[]>([]);
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [changed, setChanged] = useState(false);
  const nextKey = useRef(0);
  const gone = useRef(false);
  const path = `/${encodeURIComponent(id)}/pib-facts`;

  const show = useCallback((list: Raw[], on: number) => setFacts(list.map((f, i) => ({ ...f, key: nextKey.current++, on: i < on }))), []);

  const write = useCallback(async (o: Opened) => {
    setError('');
    setProgress({ done: 0, of: o.parts });
    const all: Raw[] = [];
    let failed = '', next = 0, missed = 0;
    // Two requests at a time: the free AI keys allow only a few a minute
    await Promise.all([0, 1].map(async () => {
      while (next < o.parts && !gone.current) {
        const part = next++;
        let r = await call(`${path}/suggest`, { method: 'POST', json: { part } });
        if (!r.success && !gone.current) r = await call(`${path}/suggest`, { method: 'POST', json: { part } });
        if (r.success) { const d = r.data as { facts: Raw[]; left: number }; all.push(...d.facts); missed += d.left; } else failed = r.error || 'Some news could not be written.';
        setProgress(p => p && { ...p, done: p.done + 1 });
      }
    }));
    if (gone.current) return;
    setProgress(null);
    if (all.length) { show(choose(all, o.target), o.target); setChanged(true); }
    if (missed && !failed && all.length) notify(`${missed} of ${o.articles} articles could not be written without a mistake and were left out. Add them yourself if you need them.`);
    if (failed) setError(all.length ? `Not every article could be read, so some news may be missing. ${failed}` : failed);
  }, [call, path, show]);

  useEffect(() => {
    gone.current = false;
    call(path).then(r => {
      if (gone.current) return;
      if (!r.success) { setError(r.error || 'The PIB news could not be loaded.'); return; }
      const o = r.data as Opened;
      setInfo(o);
      if (o.facts.length) show(o.facts.map(f => ({ ...f, score: 0 })), o.facts.length); else if (o.parts) write(o);
    });
    return () => { gone.current = true; };
  }, [call, path, show, write]);

  const chosen = facts.filter(f => f.on);
  const bad = chosen.filter(f => f.en.trim().length < 10 || !HINDI.test(f.hi)).length;
  const edit = (key: number, d: Partial<Fact>) => { setChanged(true); setFacts(old => old.map(f => (f.key === key ? { ...f, ...d } : f))); };
  const move = (i: number, by: number) => { setChanged(true); setFacts(old => { const l = [...old]; [l[i], l[i + by]] = [l[i + by], l[i]]; return l; }); };
  const close = () => { if (saving) return; if (!changed || confirm('Close without saving this news?')) onClose(); };
  const again = () => { if (info && (!facts.length || confirm('Write all the news again? What is shown here will be replaced. Saved news stays in the magazine until you save again.'))) write(info); };
  const save = async () => {
    if (!info || (!chosen.length && !confirm('Nothing is ticked. Take this chapter out of the magazine?'))) return;
    setSaving(true);
    const r = await call(path, { method: 'POST', json: { version: info.version, facts: chosen.map(({ en, hi, articleId }) => ({ en, hi, articleId })) } });
    setSaving(false);
    if (!r.success) { notify(r.error || 'The PIB news could not be saved.'); return; }
    notify(chosen.length ? `${chosen.length} PIB news saved. The PDFs are being made again with this chapter; a PDF you uploaded yourself stays as it is.` : 'The chapter is taken out. The PDFs are being made again.');
    onClose();
  };
  const area = 'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs leading-relaxed p-2';

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-2 sm:p-6" onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <div role="dialog" aria-modal="true" aria-label={`PIB news for ${title}`} className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-6xl max-h-full flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-black text-slate-900 dark:text-white break-words">PIB-{chosen.length || info?.target || 50} Orbit: {title}</h3>
            <p className="text-xs text-slate-500 mt-1">The first chapter of the magazine: each important PIB news of this period in 3 to 4 lines, written by AI from the articles of this compilation. Read and correct each one, and untick those you do not want. Use **two stars** around bold words. Unticked news at the end is spare.</p>
          </div>
          <button autoFocus onClick={close} aria-label="Close" className={`${BTN} text-slate-600 dark:text-slate-300`}><X size={16} /></button>
        </div>

        <div className="overflow-y-auto flex-1 min-h-40 p-4">
          {error && <p className="text-sm text-red-600 mb-3">{error}</p>}
          {!info && !error && <p className="text-center text-sm text-slate-500"><Loader2 className="inline animate-spin mr-2" size={16} />Loading…</p>}
          {progress && <p className="text-center text-sm text-slate-500"><Loader2 className="inline animate-spin mr-2" size={16} />Writing {info?.articles} PIB news in brief: {progress.done} of {progress.of} groups done.</p>}
          {info && !info.parts && !facts.length && <p className="text-center text-sm text-slate-500">This compilation has no articles based on PIB news. You can add news yourself.</p>}
          {!progress && (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {facts.map((f, i) => (
                <li key={f.key} className={`py-3 flex items-start gap-2 ${f.on ? '' : 'opacity-60'}`}>
                  <label className="flex items-center gap-1.5 pt-2 w-12 shrink-0 text-xs font-bold text-slate-600 dark:text-slate-300">
                    <input type="checkbox" checked={f.on} onChange={() => edit(f.key, { on: !f.on })} aria-label={`Print news ${i + 1}`} className="w-4 h-4" />
                    {f.on ? facts.slice(0, i + 1).filter(x => x.on).length : ''}
                  </label>
                  <div className="flex-1 min-w-0">
                    <div className="grid gap-2 lg:grid-cols-2">
                      <textarea rows={8} maxLength={700} placeholder="English" aria-label={`News ${i + 1} in English`} value={f.en} onChange={e => edit(f.key, { en: e.target.value })} className={area} />
                      <textarea rows={8} maxLength={700} placeholder="Hindi" lang="hi" aria-label={`News ${i + 1} in Hindi`} value={f.hi} onChange={e => edit(f.key, { hi: e.target.value })} className={area} />
                    </div>
                    {f.url && <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-slate-500 hover:underline break-words">From: {f.title}</a>}
                  </div>
                  <div className="flex flex-col shrink-0">
                    <button disabled={!i} onClick={() => move(i, -1)} aria-label={`Move news ${i + 1} up`} className={ICON}><ArrowUp size={14} /></button>
                    <button disabled={i === facts.length - 1} onClick={() => move(i, 1)} aria-label={`Move news ${i + 1} down`} className={ICON}><ArrowDown size={14} /></button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {info && !progress && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
            <span className={`text-xs mr-auto ${chosen.length > MAX || bad ? 'text-red-600' : 'text-slate-500'}`}>
              {chosen.length} ticked{chosen.length > MAX ? `. The most is ${MAX}.` : bad ? `. Text in both languages is missing in ${bad}.` : ''}
            </span>
            <button disabled={saving} onClick={() => { setChanged(true); setFacts(old => [{ key: nextKey.current++, en: '', hi: '', articleId: '', title: '', url: '', score: 0, on: true }, ...old]); }} className={`${BTN} ${PLAIN}`}><Plus size={13} /> Add a news item</button>
            {!!info.parts && <button disabled={saving} onClick={again} className={`${BTN} ${PLAIN}`}><RefreshCw size={13} /> Write again</button>}
            <button disabled={saving || !changed || chosen.length > MAX || !!bad} onClick={save} className={`${BTN} bg-emerald-600 hover:bg-emerald-700 text-white`}>{saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save {chosen.length || ''} news</button>
          </div>
        )}
      </div>
    </div>
  );
}
