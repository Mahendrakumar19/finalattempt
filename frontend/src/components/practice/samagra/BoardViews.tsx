'use client';

// PYQ Samagra: the All India Rank list and the student's own progress with advice.
import Link from 'next/link';
import { cx } from './Card';
import { Index, Mine, topicRows, triedOf, weakOf, weakType } from './engine';
import { Advice, TopicTable, placeOf } from './SessionView';
import { UIText } from './text';

export interface RankRow { rank: number; name: string; c: number; w: number; score: number; me?: boolean }
export interface RankData { total: number; top: RankRow[]; me: { c: number; w: number; score: number; rank: number | null } | null }

export function RankView({ t, data, error, onPractise, onRetry }: {
  t: UIText; data: RankData | null; error: boolean; onPractise: () => void; onRetry: () => void;
}) {
  const hero = <div className={cx('hero')}><div><h1>{t.rankTitle}</h1><p>{t.rankLead}</p></div></div>;
  if (error && !data) return <div className={cx('wrap')}>{hero}<div className={cx('box', 'empty')}><p>{t.netError}</p><button type="button" className={cx('btn')} onClick={onRetry}>{t.tryAgain}</button></div></div>;
  if (!data) return <div className={cx('wrap')}>{hero}<div className={cx('box', 'empty')}>{t.rankLoading}</div></div>;
  const m = data.me;
  return (
    <div className={cx('wrap')}>
      {hero}
      <div className={cx('air')}>
        {m && m.rank ? (
          <>
            <div><b>{m.rank} <small>/ {data.total}</small></b><span>{t.yourRank}</span></div>
            <div><b>{m.score}</b><span>{t.yourScore}</span></div>
          </>
        ) : (
          <>
            <div><b>{data.total}</b><span>{t.ranked}</span></div>
            <span>{t.answerOne}</span>
            <button type="button" className={cx('btn')} onClick={onPractise}>{t.takeTest}</button>
          </>
        )}
      </div>
      <div className={cx('box', 'pad')}>
        <div className={cx('tw')}>
          <table className={cx('tb', 'rk')}>
            <thead><tr><th>{t.rankCol}</th><th>{t.student}</th><th>{t.score}</th><th>{t.right}</th><th>{t.wrong}</th><th>{t.accuracy}</th></tr></thead>
            <tbody>
              {data.top.length ? data.top.map((x, i) => (
                <tr key={i} className={cx(x.me && 'me')}>
                  <td>{x.rank}</td><td>{x.name}{x.me ? ` (${t.you})` : ''}</td><td>{x.score}</td><td>{x.c}</td><td>{x.w}</td>
                  <td>{Math.round((x.c / Math.max(1, x.c + x.w)) * 100)}%</td>
                </tr>
              )) : <tr><td colSpan={6}>{t.noOne}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function ProgressView({ idx, t, lang, mine, onTopic, onSeeWrong, onRedoWrong, onStart }: {
  idx: Index; t: UIText; lang: 'en' | 'hi'; mine: Mine;
  onTopic: (id: string) => void; onSeeWrong: (id: string) => void; onRedoWrong: () => void; onStart: () => void;
}) {
  const done = idx.qs.filter(q => triedOf(mine, q.id));
  const c = done.filter(q => mine.right.has(q.id)).length;
  const by = (level: number) => {
    const g = new Map<string, { id: string; n: number; c: number; w: number }>();
    for (const q of done) {
      const k = q.ks[Math.min(level, q.ks.length - 1)];
      const r = g.get(k) || { id: k, n: 0, c: 0, w: 0 };
      r.n++; if (mine.right.has(q.id)) r.c++; else r.w++;
      g.set(k, r);
    }
    return [...g.values()].sort((a, b) => a.c / a.n - b.c / b.n);
  };
  const rows = topicRows(idx, mine);
  const weak = weakOf(rows, 2);
  const wt = weakType(idx, mine);
  const tip = wt ? t.typeTip(t.types[wt.type] || wt.type, wt.wrong, wt.n) : null;
  const strong = rows.filter(r => r.n >= 3 && r.c / r.n >= 0.8).sort((a, b) => b.n - a.n).slice(0, 4);
  return (
    <div className={cx('wrap')}>
      <div className={cx('hero')}><div><h1>{t.progTitle}</h1><p>{t.progLead}</p></div></div>
      {done.length ? (
        <>
          <div className={cx('sc', 'four')}>
            <div><b>{done.length}</b><span>{t.attempted} / {idx.qs.length}</span></div>
            <div><b>{c}</b><span>{t.right}</span></div>
            <div><b>{done.length - c}</b><span>{t.wrong}</span></div>
            <div><b>{Math.round((c / done.length) * 100)}%</b><span>{t.accuracy}</span></div>
          </div>
          {weak.length || tip
            ? <Advice idx={idx} t={t} lang={lang} rows={weak} max={5} tip={tip} onSeeWrong={onSeeWrong} onTopic={onTopic} />
            : (
              <section className={cx('box', 'pad', 'adv', 'good')}>
                <h2>{done.length < 10 ? t.fewMore : t.noWeak}</h2>
                <p style={{ margin: '4px 0 0' }}>{done.length < 10 ? t.fewMoreBody : t.keepGoing}</p>
              </section>
            )}
          {strong.length > 0 && (
            <section className={cx('box', 'pad')}>
              <h2 style={{ fontSize: 18.5, marginBottom: 9 }}>{t.strongIn}</h2>
              <div className={cx('chips')}>
                {strong.map(r => <span key={r.id} className={cx('chip', 'gd')}>{placeOf(idx, lang, r.id)} <i>{t.rightOf(r.c, r.n)}</i></span>)}
              </div>
            </section>
          )}
          <div className={cx('box', 'pad')}><div className={cx('bh')}><h2>{t.bySubject}</h2></div><TopicTable idx={idx} t={t} lang={lang} rows={by(0)} onPractise={onTopic} /></div>
          <div className={cx('box', 'pad')}><div className={cx('bh')}><h2>{t.byTopic}</h2></div><TopicTable idx={idx} t={t} lang={lang} rows={by(2)} onPractise={onTopic} /></div>
          <div className={cx('act')}>
            <button type="button" className={cx('btn')} disabled={done.length === c} onClick={onRedoWrong}>{t.redoWrong}</button>
            <Link href="/practice/progress" className={cx('btn', 'o')}>{t.fullProgress}</Link>
          </div>
        </>
      ) : (
        <div className={cx('box', 'empty')}>
          <h2>{t.nothingYet}</h2><p>{t.nothingYetBody}</p>
          <button type="button" className={cx('btn')} onClick={onStart}>{t.takeTest}</button>
        </div>
      )}
    </div>
  );
}
