'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileUp, Loader2, X } from 'lucide-react';

type Letter = 'A' | 'B' | 'C' | 'D' | 'E';
const LETTERS: Letter[] = ['A', 'B', 'C', 'D', 'E'];

interface ImportedQuestion {
  number: number;
  questionText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  optionE: string;
  correctAnswer: Letter | '';
  explanation: string;
  answerSource: 'inline' | 'answer-section' | 'marked-option' | 'manual' | 'none';
  warnings: string[];
}

interface Row extends ImportedQuestion {
  include: boolean;
  showExplanation: boolean;
}

interface Preview {
  filename: string;
  engine: string;
  answerSectionHeading: string | null;
  answersInSection: number;
  warnings: string[];
}

interface Props {
  quizId: string;
  quizTitle: string;
  backendUrl: string;
  getAuthHeaders: () => Record<string, string>;
  onClose: () => void;
  onImported: (count: number) => void;
}

const SOURCE_LABEL: Record<ImportedQuestion['answerSource'], string> = {
  inline: 'Answer next to question',
  'answer-section': 'From answer key',
  'marked-option': 'Ticked option',
  manual: 'Set by you',
  none: 'No answer',
};

const optionKey = (l: Letter) => `option${l}` as const;

/** Problems that stop a question from being saved, worked out from what the admin has now. */
function blockers(r: Row): string[] {
  const out: string[] = [];
  if (!r.questionText.trim()) out.push('Question text is empty');
  if (LETTERS.filter(l => r[optionKey(l)].trim()).length < 2) out.push('Needs at least 2 options');
  if (!r.correctAnswer) out.push('Pick the correct answer');
  else if (!r[optionKey(r.correctAnswer)].trim()) out.push(`Option ${r.correctAnswer} is empty`);
  return out;
}

/**
 * Import questions into a course quiz from a PDF, Word or text file. The file is read on
 * the server, which splits the question part from a separate answer key / explanations
 * part and joins them by question number. Everything is shown for checking before saving.
 */
export default function QuizQuestionImport({ quizId, quizTitle, backendUrl, getAuthHeaders, onClose, onImported }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [pasted, setPasted] = useState('');
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [marks, setMarks] = useState(1);
  const [negativeMarks, setNegativeMarks] = useState(0.33);
  const [onlyProblems, setOnlyProblems] = useState(false);

  const read = async () => {
    if (!file && !pasted.trim()) {
      setError('Choose a file or paste the questions first.');
      return;
    }
    setReading(true);
    setError('');
    try {
      let res: Response;
      if (file) {
        const fd = new FormData();
        fd.append('file', file);
        res = await fetch(`${backendUrl}/api/lms/quizzes/${quizId}/import/preview`, { method: 'POST', headers: getAuthHeaders(), body: fd });
      } else {
        res = await fetch(`${backendUrl}/api/lms/quizzes/${quizId}/import/preview`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({ text: pasted }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || `Could not read the file (${res.status})`);
      const qs: ImportedQuestion[] = data.data.questions || [];
      if (!qs.length) throw new Error('No questions were found. Check that each question is numbered (1. / Q1.) and options are marked (a) (b) (c) (d).');
      setPreview({
        filename: data.data.filename,
        engine: data.data.engine,
        answerSectionHeading: data.data.answerSectionHeading,
        answersInSection: data.data.answersInSection || 0,
        warnings: data.data.warnings || [],
      });
      // Everything starts selected; a question with a problem is held back until it is fixed
      setRows(qs.map(q => ({ ...q, include: true, showExplanation: false })));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReading(false);
    }
  };

  const update = (i: number, patch: Partial<Row>) => setRows(prev => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const stats = useMemo(() => {
    const ready = rows.filter(r => blockers(r).length === 0);
    return {
      total: rows.length,
      ready: ready.length,
      chosen: rows.filter(r => r.include && blockers(r).length === 0).length,
      problems: rows.length - ready.length,
    };
  }, [rows]);

  const save = async () => {
    const chosen = rows.filter(r => r.include && blockers(r).length === 0);
    if (!chosen.length) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`${backendUrl}/api/lms/quizzes/${quizId}/questions/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          questions: chosen.map(r => ({
            questionText: r.questionText,
            optionA: r.optionA, optionB: r.optionB, optionC: r.optionC, optionD: r.optionD, optionE: r.optionE,
            correctAnswer: r.correctAnswer,
            explanation: r.explanation,
            marks,
            negativeMarks,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || `Save failed (${res.status})`);
      onImported(Number(data.count) || 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-modal fixed inset-0 bg-slate-950/50 z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="admin-modal-panel w-full max-w-4xl max-h-[92vh] bg-white rounded-3xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-100">
          <div className="min-w-0">
            <h3 className="font-bold text-sm text-slate-900">Import questions</h3>
            <p className="text-[11px] text-slate-500 truncate">Into: {quizTitle}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {!preview ? (
            <>
              <label className="block border-2 border-dashed border-slate-200 hover:border-amber-400 rounded-2xl p-6 text-center cursor-pointer transition-colors">
                <FileUp className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                <span className="block text-xs font-bold text-slate-800">{file ? file.name : 'Choose a PDF, Word or text file'}</span>
                <span className="block text-[11px] text-slate-500 mt-1">.pdf · .docx · .doc · .txt · .html · scanned page images</span>
                <input
                  type="file"
                  className="hidden"
                  accept=".pdf,.docx,.doc,.txt,.md,.html,.htm,image/*"
                  onChange={e => { setFile(e.target.files?.[0] || null); setError(''); }}
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Or paste the questions</span>
                <textarea
                  rows={7}
                  value={pasted}
                  disabled={!!file}
                  onChange={e => setPasted(e.target.value)}
                  placeholder={'1. Which river is called the Sorrow of Bihar?\n(a) Ganga (b) Kosi (c) Son (d) Gandak\nAns: (b)\n\n…or put all the answers at the end:\n\nAnswer Key\n1. (b) Kosi often changes its course…'}
                  className="w-full px-4 py-3 border border-slate-200 rounded-xl text-xs font-mono outline-none focus:border-amber-400 disabled:bg-slate-50 disabled:text-slate-400"
                />
                {file && (
                  <button type="button" onClick={() => setFile(null)} className="text-[11px] font-semibold text-amber-700 hover:underline">
                    Remove the file to paste text instead
                  </button>
                )}
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-[11px] text-slate-600 space-y-1.5">
                <p className="font-bold text-slate-800">What the reader understands</p>
                <p>• Numbered questions: <code>1.</code> <code>Q1.</code> <code>Q.1</code> <code>प्रश्न 1</code>, with options <code>(a)</code> <code>a)</code> <code>A.</code> <code>(क)</code>, on separate lines or one line.</p>
                <p>• Answers next to each question: <code>Ans: (b)</code>, <code>Answer: B</code>, <code>उत्तर: (ख)</code>, or a ✓ after the right option.</p>
                <p>• Or a separate part at the end headed <em>Answer Key</em>, <em>Answers &amp; Explanations</em>, <em>Solutions</em> or <em>उत्तरमाला</em>: <code>1. (b) explanation…</code> or <code>1-b 2-c 3-a</code>. Each answer is matched to its question by number.</p>
                <p>• Numbered statements inside a question (1. … 2. …) stay part of that question.</p>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-bold text-slate-700 max-w-full truncate">{preview.filename}</span>
                <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold">{stats.total} questions found</span>
                {preview.answerSectionHeading ? (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-bold">
                    Separate answer part “{preview.answerSectionHeading}” · {preview.answersInSection} answers matched
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 font-semibold">No separate answer part</span>
                )}
                {stats.problems > 0 && (
                  <button
                    type="button"
                    onClick={() => setOnlyProblems(v => !v)}
                    className={`px-2.5 py-1 rounded-lg font-bold ${onlyProblems ? 'bg-amber-500 text-white' : 'bg-amber-50 text-amber-800'}`}
                  >
                    {stats.problems} need fixing{onlyProblems ? ' · show all' : ' · show only these'}
                  </button>
                )}
              </div>

              {preview.warnings.length > 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-900 space-y-1">
                  {preview.warnings.map(w => <p key={w}>• {w}</p>)}
                </div>
              )}

              <div className="flex flex-wrap items-end gap-4">
                <label className="space-y-1">
                  <span className="block text-[10px] font-bold text-slate-400 uppercase">Marks each</span>
                  <input type="number" step="0.25" value={marks} onChange={e => setMarks(Number(e.target.value))} className="w-24 px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none" />
                </label>
                <label className="space-y-1">
                  <span className="block text-[10px] font-bold text-slate-400 uppercase">Negative marks</span>
                  <input type="number" step="0.01" value={negativeMarks} onChange={e => setNegativeMarks(Number(e.target.value))} className="w-24 px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none" />
                </label>
                <div className="flex gap-2 ml-auto">
                  <button type="button" onClick={() => setRows(p => p.map(r => ({ ...r, include: true })))} className="px-3 py-2 border border-slate-200 rounded-xl text-[11px] font-semibold hover:bg-slate-50">Select all</button>
                  <button type="button" onClick={() => setRows(p => p.map(r => ({ ...r, include: false })))} className="px-3 py-2 border border-slate-200 rounded-xl text-[11px] font-semibold hover:bg-slate-50">Clear</button>
                </div>
              </div>

              <div className="space-y-3">
                {rows.map((r, i) => {
                  const problems = blockers(r);
                  if (onlyProblems && problems.length === 0) return null;
                  return (
                    <div key={i} className={`rounded-2xl border p-4 space-y-3 ${problems.length ? 'border-amber-300 bg-amber-50/40' : r.include ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-70'}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="checkbox"
                          checked={r.include && problems.length === 0}
                          disabled={problems.length > 0}
                          onChange={e => update(i, { include: e.target.checked })}
                          className="w-4 h-4 accent-amber-500"
                          aria-label={`Include question ${r.number}`}
                        />
                        <span className="text-[11px] font-black text-slate-500">Q{r.number}</span>
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${r.correctAnswer ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
                          {r.correctAnswer ? `${SOURCE_LABEL[r.answerSource]}: ${r.correctAnswer}` : SOURCE_LABEL.none}
                        </span>
                        {problems.map(p => (
                          <span key={p} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3" /> {p}
                          </span>
                        ))}
                      </div>

                      <textarea
                        rows={Math.min(6, Math.max(2, r.questionText.split('\n').length))}
                        value={r.questionText}
                        onChange={e => update(i, { questionText: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-amber-400 bg-white"
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {LETTERS.filter(l => l !== 'E' || r.optionE).map(l => (
                          <label
                            key={l}
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${r.correctAnswer === l ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200 bg-white'}`}
                          >
                            <input
                              type="radio"
                              name={`ans-${i}`}
                              checked={r.correctAnswer === l}
                              onChange={() => update(i, { correctAnswer: l, answerSource: 'manual' })}
                              className="accent-emerald-600"
                              aria-label={`Option ${l} is correct`}
                            />
                            <span className="text-[11px] font-black text-slate-500">{l}</span>
                            <input
                              type="text"
                              value={r[optionKey(l)]}
                              onChange={e => update(i, { [optionKey(l)]: e.target.value } as Partial<Row>)}
                              className="flex-1 min-w-0 bg-transparent text-xs outline-none"
                            />
                          </label>
                        ))}
                      </div>

                      {r.explanation || r.showExplanation ? (
                        <textarea
                          rows={Math.min(5, Math.max(2, r.explanation.split('\n').length))}
                          value={r.explanation}
                          placeholder="Explanation (optional)"
                          onChange={e => update(i, { explanation: e.target.value })}
                          className="w-full px-3 py-2 border border-amber-200 bg-amber-50/50 rounded-xl text-[11px] text-amber-950 outline-none"
                        />
                      ) : (
                        <button type="button" onClick={() => update(i, { showExplanation: true })} className="text-[11px] font-semibold text-slate-500 hover:text-slate-800">
                          + Add explanation
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 flex gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" /> <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/60">
          {preview ? (
            <>
              <button type="button" onClick={() => { setPreview(null); setRows([]); setOnlyProblems(false); }} className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold bg-white">
                Back
              </button>
              <button
                type="button"
                disabled={saving || stats.chosen === 0}
                onClick={save}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold inline-flex items-center gap-2"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                Save {stats.chosen} question{stats.chosen === 1 ? '' : 's'}
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={onClose} className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold bg-white">Cancel</button>
              <button
                type="button"
                disabled={reading}
                onClick={read}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold inline-flex items-center gap-2"
              >
                {reading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
                {reading ? 'Reading…' : 'Read questions'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
