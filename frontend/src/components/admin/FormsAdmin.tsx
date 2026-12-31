'use client';

// Forms made in the CMS: the list, the form maker and the answers.
import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Copy, Loader2, Pencil, Plus, QrCode, Share2, Trash2 } from 'lucide-react';
import { adminHeaders, warnIfRefused } from '@/utils/adminAuth';
import { notify } from '@/utils/notify';
import { TEMPLATES } from '@/components/forms/templates';
import FormEditor from './FormEditor';
import FormResults from './FormResults';

const API = `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000'}/api/admin/forms`;
export const BTN = 'whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 px-3 min-h-9 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-bold disabled:opacity-50 cursor-pointer disabled:cursor-default';
export const MAIN = 'whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 px-4 min-h-9 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer disabled:cursor-default';
export const PANEL = 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-5 rounded-3xl shadow-xs';

/** A request to the forms API. Throws with the server's own words when it is refused. */
export async function formsApi<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { method, headers: { ...adminHeaders(), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new Error('Could not reach the server.'); }
  if (method !== 'GET') warnIfRefused(res.status);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || `Request failed (${res.status}).`);
  return data.data as T;
}
export async function formsDownload(path: string, name: string) {
  const res = await fetch(`${API}${path}`, { headers: adminHeaders() }).catch(() => null);
  if (!res?.ok) return notify.error('Could not download the file.');
  const url = URL.createObjectURL(await res.blob()), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const formLink = (slug: string) => `${window.location.origin}/forms/${slug}`;
export const copyLink = (slug: string) => navigator.clipboard.writeText(formLink(slug)).then(() => notify('Form link copied.'), () => notify.info(`Copy this link: ${formLink(slug)}`));

interface Item { id: string; slug: string; status: 'DRAFT' | 'LIVE' | 'CLOSED'; title: string; questions: number; makeLeads: boolean; open: boolean; responses: number; lastResponse: string | null; updatedAt: string }
const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export function StatusTag({ status, open = true }: { status: Item['status']; open?: boolean }) {
  const [text, colour] = status === 'DRAFT' ? ['Draft', 'bg-slate-200 text-slate-800'] : status === 'LIVE' && open ? ['Live', 'bg-emerald-100 text-emerald-900'] : ['Closed', 'bg-amber-100 text-amber-900'];
  return <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${colour}`}>{text}</span>;
}

export default function FormsAdmin() {
  const [view, setView] = useState<{ at: 'list' | 'edit' | 'results'; id: string }>({ at: 'list', id: '' });
  const [forms, setForms] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [starting, setStarting] = useState(false);

  const load = useCallback(() => formsApi<Item[]>('/').then(list => { setForms(list); setError(''); }, (e: Error) => setError(e.message)), []);
  useEffect(() => { if (view.at === 'list') void load(); }, [view, load]);

  const run = async (key: string, work: () => Promise<unknown>) => {
    setBusy(key);
    try { await work(); } catch (e) { notify.error((e as Error).message); } finally { setBusy(''); }
  };
  const start = (i: number) => run(`t${i}`, async () => { const { id } = await formsApi<{ id: string }>('/', 'POST', TEMPLATES[i].make()); setStarting(false); setView({ at: 'edit', id }); });
  const duplicate = (f: Item) => run(f.id, async () => { const { id } = await formsApi<{ id: string }>(`/${f.id}/copy`, 'POST'); setView({ at: 'edit', id }); });
  const remove = (f: Item) => {
    if (!confirm(f.responses ? `Delete "${f.title}" and its ${f.responses} responses? They cannot be brought back. Names already in Leads stay there.` : `Delete "${f.title}"? It cannot be brought back.`)) return;
    return run(f.id, async () => { await formsApi(`/${f.id}`, 'DELETE'); await load(); });
  };

  if (view.at === 'edit') return <FormEditor key={view.id} id={view.id} onBack={() => setView({ at: 'list', id: '' })} onResults={() => setView({ at: 'results', id: view.id })} />;
  if (view.at === 'results') return <FormResults key={view.id} id={view.id} onBack={() => setView({ at: 'list', id: '' })} onEdit={() => setView({ at: 'edit', id: view.id })} />;

  return (
    <div className="space-y-4">
      <div className={`${PANEL} flex flex-col sm:flex-row justify-between sm:items-center gap-3`}>
        <div>
          <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">Forms and surveys</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">Make a form, share its link or QR code, and read the answers here. Forms can also send names and numbers to Leads.</p>
        </div>
        <button type="button" onClick={() => setStarting(s => !s)} aria-expanded={starting} className={`${MAIN} shrink-0`}><Plus className="w-4 h-4" /> New form</button>
      </div>
      {starting && (
        <div className={PANEL}>
          <h4 className="text-xs font-extrabold text-slate-900 dark:text-white mb-3">Start from</h4>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {TEMPLATES.map((t, i) => (
              <button key={t.name} type="button" disabled={!!busy} onClick={() => start(i)} className="text-left rounded-2xl border border-slate-200 dark:border-white/10 hover:border-blue-700 p-4 cursor-pointer disabled:opacity-50">
                <span className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">{t.name}{busy === `t${i}` && <Loader2 className="w-4 h-4 animate-spin" />}</span>
                <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">{t.about}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error} <button type="button" onClick={() => void load()} className="underline font-bold cursor-pointer">Try again</button></p>}
      {!forms && !error && <p className={`${PANEL} text-sm text-slate-500 flex items-center gap-2`}><Loader2 className="w-4 h-4 animate-spin" /> Loading forms…</p>}
      {forms && !forms.length && <p className={`${PANEL} text-sm text-slate-500 text-center`}>No forms yet. Press &quot;New form&quot; to make the first one.</p>}
      <ul className="space-y-3">
        {forms?.map(f => (
          <li key={f.id} className={`${PANEL} flex flex-col lg:flex-row lg:items-center justify-between gap-3`}>
            <div className="min-w-0">
              <p className="flex items-center gap-2 flex-wrap"><b className="text-sm text-slate-900 dark:text-white break-words">{f.title}</b><StatusTag status={f.status} open={f.open} />{f.makeLeads && <span className="text-[11px] font-bold text-blue-700 dark:text-blue-400">Adds to Leads</span>}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{f.questions} {f.questions === 1 ? 'question' : 'questions'} · {f.responses} {f.responses === 1 ? 'response' : 'responses'}{f.lastResponse ? `, last on ${day(f.lastResponse)}` : ''}</p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button type="button" onClick={() => setView({ at: 'results', id: f.id })} className={BTN}><BarChart3 className="w-4 h-4" /> Responses</button>
              <button type="button" onClick={() => setView({ at: 'edit', id: f.id })} className={BTN}><Pencil className="w-4 h-4" /> Edit</button>
              {f.status !== 'DRAFT' && <>
                <button type="button" onClick={() => copyLink(f.slug)} className={BTN}><Copy className="w-4 h-4" /> Link</button>
                <a href={`https://wa.me/?text=${encodeURIComponent(`${f.title}\n${typeof window === 'undefined' ? '' : formLink(f.slug)}`)}`} target="_blank" rel="noopener noreferrer" className={BTN}><Share2 className="w-4 h-4" /> WhatsApp</a>
                <button type="button" onClick={() => formsDownload(`/${f.id}/qr`, `${f.slug}-qr.png`)} className={BTN}><QrCode className="w-4 h-4" /> QR code</button>
              </>}
              <button type="button" disabled={!!busy} onClick={() => duplicate(f)} className={BTN}>Duplicate</button>
              <button type="button" disabled={!!busy} onClick={() => remove(f)} aria-label={`Delete ${f.title}`} className={`${BTN} hover:text-red-600`}>{busy === f.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
