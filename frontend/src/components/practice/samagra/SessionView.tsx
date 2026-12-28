'use client';

// PYQ Samagra session: a test (answers at the end, timed, OMR palette), practice (answer after each question)
// or reading (all questions in one printable list); then the result with the rank and the topics to work on.
import { ReactNode, useEffect, useState } from 'react';
import Card, { Item, cx } from './Card';
import { Index, QLang, Row, weakOf } from './engine';
import { UIText } from './text';

export type SessMode = 'test' | 'learn' | 'read';
export interface Air { state: 'loading' | 'ok' | 'error'; rank?: number | null; total?: number }
export interface Sess {
  mode: SessMode; ids: string[]; items: Record<string, Item>;
  view: number[]; i: number; ans: Record<string, string>; rev: Record<string, boolean>; show: Record<string, boolean>;
  fl: Partial<Record<RefKey, string>>; page: number; neg: number;
  t0: number; t1: number | null; end: number | null; done: boolean; review: boolean; testId: string | null; air: Air | null;
  /** Opened from the Saved list. */
  fromSaved?: boolean;
}
export type RefKey = 'ex' | 'y' | 'k2';
export const isLive = (s: Sess | null) => !!s && s.mode === 'test' && !s.done;

export function tally(s: Sess, which: number[]) {
  let c = 0; let w = 0;
  for (const i of which) { const id = s.ids[i]; const a = s.ans[id]; if (a) { if (a === s.items[id]?.correctAnswer) c++; else w++; } }
  return { c, w, s: which.length - c - w };
}

const nodeName = (idx: Index, lang: 'en' | 'hi', id: string | undefined) => { const n = id ? idx.nodes.get(id) : null; return n ? (lang === 'hi' ? n.hi : n.en) : ''; };
/** "Chapter › Topic" of a node, for headings and advice. */
export function placeOf(idx: Index, lang: 'en' | 'hi', id: string): string {
  const out: string[] = [];
  for (let n = idx.nodes.get(id); n && n.parent; n = n.parent) out.unshift(lang === 'hi' ? n.hi : n.en);
  return out.join(' › ') || nodeName(idx, lang, id);
}

interface Props {
  idx: Index; t: UIText; lang: 'en' | 'hi'; ql: QLang; sess: Sess; saved: Set<string>;
  update: (f: (s: Sess) => Sess) => void; setQl: (q: QLang) => void;
  onBack: () => void; onAnswer: (id: string, letter: string) => void; onSave: (id: string) => void;
  onSubmit: () => void; onTimeUp: () => void; onTopic: (id: string) => void; onSeeWrong: (id: string) => void;
  onRetry: () => void; onNewSet: () => void; onRank: () => void; onRankAgain: () => void;
}

export function QlangSeg({ ql, setQl, t }: { ql: QLang; setQl: (q: QLang) => void; t: UIText }) {
  return (
    <div className={cx('seg')} role="group" aria-label={t.qlang}>
      {([['hi', 'हिंदी'], ['en', 'English'], ['both', t.both]] as const).map(([v, l]) => (
        <button key={v} type="button" className={cx(ql === v && 'on')} aria-pressed={ql === v} onClick={() => setQl(v)}>{l}</button>
      ))}
    </div>
  );
}

function Timer({ end, onTimeUp }: { end: number; onTimeUp: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const r = Math.max(0, Math.round((end - now) / 1000));
  useEffect(() => { if (r <= 0) onTimeUp(); }, [r, onTimeUp]);
  const h = Math.floor(r / 3600);
  const txt = `${h ? `${h}:` : ''}${String(Math.floor((r % 3600) / 60)).padStart(2, '0')}:${String(r % 60).padStart(2, '0')}`;
  return <span className={cx('time', r < 60 && 'low')} role="timer">{txt}</span>;
}

export default function SessionView(p: Props) {
  const { idx, t, sess: S, update } = p;
  const live = isLive(S);
  const nm = (id: string | undefined) => nodeName(idx, p.lang, id);
  if (S.done && !S.review) return <Result {...p} />;

  const head = (extra: ReactNode) => (
    <div className={cx('sh')}>
      <div className={cx('wrap')}>
        <button type="button" className={cx('btn', 'o')} onClick={p.onBack}>← {t.back}</button>
        {live && S.end ? <Timer end={S.end} onTimeUp={p.onTimeUp} /> : <b>{t.count(S.view.length)}</b>}
        <span className={cx('sp')} />
        <QlangSeg ql={p.ql} setQl={p.setQl} t={t} />
        {extra}
      </div>
    </div>
  );

  // A long reading list can be narrowed by year, exam and topic.
  const refine = () => {
    if (S.mode !== 'read') return null;
    const options = (key: RefKey) => {
      const m = new Map<string, string>();
      for (const id of S.ids) {
        const q = idx.byId.get(id); if (!q) continue;
        const v = key === 'ex' ? q.ex : key === 'y' ? (q.y ? String(q.y) : '') : q.ks[2];
        if (v && !m.has(v)) m.set(v, key === 'ex' ? (v === 'QB' ? t.qb : v) : key === 'y' ? v : nm(v));
      }
      const e = [...m];
      if (key === 'y') e.sort((a, b) => Number(b[0]) - Number(a[0]));
      else if (key === 'ex') e.sort((a, b) => idx.examCodes.indexOf(a[0]) - idx.examCodes.indexOf(b[0]));
      else e.sort((a, b) => (idx.nodes.get(a[0])?.order ?? 0) - (idx.nodes.get(b[0])?.order ?? 0));
      return e;
    };
    const set = (key: RefKey, v: string) => update(s => {
      const fl = { ...s.fl, [key]: v };
      const view = s.ids.map((_, i) => i).filter(i => {
        const q = idx.byId.get(s.ids[i]); if (!q) return false;
        return (!fl.ex || q.ex === fl.ex) && (!fl.y || q.y === Number(fl.y)) && (!fl.k2 || q.ks[2] === fl.k2);
      });
      return { ...s, fl, view, i: 0, page: 20 };
    });
    const labels: Record<RefKey, string> = { y: t.year, ex: t.exam, k2: t.levels[2] };
    const shown = (['y', 'ex', 'k2'] as RefKey[]).map(k => ({ k, o: options(k) })).filter(x => x.o.length > 1);
    if (!shown.length) return null;
    return (
      <div className={cx('ref')}>
        {shown.map(({ k, o }) => (
          <label key={k}>{labels[k]}
            <select value={S.fl[k] || ''} onChange={e => set(k, e.target.value)}>
              <option value="">{t.all}</option>
              {o.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        ))}
      </div>
    );
  };

  const none = (
    <div className={cx('box', 'empty')}>
      <h2>{t.noneInSel}</h2><p>{t.changeOne}</p>
      <button type="button" className={cx('btn')} onClick={() => update(s => ({ ...s, fl: {}, view: s.ids.map((_, i) => i), i: 0 }))}>{t.showAllQ}</button>
    </div>
  );

  const card = (i: number, num: number) => {
    const id = S.ids[i];
    const item = S.items[id];
    if (!item) return null;
    const read = S.mode === 'read';
    const reveal = S.done || (read ? !!S.show[id] : S.mode === 'learn' && (!!S.ans[id] || !!S.show[id]));
    return (
      <Card key={id} idx={idx} item={item} num={num} t={t} lang={p.lang} ql={p.ql} lock={live} reveal={reveal} read={read}
        picked={S.ans[id]} saved={p.saved.has(id)} onAnswer={l => p.onAnswer(id, l)} onSave={() => p.onSave(id)}
        onShow={() => update(s => ({ ...s, show: { ...s.show, [id]: !s.show[id] } }))} />
    );
  };

  if (S.mode === 'read') {
    const allShown = S.view.length > 0 && S.view.every(i => S.show[S.ids[i]]);
    const groupOf = (i: number) => { const q = idx.byId.get(S.ids[i]); return q ? q.ks.slice(1, 3).map(nm).join(' › ') || nm(q.ks[0]) : ''; };
    let last: string | null = null;
    return (
      <>
        {head(<>
          <button type="button" className={cx('btn', 'o')} onClick={() => update(s => ({ ...s, show: Object.fromEntries(s.view.map(i => [s.ids[i], !allShown])) }))}>{allShown ? t.hideAll : t.showAll}</button>
          <button type="button" className={cx('btn', 'k')} onClick={() => { update(s => ({ ...s, page: 1e9 })); setTimeout(() => window.print(), 300); }}>{t.print}</button>
        </>)}
        <div className={cx('wrap')}>
          {refine()}
          {S.view.length ? S.view.slice(0, S.page).map((i, n) => {
            const g = groupOf(i);
            const heading = g !== last && g !== '' ? <h2 className={cx('gh')}>{g}</h2> : null;
            last = g;
            return <div key={S.ids[i]}>{heading}{card(i, n + 1)}</div>;
          }) : none}
          {S.view.length > S.page && (
            <p style={{ textAlign: 'center' }}>
              <button type="button" className={cx('btn')} onClick={() => update(s => ({ ...s, page: s.page + 20 }))}>{t.showMore} ({S.view.length - S.page})</button>
            </p>
          )}
        </div>
      </>
    );
  }

  const i = S.view[S.i];
  const id = i == null ? null : S.ids[i];
  const lastQ = S.i >= S.view.length - 1;
  const go = (n: number) => { if (n >= 0 && n < S.view.length) update(s => ({ ...s, i: n })); };
  return (
    <>
      {head(live ? <button type="button" className={cx('btn')} onClick={p.onSubmit}>{t.submitTest}</button>
        : S.done ? <button type="button" className={cx('btn', 'k')} onClick={() => update(s => ({ ...s, review: false }))}>{t.result}</button> : null)}
      <div className={cx('wrap')}>
        {i == null || !id ? none : (
          <div className={cx('qg')}>
            <div>
              <KeyNav onPrev={() => go(S.i - 1)} onNext={() => go(S.i + 1)} />
              {card(i, S.i + 1)}
              <div className={cx('act')} style={{ marginTop: 0 }}>
                <button type="button" className={cx('btn', 'o')} disabled={!S.i} onClick={() => go(S.i - 1)}>{t.prev}</button>
                <button type="button" className={cx('btn', 'o')} onClick={() => p.onSave(id)}>{p.saved.has(id) ? t.unsave : t.save}</button>
                {live && <button type="button" className={cx('btn', 'o')} onClick={() => update(s => ({ ...s, rev: { ...s.rev, [id]: !s.rev[id] } }))}>{S.rev[id] ? t.unmark : t.markReview}</button>}
                {live && S.ans[id] && <button type="button" className={cx('btn', 'o')} onClick={() => p.onAnswer(id, '')}>{t.clearAnswer}</button>}
                {!live && S.mode === 'learn' && !S.ans[id] && !S.show[id] && !S.done && (
                  <button type="button" className={cx('btn', 'o')} onClick={() => update(s => ({ ...s, show: { ...s.show, [id]: true } }))}>{t.showAnswer}</button>
                )}
                <span className={cx('sp')} />
                {lastQ && S.mode === 'learn' && !S.done
                  ? <button type="button" className={cx('btn')} onClick={p.onSubmit}>{t.finish}</button>
                  : <button type="button" className={cx('btn')} disabled={lastQ} onClick={() => go(S.i + 1)}>{t.next}</button>}
              </div>
            </div>
            <aside className={cx('box', 'pad')}>
              <div className={cx('bh')}><h2>{t.allQuestions}</h2></div>
              <div className={cx('pal')}>
                {S.view.map((v, n) => {
                  const qid = S.ids[v]; const a = S.ans[qid]; const shown = !live && a;
                  const cls = shown ? (a === S.items[qid]?.correctAnswer ? 'c' : 'x') : a ? 'a' : null;
                  return <button key={qid} type="button" className={cx(cls, S.rev[qid] && 'm', n === S.i && 'cur')} aria-label={`${t.question} ${n + 1}`} onClick={() => go(n)}>{n + 1}</button>;
                })}
              </div>
              <div className={cx('leg')}>{live ? t.legendTest : t.legendDone}</div>
            </aside>
          </div>
        )}
      </div>
    </>
  );
}

/** Left and right arrow keys move between questions; A–E or 1–5 choose an option. */
function KeyNav({ onPrev, onNext }: { onPrev: () => void; onNext: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement)?.tagName || '')) return;
      if (document.querySelector('[data-samagra-dialog]')) return;
      if (e.key === 'ArrowRight') onNext();
      else if (e.key === 'ArrowLeft') onPrev();
      else {
        let j = 'abcde'.indexOf(e.key.toLowerCase());
        if (j < 0 && /^[1-5]$/.test(e.key)) j = Number(e.key) - 1;
        const b = j >= 0 ? document.querySelectorAll<HTMLButtonElement>('[data-samagra-op]')[j] : null;
        if (b && !b.disabled) b.click();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onPrev, onNext]);
  return null;
}

export function TopicTable({ idx, t, lang, rows, onPractise }: { idx: Index; t: UIText; lang: 'en' | 'hi'; rows: Row[]; onPractise: (id: string) => void }) {
  return (
    <div className={cx('tw')}>
      <table className={cx('tb')}>
        <thead><tr><th>{t.topic}</th><th>{t.questions}</th><th>{t.right}</th><th>{t.wrong}</th><th /><th /></tr></thead>
        <tbody>
          {rows.map(r => {
            const pct = Math.round((r.c / Math.max(1, r.n)) * 100);
            return (
              <tr key={r.id}>
                <td>{nodeName(idx, lang, r.id) || r.id}</td><td>{r.n}</td><td>{r.c}</td><td>{r.w}</td>
                <td><div className={cx('bar')} role="img" aria-label={`${pct}%`}><u style={{ width: `${pct}%` }} /></div></td>
                <td><button type="button" className={cx('lnk')} onClick={() => onPractise(r.id)}>{t.practise}</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** "Work on these": the weak topics with buttons to see the wrong questions or take a test on the topic. */
export function Advice({ idx, t, lang, rows, max, tip, onSeeWrong, onTopic }: {
  idx: Index; t: UIText; lang: 'en' | 'hi'; rows: Row[]; max: number; tip?: string | null;
  onSeeWrong: (id: string) => void; onTopic: (id: string) => void;
}) {
  return (
    <section className={cx('box', 'pad', 'adv')}>
      <h2>{t.workOnThese}</h2>
      {rows.slice(0, max).map(r => (
        <div key={r.id} className={cx('wk')}>
          <div><strong>{placeOf(idx, lang, r.id)}</strong><span>{t.wrongOf(r.w, r.c + r.w)}</span></div>
          <div className={cx('wb')}>
            <button type="button" className={cx('btn', 'o')} onClick={() => onSeeWrong(r.id)}>{t.seeWrong}</button>
            <button type="button" className={cx('btn')} onClick={() => onTopic(r.id)}>{t.takeTest}</button>
          </div>
        </div>
      ))}
      {tip && <p className={cx('tip')}>{tip}</p>}
    </section>
  );
}

function Result(p: Props) {
  const { idx, t, sess: S, update } = p;
  const all = S.ids.map((_, i) => i);
  const r = tally(S, all);
  const neg = S.mode === 'test' ? S.neg : 0;
  const score = Math.round((r.c - r.w * neg) * 100) / 100;
  const sec = Math.floor(((S.t1 ?? S.t0) - S.t0) / 1000);
  const groups = new Map<string, Row>();
  S.ids.forEach(id => {
    const q = idx.byId.get(id); if (!q) return;
    const k = q.ks[Math.min(2, q.ks.length - 1)];
    const g = groups.get(k) || { id: k, n: 0, c: 0, w: 0 };
    g.n++;
    const a = S.ans[id];
    if (a) { if (a === S.items[id]?.correctAnswer) g.c++; else g.w++; }
    groups.set(k, g);
  });
  const rows = [...groups.values()].sort((a, b) => a.c / a.n - b.c / b.n);
  const weak = weakOf(rows, 1);
  const review = (onlyWrong: boolean) => update(s => ({
    ...s, review: true, fl: {}, i: 0,
    view: s.ids.map((_, i) => i).filter(i => { const id = s.ids[i]; return !onlyWrong || (!!s.ans[id] && s.ans[id] !== s.items[id]?.correctAnswer); }),
  }));
  const air = S.air;
  return (
    <div className={cx('wrap')}>
      <div className={cx('hero')}>
        <div><h1>{t.yourResult}</h1><p>{t.timeTaken(Math.floor(sec / 60), sec % 60)}</p></div>
        <div className={cx('act')} style={{ margin: 0 }}>
          <button type="button" className={cx('btn')} onClick={() => review(false)}>{t.reviewAll}</button>
          <button type="button" className={cx('btn', 'o')} disabled={!r.w} onClick={() => review(true)}>{t.onlyWrong}</button>
          <button type="button" className={cx('btn', 'o')} onClick={p.onRetry}>{t.retry}</button>
          <button type="button" className={cx('btn', 'o')} onClick={p.onNewSet}>{t.newTest}</button>
        </div>
      </div>
      <div className={cx('air')}>
        {!air || air.state === 'loading' ? <span>{t.rankWorking}</span>
          : air.state === 'error' ? <><span>{t.netError}</span><button type="button" className={cx('btn')} onClick={p.onRankAgain}>{t.tryAgain}</button></>
            : <>
              <div><b>{air.rank || '–'} <small>/ {air.total}</small></b><span>{t.airLabel}</span></div>
              <button type="button" className={cx('btn')} onClick={p.onRank}>{t.seeRank}</button>
            </>}
      </div>
      {weak.length
        ? <Advice idx={idx} t={t} lang={p.lang} rows={weak} max={3} onSeeWrong={p.onSeeWrong} onTopic={p.onTopic} />
        : r.c + r.w >= 5 ? <section className={cx('box', 'pad', 'adv', 'good')}><h2>{t.wellDone}</h2></section> : null}
      <div className={cx('sc')}>
        <div><b>{score}</b><span>{t.score} / {S.ids.length}</span></div>
        <div><b>{r.c}</b><span>{t.right}</span></div>
        <div><b>{r.w}</b><span>{t.wrong}</span></div>
        <div><b>{r.s}</b><span>{t.skipped}</span></div>
        <div><b>{r.c + r.w ? Math.round((r.c / (r.c + r.w)) * 100) : 0}%</b><span>{t.accuracy}</span></div>
      </div>
      <div className={cx('box', 'pad')}>
        <div className={cx('bh')}><h2>{t.byTopic}</h2></div>
        <TopicTable idx={idx} t={t} lang={p.lang} rows={rows} onPractise={p.onTopic} />
      </div>
    </div>
  );
}
