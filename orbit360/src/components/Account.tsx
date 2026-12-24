'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { dict, formatDate, href, type Lang } from '@/lib/i18n';
import type { Card } from '@/lib/api';

// Everything here runs in the browser so the pages themselves stay the same for every reader (and cacheable).

export const isSignedIn = () => typeof document !== 'undefined' && /(?:^|;\s*)o360_in=1/.test(document.cookie);
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

export function useSignedIn(): boolean | null {
  const [v, setV] = useState<boolean | null>(null);
  useEffect(() => setV(isSignedIn()), []);
  return v;
}

// One session check per page load. It refreshes the token if needed, and every other account call
// waits for it, so a rotated refresh token is never used twice at the same time.
let sessionOnce: Promise<{ fullName: string } | null> | null = null;
export function session(lang: Lang) {
  if (!sessionOnce) {
    sessionOnce = fetch(`/api/me/session?lang=${lang}`).then(r => r.json()).then(b => (b?.success ? b.data : null)).catch(() => null);
  }
  return sessionOnce;
}
async function me(lang: Lang, path: string, init?: RequestInit) {
  if (!(await session(lang))) return null;
  return fetch(`/api/me/${path}${path.includes('?') ? '&' : '?'}lang=${lang}`, init).catch(() => null);
}

const loginHref = (lang: Lang, next: string) => `/api/auth/login?lang=${lang}&next=${encodeURIComponent(next)}`;
const here = () => window.location.pathname + window.location.search;

export function AccountMenu({ lang }: { lang: Lang }) {
  const t = dict(lang);
  const signedIn = useSignedIn();
  const [name, setName] = useState('');
  const [next, setNext] = useState(href(lang, '/'));
  useEffect(() => {
    setNext(here());
    if (!isSignedIn()) return;
    session(lang).then(u => setName(u?.fullName || ''));
  }, [lang]);

  if (signedIn === null) return <span className="acct-ph" aria-hidden="true" />;
  if (!signedIn) return <a className="pill" href={loginHref(lang, next)} rel="nofollow">{t.signIn}</a>;
  return (
    <details className="acct">
      <summary className="pill" aria-label={t.account}>{(name.split(' ')[0] || t.account).slice(0, 16)}</summary>
      <div className="acct-menu">
        <Link href={href(lang, '/saved')}>{t.saved}</Link>
        <form action="/api/auth/logout" method="post">
          <input type="hidden" name="next" value={next} />
          <button type="submit">{t.signOut}</button>
        </form>
      </div>
    </details>
  );
}

/** Save button on an article, plus a quiet "read today" mark for the streak. */
export function ArticleTools({ lang, articleId }: { lang: Lang; articleId: string }) {
  const t = dict(lang);
  const signedIn = useSignedIn();
  const [saved, setSaved] = useState<boolean | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!isSignedIn()) return;
    me(lang, 'bookmarks').then(r => r?.json()).then(b => setSaved(Array.isArray(b?.data) && b.data.some((c: Card) => c.id === articleId))).catch(() => setSaved(false));
    const key = 'o360_read_day';
    if (localStorage.getItem(key) !== today()) {
      me(lang, 'reading', { method: 'POST' }).then(r => { if (r?.ok) localStorage.setItem(key, today()); });
    }
  }, [lang, articleId]);

  if (signedIn === null) return null;
  if (!signedIn) return <a className="btn ghost" href={loginHref(lang, here())} rel="nofollow">{t.signInToSave}</a>;
  const toggle = async () => {
    const want = !saved;
    setSaved(want); setError(false);
    const r = await me(lang, `bookmarks/${encodeURIComponent(articleId)}`, { method: want ? 'PUT' : 'DELETE' });
    if (!r?.ok) { setSaved(!want); setError(true); }
  };
  return (
    <>
      <button type="button" className="btn ghost" aria-pressed={Boolean(saved)} onClick={toggle} disabled={saved === null}>
        {saved ? `✓ ${t.savedDone}` : t.save}
      </button>
      {error && <span className="notice" role="alert">{t.saveFailed}</span>}
    </>
  );
}

export function StreakBox({ lang }: { lang: Lang }) {
  const t = dict(lang);
  const signedIn = useSignedIn();
  const [stats, setStats] = useState<{ streak: number; readingDays: number; bookmarks: number } | null>(null);
  useEffect(() => {
    if (!isSignedIn()) return;
    me(lang, 'stats').then(r => r?.json()).then(b => b?.success && setStats(b.data)).catch(() => {});
  }, [lang]);
  if (signedIn === null) return null;
  return (
    <section className="box" aria-labelledby="streak">
      <h2 id="streak">{t.streakTitle}</h2>
      {!signedIn ? (
        <>
          <p>{t.streakSignIn}</p>
          <p style={{ marginTop: 10 }}><a className="btn" href={loginHref(lang, here())} rel="nofollow">{t.signInWithFA}</a></p>
        </>
      ) : stats ? (
        <>
          <div className="streak-n">{t.streakDays(stats.streak)}</div>
          <p>{t.streakBody(stats.readingDays, stats.bookmarks)}</p>
          <p style={{ marginTop: 8 }}><Link href={href(lang, '/saved')}>{t.saved} →</Link></p>
        </>
      ) : <p>{t.loading}</p>}
    </section>
  );
}

export function SavedList({ lang }: { lang: Lang }) {
  const t = dict(lang);
  const signedIn = useSignedIn();
  const [items, setItems] = useState<Card[] | null>(null);
  useEffect(() => {
    if (!isSignedIn()) return;
    me(lang, 'bookmarks').then(r => r?.json()).then(b => setItems(Array.isArray(b?.data) ? b.data : [])).catch(() => setItems([]));
  }, [lang]);
  if (signedIn === null) return <p className="meta">{t.loading}</p>;
  if (!signedIn) return <div className="empty"><p>{t.savedSignIn}</p><p style={{ marginTop: 10 }}><a className="btn" href={loginHref(lang, here())} rel="nofollow">{t.signInWithFA}</a></p></div>;
  if (!items) return <p className="meta">{t.loading}</p>;
  if (items.length === 0) return <p className="empty">{t.savedEmpty}</p>;
  return (
    <div className="cards">
      {items.map(c => (
        <article key={c.id} className="card">
          <h3><Link href={href(lang, `/news/${c.slug}`)}>{c.title}</Link></h3>
          {c.summary && <p>{c.summary.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}</p>}
        </article>
      ))}
    </div>
  );
}

type QuizRow = { id: string; slug: string; title: string; date: string; best: number; maxScore: number; attempts: number };

/** Daily quizzes the reader took while signed in, best score first shown. */
export function QuizHistory({ lang }: { lang: Lang }) {
  const t = dict(lang);
  const signedIn = useSignedIn();
  const [rows, setRows] = useState<QuizRow[] | null>(null);
  useEffect(() => {
    if (!isSignedIn()) return;
    me(lang, 'quizzes').then(r => r?.json()).then(b => setRows(Array.isArray(b?.data) ? b.data : [])).catch(() => setRows([]));
  }, [lang]);
  if (!signedIn) return null;
  return (
    <section className="box" aria-labelledby="qh">
      <h2 id="qh">{t.historyTitle}</h2>
      {!rows ? <p className="meta">{t.loading}</p> : rows.length === 0 ? <p className="meta">{t.historyEmpty}</p> : (
        <ul className="list">
          {rows.map(r => (
            <li key={r.id}>
              <Link href={href(lang, `/quiz/${r.slug}`)}>{r.title}</Link>{' '}
              <span className="meta">{[r.date && formatDate(lang, r.date), t.historyScore(Number(r.best.toFixed(2)), r.maxScore)].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
