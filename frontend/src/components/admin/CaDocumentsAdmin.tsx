'use client';

// Magazines, practice sets, notes and other PDFs uploaded by hand for Current Affairs. A new upload stays hidden
// until it is published, separately for Final Attempt and Orbit360.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Eye, EyeOff, FileText, ImagePlus, Loader2, Pencil, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { adminHeaders, warnIfRefused } from '@/utils/adminAuth';
import { notify } from '@/utils/notify';

const API = `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000'}/api/admin/current-affairs-documents`;
const BTN = 'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-default';
const PLAIN = 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200';
const FIELD = 'w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white';
const TAG = 'text-[11px] font-bold px-2 py-0.5 rounded-full';
const MAX_MB = 80;
const COVER_MB = 5;
const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

type Kind = 'MAGAZINE' | 'PRACTICE' | 'NOTES' | 'OTHER';
type Lang = 'en' | 'hi' | 'both';
type Site = 'FA' | 'ORBIT';
interface Details { title: string; kind: Kind; lang: Lang; date: string }
interface Doc extends Details { id: string; fileName: string; pages: number; bytes: number; live: Record<Site, string | null>; cover: string | null }

const KINDS: Record<Kind, string> = { MAGAZINE: 'Magazine', PRACTICE: 'Practice PDF', NOTES: 'Notes', OTHER: 'Other document' };
const LANGS: Record<Lang, string> = { en: 'English', hi: 'Hindi', both: 'English and Hindi' };
const SITES: Record<Site, string> = { FA: 'Final Attempt', ORBIT: 'Orbit360' };
const today = () => new Date().toLocaleDateString('en-CA');
const size = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const titleOf = (file: File) => file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);

async function call(path: string, init: { method?: string; json?: unknown; form?: FormData } = {}) {
  try {
    const res = await fetch(`${API}${path}`, {
      method: init.method || 'GET',
      headers: { ...adminHeaders(), ...(init.json ? { 'Content-Type': 'application/json' } : {}) },
      body: init.form || (init.json ? JSON.stringify(init.json) : undefined),
    });
    const data = await res.json().catch(() => null);
    if (res.status === 401 || res.status === 403) warnIfRefused(res.status);
    return data || { success: false, error: res.status === 413 ? 'The file is too large for the server.' : `The server answered with error ${res.status}.` };
  } catch {
    return { success: false, error: 'The server could not be reached.' };
  }
}

function DetailFields({ value, onChange, showTitle = true }: { value: Details; onChange: (d: Details) => void; showTitle?: boolean }) {
  const label = 'block text-xs font-bold text-slate-600 dark:text-slate-300 space-y-1';
  return (
    <div className="grid sm:grid-cols-3 gap-3">
      {showTitle && <label className={`${label} sm:col-span-3`}><span>Title</span><input className={FIELD} value={value.title} maxLength={200} onChange={e => onChange({ ...value, title: e.target.value })} placeholder="Current Affairs Magazine, December 2026" /></label>}
      <label className={label}><span>Type</span>
        <select className={FIELD} value={value.kind} onChange={e => onChange({ ...value, kind: e.target.value as Kind })}>{Object.entries(KINDS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
      </label>
      <label className={label}><span>Language</span>
        <select className={FIELD} value={value.lang} onChange={e => onChange({ ...value, lang: e.target.value as Lang })}>{Object.entries(LANGS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
      </label>
      <label className={label}><span>Date</span><input type="date" className={FIELD} value={value.date} onChange={e => onChange({ ...value, date: e.target.value })} /></label>
    </div>
  );
}

export default function CaDocumentsAdmin() {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [filter, setFilter] = useState<'ALL' | Kind>('ALL');
  const [form, setForm] = useState<Details>(() => ({ title: '', kind: 'MAGAZINE', lang: 'en', date: today() }));
  const [files, setFiles] = useState<File[]>([]);
  const [editing, setEditing] = useState<{ id: string; value: Details } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const r = await call('');
    if (r.success) { setDocs(r.data); setError(''); } else { setDocs(old => old || []); setError(r.error || 'Could not load the list.'); }
  }, []);
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  const pick = (list: FileList | null) => {
    const chosen = Array.from(list || []);
    if (picker.current) picker.current.value = '';
    const good = chosen.filter(f => /\.pdf$/i.test(f.name) && f.size <= MAX_MB * 1048576);
    if (good.length < chosen.length) notify(`Only PDF files of up to ${MAX_MB} MB can be uploaded. The others were left out.`);
    if (!good.length) return;
    setFiles(good);
    setForm(f => ({ ...f, title: good.length === 1 ? titleOf(good[0]) : '' }));
  };

  const upload = async () => {
    const failed: File[] = [];
    for (const [i, file] of files.entries()) {
      setBusy(`upload:${i + 1}`);
      const body = new FormData();
      // Fields go first, so the server has them when the file arrives
      const d = { ...form, title: files.length === 1 ? form.title : titleOf(file) };
      Object.entries(d).forEach(([k, v]) => body.append(k, v));
      body.append('file', file);
      const r = await call('', { method: 'POST', form: body });
      if (!r.success) { failed.push(file); notify(`${file.name}: ${r.error || 'The upload did not work.'}`); }
    }
    setBusy('');
    setFiles(failed);
    if (!failed.length) { setForm(f => ({ ...f, title: '' })); notify('Uploaded. Open the PDF to check it, then publish it.'); }
    await load();
  };

  const run = async (key: string, path: string, init: Parameters<typeof call>[1]) => {
    setBusy(key);
    const r = await call(path, init);
    setBusy('');
    if (!r.success) notify(r.error || 'That did not work.');
    await load();
    return Boolean(r.success);
  };

  // The PDF needs the admin login, so it is fetched here and opened from memory
  const open = async (doc: Doc, site: Site) => {
    const tab = window.open('', '_blank');
    setBusy(`${doc.id}:${site}:open`);
    try {
      const res = await fetch(`${API}/${doc.id}/${site}/pdf`, { headers: adminHeaders() });
      if (!res.ok) { tab?.close(); const j = await res.json().catch(() => null); notify(j?.error || 'The file could not be opened.'); return; }
      const url = URL.createObjectURL(await res.blob());
      if (tab) tab.location.href = url; else notify('Allow pop-ups for this site to open the PDF.');
      setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
    } catch { tab?.close(); notify('The server could not be reached.'); } finally { setBusy(''); }
  };

  const toggle = (doc: Doc, site: Site) => {
    const live = doc.live[site];
    if (!confirm(live ? `Hide "${doc.title}" from ${SITES[site]}?` : `Show "${doc.title}" to readers of ${SITES[site]}?`)) return;
    run(`${doc.id}:${site}`, `/${doc.id}/${site}/${live ? 'hide' : 'publish'}`, { method: 'POST' });
  };
  const remove = (doc: Doc) => {
    if (confirm(`Delete "${doc.title}" and its file? This cannot be undone.`)) run(`${doc.id}:delete`, `/${doc.id}`, { method: 'DELETE' });
  };
  const uploadCover = async (doc: Doc, input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!COVER_TYPES.includes(file.type)) return notify('The cover must be a JPG, PNG or WebP image.');
    if (file.size > COVER_MB * 1048576) return notify(`The cover image must be ${COVER_MB} MB or smaller.`);
    const body = new FormData();
    body.append('file', file);
    if (await run(`${doc.id}:cover`, `/${doc.id}/cover`, { method: 'PUT', form: body })) notify('Cover saved.');
  };
  const dropCover = (doc: Doc) => {
    if (confirm(`Remove the cover of "${doc.title}"? Readers will see a plain card in its place.`)) run(`${doc.id}:cover`, `/${doc.id}/cover`, { method: 'DELETE' });
  };
  const saveEdit = async () => {
    if (editing && await run(`${editing.id}:save`, `/${editing.id}`, { method: 'PUT', json: editing.value })) setEditing(null);
  };

  const icon = (key: string, I: typeof Eye) => (busy === key ? <Loader2 size={14} className="animate-spin" /> : <I size={14} />);
  const shown = (docs || []).filter(d => filter === 'ALL' || d.kind === filter);
  const uploading = busy.startsWith('upload:');

  return (
    <div className="space-y-4">
      <input ref={picker} type="file" multiple accept="application/pdf,.pdf" className="hidden" aria-label="PDF files to upload" onChange={e => pick(e.target.files)} />
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div>
          <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2"><FileText size={18} /> PDF Library</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">Upload your own magazines, practice PDFs, notes and other documents. A new file stays hidden until you publish it on a site. Readers get it with that site&apos;s watermark. Add a cover image (JPG, PNG or WebP, up to {COVER_MB} MB, portrait 3:4 looks best) so it shows as a card.</p>
        </div>
        {files.length === 0 ? (
          <button onClick={() => picker.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); pick(e.dataTransfer.files); }}
            className="w-full border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-6 text-sm font-bold text-slate-700 dark:text-slate-200 hover:border-blue-600 cursor-pointer">
            <Upload size={18} className="inline mr-2" />Choose PDFs or drop them here
            <span className="block text-xs font-medium text-slate-500 mt-1">Up to {MAX_MB} MB each</span>
          </button>
        ) : (
          <div className="space-y-3">
            <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1">{files.map((f, i) => <li key={i} className="break-words">{f.name} · {size(f.size)}</li>)}</ul>
            {files.length > 1 && <p className="text-xs text-slate-500">Each title is taken from its file name. You can change titles after the upload. Type, language and date apply to all.</p>}
            <DetailFields value={form} onChange={setForm} showTitle={files.length === 1} />
            <div className="flex flex-wrap gap-2">
              <button disabled={!!busy || !form.date || (files.length === 1 && !form.title.trim())} onClick={upload} className={`${BTN} bg-blue-700 hover:bg-blue-800 text-white`}>
                {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                {uploading ? `Uploading ${busy.slice(7)} of ${files.length}` : files.length > 1 ? `Upload ${files.length} PDFs` : 'Upload PDF'}
              </button>
              <button disabled={!!busy} onClick={() => setFiles([])} className={`${BTN} ${PLAIN}`}><X size={14} /> Cancel</button>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {(['ALL', ...Object.keys(KINDS)] as ('ALL' | Kind)[]).map(k => (
          <button key={k} onClick={() => setFilter(k)} className={`${BTN} ${filter === k ? 'bg-blue-700 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}`}>{k === 'ALL' ? 'All' : KINDS[k]}</button>
        ))}
        <button onClick={load} className={`${BTN} ${PLAIN} ml-auto`}><RefreshCw size={14} /> Refresh</button>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs font-bold">{error}</div>}
      {docs === null && <div className="p-6 text-center text-slate-500 text-sm"><Loader2 className="inline animate-spin mr-2" size={16} />Loading…</div>}
      {docs && !error && shown.length === 0 && <div className="p-6 text-center text-slate-500 text-sm">{docs.length ? 'Nothing of this type yet.' : 'No PDFs yet. Upload the first one above.'}</div>}

      <div className="grid gap-3">
        {shown.map(doc => (
          <div key={doc.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-4">
            <div className="w-32 shrink-0 space-y-1.5">
              <div className="aspect-[3/4] rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                {busy === `${doc.id}:cover` ? <Loader2 size={18} className="animate-spin text-slate-500" />
                  // eslint-disable-next-line @next/next/no-img-element -- a small admin preview of the uploaded file
                  : doc.cover ? <img src={doc.cover} alt={`Cover of ${doc.title}`} className="w-full h-full object-cover" loading="lazy" />
                  : <span className="text-[11px] font-bold text-slate-500 text-center px-2">No cover</span>}
              </div>
              <label className={`${BTN} ${PLAIN} w-full ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
                <ImagePlus size={14} /> {doc.cover ? 'Replace' : 'Add cover'}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!!busy} aria-label={`Cover image for ${doc.title}`} onChange={e => uploadCover(doc, e.currentTarget)} />
              </label>
              {doc.cover && <button disabled={!!busy} onClick={() => dropCover(doc)} className={`${BTN} w-full text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10`}><X size={14} /> Remove</button>}
            </div>
            <div className="flex-1 min-w-0 space-y-3">
            {editing?.id === doc.id ? (
              <>
                <DetailFields value={editing.value} onChange={value => setEditing({ id: doc.id, value })} />
                <div className="flex gap-2">
                  <button disabled={!!busy || !editing.value.title.trim()} onClick={saveEdit} className={`${BTN} bg-blue-700 text-white`}>{icon(`${doc.id}:save`, Check)} Save</button>
                  <button disabled={!!busy} onClick={() => setEditing(null)} className={`${BTN} ${PLAIN}`}>Cancel</button>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-sm text-slate-900 dark:text-white break-words">{doc.title}</p>
                  <p className="text-xs text-slate-500 mt-1 break-words">{KINDS[doc.kind]} · {LANGS[doc.lang]} · {doc.date} · {doc.pages} {doc.pages === 1 ? 'page' : 'pages'} · {size(doc.bytes)}</p>
                </div>
                <div className="flex gap-1.5">
                  <button disabled={!!busy} onClick={() => setEditing({ id: doc.id, value: { title: doc.title, kind: doc.kind, lang: doc.lang, date: doc.date } })} className={`${BTN} ${PLAIN}`}><Pencil size={14} /> Edit</button>
                  {!doc.live.FA && !doc.live.ORBIT && <button disabled={!!busy} onClick={() => remove(doc)} className={`${BTN} text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10`}>{icon(`${doc.id}:delete`, Trash2)} Delete</button>}
                </div>
              </div>
            )}
            <div className="grid md:grid-cols-2 gap-3">
              {(Object.keys(SITES) as Site[]).map(site => (
                <div key={site} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-100">{SITES[site]}</span>
                  <span className={`${TAG} ${doc.live[site] ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{doc.live[site] ? 'Live' : 'Hidden'}</span>
                  <span className="flex gap-1.5 ml-auto">
                    <button disabled={!!busy} onClick={() => open(doc, site)} className={`${BTN} ${PLAIN}`}>{icon(`${doc.id}:${site}:open`, Eye)} Open</button>
                    <button disabled={!!busy} onClick={() => toggle(doc, site)} className={`${BTN} ${doc.live[site] ? 'text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10' : 'bg-emerald-700 hover:bg-emerald-800 text-white'}`}>
                      {icon(`${doc.id}:${site}`, doc.live[site] ? EyeOff : Check)} {doc.live[site] ? 'Hide' : 'Publish'}
                    </button>
                  </span>
                </div>
              ))}
            </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
