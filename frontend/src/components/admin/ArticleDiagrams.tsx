'use client';

// Flowcharts, tables and timelines for the articles a magazine prints in full without one. The AI drafts a few articles
// at a time; the admin sees each diagram as readers will, corrects its text and saves it. Nothing is published before that.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Pencil, RefreshCw, Save, Trash2, X } from 'lucide-react';
import { notify } from '@/utils/notify';

interface Article { articleId: string; title: string; date: string; url: string; hindi: boolean; sections: string[] }
interface Text { title: string; items: { label: string; text: string; points: string[] }[]; columns: string[]; rows: string[][] }
type Kind = 'flowchart' | 'timeline' | 'classification' | 'comparison' | 'stats';
type Lang = 'en' | 'hi';
interface Diagram { type: Kind; section: number; en: Text; hi: Text; problem?: string }
/** A diagram while it is edited: its text as lines. */
/** `problem` is the slip the AI made in it, shown until the text is changed. */
interface Draft { type: Kind; section: number; title: Record<Lang, string>; lines: Record<Lang, string>; editing: boolean; problem?: string }
interface State { diagrams: Draft[]; error?: string; busy?: 'writing' | 'saving' }
type Call = (path: string, init?: { method?: string; json?: unknown }) => Promise<{ success: boolean; error?: string; data?: unknown }>;

const SHOWN = 3; // drafts kept ready, so that the AI does not draw a hundred nobody looks at
const HINDI = /[\u0900-\u097F]/;
/** Letters of scripts other than Latin and Devanagari, which the server refuses; the same list as STRAY_SCRIPT there. */
const STRAY = /[\u0400-\u04FF\u0590-\u06FF\u0980-\u0E7F\u3001-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uFB50-\uFDFF\uFE70-\uFEFC]/;
const BTN = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50 cursor-pointer disabled:cursor-default';
const PLAIN = 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200';
const KINDS: Record<Kind, [string, string]> = {
  flowchart: ['Flowchart', 'One step on each line, as “Step: what happens”.'],
  timeline: ['Timeline', 'One date on each line, as “Year: event”.'],
  classification: ['Groups', 'One group on each line, as “Group: first point; second point”.'],
  comparison: ['Table', 'One row on each line, with | between the cells. The first line has the column names.'],
  stats: ['Key numbers', 'One number on each line, as “Number: what it measures”.'],
};
const LEAST: Record<Kind, number> = { flowchart: 3, timeline: 3, classification: 2, comparison: 2, stats: 2 };
const MOST: Record<Kind, number> = { flowchart: 7, timeline: 7, classification: 7, comparison: 8, stats: 4 };

const toLines = (type: Kind, t: Text) => (type === 'comparison' ? [t.columns, ...t.rows].map(r => r.join(' | '))
  : t.items.map(i => { const rest = type === 'classification' && i.points.length ? i.points.join('; ') : i.text; return rest ? `${i.label}: ${rest}` : i.label; })).join('\n');
function read(type: Kind, title: string, lines: string): Text {
  const list = lines.split('\n').map(x => x.trim()).filter(Boolean);
  if (type === 'comparison') {
    const rows = list.map(x => x.split('|').map(c => c.trim()));
    return { title: title.trim(), items: [], columns: rows[0] || [], rows: rows.slice(1) };
  }
  return { title: title.trim(), columns: [], rows: [], items: list.map(x => {
    const at = x.search(/:\s/), label = at < 0 ? x : x.slice(0, at).trim(), rest = at < 0 ? '' : x.slice(at + 1).trim();
    return type === 'classification' ? { label, text: '', points: rest.split(';').map(p => p.trim()).filter(Boolean) } : { label, text: rest, points: [] };
  }) };
}
const diagramOf = (d: Draft): Diagram => ({ type: d.type, section: d.section, en: read(d.type, d.title.en, d.lines.en), hi: read(d.type, d.title.hi, d.lines.hi) });
const draftOf = (d: Diagram): Draft => ({ type: d.type, section: d.section, title: { en: d.en.title, hi: d.hi.title }, lines: { en: toLines(d.type, d.en), hi: toLines(d.type, d.hi) }, editing: false, problem: d.problem });

/** What keeps a diagram from being saved, or ''. */
function fault(d: Draft, hindi: boolean): string {
  const made = diagramOf(d), size = (t: Text) => (d.type === 'comparison' ? t.rows.length : t.items.length);
  if (!made.en.title || (hindi && !HINDI.test(made.hi.title))) return hindi ? 'The title is needed in both languages.' : 'The title is missing.';
  if (size(made.en) < LEAST[d.type] || size(made.en) > MOST[d.type]) return `This kind needs ${LEAST[d.type]} to ${MOST[d.type]} ${d.type === 'comparison' ? 'rows below the column names' : 'lines'}.`;
  if (hindi && size(made.hi) !== size(made.en)) return 'English and Hindi need the same number of lines.';
  for (const t of hindi ? [made.en, made.hi] : [made.en]) {
    if (d.type === 'comparison' && (t.columns.length < 2 || t.columns.length > 4 || t.columns.length !== made.en.columns.length || t.rows.some(r => r.length !== t.columns.length))) return 'Every row needs as many cells as there are columns, 2 to 4.';
    if (d.type === 'stats' && t.items.some(i => !/\d/.test(i.label) || !i.text)) return 'Every line needs a number, a colon and what it measures.';
  }
  const stray = (hindi ? [d.title.en, d.lines.en, d.title.hi, d.lines.hi] : [d.title.en, d.lines.en]).join('\n').match(STRAY);
  if (stray) return `Correct the letter “${stray[0]}”: it is of another script, such as Urdu or Russian.`;
  return '';
}

/** The same markup as in the article, so it looks here as it does on the website. */
function Figure({ type, t, lang }: { type: Kind; t: Text; lang: Lang }) {
  return (
    <figure className="fa-fig text-slate-800 dark:text-slate-100" lang={lang} style={{ margin: 0 }}>
      <figcaption>{t.title}</figcaption>
      {type === 'comparison' ? (
        <div className="overflow-x-auto"><table className="w-full border-collapse text-left text-xs [&_td]:border [&_th]:border [&_td]:border-slate-300 [&_th]:border-slate-300 [&_th]:bg-slate-200 dark:[&_th]:bg-slate-700 [&_td]:align-top"><thead><tr>{t.columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
          <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody></table></div>
      ) : type === 'flowchart' ? <ol className="fa-flow">{t.items.map((x, i) => <li key={i}><b>{x.label}</b>{x.text && <><br />{x.text}</>}</li>)}</ol>
        : type === 'timeline' ? <ul className="fa-timeline">{t.items.map((x, i) => <li key={i}><b>{x.label}</b>{x.text && <><br />{x.text}</>}</li>)}</ul>
          : type === 'stats' ? <ul className="fa-stats">{t.items.map((x, i) => <li key={i}><b>{x.label}</b><span>{x.text}</span></li>)}</ul>
            : <ul className="fa-tree">{t.items.map((x, i) => <li key={i}><b>{x.label}</b>{!!x.points.length && <ul>{x.points.map((p, k) => <li key={k}>{p}</li>)}</ul>}</li>)}</ul>}
    </figure>
  );
}

export default function ArticleDiagrams({ id, title, call, onClose }: { id: string; title: string; call: Call; onClose: () => void }) {
  const [list, setList] = useState<Article[] | null>(null);
  const [states, setStates] = useState<Record<string, State>>({});
  const [saved, setSaved] = useState(0);
  const [error, setError] = useState('');
  const asked = useRef(new Set<string>());
  const path = `/${encodeURIComponent(id)}/diagrams`;

  const put = useCallback((articleId: string, s: Partial<State>) => setStates(old => ({ ...old, [articleId]: { ...(old[articleId] || { diagrams: [] }), ...s } })), []);
  const write = useCallback(async (ids: string[]) => {
    ids.forEach(a => put(a, { busy: 'writing', error: undefined }));
    const r = await call(`${path}/suggest`, { method: 'POST', json: { articleIds: ids } });
    const { drafts = {}, reasons = {} } = (r.data || {}) as { drafts?: Record<string, Diagram[]>; reasons?: Record<string, string> };
    ids.forEach(a => put(a, r.success && drafts[a]?.length ? { diagrams: drafts[a].map(draftOf), busy: undefined }
      : { busy: undefined, diagrams: [], error: r.success ? `The AI could not draw this one. ${reasons[a] || ''} Try Draw again, or skip it.`.replace(/\s+/g, ' ') : r.error || 'The diagrams could not be made.' }));
  }, [call, path, put]);

  useEffect(() => {
    let gone = false;
    call(path).then(r => { if (gone) return; if (r.success) setList(r.data as Article[]); else setError(r.error || 'The list could not be loaded.'); });
    return () => { gone = true; };
  }, [call, path]);
  // As articles are saved or skipped, the next ones move up and are drawn
  useEffect(() => {
    const next = (list || []).slice(0, SHOWN).filter(a => !asked.current.has(a.articleId));
    next.forEach(a => asked.current.add(a.articleId));
    if (next.length) Promise.resolve().then(() => write(next.map(a => a.articleId)));
  }, [list, write]);

  // Once its text is changed, the note of the AI's slip no longer applies
  const change = (articleId: string, at: number, d: Partial<Draft>) => put(articleId, { diagrams: states[articleId].diagrams.map((x, i) => (i === at ? { ...x, ...d, ...(d.title || d.lines ? { problem: undefined } : {}) } : x)) });
  const drop = (articleId: string) => setList(old => old!.filter(a => a.articleId !== articleId));
  const save = async (a: Article) => {
    put(a.articleId, { busy: 'saving' });
    const r = await call(path, { method: 'POST', json: { articleId: a.articleId, diagrams: states[a.articleId].diagrams.map(diagramOf) } });
    put(a.articleId, { busy: undefined });
    if (!r.success) { notify(r.error || 'The diagrams could not be saved.'); return; }
    setSaved(n => n + 1);
    drop(a.articleId);
  };
  const close = () => {
    if (saved) notify(`Diagrams added to ${saved} article${saved > 1 ? 's' : ''}. Use Make again, so that the PDFs get them too.`);
    onClose();
  };
  const field = 'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-xs leading-relaxed p-2.5';

  return (
    <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-2 sm:p-6" onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Flowcharts and tables for ${title}`} className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-6xl max-h-full flex flex-col">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-black text-slate-900 dark:text-white break-words">Flowcharts and Tables: {title}</h3>
            <p className="text-xs text-slate-500 mt-1">For the articles printed in full that have no diagram. They are drawn by AI from the article, so check the facts and the order of the steps. Edit changes the text, and the bin removes a diagram you do not want. Saving puts them on both websites straight away.</p>
            {list && <p className="text-xs font-bold text-slate-700 dark:text-slate-200 mt-2">{list.length} left{saved ? `, ${saved} saved` : ''}</p>}
          </div>
          <button autoFocus onClick={close} aria-label="Close" className={`${BTN} text-slate-600 dark:text-slate-300`}><X size={16} /></button>
        </div>

        <div className="overflow-y-auto flex-1 min-h-40 p-4 space-y-4">
          {error && <p className="text-sm text-red-600">{error}</p>}
          {!list && !error && <p className="text-center text-sm text-slate-500"><Loader2 className="inline animate-spin mr-2" size={16} />Loading…</p>}
          {list && !list.length && <p className="text-center text-sm text-slate-500">No articles are left in this list.</p>}
          {(list || []).slice(0, SHOWN).map(a => {
            const s = states[a.articleId] || { diagrams: [], busy: 'writing' as const };
            const langs: Lang[] = a.hindi ? ['en', 'hi'] : ['en'];
            const ok = s.diagrams.length > 0 && s.diagrams.every(d => !fault(d, a.hindi));
            return (
              <section key={a.articleId} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-slate-900 dark:text-slate-100 hover:underline break-words">{a.title}</a>
                    <p className="text-[11px] text-slate-500">{a.date}{a.hindi ? '' : ' · This article has no Hindi text, so only the English article gets them'}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button disabled={!!s.busy} onClick={() => write([a.articleId])} className={`${BTN} ${PLAIN}`}><RefreshCw size={13} /> Draw again</button>
                    <button disabled={!!s.busy} onClick={() => drop(a.articleId)} className={`${BTN} ${PLAIN}`}>Skip</button>
                    <button disabled={!!s.busy || !ok} onClick={() => save(a)} className={`${BTN} bg-emerald-600 hover:bg-emerald-700 text-white`}>{s.busy === 'saving' ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save</button>
                  </div>
                </div>
                {s.busy === 'writing' ? <p className="text-xs text-slate-500 py-6 text-center"><Loader2 className="inline animate-spin mr-2" size={14} />Drawing the diagrams…</p> : (
                  <div className="space-y-4">
                    {s.error && <p className="text-xs text-red-600">{s.error}</p>}
                    {s.diagrams.map((d, at) => {
                      const made = diagramOf(d), wrong = fault(d, a.hindi);
                      return (
                        <div key={at} className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                            <b>{KINDS[d.type][0]}</b>
                            <label className="flex items-center gap-1.5 min-w-0">under
                              <select value={Math.min(d.section, a.sections.length)} onChange={e => change(a.articleId, at, { section: Number(e.target.value) })} className="max-w-64 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5">
                                {a.sections.map((x, i) => <option key={i} value={i + 1}>{x}</option>)}
                              </select>
                            </label>
                            <button onClick={() => change(a.articleId, at, { editing: !d.editing })} aria-expanded={d.editing} className={`${BTN} ${PLAIN}`}><Pencil size={12} /> {d.editing ? 'Close editing' : 'Edit'}</button>
                            <button onClick={() => put(a.articleId, { diagrams: s.diagrams.filter((_, i) => i !== at) })} aria-label={`Remove the ${KINDS[d.type][0].toLowerCase()}`} className={`${BTN} ${PLAIN}`}><Trash2 size={12} /></button>
                          </div>
                          {wrong ? <p className="text-xs text-red-600">{wrong}</p> : d.problem && <p className="text-xs text-amber-700 dark:text-amber-400">Check this before saving. {d.problem}</p>}
                          <div className={`grid gap-3 ${a.hindi ? 'lg:grid-cols-2' : ''}`}>
                            {langs.map(lang => (
                              <div key={lang} className="grid gap-2 content-start min-w-0" lang={lang}>
                                <Figure type={d.type} t={made[lang]} lang={lang} />
                                {d.editing && <>
                                  <input maxLength={90} value={d.title[lang]} aria-label={`Title in ${lang === 'hi' ? 'Hindi' : 'English'}`} onChange={e => change(a.articleId, at, { title: { ...d.title, [lang]: e.target.value } })} className={`${field} font-semibold`} />
                                  <textarea rows={7} value={d.lines[lang]} aria-label={`Text in ${lang === 'hi' ? 'Hindi' : 'English'}`} onChange={e => change(a.articleId, at, { lines: { ...d.lines, [lang]: e.target.value } })} className={field} />
                                </>}
                              </div>
                            ))}
                          </div>
                          {d.editing && <p className="text-[11px] text-slate-500">{KINDS[d.type][1]}</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
