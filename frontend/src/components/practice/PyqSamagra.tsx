'use client';

// PYQ Samagra: previous year questions of every exam, by subject, chapter and topic.
// The path of the design: name and mobile number (or a login) → take a test or see questions → exam → subject →
// chapter → topic → how many. Tests are marked on the server; the All India Rank and the progress page follow.

import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { useTranslation } from '@/context/LocaleContext';
import {
  SAMAGRA_GUEST_KEY, answerSamagraQuestion, beginPracticeTest, createPracticeTest, getSamagraIndex, getSamagraItems, getSamagraMine,
  getSamagraRank, joinSamagra, linkSamagraGuest, saveSamagraQuestion, savePracticeAnswer, startSamagraTest, submitPracticeTest,
} from '@/services/auth';
import { notify } from '@/utils/notify';
import s from './samagra/samagra.module.css';
import { Item, cx } from './samagra/Card';
import SessionView, { Sess, SessMode, isLive } from './samagra/SessionView';
import { ProgressView, RankData, RankView } from './samagra/BoardViews';
import { ModeView, PickView, SetDialog, StartView, Walk } from './samagra/PickView';
import {
  Index, Mine, NO_MINE, QLang, SECONDS_PER_QUESTION, SET_MAX, parseIndex, pickSet, poolOf, sortSyllabus, topicRows, weakOf,
} from './samagra/engine';
import { Overview, TEXT, samagraPath } from './samagra/shared';
import { UI } from './samagra/text';

/** Older links named tabs of earlier versions of the page; they all open the start now. */
export type Tab = string;
type View = 'home' | 'q' | 'rank' | 'prog';
const QL_KEY = 'samagra_qlang';
const NAME_KEY = 'samagra_guest_name';
/** The clock, read only in event handlers. */
const now = () => Date.now();

interface Dialog { title: string; body: string; yes: string; act: () => void }

const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const itemFromTestRow = (q: Record<string, string | null>): Item => {
  const letters = LETTERS.filter(l => q[`option${l}`]);
  return {
    id: String(q.id), exam: null, year: null, difficulty: null,
    questionText: q.questionText || '', questionTextHi: q.questionTextHi || null, questionImageUrl: q.questionImageUrl || null,
    options: Object.fromEntries(letters.map(l => [l, q[`option${l}`] || ''])),
    optionsHi: Object.fromEntries(letters.map(l => [l, q[`option${l}Hi`] || null])),
    correctAnswer: '', explanation: null, explanationHi: null,
  };
};

const readLocal = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const writeLocal = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } };

/**
 * initialExam and initialYear come from the page address (/pyq-samagra/upsc, /pyq-samagra/upsc/2026);
 * initialOverview is read on the server, so the page's heading is in its HTML.
 */
export default function PyqSamagra({ initialExam = null, initialYear = null, initialOverview = null }: {
  initialTab?: Tab; initialExam?: string | null; initialYear?: number | null; initialOverview?: Overview | null;
}) {
  const pathname = usePathname();
  const { isAuthenticated, isLoading: authLoading, accessToken, user } = useAuth();
  const { locale } = useTranslation();
  const lang = locale === 'hi' ? 'hi' : 'en';
  const t = UI[lang];

  const [idx, setIdx] = useState<Index | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [guest, setGuest] = useState<{ token: string; name: string } | null>(() => {
    if (typeof window === 'undefined') return null;
    const token = readLocal(SAMAGRA_GUEST_KEY);
    return token ? { token, name: readLocal(NAME_KEY) || '' } : null;
  });
  const [mineState, setMine] = useState<Mine>(NO_MINE);
  const [view, setView] = useState<View>('home');
  const [walk, setWalk] = useState<Walk | null>(null);
  const [exam, setExam] = useState(initialExam || '');
  const [setFor, setSetFor] = useState<string | null>(null);
  const [sess, setSess] = useState<Sess | null>(null);
  const [busy, setBusy] = useState(false);
  const [dlg, setDlg] = useState<Dialog | null>(null);
  const [rank, setRank] = useState<{ data: RankData | null; error: boolean }>({ data: null, error: false });
  const [ql, setQlState] = useState<QLang>(() => {
    if (typeof window !== 'undefined') { const v = readLocal(QL_KEY); if (v === 'hi' || v === 'en' || v === 'both') return v; }
    return lang;
  });
  const setQl = (v: QLang) => { setQlState(v); writeLocal(QL_KEY, v); };
  const submitting = useRef(false);

  const known = isAuthenticated || !!guest;
  const mine = known ? mineState : NO_MINE;
  const name = isAuthenticated ? (user?.fullName || '').split(' ')[0] || t.nav.home : guest?.name || '';

  useEffect(() => {
    let off = false;
    getSamagraIndex().then(r => {
      if (off) return;
      if (r.success && r.data) setIdx(parseIndex(r.data)); else setLoadErr(true);
    }).catch(() => { if (!off) setLoadErr(true); });
    return () => { off = true; };
  }, []);

  const loadMine = useCallback(() => {
    if (!isAuthenticated && !guest) return;
    getSamagraMine(accessToken || undefined).then(r => {
      if (r.success && r.data) setMine({ right: new Set(r.data.right), wrong: new Set(r.data.wrong), saved: new Set(r.data.saved) });
    }).catch(() => {});
  }, [isAuthenticated, accessToken, guest]);
  useEffect(() => { loadMine(); }, [loadMine]);

  // A guest who logged in: their answers move to the account, and the guest token is no longer needed.
  useEffect(() => {
    if (!isAuthenticated || !guest) return;
    let off = false;
    linkSamagraGuest(accessToken || undefined).then(r => {
      if (off || !r.success) return;
      writeLocal(SAMAGRA_GUEST_KEY, null); writeLocal(NAME_KEY, null);
      setGuest(null);
    }).catch(() => {});
    return () => { off = true; };
  }, [isAuthenticated, accessToken, guest]);

  const loadRank = useCallback(async (): Promise<RankData | null> => {
    try {
      const r = await getSamagraRank(accessToken || undefined);
      if (r.success && r.data) { setRank({ data: r.data, error: false }); return r.data as RankData; }
    } catch { /* shown below */ }
    setRank(x => ({ data: x.data, error: true }));
    return null;
  }, [accessToken]);
  // The student's own rank shows in the bar from the start.
  useEffect(() => {
    if (!known) return;
    let off = false;
    getSamagraRank(accessToken || undefined).then(r => { if (!off && r.success && r.data) setRank({ data: r.data, error: false }); }).catch(() => {});
    return () => { off = true; };
  }, [known, accessToken]);

  const airFor = useCallback(async () => {
    setSess(x => (x ? { ...x, air: { state: 'loading' } } : x));
    const d = await loadRank();
    setSess(x => (x ? { ...x, air: d ? { state: 'ok', rank: d.me?.rank ?? null, total: d.total } : { state: 'error' } } : x));
  }, [loadRank]);

  const loginHref = `/auth/login/student?redirect=${encodeURIComponent(pathname)}`;
  const top = () => window.scrollTo({ top: 0 });
  const join = async (n: string, m: string): Promise<string | null> => {
    try {
      const r = await joinSamagra(n, m);
      if (!r.success || !r.data) return r.error || t.netError;
      writeLocal(SAMAGRA_GUEST_KEY, r.data.token); writeLocal(NAME_KEY, r.data.name);
      setGuest({ token: r.data.token, name: r.data.name });
      setView('home'); setWalk(null); top();
      return null;
    } catch { return t.netError; }
  };

  // ── Starting ──
  const start = async (ids: string[], mode: SessMode, fromSaved = false) => {
    if (!idx || !ids.length || busy) return;
    if (isLive(sess)) { notify(t.testRunning); setView('q'); return; }
    setBusy(true);
    try {
      const base: Sess = {
        mode, ids, items: {}, view: [], i: 0, ans: {}, rev: {}, show: {}, fl: {}, page: 20, neg: 1 / 3,
        t0: now(), t1: null, end: null, done: false, review: false, testId: null, air: null, fromSaved,
      };
      const items: Record<string, Item> = {};
      if (mode === 'test') {
        const minutes = Math.min(180, Math.max(1, Math.ceil((ids.length * SECONDS_PER_QUESTION) / 60)));
        const made = await createPracticeTest({ mode: 'PICK', questionIds: ids, questions: ids.length, minutes }, accessToken || undefined);
        if (!made.success || !made.data) { notify.error(made.error || t.error); return; }
        const st = await startSamagraTest(made.data.id, accessToken || '');
        const begun = st.success ? await beginPracticeTest(made.data.id, accessToken || '') : null;
        if (!st.success || !st.data || !begun?.success || !begun.data) { notify.error(st.error || begun?.error || t.error); return; }
        for (const q of st.data.questions) {
          const meta = idx.byId.get(q.id);
          items[q.id] = { ...itemFromTestRow(q), exam: meta?.ex ?? null, year: meta?.y || null, difficulty: meta?.d ?? null };
        }
        base.testId = made.data.id;
        base.end = now() + begun.data.secsLeft * 1000;
      } else {
        const r = await getSamagraItems(ids, accessToken || undefined);
        if (!r.success || !r.data) { notify.error(r.error || t.error); return; }
        for (const q of r.data as Item[]) items[q.id] = q;
      }
      const order = ids.filter(id => items[id]);
      setSess({ ...base, ids: order, view: order.map((_, i) => i), items });
      setView('q');
      top();
    } catch { notify.error(t.error); }
    finally { setBusy(false); }
  };
  const take = (nodeId: string) => {
    if (!idx || !walk) return;
    const list = poolOf(idx, exam, nodeId);
    if (!list.length) { notify(t.noneHere); return; }
    if (walk.m === 'read') { start(sortSyllabus(idx, list).slice(0, SET_MAX).map(q => q.id), 'read'); return; }
    setSetFor(nodeId);
  };
  const begin = (o: { n: number; atEnd: boolean; year: number }) => {
    if (!idx || setFor === null) return;
    const list = pickSet(idx, poolOf(idx, exam, setFor, o.year), o.n, mine);
    setSetFor(null);
    start(list.map(q => q.id), o.atEnd ? 'test' : 'learn');
  };

  // ── In a set ──
  const update = (f: (x: Sess) => Sess) => setSess(x => (x ? f(x) : x));
  const answer = (id: string, letter: string) => {
    if (!sess) return;
    if (isLive(sess)) {
      update(x => { const ans = { ...x.ans }; if (letter) ans[id] = letter; else delete ans[id]; return { ...x, ans }; });
      savePracticeAnswer(sess.testId!, '', id, letter || null, accessToken || '')
        .then(r => { if (!r.success) notify.error(r.error || t.saveFailed); }).catch(() => notify.error(t.saveFailed));
      return;
    }
    if (sess.mode !== 'learn' || sess.ans[id] || sess.done || !letter) return;
    update(x => ({ ...x, ans: { ...x.ans, [id]: letter } }));
    const right = sess.items[id]?.correctAnswer === letter;
    setMine(m => {
      const r = new Set(m.right);
      const w = new Set(m.wrong);
      if (right) { if (!w.has(id)) r.add(id); } else { w.add(id); r.delete(id); }
      return { ...m, right: r, wrong: w };
    });
    answerSamagraQuestion(id, letter, accessToken || undefined).catch(() => {});
  };
  const toggleSave = (id: string) => {
    const on = !mine.saved.has(id);
    setMine(m => { const sv = new Set(m.saved); if (on) sv.add(id); else sv.delete(id); return { ...m, saved: sv }; });
    saveSamagraQuestion(id, on, accessToken || undefined).then(r => { if (!r.success) notify.error(r.error || t.error); }).catch(() => notify.error(t.error));
  };

  const finishTest = async (timeUp: boolean) => {
    const x = sess;
    if (!x || !x.testId || x.done || submitting.current) return;
    submitting.current = true;
    setDlg(null);
    try {
      const r = await submitPracticeTest(x.testId, { answers: x.ans, timeTakenSecs: Math.round((now() - x.t0) / 1000) }, accessToken || '');
      if (!r.success || !r.data) { notify.error(r.error || t.error); return; }
      const items = { ...x.items };
      for (const d of r.data.details || []) {
        const it = items[d.questionId];
        if (!it) continue;
        items[d.questionId] = {
          ...it, questionText: d.questionText || it.questionText, questionTextHi: d.questionTextHi || it.questionTextHi,
          correctAnswer: d.correctAnswer, explanation: d.explanation || null, explanationHi: d.explanationHi || null,
        };
      }
      setSess({ ...x, items, done: true, review: false, t1: Math.min(now(), x.end || Infinity), view: x.ids.map((_, i) => i), fl: {} });
      if (timeUp) notify(t.timeUp);
      top();
      loadMine();
      airFor();
    } catch { notify.error(t.error); }
    finally { submitting.current = false; }
  };
  const submit = () => {
    if (!sess) return;
    if (sess.mode === 'learn') {
      update(x => ({ ...x, done: true, review: false, t1: now(), view: x.ids.map((_, i) => i), fl: {} }));
      top();
      airFor();
      return;
    }
    const a = Object.keys(sess.ans).length;
    setDlg({ title: t.submitAsk, body: t.submitBody(a, sess.ids.length - a), yes: t.submit, act: () => finishTest(false) });
  };
  const timeUp = useCallback(() => { finishTest(true); },
    // finishTest reads the session it was made with
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sess]);

  const goHome = () => { setView('home'); setWalk(null); top(); };
  const back = () => {
    if (isLive(sess) && view === 'q') setDlg({ title: t.testRunning, body: t.testRunningBody, yes: t.leave, act: () => { setDlg(null); goHome(); } });
    else if (view === 'q' && walk) { setView('home'); top(); }
    else goHome();
  };
  // "Practise" or "Take a test" on a topic: the test path, opened at that topic.
  const onTopic = (id: string) => {
    if (!idx) return;
    const path: string[] = [];
    for (let n = idx.nodes.get(id); n; n = n.parent || undefined) path.unshift(n.id);
    setExam('');
    setView('home');
    const deep = path.length > 2 || !idx.nodes.get(id)?.children.length;
    setWalk({ m: 'test', ex: '', fo: deep ? path.slice(0, Math.min(2, path.length - 1)) : path, oth: false });
    if (deep) setSetFor(id);
    top();
  };
  const seeWrong = (id: string) => {
    if (!idx) return;
    start(sortSyllabus(idx, idx.qs.filter(q => mine.wrong.has(q.id) && q.ks.includes(id))).slice(0, SET_MAX).map(q => q.id), 'read');
  };
  const navTo = (v: 'home' | 'rank' | 'prog' | 'saved') => {
    if (isLive(sess) && view === 'q') { back(); return; }
    if (v === 'home') goHome();
    else if (v === 'rank') { setView('rank'); top(); loadRank(); }
    else if (v === 'prog') { setView('prog'); top(); }
    else {
      if (!idx) return;
      const list = idx.qs.filter(q => mine.saved.has(q.id));
      if (!list.length) { notify(t.nothingSaved); return; }
      start(sortSyllabus(idx, list).slice(0, SET_MAX).map(q => q.id), 'read', true);
    }
  };
  const logout = () => {
    if (isLive(sess) && view === 'q') { back(); return; }
    writeLocal(SAMAGRA_GUEST_KEY, null); writeLocal(NAME_KEY, null);
    setGuest(null); setSess(null); setMine(NO_MINE); setRank({ data: null, error: false }); goHome();
  };

  // ── Heading of the exam and year pages ──
  const examRow = initialExam ? initialOverview?.exams.find(e => e.code === initialExam) : null;
  const examName = examRow ? (lang === 'hi' ? examRow.hi : examRow.en) : initialExam;
  const T = TEXT[lang];
  const heading = examName && initialYear ? T.yearTitle(examName, initialYear) : examName ? T.examTitle(examName) : null;
  const lead = examName && initialYear ? T.yearLead(examName, initialYear) : examName ? T.examLead(examName) : null;
  const papers = initialOverview?.papers || [];
  const myRank = rank.data?.me?.rank;
  const weakest = idx && known ? weakOf(topicRows(idx, mine), 2)[0] || null : null;

  let body: ReactNode = null;
  if (loadErr) body = <div className={cx('wrap')}><div className={cx('box', 'empty')} style={{ marginTop: 24 }}><p>{t.loadError}</p></div></div>;
  else if (!idx || authLoading) body = <div className={cx('wrap')}><div className={cx('empty')}>{t.loading}</div></div>;
  else if (idx.qs.length === 0) body = <div className={cx('wrap')}><div className={cx('box', 'empty')} style={{ marginTop: 24 }}><p>{t.empty}</p></div></div>;
  else if (!known) body = <StartView t={t} heading={heading} lead={lead} loginHref={loginHref} onJoin={join} />;
  else if (view === 'q' && sess) {
    body = (
      <SessionView idx={idx} t={t} lang={lang} ql={ql} sess={sess} saved={mine.saved} update={update} setQl={setQl}
        onBack={back} onAnswer={answer} onSave={toggleSave} onSubmit={submit} onTimeUp={timeUp} onTopic={onTopic} onSeeWrong={seeWrong}
        onRetry={() => start(sess.ids, sess.mode)} onNewSet={goHome} onRank={() => navTo('rank')} onRankAgain={airFor} />
    );
  } else if (view === 'rank') {
    body = <RankView t={t} data={rank.data} error={rank.error} onPractise={goHome} onRetry={() => { setRank(r => ({ data: r.data, error: false })); loadRank(); }} />;
  } else if (view === 'prog') {
    body = (
      <ProgressView idx={idx} t={t} lang={lang} mine={mine} onStart={goHome} onTopic={onTopic} onSeeWrong={seeWrong}
        onRedoWrong={() => start(sortSyllabus(idx, idx.qs.filter(q => mine.wrong.has(q.id))).slice(0, SET_MAX).map(q => q.id), 'learn')} />
    );
  } else if (!walk) {
    body = (
      <ModeView idx={idx} t={t} lang={lang} name={name} canResume={!!sess && !sess.done && sess.mode !== 'read'} weak={weakest}
        onMode={m => { setWalk({ m, ex: exam, fo: [], oth: false }); top(); }} onResume={() => { setView('q'); top(); }} onProgress={() => navTo('prog')} />
    );
  } else {
    body = (
      <PickView idx={idx} t={t} lang={lang} w={{ ...walk, ex: exam }} heading={heading} notice={m => notify(m)}
        setW={w => {
          // A new step starts at the top of the page; the exam list opening does not move it.
          if (w.ex !== exam) { setExam(w.ex); setWalk({ ...w, fo: [] }); } else setWalk(w);
          if (w.fo.length !== walk.fo.length) top();
        }}
        onBack={() => { if (!walk.fo.length) setWalk(null); else setWalk({ ...walk, fo: walk.fo.slice(0, -1) }); top(); }}
        onTake={take} />
    );
  }

  return (
    <div className={s.root}>
      {sess?.mode === 'read' && view === 'q' && <style media="print">{'header, footer { display: none !important; }'}</style>}
      {known && idx && (
        <div className={cx('top')}>
          <div className={cx('wrap')}>
            <span className={cx('mark')}>PYQ <b>समग्र</b></span>
            <nav className={cx('nav')} aria-label="PYQ Samagra">
              {(['home', 'rank', 'prog', 'saved'] as const).map(v => {
                const inSaved = view === 'q' && !!sess?.fromSaved;
                const on = v === 'saved' ? inSaved : view === v || (v === 'home' && view === 'q' && !inSaved);
                return (
                  <button key={v} type="button" className={cx(on && 'on')} aria-current={on || undefined} onClick={() => navTo(v)}>
                    {t.nav[v]}{v === 'saved' ? ` (${mine.saved.size})` : ''}
                  </button>
                );
              })}
            </nav>
            <div className={cx('acct')}>
              <button type="button" onClick={() => navTo('rank')}>{name}{myRank ? <span className={cx('air1')}> · {t.rank} {myRank}</span> : null}</button>
              {!isAuthenticated && <button type="button" className={cx('out')} onClick={logout}>{t.logout}</button>}
            </div>
          </div>
        </div>
      )}

      {body}
      {busy && <div className={cx('dlgBack')}><div className={cx('dlg')}><p style={{ margin: 0 }}>{t.preparing}</p></div></div>}
      {idx && setFor !== null && (
        <SetDialog idx={idx} t={t} lang={lang} exam={exam} nodeId={setFor} initialYear={exam === initialExam ? initialYear || 0 : 0}
          onStart={begin} onClose={() => setSetFor(null)} />
      )}
      {dlg && (
        <div className={cx('dlgBack')} data-samagra-dialog role="dialog" aria-modal="true" aria-label={dlg.title}
          onClick={e => { if (e.target === e.currentTarget) setDlg(null); }}>
          <div className={cx('dlg')}>
            <h2>{dlg.title}</h2><p>{dlg.body}</p>
            <div className={cx('act')}>
              <button type="button" className={cx('btn')} onClick={dlg.act}>{dlg.yes}</button>
              <button type="button" className={cx('btn', 'o')} onClick={() => setDlg(null)}>{t.goBack}</button>
            </div>
          </div>
        </div>
      )}
      {papers.length > 0 && view === 'home' && (
        <div className={cx('wrap')}>
          <p className={cx('seo')}>
            {t.browse}{' '}
            {[...new Set(papers.map(p => p.exam))].map(e => <Link key={e} href={samagraPath(e)}>{e}</Link>)}
            {papers.map(p => <Link key={`${p.exam}${p.year}`} href={samagraPath(p.exam, p.year)}>{p.exam} {p.year}</Link>)}
          </p>
        </div>
      )}
    </div>
  );
}
