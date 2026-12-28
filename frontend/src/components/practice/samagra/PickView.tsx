'use client';

// PYQ Samagra, the simple path of the design: name and number → what to do → subject → chapter → topic → how many.
import { CSSProperties, FormEvent, useState } from 'react';
import Link from 'next/link';
import { cx } from './Card';
import { Index, MAIN_EXAMS, Row, SECONDS_PER_QUESTION, SET_MAX, TNode, nodeFits, poolOf, subjectHue } from './engine';
import { placeOf } from './SessionView';
import { UIText } from './text';

const hueStyle = (h: number) => ({ '--h': h } as CSSProperties);

/** Step one: name and mobile number, or log in with an account. */
export function StartView({ t, heading, lead, loginHref, onJoin }: {
  t: UIText; heading: string | null; lead: string | null; loginHref: string;
  onJoin: (name: string, mobile: string) => Promise<string | null>;
}) {
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = name.replace(/\s+/g, ' ').trim();
    const m = mobile.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    if (!n) { setErr(t.needName); return; }
    if (!/^[6-9]\d{9}$/.test(m)) { setErr(t.needMobile); return; }
    setErr(''); setBusy(true);
    const problem = await onJoin(n, m);
    setBusy(false);
    if (problem) setErr(problem);
  };
  return (
    <div className={cx('wrap', 'one')}>
      <h1 className={cx('pn')}>PYQ <b>समग्र</b></h1>
      <p className={cx('tag2')}>{t.tagline}</p>
      {heading && <h2 className={cx('sub1')} style={{ textAlign: 'center' }}>{heading}</h2>}
      {lead && <p className={cx('sm')} style={{ textAlign: 'center', margin: '4px 0 16px' }}>{lead}</p>}
      <form className={cx('box', 'pad', 'fm')} onSubmit={submit} noValidate>
        <label htmlFor="sg-name">{t.yourName}</label>
        <input type="text" id="sg-name" maxLength={40} autoComplete="name" value={name} onChange={e => setName(e.target.value)} />
        <label htmlFor="sg-mobile">{t.mobile}</label>
        <input type="tel" id="sg-mobile" inputMode="numeric" maxLength={18} autoComplete="tel-national" value={mobile} onChange={e => setMobile(e.target.value)} />
        <div className={cx('err')} role="alert">{err}</div>
        <button type="submit" className={cx('btn', 'w')} disabled={busy}>{t.start}</button>
        <p>{t.nameOnly}</p>
        <p>{t.haveAccount} <Link href={loginHref} className={cx('lnk')}>{t.logIn}</Link></p>
      </form>
    </div>
  );
}

/** Step two: take a test or see questions. */
export function ModeView({ idx, t, lang, name, canResume, weak, onMode, onResume, onProgress }: {
  idx: Index; t: UIText; lang: 'en' | 'hi'; name: string; canResume: boolean; weak: Row | null;
  onMode: (m: 'test' | 'read') => void; onResume: () => void; onProgress: () => void;
}) {
  return (
    <div className={cx('wrap', 'mid')}>
      <h1 className={cx('ask')}>{t.ask(name)}</h1>
      <div className={cx('duo')}>
        <button type="button" className={cx('big1', 'a')} onClick={() => onMode('test')}><strong>{t.takeTest}</strong><span>{t.takeTestSub}</span></button>
        <button type="button" className={cx('big1', 'b')} onClick={() => onMode('read')}><strong>{t.seeQ}</strong><span>{t.seeQSub}</span></button>
      </div>
      {canResume && <button type="button" className={cx('btn', 'k', 'w')} onClick={onResume}>{t.resume}</button>}
      {weak && (
        <button type="button" className={cx('nudge')} onClick={onProgress}>
          <span><b>{t.workOn}</b> {placeOf(idx, lang, weak.id)} <small>{t.ofWrong(weak.w, weak.n)}</small></span>
          <u>{t.fullAnalysis}</u>
        </button>
      )}
    </div>
  );
}

export interface Walk { m: 'test' | 'read'; ex: string; fo: string[]; oth: boolean }

/** Step three: exam on top, then subject, chapter and topic as big buttons. */
export function PickView({ idx, t, lang, w, setW, heading, onBack, onTake, notice }: {
  idx: Index; t: UIText; lang: 'en' | 'hi'; w: Walk; setW: (w: Walk) => void; heading: string | null;
  onBack: () => void; onTake: (nodeId: string) => void; notice: (m: string) => void;
}) {
  const nm = (n: TNode) => (lang === 'hi' ? n.hi : n.en);
  const exName = (code: string) => { const e = idx.exams.find(x => x.code === code); return e ? (lang === 'hi' ? e.hi : e.en) : code; };
  const pool = poolOf(idx, w.ex, '');
  const cn = new Map<string, number>();
  for (const q of pool) for (const k of q.ks) cn.set(k, (cn.get(k) || 0) + 1);
  const cx1 = new Map<string, number>();
  for (const q of idx.qs) cx1.set(q.ex, (cx1.get(q.ex) || 0) + 1);

  const cur = w.fo.length ? idx.nodes.get(w.fo[w.fo.length - 1]) || null : null;
  const depth = w.fo.length;
  let list = (cur ? cur.children : idx.roots).filter(n => nodeFits(w.ex, n));
  // An exam's own state subject (Bihar Special for BPSC) comes first.
  if (!cur && w.ex) list = [...list.filter(n => !n.exams.includes('UPSC')), ...list.filter(n => n.exams.includes('UPSC'))];
  const c = cur ? cn.get(cur.id) || 0 : pool.length;
  const step = depth === 0 ? t.chooseSubject : depth === 1 ? t.chooseChapter : t.chooseTopic;
  const others = idx.examCodes.filter(e => !MAIN_EXAMS.includes(e) && (cx1.get(e) || e !== 'QB'));
  const isOther = !!w.ex && !MAIN_EXAMS.includes(w.ex);
  const exBtn = (v: string, label: string) => (
    <button key={v || 'all'} type="button" className={cx(w.ex === v && 'on')} aria-pressed={w.ex === v} onClick={() => setW({ ...w, ex: v, oth: false })}>{label}</button>
  );
  const pick = (n: TNode) => {
    if (!cn.get(n.id)) { notice(t.noneHere); return; }
    if (n.children.length && depth < 2) setW({ ...w, fo: [...w.fo, n.id] });
    else onTake(n.id);
  };

  return (
    <div className={cx('wrap', 'mid')}>
      <div className={cx('ph')}>
        <button type="button" className={cx('bk')} onClick={onBack}>← {t.back}</button>
        <span>{w.m === 'test' ? t.test : t.seeQ}{w.fo.map(id => { const n = idx.nodes.get(id); return n ? ` › ${nm(n)}` : ''; }).join('')}</span>
      </div>
      {heading && <h2 className={cx('sub1')} style={{ margin: '0 0 10px' }}>{heading}</h2>}
      <div className={cx('exb')} role="group" aria-label={t.exam}>
        {exBtn('', t.allExams)}
        {MAIN_EXAMS.map(e => exBtn(e, e))}
        <button type="button" className={cx(isOther && 'on')} aria-expanded={w.oth} onClick={() => setW({ ...w, oth: !w.oth })}>
          {isOther ? (w.ex === 'QB' ? t.qb : w.ex) : t.others} {w.oth ? '▴' : '▾'}
        </button>
      </div>
      {w.oth && (
        <div className={cx('oth')}>
          {others.map(e => (
            <button key={e} type="button" className={cx(w.ex === e && 'on')} aria-pressed={w.ex === e} onClick={() => setW({ ...w, ex: e, oth: false })}>
              {exName(e)}<i>{cx1.get(e) || 0}</i>
            </button>
          ))}
        </div>
      )}
      <h1 className={cx('ask')}>{step}</h1>
      <div className={cx(depth ? 'rows' : 'tiles')}>
        {list.map(n => {
          const x = cn.get(n.id) || 0;
          return (
            <button key={n.id} type="button" style={hueStyle(subjectHue(idx, n))} className={cx(!x && 'nil')} onClick={() => pick(n)}>
              <span>{nm(n)}</span><i>{t.count(x)}</i>
            </button>
          );
        })}
      </div>
      <button type="button" className={cx('allq')} disabled={!c} onClick={() => onTake(cur ? cur.id : '')}>
        <strong>{cur ? t.allOf(nm(cur)) : t.allSubjects}</strong><i>{t.count(c)}</i>
      </button>
    </div>
  );
}

/** The last step of a test: how many questions, when to show the answers, and the year. */
export function SetDialog({ idx, t, lang, exam, nodeId, initialYear, onStart, onClose }: {
  idx: Index; t: UIText; lang: 'en' | 'hi'; exam: string; nodeId: string; initialYear: number;
  onStart: (o: { n: number; atEnd: boolean; year: number }) => void; onClose: () => void;
}) {
  const [n, setN] = useState<number | 'all'>(10);
  const [own, setOwn] = useState('');
  const [atEnd, setAtEnd] = useState(true);
  const [year, setYear] = useState(initialYear);
  const all = poolOf(idx, exam, nodeId);
  const c = poolOf(idx, exam, nodeId, year).length;
  const years = [...new Set(all.map(q => q.y))].filter(Boolean).sort((a, b) => b - a);
  const steps = [5, 10, 15, 20, 25, 50, 100].filter(x => x < c);
  const chosen = n === 'all' || n >= c ? 'all' : n;
  const now = Math.min(chosen === 'all' ? c : chosen, SET_MAX);
  const ownN = Math.floor(Number(own));
  const ownBad = own.trim() !== '' && !(ownN >= 1);
  const node = nodeId ? idx.nodes.get(nodeId) : null;
  const exName = exam ? (exam === 'QB' ? t.qb : (idx.exams.find(e => e.code === exam)?.[lang] || exam)) : t.allExams;
  const minutes = atEnd ? Math.ceil((now * SECONDS_PER_QUESTION) / 60) : null;
  return (
    <div className={cx('dlgBack')} data-samagra-dialog role="dialog" aria-modal="true" aria-label={t.howMany} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={cx('dlg')}>
        <h2>{node ? placeOf(idx, lang, node.id) : t.allSubjectsShort}</h2>
        <p style={{ margin: '2px 0 0' }}>{exName}</p>
        <div className={cx('f')}>
          <b>{t.howMany}</b>
          <div className={cx('nn')}>
            {steps.map(x => <button key={x} type="button" className={cx(chosen === x && !own && 'on')} aria-pressed={chosen === x} onClick={() => { setN(x); setOwn(''); }}>{x}</button>)}
            <button type="button" className={cx(chosen === 'all' && !own && 'on')} aria-pressed={chosen === 'all'} onClick={() => { setN('all'); setOwn(''); }}>{t.all} ({c})</button>
          </div>
          {c > 1 && (
            <>
              <div className={cx('own')}>
                <label htmlFor="sg-own">{t.ownNumber}</label>
                <input type="number" id="sg-own" inputMode="numeric" min={1} max={c} placeholder={t.eg} value={own}
                  onChange={e => { setOwn(e.target.value); const v = Math.floor(Number(e.target.value)); if (v >= 1) setN(v); }} />
              </div>
              <div className={cx('err')} role="alert">{ownBad ? t.typeOne : own && ownN > c ? t.allComing(c) : ''}</div>
            </>
          )}
        </div>
        <div className={cx('f')}>
          <b>{t.whenAnswers}</b>
          <div className={cx('nn', 'two')}>
            <button type="button" className={cx(atEnd && 'on')} aria-pressed={atEnd} onClick={() => setAtEnd(true)}>{t.atEnd}</button>
            <button type="button" className={cx(!atEnd && 'on')} aria-pressed={!atEnd} onClick={() => setAtEnd(false)}>{t.afterEach}</button>
          </div>
        </div>
        {years.length > 1 && (
          <div className={cx('f')}>
            <label htmlFor="sg-year">{t.year}</label>
            <select id="sg-year" value={year} onChange={e => setYear(Number(e.target.value))}>
              <option value={0}>{t.allYears}</option>
              {years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        )}
        <button type="button" className={cx('btn', 'w')} style={{ marginTop: 15 }} disabled={ownBad || !now} onClick={() => onStart({ n: now, atEnd, year })}>
          {t.startN(now, minutes)}
        </button>
        <button type="button" className={cx('lnk', 'cl1')} onClick={onClose}>{t.back}</button>
      </div>
    </div>
  );
}
