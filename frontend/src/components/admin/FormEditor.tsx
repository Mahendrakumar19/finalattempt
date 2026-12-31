'use client';

// The form maker: title and settings, questions in order, and a preview of what students see.
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Copy, ExternalLink, Loader2, Plus, Trash2, X } from 'lucide-react';
import { notify } from '@/utils/notify';
import FormView from '@/components/forms/FormView';
import { FormQuestion, hasOptions, QuestionType } from '@/components/forms/types';
import { FormDefinition, newId, newOption, newQuestion } from '@/components/forms/templates';
import { BTN, copyLink, formLink, formsApi, MAIN, PANEL, StatusTag } from './FormsAdmin';

interface Loaded { id: string; slug: string; status: 'DRAFT' | 'LIVE' | 'CLOSED'; updatedAt: string; responses: number; definition: FormDefinition; problems: string[] }
const KINDS: Record<QuestionType, string> = {
  SHORT: 'Short answer', LONG: 'Long answer', CHOICE: 'One choice', MULTI: 'Many choices', DROPDOWN: 'Dropdown list', RATING: 'Rating from 1 to 5', NUMBER: 'Number', DATE: 'Date',
  NAME: 'Name', MOBILE: 'Mobile number', EMAIL: 'Email', HEADING: 'Section heading',
};
const FIRST: Partial<Record<QuestionType, [string, string]>> = { NAME: ['Your name', 'आपका नाम'], MOBILE: ['Mobile number', 'मोबाइल नंबर'], EMAIL: ['Email', 'ईमेल'] };
const FIELD = 'w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white disabled:opacity-60';
const LABEL = 'block text-xs font-bold text-slate-700 dark:text-slate-300 space-y-1';
const TICK = 'flex items-start gap-2 text-xs text-slate-800 dark:text-slate-200';
const ICON = 'inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-40 cursor-pointer disabled:cursor-default shrink-0';

/** English and Hindi side by side. */
function Pair({ label, en, hi, max, rows, onChange }: { label: string; en: string; hi: string; max: number; rows?: number; onChange: (k: 'en' | 'hi', v: string) => void }) {
  const box = (k: 'en' | 'hi', value: string, name: string) => (
    <label className={LABEL}><span>{name}</span>
      {rows ? <textarea rows={rows} maxLength={max} value={value} onChange={e => onChange(k, e.target.value)} className={FIELD} /> : <input maxLength={max} value={value} onChange={e => onChange(k, e.target.value)} className={FIELD} />}
    </label>
  );
  return <div className="grid md:grid-cols-2 gap-3">{box('en', en, label)}{box('hi', hi, `${label} in Hindi (optional)`)}</div>;
}

export default function FormEditor({ id, onBack, onResults }: { id: string; onBack: () => void; onResults: () => void }) {
  const [form, setForm] = useState<Loaded | null>(null);
  const [def, setDef] = useState<FormDefinition | null>(null);
  const [slug, setSlug] = useState('');
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const [kind, setKind] = useState<QuestionType>('SHORT');

  const take = (f: Loaded) => { setForm(f); setDef(f.definition); setSlug(f.slug); setDirty(false); setError(''); };
  useEffect(() => { let off = false; formsApi<Loaded>(`/${id}`).then(f => { if (!off) take(f); }, (e: Error) => { if (!off) setError(e.message); }); return () => { off = true; }; }, [id]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!form || !def) return <div className={`${PANEL} space-y-3`}><button type="button" onClick={onBack} className={BTN}><ArrowLeft className="w-4 h-4" /> All forms</button><p className="text-sm text-slate-500">{error || 'Loading the form…'}</p></div>;

  const set = (d: Partial<FormDefinition>) => { setDef({ ...def, ...d }); setDirty(true); };
  const setQ = (qid: string, d: Partial<FormQuestion>) => set({ questions: def.questions.map(x => (x.id === qid ? { ...x, ...d } : x)) });
  const move = (i: number, by: number) => {
    const list = [...def.questions]; [list[i], list[i + by]] = [list[i + by], list[i]];
    // A condition can only look at an earlier question
    set({ questions: list.map((x, n) => (x.showIf && list.findIndex(y => y.id === x.showIf!.q) >= n ? { ...x, showIf: null } : x)) });
  };
  const add = (type: QuestionType, after = def.questions.length) => {
    const q = newQuestion(type, ...(FIRST[type] || ['', '']), { required: type === 'NAME' || type === 'MOBILE', options: hasOptions(type) ? [newOption(), newOption()] : [] });
    set({ questions: [...def.questions.slice(0, after), q, ...def.questions.slice(after)] });
    setTimeout(() => { const box = document.getElementById(`edit-${q.id}`); box?.scrollIntoView({ block: 'center' }); (box?.querySelector('input') as HTMLElement | null)?.focus({ preventScroll: true }); }, 60);
  };
  const repeat = (x: FormQuestion, i: number) => set({ questions: [...def.questions.slice(0, i + 1), { ...x, id: newId(), options: x.options.map(o => ({ ...o, id: newId() })) }, ...def.questions.slice(i + 1)] });
  const drop = (qid: string) => set({ questions: def.questions.filter(x => x.id !== qid).map(x => (x.showIf?.q === qid ? { ...x, showIf: null } : x)) });
  const dropOption = (x: FormQuestion, oid: string) => set({ questions: def.questions.map(y => {
    if (y.id === x.id) return { ...y, options: y.options.filter(o => o.id !== oid) };
    if (y.showIf?.q !== x.id) return y;
    const left = y.showIf.options.filter(o => o !== oid);
    return { ...y, showIf: left.length ? { ...y.showIf, options: left } : null };
  }) });

  const save = () => formsApi<Loaded>(`/${id}`, 'PUT', { definition: def, slug, updatedAt: form.updatedAt });
  const run = async (key: string, work: () => Promise<Loaded>, said: string) => {
    setBusy(key);
    try { take(await work()); notify.success(said); } catch (e) { setError((e as Error).message); notify.error((e as Error).message); } finally { setBusy(''); }
  };
  const status = async (next: Loaded['status'], said: string) => {
    if (next === 'CLOSED' && !confirm('Close this form? Students will no longer be able to answer it. You can open it again later.')) return;
    await run('status', async () => { if (dirty) take(await save()); return formsApi<Loaded>(`/${id}/status`, 'PUT', { status: next }); }, said);
  };
  const back = () => { if (!dirty || confirm('Leave without saving your changes?')) onBack(); };
  const answered = form.responses > 0;
  let number = 0;

  return (
    <div ref={top} className="space-y-4 scroll-mt-4">
      <div className={`${PANEL} sticky top-2 z-20 flex flex-col lg:flex-row lg:items-center justify-between gap-3`}>
        <div className="flex items-center gap-3 min-w-0">
          <button type="button" onClick={back} className={BTN}><ArrowLeft className="w-4 h-4" /> All forms</button>
          <b className="text-sm text-slate-900 dark:text-white truncate">{def.title || 'Untitled form'}</b><StatusTag status={form.status} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setPreview(p => !p); top.current?.scrollIntoView({ block: 'start' }); }} aria-pressed={preview} className={BTN}>{preview ? 'Back to editing' : 'Preview'}</button>
          {answered && <button type="button" onClick={() => { if (!dirty || confirm('Leave without saving your changes?')) onResults(); }} className={BTN}>Responses ({form.responses})</button>}
          {form.status === 'LIVE' && <button type="button" disabled={!!busy} onClick={() => status('CLOSED', 'Form closed.')} className={BTN}>Close form</button>}
          <button type="button" disabled={!!busy || !dirty} onClick={() => run('save', save, form.status === 'LIVE' ? 'Saved. Students see it now.' : 'Form saved.')} className={form.status === 'LIVE' ? MAIN : BTN}>{busy === 'save' && <Loader2 className="w-4 h-4 animate-spin" />} {dirty ? 'Save' : 'Saved'}</button>
          {form.status !== 'LIVE' && <button type="button" disabled={!!busy} onClick={() => status('LIVE', 'The form is live. Share its link with students.')} className={MAIN}>{busy === 'status' && <Loader2 className="w-4 h-4 animate-spin" />} {form.status === 'CLOSED' ? 'Open again' : 'Publish'}</button>}
        </div>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-red-600 dark:text-red-400">{error}</p>}

      {preview ? (
        <div className={PANEL}>
          <p className="text-xs text-slate-500 mb-4">This is a preview. Answers given here are not saved.{def.title_hi ? ' Use the EN and HI buttons at the top to see the other language.' : ''}</p>
          <div className="max-w-2xl mx-auto"><FormView form={def} slug={form.slug} preview /></div>
        </div>
      ) : (
        <>
          <section className={`${PANEL} space-y-4`}>
            <Pair label="Title" en={def.title} hi={def.title_hi} max={150} onChange={(k, v) => set(k === 'en' ? { title: v } : { title_hi: v })} />
            <Pair label="Introduction" en={def.intro} hi={def.intro_hi} max={1500} rows={2} onChange={(k, v) => set(k === 'en' ? { intro: v } : { intro_hi: v })} />
            <Pair label="Message after submitting" en={def.thanks} hi={def.thanks_hi} max={500} rows={2} onChange={(k, v) => set(k === 'en' ? { thanks: v } : { thanks_hi: v })} />
          </section>

          <section className={`${PANEL} space-y-4`}>
            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">Settings</h4>
            <div className="grid md:grid-cols-2 gap-3">
              <label className={TICK}><input type="checkbox" checked={def.makeLeads} onChange={e => set({ makeLeads: e.target.checked })} className="w-4 h-4 mt-0.5" /><span><b>Add answers to Leads</b><br />Each mobile number becomes one lead. Needs a required name and mobile number.</span></label>
              <label className={TICK}><input type="checkbox" checked={def.oncePerMobile} onChange={e => set({ oncePerMobile: e.target.checked })} className="w-4 h-4 mt-0.5" /><span><b>One response for each mobile number</b><br />Useful for registrations. Needs a required mobile number.</span></label>
              <label className={LABEL}><span>Last day to answer (optional)</span><input type="date" value={def.closesOn} onChange={e => set({ closesOn: e.target.value })} className={FIELD} /></label>
              <label className={LABEL}><span>Close after this many responses (optional)</span><input type="number" min={0} max={20000} value={def.maxResponses || ''} onChange={e => set({ maxResponses: Number(e.target.value) || 0 })} className={FIELD} /></label>
            </div>
            <div className={LABEL}><label htmlFor="form-slug">Link of the form</label>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-normal text-slate-500">{formLink('')}</span>
                <input id="form-slug" value={slug} disabled={form.status !== 'DRAFT' || answered} maxLength={60} onChange={e => { setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-')); setDirty(true); }} className={`${FIELD} max-w-xs`} />
                {form.status !== 'DRAFT' && <><button type="button" onClick={() => copyLink(form.slug)} className={BTN}><Copy className="w-4 h-4" /> Copy</button><a href={formLink(form.slug)} target="_blank" rel="noopener noreferrer" className={BTN}><ExternalLink className="w-4 h-4" /> Open</a></>}
              </div>
              <p className="font-normal text-slate-500">{form.status === 'DRAFT' && !answered ? 'You can change it until the form is published.' : 'It stays the same, because students may already have it.'}</p>
            </div>
          </section>

          {def.questions.map((x, i) => {
            if (x.type !== 'HEADING') number++;
            const before = def.questions.slice(0, i).filter(y => hasOptions(y.type) && y.options.some(o => o.text || o.text_hi)), from = before.find(y => y.id === x.showIf?.q);
            const name = x.type === 'HEADING' ? 'Section heading' : `Question ${number}`;
            return (
              <section key={x.id} id={`edit-${x.id}`} aria-label={name} className={`${PANEL} space-y-3`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <b className="text-xs text-slate-900 dark:text-white whitespace-nowrap">{name}</b>
                    <select aria-label={`Kind of ${name}`} value={x.type} disabled={answered} title={answered ? 'The kind cannot be changed after students have answered.' : undefined}
                      onChange={e => { const type = e.target.value as QuestionType; setQ(x.id, { type, options: hasOptions(type) ? (x.options.length ? x.options : [newOption(), newOption()]) : [], other: x.other && (type === 'CHOICE' || type === 'MULTI') }); }}
                      className={`${FIELD} w-auto`}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  </div>
                  <div className="flex gap-1.5">
                    <button type="button" disabled={!i} onClick={() => move(i, -1)} aria-label={`Move ${name} up`} className={ICON}><ArrowUp className="w-4 h-4" /></button>
                    <button type="button" disabled={i === def.questions.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${name} down`} className={ICON}><ArrowDown className="w-4 h-4" /></button>
                    <button type="button" onClick={() => repeat(x, i)} aria-label={`Duplicate ${name}`} className={ICON}><Copy className="w-4 h-4" /></button>
                    <button type="button" onClick={() => { if (!answered || confirm('Remove this question? Answers already given to it stay in Responses.')) drop(x.id); }} aria-label={`Remove ${name}`} className={`${ICON} hover:text-red-600`}><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
                <Pair label={x.type === 'HEADING' ? 'Heading' : 'Question'} en={x.label} hi={x.label_hi} max={300} onChange={(k, v) => setQ(x.id, k === 'en' ? { label: v } : { label_hi: v })} />
                <details open={!!(x.help || x.help_hi)}><summary className="text-xs font-bold text-blue-700 dark:text-blue-400 cursor-pointer mb-2">Help text</summary><Pair label="Help text" en={x.help} hi={x.help_hi} max={300} onChange={(k, v) => setQ(x.id, k === 'en' ? { help: v } : { help_hi: v })} /></details>
                {hasOptions(x.type) && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300">Options</p>
                    {x.options.map((o, n) => (
                      <div key={o.id} className="flex items-center gap-2">
                        <input aria-label={`Option ${n + 1}`} placeholder={`Option ${n + 1}`} maxLength={200} value={o.text} onChange={e => setQ(x.id, { options: x.options.map(y => (y.id === o.id ? { ...y, text: e.target.value } : y)) })} className={FIELD} />
                        <input aria-label={`Option ${n + 1} in Hindi`} placeholder="In Hindi (optional)" maxLength={200} value={o.text_hi} onChange={e => setQ(x.id, { options: x.options.map(y => (y.id === o.id ? { ...y, text_hi: e.target.value } : y)) })} className={FIELD} />
                        <button type="button" onClick={() => dropOption(x, o.id)} aria-label={`Remove option ${n + 1}`} className={ICON}><X className="w-4 h-4" /></button>
                      </div>
                    ))}
                    <button type="button" onClick={() => setQ(x.id, { options: [...x.options, newOption()] })} className={BTN}><Plus className="w-4 h-4" /> Add option</button>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  {x.type !== 'HEADING' && <label className={TICK}><input type="checkbox" checked={x.required} onChange={e => setQ(x.id, { required: e.target.checked })} className="w-4 h-4" /> Required</label>}
                  {(x.type === 'CHOICE' || x.type === 'MULTI') && <label className={TICK}><input type="checkbox" checked={x.other} onChange={e => setQ(x.id, { other: e.target.checked })} className="w-4 h-4" /> Let students write another answer</label>}
                  {hasOptions(x.type) && def.makeLeads && <label className={TICK}><input type="checkbox" checked={!!x.leadExam} onChange={e => setQ(x.id, { leadExam: e.target.checked })} className="w-4 h-4" /> Show this answer as the target exam in Leads</label>}
                </div>
                {before.length > 0 && (
                  <div className="space-y-2 border-t border-slate-200 dark:border-white/10 pt-3">
                    <label className={`${LABEL} max-w-xl`}><span>Show it</span>
                      <select value={x.showIf?.q || ''} onChange={e => { const y = before.find(b => b.id === e.target.value); setQ(x.id, { showIf: y ? { q: y.id, options: [y.options.find(o => o.text || o.text_hi)!.id] } : null }); }} className={FIELD}>
                        <option value="">Always</option>{before.map(y => <option key={y.id} value={y.id}>Only for some answers to: {y.label || y.label_hi || 'Untitled question'}</option>)}
                      </select>
                    </label>
                    {from && <div className="flex flex-wrap gap-x-4 gap-y-2">{from.options.filter(o => o.text || o.text_hi).map(o => {
                      const on = x.showIf!.options.includes(o.id), next = on ? x.showIf!.options.filter(p => p !== o.id) : [...x.showIf!.options, o.id];
                      return <label key={o.id} className={TICK}><input type="checkbox" checked={on} disabled={on && !next.length} onChange={() => setQ(x.id, { showIf: { q: from.id, options: next } })} className="w-4 h-4" /> {o.text || o.text_hi}</label>;
                    })}</div>}
                  </div>
                )}
              </section>
            );
          })}

          <div className={`${PANEL} flex flex-wrap items-end gap-3`}>
            <label className={LABEL}><span>Kind of question</span><select value={kind} onChange={e => setKind(e.target.value as QuestionType)} className={FIELD}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <button type="button" disabled={def.questions.length >= 80} onClick={() => add(kind)} className={MAIN}><Plus className="w-4 h-4" /> Add question</button>
          </div>
          {form.status !== 'LIVE' && !dirty && form.problems.length > 0 && <div className={PANEL}><p className="text-xs font-bold text-slate-900 dark:text-white">Before you publish</p><ul className="list-disc pl-5 text-xs text-slate-600 dark:text-slate-300 mt-1 space-y-1">{form.problems.map(p => <li key={p}>{p}</li>)}</ul></div>}
        </>
      )}
    </div>
  );
}
