'use client';

// In the Leads table: opens what the student answered in the form this lead came from.
import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { formsApi } from './FormsAdmin';
import { AnswerList } from './FormResults';

type Answers = { form: string; createdAt: string; answers: { id: string; label: string; type: string; value: string }[] };

export default function LeadAnswers({ leadId, name }: { leadId: string; name: string }) {
  const id = /^lead-form-(\d+)$/.exec(leadId)?.[1];
  const box = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Answers | null>(null);
  const [error, setError] = useState('');
  if (!id) return null;
  const open = () => { box.current?.showModal(); setError(''); formsApi<Answers>(`/responses/${id}`).then(setData, (e: Error) => setError(e.message)); };
  return (
    <>
      <button type="button" onClick={open} className="block mt-1 text-xs font-bold underline text-slate-700 dark:text-slate-300 cursor-pointer">See answers</button>
      <dialog ref={box} aria-label={`Answers of ${name}`} onClick={e => { if (e.target === box.current) box.current?.close(); }} className="m-auto w-[min(36rem,calc(100vw-2rem))] max-h-[80vh] rounded-2xl bg-white dark:bg-slate-900 p-0 backdrop:bg-black/50">
        <div className="p-5 space-y-4 text-left">
          <div className="flex items-start justify-between gap-3">
            <div><h4 className="text-sm font-extrabold text-slate-900 dark:text-white">{name}</h4>{data && <p className="text-xs text-slate-500">{data.form} · {new Date(data.createdAt).toLocaleString('en-IN')}</p>}</div>
            <button type="button" onClick={() => box.current?.close()} aria-label="Close" className="p-2 rounded-lg cursor-pointer text-slate-600 dark:text-slate-300"><X className="w-4 h-4" /></button>
          </div>
          {error ? <p role="alert" className="text-sm text-red-600">{error}</p> : data ? <AnswerList answers={data.answers} /> : <p className="text-sm text-slate-500">Loading the answers…</p>}
        </div>
      </dialog>
    </>
  );
}
