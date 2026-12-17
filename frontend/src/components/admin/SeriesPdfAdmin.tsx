'use client';

import { useCallback, useEffect, useState } from 'react';
import { FileText, Trash2, Upload } from 'lucide-react';
import { adminFetch, adminHeaders } from '@/utils/adminAuth';
import type { SeriesPdf } from '@/components/lms/PrelimsPdfList';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
const INPUT = 'w-full px-4 py-3 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl outline-none text-xs focus:border-amber-500';

/** The PDFs of a Prelims series that belong to no online test. Students see them under Prelims, in the PDF tab. */
export default function SeriesPdfAdmin({ seriesId }: { seriesId: string }) {
  const [pdfs, setPdfs] = useState<SeriesPdf[] | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<SeriesPdf['kind']>('question-paper');
  const [language, setLanguage] = useState<SeriesPdf['language']>('hi');
  const [isFree, setIsFree] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0); // a new key empties the file box
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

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

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || saving) return;
    setSaving(true);
    setMessage('');
    try {
      const body = new FormData();
      body.append('file', file);
      const uploaded = await (await adminFetch(`${BACKEND_URL}/api/upload`, { method: 'POST', body })).json();
      if (!uploaded.success) throw new Error(uploaded.error);
      const saved = await (await adminFetch(`${BACKEND_URL}/api/admin/test-series/${encodeURIComponent(seriesId)}/materials`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, kind, language, isFree, url: uploaded.url })
      })).json();
      if (!saved.success) throw new Error(saved.error);
      setTitle('');
      setFile(null);
      setFileInputKey(key => key + 1);
      setMessage('Saved. Students can see it now.');
      await load();
    } catch (err) {
      setMessage(`Not saved: ${err instanceof Error && err.message ? err.message : 'please try again.'}`);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (pdf: SeriesPdf) => {
    if (!confirm(`Remove "${pdf.title}"? Students will not see it any more.`)) return;
    const res = await adminFetch(`${BACKEND_URL}/api/admin/test-series/${encodeURIComponent(seriesId)}/materials/${encodeURIComponent(pdf.id)}`, { method: 'DELETE' }).catch(() => null);
    if (res?.ok) await load();
    else setMessage('The PDF could not be removed. Please try again.');
  };

  return (
    <div className="space-y-6">
      <form onSubmit={add} className="p-6 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl space-y-4">
        <div>
          <h2 className="text-base font-black text-[var(--text-color)]">Add a PDF</h2>
          <p className="text-xs text-slate-500 mt-1">Question papers and explanations, separate from the online tests. Students see them under Prelims, in the PDF tab.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-bold text-[var(--text-color)]">
          <label className="space-y-1.5 sm:col-span-2">
            <span className="block">Title</span>
            <input required maxLength={200} value={title} onChange={e => setTitle(e.target.value)} placeholder="Test 1 (Polity): Question Paper" className={INPUT} />
          </label>
          <label className="space-y-1.5">
            <span className="block">Type</span>
            <select value={kind} onChange={e => setKind(e.target.value as SeriesPdf['kind'])} className={INPUT}>
              <option value="question-paper">Question paper</option>
              <option value="explanation">Explanation</option>
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="block">Language</span>
            <select value={language} onChange={e => setLanguage(e.target.value as SeriesPdf['language'])} className={INPUT}>
              <option value="hi">हिंदी</option>
              <option value="en">English</option>
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="block">PDF file</span>
            <input key={fileInputKey} required type="file" accept="application/pdf,.pdf" onChange={e => setFile(e.target.files?.[0] ?? null)} className={INPUT} />
          </label>
          <label className="flex items-center gap-2.5 sm:pt-6 cursor-pointer">
            <input type="checkbox" checked={isFree} onChange={e => setIsFree(e.target.checked)} className="w-4 h-4 accent-amber-500" />
            <span>Free for every logged-in student</span>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-2xl cursor-pointer disabled:opacity-60">
            <Upload className="w-4 h-4" /> {saving ? 'Uploading…' : 'Upload and save'}
          </button>
          {message && <p role="status" className="text-xs font-bold text-[var(--text-color)]">{message}</p>}
        </div>
      </form>

      {pdfs === null ? (
        <p className="text-xs text-slate-500">Loading PDFs…</p>
      ) : pdfs.length === 0 ? (
        <p className="p-8 text-center text-sm text-slate-500 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl">No PDFs in this series yet.</p>
      ) : (
        <ul className="space-y-3">
          {pdfs.map(pdf => (
            <li key={pdf.id} className="p-4 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl flex items-center gap-3">
              <FileText className="w-5 h-5 text-amber-500 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[var(--text-color)] break-words">{pdf.title}</p>
                <p className="text-xs text-slate-500">
                  {pdf.kind === 'explanation' ? 'Explanation' : 'Question paper'} • {pdf.language === 'hi' ? 'हिंदी' : 'English'} • {pdf.isFree ? 'Free' : 'For buyers of the series'}
                </p>
              </div>
              <a href={pdf.url} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-blue-600 dark:text-blue-400 underline">View</a>
              <button type="button" onClick={() => remove(pdf)} aria-label={`Remove ${pdf.title}`} className="p-2 rounded-xl text-red-500 hover:bg-red-500/10 cursor-pointer">
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
