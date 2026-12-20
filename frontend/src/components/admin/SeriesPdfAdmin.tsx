'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Folder, Trash2, Upload, X } from 'lucide-react';
import { adminFetch, adminHeaders } from '@/utils/adminAuth';
import { groupPdfFolders, guessPdfMeta, type SeriesPdf, type SeriesPdfFolder } from '@/components/lms/PrelimsPdfList';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
const INPUT = 'w-full px-4 py-3 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl outline-none text-xs focus:border-amber-500';
const SMALL_INPUT = 'px-2.5 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg outline-none text-xs focus:border-amber-500';
/** A question paper and an explanation, each in Hindi and English */
const MAX_FILES = 4;

interface PickedFile {
  file: File;
  kind: SeriesPdf['kind'];
  language: SeriesPdf['language'];
  /** Set once the file is saved, so a retry after an error skips it */
  done?: boolean;
}

/** The four places of a folder, in the order they are listed */
const SLOTS: { kind: SeriesPdf['kind']; language: SeriesPdf['language'] }[] = [
  { kind: 'question-paper', language: 'hi' },
  { kind: 'question-paper', language: 'en' },
  { kind: 'explanation', language: 'hi' },
  { kind: 'explanation', language: 'en' },
];
const kindLabel = (kind: SeriesPdf['kind']) => (kind === 'explanation' ? 'Explanation' : 'Question paper');
const languageLabel = (language: SeriesPdf['language']) => (language === 'hi' ? 'हिंदी' : 'English');

/**
 * The PDFs of a Prelims series that belong to no online test. PDFs with the same title make one folder,
 * so the question paper and explanation of a test, in Hindi and English, are uploaded together.
 */
export default function SeriesPdfAdmin({ seriesId }: { seriesId: string }) {
  const [pdfs, setPdfs] = useState<SeriesPdf[] | null>(null);
  const [title, setTitle] = useState('');
  const [picked, setPicked] = useState<PickedFile[]>([]);
  const [isFree, setIsFree] = useState(false);
  const [fileInputKey, setFileInputKey] = useState(0); // a new key empties the file box
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  /** The folder place being uploaded to from the list, as "title:kind:language" */
  const [slotBusy, setSlotBusy] = useState<string | null>(null);

  const folders = useMemo(() => groupPdfFolders(pdfs ?? []), [pdfs]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/test-series/${encodeURIComponent(seriesId)}/materials`, { headers: adminHeaders() });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      setPdfs(data.data);
    } catch {
      setPdfs([]);
      setMessage('The PDFs could not be loaded. Please reload the page.');
    }
  }, [seriesId]);

  useEffect(() => {
    queueMicrotask(load);
  }, [load]);

  const pickFiles = (list: FileList | null) => {
    const files = Array.from(list ?? []).filter(file => /\.pdf$/i.test(file.name) || file.type === 'application/pdf');
    setMessage(files.length > MAX_FILES ? `Only the first ${MAX_FILES} PDFs were taken. Upload the rest in the next folder.` : '');
    const guesses = files.slice(0, MAX_FILES).map(file => ({ file, ...guessPdfMeta(file.name) }));
    // A file whose name gives no language gets one its type does not have yet, Hindi first
    const taken = new Set(guesses.filter(g => g.language).map(g => `${g.kind}:${g.language}`));
    const chosen: PickedFile[] = guesses.map(({ file, kind, language }) => {
      const lang = language ?? (['hi', 'en'] as const).find(l => !taken.has(`${kind}:${l}`)) ?? 'hi';
      taken.add(`${kind}:${lang}`);
      return { file, kind, language: lang };
    });
    setPicked(chosen);
    const name = guesses.map(g => g.name).find(Boolean);
    if (!title.trim() && name) setTitle(name);
  };

  const updatePicked = (index: number, change: Partial<PickedFile>) =>
    setPicked(list => list.map((item, i) => (i === index ? { ...item, ...change } : item)));

  const clearPicked = () => {
    setPicked([]);
    setFileInputKey(key => key + 1);
  };

  const duplicates = useMemo(() => {
    const seen = new Map<string, number>();
    for (const item of picked) seen.set(`${item.kind}:${item.language}`, (seen.get(`${item.kind}:${item.language}`) ?? 0) + 1);
    return new Set([...seen].filter(([, n]) => n > 1).map(([key]) => key));
  }, [picked]);

  /** Uploads one PDF and saves it in a folder of this series */
  const savePdf = async (file: File, folderTitle: string, kind: SeriesPdf['kind'], language: SeriesPdf['language'], free: boolean) => {
    const body = new FormData();
    body.append('file', file);
    const uploaded = await (await adminFetch(`${BACKEND_URL}/api/upload`, { method: 'POST', body })).json();
    if (!uploaded.success) throw new Error(`${file.name}: ${uploaded.error || 'upload failed'}`);
    const result = await (await adminFetch(`${BACKEND_URL}/api/admin/test-series/${encodeURIComponent(seriesId)}/materials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: folderTitle, kind, language, isFree: free, url: uploaded.url })
    })).json();
    if (!result.success) throw new Error(`${file.name}: ${result.error || 'not saved'}`);
  };

  /** Puts a file in one place of a folder; a PDF already there is replaced once the new one is saved. */
  const fillSlot = async (folder: SeriesPdfFolder, kind: SeriesPdf['kind'], language: SeriesPdf['language'], current: SeriesPdf | undefined, file: File | undefined) => {
    const folderTitle = folder.title;
    if (!file || slotBusy) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      setMessage('Please choose a PDF file.');
      return;
    }
    const where = `${kindLabel(kind).toLowerCase()} (${languageLabel(language)}) of "${folderTitle}"`;
    setSlotBusy(`${folderTitle}:${kind}:${language}`);
    setMessage(`Uploading the ${where}…`);
    try {
      // A new file is free when the one it replaces was, or, in an empty place, when the folder's other PDFs are
      await savePdf(file, folderTitle, kind, language, current ? Boolean(current.isFree) : folder.pdfs.some(p => p.isFree));
      if (current) {
        const res = await adminFetch(`${BACKEND_URL}/api/admin/test-series/${encodeURIComponent(seriesId)}/materials/${encodeURIComponent(current.id)}`, { method: 'DELETE' }).catch(() => null);
        if (!res?.ok) throw new Error('the new file is saved, but the old one could not be removed. Remove the old one by hand');
      }
      setMessage(`Saved: the ${where} is now ${file.name}.`);
    } catch (err) {
      setMessage(`Not saved: ${err instanceof Error && err.message ? err.message : 'please try again.'}`);
    } finally {
      setSlotBusy(null);
      await load();
    }
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const folderTitle = title.trim().replace(/\s+/g, ' ');
    if (!folderTitle || picked.length === 0 || saving) return;
    if (duplicates.size > 0) {
      setMessage('Two files have the same type and language. Change one of them.');
      return;
    }
    setSaving(true);
    setMessage('');
    const list = [...picked];
    let saved = 0;
    try {
      for (const [i, item] of list.entries()) {
        if (item.done) continue;
        setMessage(`Uploading ${i + 1} of ${list.length}: ${item.file.name}`);
        await savePdf(item.file, folderTitle, item.kind, item.language, isFree);
        list[i] = { ...item, done: true };
        setPicked([...list]);
        saved++;
      }
      setTitle('');
      clearPicked();
      setMessage(`Saved ${saved} PDF${saved === 1 ? '' : 's'} in the folder "${folderTitle}". Students can see them now.`);
    } catch (err) {
      setMessage(`${saved > 0 ? `${saved} saved, then stopped. ` : ''}Not saved: ${err instanceof Error && err.message ? err.message : 'please try again.'} Press the button again to upload the rest.`);
    } finally {
      setSaving(false);
      await load();
    }
  };

  const remove = async (pdf: SeriesPdf) => {
    if (!confirm(`Remove the ${kindLabel(pdf.kind).toLowerCase()} (${languageLabel(pdf.language)}) of "${pdf.title}"? Students will not see it any more.`)) return;
    const res = await adminFetch(`${BACKEND_URL}/api/admin/test-series/${encodeURIComponent(seriesId)}/materials/${encodeURIComponent(pdf.id)}`, { method: 'DELETE' }).catch(() => null);
    if (res?.ok) await load();
    else setMessage('The PDF could not be removed. Please try again.');
  };

  return (
    <div className="space-y-6">
      <form onSubmit={add} className="p-6 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl space-y-4">
        <div>
          <h2 className="text-base font-black text-[var(--text-color)]">Add PDFs</h2>
          <p className="text-xs text-slate-500 mt-1">
            Choose up to {MAX_FILES} PDFs at once: the question paper and explanation, in Hindi and English. They go into one folder with the name below.
            Uploading again with the same folder name adds to that folder.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-bold text-[var(--text-color)]">
          <label className="space-y-1.5 sm:col-span-2">
            <span className="block">Folder name (test name)</span>
            <input required maxLength={200} value={title} onChange={e => setTitle(e.target.value)} placeholder="Test 1 (Polity)" list={`pdf-folders-${seriesId}`} className={INPUT} />
            <datalist id={`pdf-folders-${seriesId}`}>
              {folders.map(folder => <option key={folder.key} value={folder.title} />)}
            </datalist>
          </label>
          <label className="space-y-1.5">
            <span className="block">PDF files (up to {MAX_FILES})</span>
            <input key={fileInputKey} required={picked.length === 0} type="file" multiple accept="application/pdf,.pdf" onChange={e => pickFiles(e.target.files)} className={INPUT} />
          </label>
          <label className="flex items-center gap-2.5 sm:pt-6 cursor-pointer">
            <input type="checkbox" checked={isFree} onChange={e => setIsFree(e.target.checked)} className="w-4 h-4 accent-amber-500" />
            <span>Free for every logged-in student</span>
          </label>
        </div>

        {picked.length > 0 && (
          <ul className="space-y-2">
            {picked.map((item, i) => {
              const clash = duplicates.has(`${item.kind}:${item.language}`);
              return (
                <li key={`${item.file.name}-${i}`} className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center gap-2.5 ${clash ? 'border-red-500/60 bg-red-500/5' : 'border-[var(--card-border)]'}`}>
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <FileText className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="text-xs font-semibold text-[var(--text-color)] break-all">{item.file.name}</span>
                    {item.done && <span className="text-[10px] font-black text-emerald-600 shrink-0">SAVED</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <select aria-label={`Type of ${item.file.name}`} disabled={saving || item.done} value={item.kind} onChange={e => updatePicked(i, { kind: e.target.value as SeriesPdf['kind'] })} className={SMALL_INPUT}>
                      <option value="question-paper">Question paper</option>
                      <option value="explanation">Explanation</option>
                    </select>
                    <select aria-label={`Language of ${item.file.name}`} disabled={saving || item.done} value={item.language} onChange={e => updatePicked(i, { language: e.target.value as SeriesPdf['language'] })} className={SMALL_INPUT}>
                      <option value="hi">हिंदी</option>
                      <option value="en">English</option>
                    </select>
                    <button type="button" disabled={saving} aria-label={`Leave out ${item.file.name}`} onClick={() => setPicked(list => list.filter((_, j) => j !== i))} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-500/10 cursor-pointer disabled:opacity-50">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {duplicates.size > 0 && <p className="text-xs font-bold text-red-600">Two files have the same type and language. Change one of them.</p>}

        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={saving || picked.length === 0} className="inline-flex items-center gap-2 px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-2xl cursor-pointer disabled:opacity-60">
            <Upload className="w-4 h-4" /> {saving ? 'Uploading…' : picked.length > 0 ? `Upload ${picked.length} PDF${picked.length === 1 ? '' : 's'}` : 'Upload PDFs'}
          </button>
          {message && <p role="status" className="text-xs font-bold text-[var(--text-color)]">{message}</p>}
        </div>
      </form>

      {pdfs === null ? (
        <p className="text-xs text-slate-500">Loading PDFs…</p>
      ) : folders.length === 0 ? (
        <p className="p-8 text-center text-sm text-slate-500 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl">No PDFs in this series yet.</p>
      ) : (
        <ul className="space-y-3">
          {folders.map(folder => (
            <li key={folder.key} className="p-4 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl space-y-3">
              <div className="flex items-center gap-3">
                <Folder className="w-5 h-5 text-amber-500 shrink-0" />
                <p className="text-sm font-bold text-[var(--text-color)] break-words flex-1 min-w-0">{folder.title}</p>
                <span className="text-xs text-slate-500 shrink-0">{new Set(folder.pdfs.map(p => `${p.kind}:${p.language}`)).size} of 4 PDF</span>
                <button type="button" onClick={() => { setTitle(folder.title); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="text-xs font-bold text-amber-700 dark:text-amber-400 underline cursor-pointer shrink-0">
                  Add to folder
                </button>
              </div>
              <ul className="space-y-1.5 sm:pl-8">
                {SLOTS.map(({ kind, language }) => {
                  const inSlot = folder.pdfs.filter(p => p.kind === kind && p.language === language);
                  const current = inSlot[0];
                  const label = `${kindLabel(kind)} • ${languageLabel(language)}`;
                  const busy = slotBusy === `${folder.title}:${kind}:${language}`;
                  const chooser = (
                    <label className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer shrink-0 ${current ? 'border-slate-300 dark:border-slate-600 text-[var(--text-color)] hover:bg-slate-500/10' : 'border-amber-500/50 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10'} ${slotBusy ? 'opacity-50 pointer-events-none' : ''}`}>
                      <Upload className="w-3.5 h-3.5" /> {busy ? 'Uploading…' : current ? 'Change file' : 'Choose file'}
                      <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={Boolean(slotBusy)} aria-label={`${current ? 'Change' : 'Choose'} the ${label} PDF of ${folder.title}`}
                        onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; fillSlot(folder, kind, language, current, file); }} />
                    </label>
                  );
                  return (
                    <li key={`${kind}:${language}`} className="space-y-1.5">
                      {(inSlot.length ? inSlot : [undefined]).map((pdf, i) => (
                        <div key={pdf?.id ?? 'empty'} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                          <FileText className={`w-4 h-4 shrink-0 ${pdf ? 'text-slate-400' : 'text-slate-300 dark:text-slate-600'}`} />
                          <span className={`flex-1 min-w-0 ${pdf ? 'text-[var(--text-color)]' : 'text-slate-400'}`}>
                            {label}
                            {pdf ? <> • <span className="text-slate-500">{pdf.isFree ? 'Free' : 'For buyers of the series'}</span></> : <> • <em>not added</em></>}
                            {i > 0 && <span className="text-red-600 font-bold"> • extra copy, remove one</span>}
                          </span>
                          {pdf && <a href={pdf.url} target="_blank" rel="noopener noreferrer" className="font-bold text-blue-600 dark:text-blue-400 underline">View</a>}
                          {i === 0 && chooser}
                          {pdf && (
                            <button type="button" onClick={() => remove(pdf)} aria-label={`Remove ${label} of ${pdf.title}`} className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
