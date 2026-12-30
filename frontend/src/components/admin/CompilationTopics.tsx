'use client';

// Which articles go in a compilation magazine, in which chapter, and how much of each. The system suggests;
// what is chosen here wins. Saving makes the PDFs of both sites again, and nothing changes for readers until approval.
import { useEffect, useMemo, useState } from 'react';
import { Loader2, RotateCcw, Save, X } from 'lucide-react';
import { notify } from '@/utils/notify';

type Mode = 'FULL' | 'SHORT' | 'SKIP';
interface Topic {
  articleId: string; subject: string; mode: Mode; suggested: { subject: string; mode: Mode };
  title: string; url: string; date: string; duplicateTitle: string | null;
}
type Call = (path: string, init?: { method?: string; json?: unknown }) => Promise<{ success: boolean; error?: string; data?: { version: string; type: string; topics: Topic[] } }>;

const CHAPTERS: [string, string][] = [
  ['POLITY', 'Polity and Governance Orbit'], ['IR', 'International Relations Orbit'], ['ECONOMY', 'Economy Orbit'], ['SECURITY', 'Security and Defence Orbit'],
  ['ENVIRONMENT', 'Environment and Geography Orbit'], ['SOCIAL', 'Social Issues Orbit'], ['SCIENCE', 'Science and Technology Orbit'], ['CULTURE', 'History, Art and Culture Orbit'],
  ['ETHICS', 'Ethics Orbit'], ['SCHEMES', 'Schemes in News Orbit'], ['STATE', 'State Special Orbit'], ['PLACES', 'Places in News Orbit'], ['PERSONALITIES', 'Personalities in News Orbit'],
];
const DIGEST = 'DIGEST';
const MODE_NAME: Record<Mode, string> = { FULL: 'Full', SHORT: 'Short', SKIP: 'Leave out' };
const ORDER: Mode[] = ['FULL', 'SHORT', 'SKIP'];
const FIELD = 'rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs px-2 py-1.5';
const BTN = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer disabled:cursor-default';

export default function CompilationTopics({ id, title, call, onClose, onSaved }: { id: string; title: string; call: Call; onClose: () => void; onSaved: () => void }) {
  const [version, setVersion] = useState('');
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [edits, setEdits] = useState<Record<string, { subject: string; mode: Mode }>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [chapter, setChapter] = useState('ALL');
  const [mode, setMode] = useState<'ALL' | Mode>('ALL');
  const [search, setSearch] = useState('');
  const path = `/${encodeURIComponent(id)}/topics`;

  useEffect(() => {
    let gone = false;
    call(path).then(r => {
      if (gone) return;
      if (r.success && r.data) { setTopics(r.data.topics); setVersion(r.data.version); } else setError(r.error || 'The list could not be loaded.');
    });
    return () => { gone = true; };
  }, [call, path]);

  const now = useMemo(() => (topics || []).map(t => ({ ...t, saved: t.mode, ...edits[t.articleId] })), [topics, edits]);
  const changed = Object.keys(edits).length;
  const totals = ORDER.map(m => now.filter(t => t.mode === m).length);
  // Measured on a real month: a full article takes about 1.6 pages, and nine or ten shorts fit on one
  const pages = Math.round(4 + totals[0] * 1.6 + totals[1] / 9.5);
  const words = search.trim().toLowerCase();
  const shown = now.filter(t => (chapter === 'ALL' || t.subject === chapter) && (mode === 'ALL' || t.mode === mode) && (!words || t.title.toLowerCase().includes(words)))
    // By the saved length, so a row does not jump away while it is being changed
    .sort((a, b) => ORDER.indexOf(a.saved) - ORDER.indexOf(b.saved));

  const set = (t: Topic, change: Partial<{ subject: string; mode: Mode }>) => setEdits(old => {
    const saved = topics!.find(x => x.articleId === t.articleId)!;
    const value = { subject: t.subject, mode: t.mode, ...change };
    const next = { ...old, [t.articleId]: value };
    if (value.subject === saved.subject && value.mode === saved.mode) delete next[t.articleId];
    return next;
  });

  const close = () => { if (!changed || confirm('Close without saving your changes?')) onClose(); };
  const save = async () => {
    setSaving(true);
    const changes = now.filter(t => edits[t.articleId]).map(t => ({
      articleId: t.articleId,
      subject: t.subject === t.suggested.subject ? null : t.subject,
      mode: t.mode === t.suggested.mode ? null : t.mode,
    }));
    const r = await call(path, { method: 'POST', json: { version, changes } });
    setSaving(false);
    if (!r.success) { notify(r.error || 'The topics could not be saved.'); return; }
    notify('Saved. The PDFs are being made again. Check them before you approve.');
    onSaved();
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-2 sm:p-6" onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Topics of ${title}`} className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-5xl max-h-full flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-black text-slate-900 dark:text-white break-words">Topics: {title}</h3>
              <p className="text-xs text-slate-500 mt-1">Full prints the whole article. Short prints a few lines under News in Shorts. The same choices apply to both sites and both languages.</p>
            </div>
            <button autoFocus onClick={close} aria-label="Close" className={`${BTN} text-slate-600 dark:text-slate-300`}><X size={16} /></button>
          </div>
          {topics && (
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <select aria-label="Chapter" value={chapter} onChange={e => setChapter(e.target.value)} className={FIELD}>
                <option value="ALL">All chapters</option>
                {[...CHAPTERS, [DIGEST, 'Daily short news'] as [string, string]].map(([k, name]) => <option key={k} value={k}>{name} ({now.filter(t => t.subject === k).length})</option>)}
              </select>
              <select aria-label="Length" value={mode} onChange={e => setMode(e.target.value as 'ALL' | Mode)} className={FIELD}>
                <option value="ALL">Any length</option>
                {ORDER.map((m, i) => <option key={m} value={m}>{MODE_NAME[m]} ({totals[i]})</option>)}
              </select>
              <input aria-label="Search titles" placeholder="Search titles" value={search} onChange={e => setSearch(e.target.value)} className={`${FIELD} flex-1 min-w-32`} />
              <span className="text-xs text-slate-600 dark:text-slate-300">{totals[0]} full, {totals[1]} short, {totals[2]} left out. About {pages} pages.</span>
            </div>
          )}
        </div>

        <div className="overflow-y-auto flex-1 min-h-40">
          {error && <p className="p-6 text-sm text-red-600">{error}</p>}
          {!topics && !error && <p className="p-6 text-center text-sm text-slate-500"><Loader2 className="inline animate-spin mr-2" size={16} />Loading…</p>}
          {topics && !shown.length && <p className="p-6 text-center text-sm text-slate-500">No articles match.</p>}
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {shown.map(t => (
              <li key={t.articleId} className={`px-4 py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2 ${edits[t.articleId] ? 'bg-amber-50 dark:bg-amber-500/10' : ''}`}>
                <div className="w-full sm:w-auto sm:flex-1 min-w-0">
                  <a href={t.url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:underline break-words">{t.title}</a>
                  <p className="text-[11px] text-slate-500">{t.date}{t.duplicateTitle ? ` · Same news as: ${t.duplicateTitle}` : ''}</p>
                </div>
                {t.subject === DIGEST ? <span className="text-xs text-slate-500 sm:w-48">Daily short news</span> : (
                  <select aria-label={`Chapter of ${t.title}`} value={t.subject} onChange={e => set(t, { subject: e.target.value })} className={`${FIELD} sm:w-48`}>
                    {CHAPTERS.map(([k, name]) => <option key={k} value={k}>{name}</option>)}
                  </select>
                )}
                <div role="group" aria-label={`Length of ${t.title}`} className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden shrink-0">
                  {ORDER.filter(m => t.subject !== DIGEST || m !== 'FULL').map(m => (
                    <button key={m} aria-pressed={t.mode === m} onClick={() => set(t, { mode: m })}
                      className={`px-2.5 py-1.5 text-xs font-bold cursor-pointer ${t.mode === m ? (m === 'SKIP' ? 'bg-slate-600 text-white' : 'bg-blue-700 text-white') : 'text-slate-700 dark:text-slate-300'}`}>{MODE_NAME[m]}</button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
          <span className="text-xs text-slate-500 mr-auto">{changed ? `${changed} changed` : 'No changes'}</span>
          <button disabled={!changed || saving} onClick={() => setEdits({})} className={`${BTN} border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200`}><RotateCcw size={13} /> Undo changes</button>
          <button disabled={!changed || saving} onClick={save} className={`${BTN} bg-emerald-600 hover:bg-emerald-700 text-white`}>{saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save and make PDFs</button>
        </div>
      </div>
    </div>
  );
}
