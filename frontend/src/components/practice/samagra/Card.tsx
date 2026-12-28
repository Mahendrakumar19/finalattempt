'use client';

// One question as an exam sheet: tags, the question in Hindi, English or both, OMR bubbles, answer and explanation.
import FormattedExplanation from '@/components/FormattedExplanation';
import s from './samagra.module.css';
import { Index, QLang } from './engine';
import { UIText } from './text';

export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).map(n => s[n as string] || n).join(' ');

export interface Item {
  id: string; exam: string | null; year: number | null; difficulty: number | null;
  questionText: string; questionTextHi: string | null; questionImageUrl: string | null;
  options: Record<string, string>; optionsHi: Record<string, string | null>;
  correctAnswer: string; explanation: string | null; explanationHi: string | null;
  /** The answer was worked out by AI, not taken from an official key. */
  aiAnswer?: boolean;
}

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

/** The texts to show for the chosen language: Hindi, English, or both; the other one when only it exists. */
export function pickLines(ql: QLang, hi: string | null | undefined, en: string | null | undefined): { lang: 'hi' | 'en'; text: string }[] {
  const out: { lang: 'hi' | 'en'; text: string }[] = [];
  if (hi && (ql !== 'en' || !en)) out.push({ lang: 'hi', text: hi });
  if (en && (ql !== 'hi' || !hi)) out.push({ lang: 'en', text: en });
  return out;
}

interface Props {
  idx: Index; item: Item; num: number; t: UIText; lang: 'en' | 'hi'; ql: QLang;
  /** A test is running: answers are not shown and tags cannot be pressed. */
  lock: boolean; reveal: boolean; read: boolean; picked: string | undefined; saved: boolean;
  onAnswer: (letter: string) => void; onSave: () => void; onShow: () => void;
}

export default function Card(p: Props) {
  const { idx, item: q, t, ql } = p;
  const meta = idx.byId.get(q.id);
  const letters = LETTERS.filter(l => q.options[l] || q.optionsHi[l]);
  const nm = (id: string) => { const n = idx.nodes.get(id); return n ? (p.lang === 'hi' ? n.hi : n.en) : id; };
  const optText = (l: string) => {
    const h = q.optionsHi[l]; const e = q.options[l];
    if (ql === 'both' && h && e && h !== e) return <span lang="hi">{h}<small lang="en">{e}</small></span>;
    return <span>{ql === 'en' ? e || h : h || e}</span>;
  };
  const expl = pickLines(ql, q.explanationHi, q.explanation);
  return (
    <article className={cx('box', 'q')}>
      <div className={cx('tags')}>
        {meta && <span className={cx('ex')}>{meta.ex === 'QB' ? t.qb : meta.ex}{meta.y ? ` ${meta.y}` : ''}</span>}
        {!p.lock && meta && <span>{nm(meta.ks[meta.ks.length - 1])}</span>}
      </div>
      <div className={cx('no')}>
        <span>{t.question} {p.num}</span>
        {p.read && <button type="button" className={cx('lnk', 'noprint')} onClick={p.onSave}>{p.saved ? t.unsave : t.save}</button>}
      </div>
      {pickLines(ql, q.questionTextHi, q.questionText).map(x => <div key={x.lang} lang={x.lang} className={cx('qt')}>{x.text}</div>)}
      {q.questionImageUrl && (
        // Question images come from the question bank at any size.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={q.questionImageUrl} alt="" className={cx('qimg')} />
      )}
      <div className={cx('ops')}>
        {letters.map(l => {
          const ok = p.reveal && l === q.correctAnswer;
          const bad = p.reveal && p.picked === l && l !== q.correctAnswer;
          return (
            <button key={l} type="button" data-samagra-op aria-pressed={p.picked === l} disabled={p.reveal || p.read} onClick={() => p.onAnswer(l)}
              className={cx('op1', ok ? 'ok' : bad ? 'no1' : p.picked === l && 'pk')}>
              <span className={cx('bub')}>{l}</span>{optText(l)}<em>{ok ? `✓ ${t.correct}` : bad ? `✗ ${t.yourAnswer}` : ''}</em>
            </button>
          );
        })}
      </div>
      {p.reveal && (
        <div className={cx('exp')}>
          <h3>{t.answer}: {q.correctAnswer}</h3>
          {expl.length ? expl.map(x => <div key={x.lang} lang={x.lang}><FormattedExplanation content={x.text} /></div>) : <p>{t.noExplanation}</p>}
          {(q.aiAnswer || meta?.ai) && <p className={cx('note')}>{t.aiNote}</p>}
        </div>
      )}
      {p.read && (
        <div className={cx('act')}>
          <button type="button" className={cx('btn', 'o')} onClick={p.onShow}>{p.reveal ? t.hideAnswer : t.showAnswer}</button>
        </div>
      )}
    </article>
  );
}
