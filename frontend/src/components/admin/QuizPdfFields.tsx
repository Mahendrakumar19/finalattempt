'use client';

import { useState } from 'react';
import { Check, Upload, X } from 'lucide-react';
import { adminHeaders } from '@/utils/adminAuth';
import { notify } from '@/utils/notify';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';

export interface QuizPdfs {
  questionPaperUrl?: string;
  questionPaperUrlHi?: string;
  solutionUrl?: string;
  solutionUrlHi?: string;
}

const FIELDS: { key: keyof QuizPdfs; label: string }[] = [
  { key: 'questionPaperUrl', label: 'Question Paper (English)' },
  { key: 'questionPaperUrlHi', label: 'Question Paper (हिंदी)' },
  { key: 'solutionUrl', label: 'Explanation (English)' },
  { key: 'solutionUrlHi', label: 'Explanation (हिंदी)' },
];

interface Props {
  value: QuizPdfs;
  onChange: (change: Partial<QuizPdfs>) => void;
  /** Saving during an upload would lose the file */
  onUploadingChange?: (uploading: boolean) => void;
  disabled?: boolean;
}

/** Upload boxes for the PDFs of a Prelims test. */
export default function QuizPdfFields({ value, onChange, onUploadingChange, disabled }: Props) {
  const [uploading, setUploading] = useState<keyof QuizPdfs | null>(null);

  const upload = async (key: keyof QuizPdfs, file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      notify('Please choose a PDF file.');
      return;
    }
    setUploading(key);
    onUploadingChange?.(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch(`${BACKEND_URL}/api/upload`, { method: 'POST', headers: adminHeaders(), body });
      const data = await res.json().catch(() => null);
      if (data?.success && data.url) onChange({ [key]: data.url });
      else notify(data?.error || `The PDF could not be uploaded (error ${res.status}).`);
    } catch {
      notify('The PDF could not be uploaded. Please check your connection.');
    } finally {
      setUploading(null);
      onUploadingChange?.(false);
    }
  };

  return (
    <div className="p-5 bg-blue-500/5 border border-blue-500/20 rounded-2xl space-y-3">
      <div>
        <p className="text-blue-600 dark:text-blue-400 font-extrabold uppercase text-xs tracking-wider">Prelims PDF uploads (optional)</p>
        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1">
          For the PDFs of this one test. Students find them under Prelims, in the PDF tab. If the test has online questions, they open after the student submits it.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {FIELDS.map(({ key, label }) => {
          const url = value[key] || '';
          return (
            <div key={key} className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
              <p className="text-[11px] text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                {label}
                {url && <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
              </p>
              <div className="flex items-center gap-2">
                <label className={`px-2.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-[10px] font-black inline-flex items-center gap-1 transition-colors ${uploading ? 'opacity-60' : 'cursor-pointer'}`}>
                  <Upload className="w-3 h-3" />
                  {uploading === key ? 'Uploading…' : url ? 'Change PDF' : 'Upload PDF'}
                  <input
                    type="file"
                    accept="application/pdf"
                    className="hidden"
                    disabled={disabled || uploading !== null}
                    aria-label={`${url ? 'Replace' : 'Upload'} ${label} PDF`}
                    onChange={e => {
                      const file = e.target.files?.[0];
                      e.target.value = ''; // so the same file can be chosen again
                      if (file) upload(key, file);
                    }}
                  />
                </label>
                {url && (
                  <>
                    <a href={url} target="_blank" rel="noopener noreferrer" className="text-[10px] text-blue-600 dark:text-blue-400 underline">View</a>
                    <button type="button" disabled={disabled || uploading !== null} onClick={() => onChange({ [key]: '' })} className="text-[10px] text-red-500 inline-flex items-center gap-0.5 cursor-pointer disabled:opacity-60">
                      <X className="w-3 h-3" /> Remove
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
