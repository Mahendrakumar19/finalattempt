'use client';

import { useEffect, useRef, useState } from 'react';
import { dict, href, type Lang } from '@/lib/i18n';
import type { QuizQuestion } from '@/lib/api';

type Detail = {
  questionId: string; questionText?: string; questionTextHi?: string; options?: Record<string, string>; optionsHi?: Record<string, string>;
  studentAnswer: string | null; correctAnswer: string; explanation?: string; explanationHi?: string; isCorrect: boolean;
};
type Result = { score: number; maxScore: number; percentage: number; correctCount: number; incorrectCount: number; unansweredCount: number; details: Detail[]; standing?: { takers: number; betterThan: number } | null };

const LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;
const optionText = (q: QuizQuestion, l: (typeof LETTERS)[number]) => (q as any)[`option${l}`] as string | null | undefined;
const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

export function QuizPlayer({ lang, slug, title, questions, timeLimitMins }: { lang: Lang; slug: string; title: string; questions: QuizQuestion[]; timeLimitMins: number }) {
  const t = dict(lang);
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [left, setLeft] = useState(timeLimitMins * 60);
  const [state, setState] = useState<'answering' | 'sending' | 'failed' | 'done'>('answering');
  const [result, setResult] = useState<Result | null>(null);
  const started = useRef(Date.now());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const answersRef = useRef(answers);
  answersRef.current = answers;

  const submit = async () => {
    setState('sending');
    try {
      const res = await fetch(`/api/quiz/${encodeURIComponent(slug)}`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lang, answers: answersRef.current, timeTakenSecs: Math.round((Date.now() - started.current) / 1000) }),
      });
      const body = await res.json();
      if (!res.ok || !body?.success) throw new Error('submit');
      setResult(body.data);
      setState('done');
      requestAnimationFrame(() => headingRef.current?.focus());
    } catch {
      setState('failed');
    }
  };

  // Countdown; when it runs out the answers so far are sent
  useEffect(() => {
    if (!timeLimitMins || state !== 'answering') return;
    const id = setInterval(() => setLeft(s => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [timeLimitMins, state]);
  useEffect(() => {
    if (timeLimitMins && left === 0 && state === 'answering') void submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);

  if (state === 'done' && result) {
    return (
      <section className="result" aria-labelledby="res">
        <div className="panel sun">
          <h2 id="res" tabIndex={-1} ref={headingRef}>{t.yourScore}</h2>
          <div className="score">{Number(result.score.toFixed(2))} / {result.maxScore}</div>
          <p>{t.scoreLine(result.correctCount, result.incorrectCount, result.unansweredCount)}</p>
          {result.standing && <p>{t.standing(result.standing.betterThan, result.standing.takers)}</p>}
          <p className="meta">{t.negativeNote}</p>
          <ShareScore lang={lang} slug={slug} title={title} score={result.score} max={result.maxScore} />
        </div>
        <div className="review">
          {result.details.map((d, n) => {
            const opts = (lang === 'hi' ? { ...d.options, ...Object.fromEntries(Object.entries(d.optionsHi || {}).filter(([, v]) => v)) } : d.options) || {};
            const text = (lang === 'hi' && d.questionTextHi) || d.questionText || questions[n]?.questionText;
            const exp = (lang === 'hi' && d.explanationHi) || d.explanation;
            return (
              <article key={d.questionId} className="item">
                <b>{n + 1}. {text}</b>
                <span className={d.isCorrect ? 'ok' : d.studentAnswer ? 'no' : 'skip'}>
                  {t.yourAnswer}: {d.studentAnswer ? `${d.studentAnswer}. ${opts[d.studentAnswer] || ''}` : t.notAnswered} {d.isCorrect ? '✓' : d.studentAnswer ? '✗' : ''}
                </span>
                {!d.isCorrect && <span className="ok">{t.correctAnswer}: {d.correctAnswer}. {opts[d.correctAnswer] || ''}</span>}
                {exp && <div className="exp"><b>{t.explanation}:</b> {exp}</div>}
              </article>
            );
          })}
        </div>
        <p><button className="btn ghost" type="button" onClick={() => { setAnswers({}); setI(0); setLeft(timeLimitMins * 60); setResult(null); started.current = Date.now(); setState('answering'); }}>{t.tryAgainQuiz}</button></p>
      </section>
    );
  }

  const q = questions[i];
  const done = Object.keys(answers).length;
  const pick = (l: string) => setAnswers(a => (a[q.id] === l ? (({ [q.id]: _, ...rest }) => rest)(a) : { ...a, [q.id]: l }));

  return (
    <section className="player" aria-label={t.quizTitle}>
      <div className="top">
        <span>{t.question(i + 1, questions.length)}</span>
        <span>{t.answered(done, questions.length)}</span>
        {timeLimitMins > 0 && <span role="timer" aria-live="off">{t.timeLeft}: {mmss(left)}</span>}
      </div>
      <div className="prog" aria-hidden="true"><i style={{ width: `${(done / questions.length) * 100}%` }} /></div>
      <p className="q" id={`q-${q.id}`}>{q.questionText}</p>
      {q.questionImageUrl && /^https?:\/\//.test(q.questionImageUrl) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={q.questionImageUrl} alt="" style={{ borderRadius: 10, background: '#fff' }} />
      )}
      <div className="opts" role="group" aria-labelledby={`q-${q.id}`}>
        {LETTERS.map(l => optionText(q, l) ? (
          <button key={l} type="button" className="opt" aria-pressed={answers[q.id] === l} onClick={() => pick(l)} disabled={state === 'sending'}>
            {l}. {optionText(q, l)}
          </button>
        ) : null)}
      </div>
      <div className="dots" aria-label={t.answered(done, questions.length)}>
        {questions.map((x, n) => (
          <button key={x.id} type="button" className={`${answers[x.id] ? 'done' : ''} ${n === i ? 'cur' : ''}`} onClick={() => setI(n)} aria-label={t.question(n + 1, questions.length)} aria-current={n === i ? 'step' : undefined}>{n + 1}</button>
        ))}
      </div>
      {state === 'failed' && <p className="notice" role="alert">{t.submitFailed}</p>}
      <div className="nav">
        <button className="btn ghost" type="button" onClick={() => setI(n => Math.max(0, n - 1))} disabled={i === 0}>← {t.previous}</button>
        {i < questions.length - 1
          ? <button className="btn" type="button" onClick={() => setI(n => n + 1)}>{t.next} →</button>
          : <button className="btn" type="button" onClick={submit} disabled={state === 'sending'}>{state === 'sending' ? t.submitting : t.submit}</button>}
      </div>
    </section>
  );
}

/** Shares a link whose preview card shows the score; the score is in the link itself, nothing is stored. */
function ShareScore({ lang, slug, title, score, max }: { lang: Lang; slug: string; title: string; score: number; max: number }) {
  const t = dict(lang);
  const [copied, setCopied] = useState(false);
  const s = String(Math.max(0, Number(score.toFixed(2))));
  const n = String(Math.max(1, Math.round(max)));
  const share = async () => {
    const url = location.origin + href(lang, `/quiz/${slug}/score/${s}-${n}`);
    const text = t.scoreShareText(s, n, title);
    if (navigator.share) {
      try { await navigator.share({ title, text, url }); return; } catch (e: any) { if (e?.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${text} ${url}`); setCopied(true); } catch { /* the WhatsApp link below still works */ }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, '_blank', 'noopener');
  };
  return (
    <p className="actions">
      <button type="button" className="btn" onClick={share}>{t.shareScore}</button>
      {copied && <span className="meta" role="status">{t.shareCopied}</span>}
    </p>
  );
}
