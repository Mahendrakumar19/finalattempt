// PYQ Samagra guests: students who start with only their name and mobile number (no OTP), as the design asks.
// Each guest is a lead for the admin panel and gets a token for this browser; in the practice tables their user id
// is their guest id ("g_…"), so stats, saved questions, tests and the rank work as for any student.
// When the student later logs in with OTP, their record moves to that account (linkToUser).
// MySQL: tables from migrations/2027_09_samagra_guests_and_question_types.sql. Local JSON mode: db.localStore.

import crypto from 'crypto';
import { db, mysqlPool } from '../db';

export interface Guest {
  id: string; name: string; mobile: string; userId: string | null;
  visits: number; createdAt: string; lastSeenAt: string;
}

export class GuestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const NOT_READY = 'Starting with a name and number is not switched on yet. Please log in instead.';
const missing = (err: any) => err?.code === 'ER_NO_SUCH_TABLE';
const hash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
export const isGuestId = (id: string | null | undefined) => typeof id === 'string' && id.startsWith('g_');

/** A name as typed, tidied; empty when nothing usable is left. */
export function cleanName(raw: unknown): string {
  return String(raw ?? '').replace(/[<>"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
}

/** Ten digits starting 6–9, with +91, 91 or 0 in front taken off; null otherwise. */
export function cleanMobile(raw: unknown): string | null {
  const d = String(raw ?? '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

interface LocalStore { samagraGuests: any[]; samagraGuestTokens: any[] }
function local(): LocalStore {
  const s: any = db.localStore;
  if (!Array.isArray(s.samagraGuests)) s.samagraGuests = [];
  if (!Array.isArray(s.samagraGuestTokens)) s.samagraGuestTokens = [];
  return s;
}

const rowToGuest = (r: any): Guest => ({
  id: r.id, name: r.name, mobile: r.mobile, userId: r.user_id ?? r.userId ?? null, visits: Number(r.visits) || 1,
  createdAt: new Date(r.created_at ?? r.createdAt).toISOString(), lastSeenAt: new Date(r.last_seen_at ?? r.lastSeenAt).toISOString(),
});

/**
 * Starts (or comes back to) the guest with this number and gives this browser a token.
 * The name is the one typed last. Returns the token and the guest.
 */
export async function join(rawName: unknown, rawMobile: unknown, ip: string | null): Promise<{ token: string; guest: Guest }> {
  const name = cleanName(rawName);
  const mobile = cleanMobile(rawMobile);
  if (!name) throw new GuestError(400, 'Enter your name.');
  if (!mobile) throw new GuestError(400, 'Enter a valid 10-digit mobile number.');
  const token = crypto.randomBytes(24).toString('hex');
  const now = new Date();
  if (mysqlPool) {
    try {
      const id = `g_${crypto.randomBytes(10).toString('hex')}`;
      await mysqlPool.query(
        `INSERT INTO samagra_guests (id, name, mobile, ip, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE name = VALUES(name), visits = visits + 1, last_seen_at = VALUES(last_seen_at)`,
        [id, name, mobile, ip, now, now]);
      const [rows]: any = await mysqlPool.query('SELECT * FROM samagra_guests WHERE mobile = ?', [mobile]);
      const guest = rowToGuest(rows[0]);
      await mysqlPool.query('INSERT INTO samagra_guest_tokens (token_hash, guest_id, created_at) VALUES (?, ?, ?)', [hash(token), guest.id, now]);
      return { token, guest };
    } catch (err: any) {
      if (missing(err)) throw new GuestError(503, NOT_READY);
      throw err;
    }
  }
  const s = local();
  let g = s.samagraGuests.find(x => x.mobile === mobile);
  if (g) { g.name = name; g.visits = (g.visits || 1) + 1; g.lastSeenAt = now.toISOString(); }
  else {
    g = { id: `g_${crypto.randomBytes(10).toString('hex')}`, name, mobile, userId: null, visits: 1, ip, createdAt: now.toISOString(), lastSeenAt: now.toISOString() };
    s.samagraGuests.push(g);
  }
  s.samagraGuestTokens.push({ tokenHash: hash(token), guestId: g.id, createdAt: now.toISOString() });
  db.saveLocalData();
  return { token, guest: rowToGuest(g) };
}

const cache = new Map<string, { at: number; guest: Guest | null }>();
const CACHE_MS = 5 * 60_000;

/** The guest of a token, or null. Kept for five minutes. */
export async function byToken(token: string): Promise<Guest | null> {
  if (!/^[0-9a-f]{48}$/.test(token)) return null;
  const h = hash(token);
  const hit = cache.get(h);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.guest;
  let guest: Guest | null = null;
  if (mysqlPool) {
    try {
      const [t]: any = await mysqlPool.query('SELECT guest_id FROM samagra_guest_tokens WHERE token_hash = ?', [h]);
      if (t[0]) {
        const [g]: any = await mysqlPool.query('SELECT * FROM samagra_guests WHERE id = ?', [t[0].guest_id]);
        guest = g[0] ? rowToGuest(g[0]) : null;
      }
    } catch (err: any) {
      if (!missing(err)) throw err;
    }
  } else {
    const s = local();
    const t = s.samagraGuestTokens.find(x => x.tokenHash === h);
    const g = t && s.samagraGuests.find(x => x.id === t.guestId);
    guest = g ? rowToGuest(g) : null;
  }
  if (cache.size > 20_000) cache.clear();
  cache.set(h, { at: Date.now(), guest });
  return guest;
}

/** The user id the practice tables use for this guest: their account once linked, else the guest id. */
export const practiceIdOf = (g: Guest) => g.userId || g.id;

/** Names of guests for the rank list. */
export async function guestNames(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const want = ids.filter(isGuestId);
  if (!want.length) return out;
  if (mysqlPool) {
    try {
      const [rows]: any = await mysqlPool.query('SELECT id, name FROM samagra_guests WHERE id IN (?)', [want]);
      for (const r of rows) out.set(r.id, r.name);
    } catch (err: any) { if (!missing(err)) throw err; }
  } else {
    for (const g of local().samagraGuests) if (want.includes(g.id)) out.set(g.id, g.name);
  }
  return out;
}

/**
 * The guest logged in with OTP: their answers, saved questions and tests move to the account and the guest
 * points to it from now on. Answers to the same question are added together.
 */
export async function linkToUser(guest: Guest, userId: string): Promise<boolean> {
  if (guest.userId) return guest.userId === userId;
  const gid = guest.id;
  if (mysqlPool) {
    const conn = await mysqlPool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        `INSERT INTO user_question_stats (user_id, question_id, attempts, correct, wrong, last_correct, last_seen_at, interval_days, next_review_at)
         SELECT ?, s.question_id, s.attempts, s.correct, s.wrong, s.last_correct, s.last_seen_at, s.interval_days, s.next_review_at
         FROM user_question_stats s WHERE s.user_id = ?
         ON DUPLICATE KEY UPDATE attempts = user_question_stats.attempts + VALUES(attempts), correct = user_question_stats.correct + VALUES(correct),
           wrong = user_question_stats.wrong + VALUES(wrong),
           last_correct = IF(VALUES(last_seen_at) > user_question_stats.last_seen_at, VALUES(last_correct), user_question_stats.last_correct),
           next_review_at = IF(VALUES(last_seen_at) > user_question_stats.last_seen_at, VALUES(next_review_at), user_question_stats.next_review_at),
           interval_days = IF(VALUES(last_seen_at) > user_question_stats.last_seen_at, VALUES(interval_days), user_question_stats.interval_days),
           last_seen_at = GREATEST(user_question_stats.last_seen_at, VALUES(last_seen_at))`, [userId, gid]).catch(ignoreMissing);
      await conn.query('DELETE FROM user_question_stats WHERE user_id = ?', [gid]).catch(ignoreMissing);
      await conn.query(
        `INSERT IGNORE INTO user_question_bookmarks (user_id, question_id, created_at)
         SELECT ?, question_id, created_at FROM user_question_bookmarks WHERE user_id = ?`, [userId, gid]).catch(ignoreMissing);
      await conn.query('DELETE FROM user_question_bookmarks WHERE user_id = ?', [gid]).catch(ignoreMissing);
      await conn.query('UPDATE practice_tests SET user_id = ? WHERE user_id = ?', [userId, gid]).catch(ignoreMissing);
      await conn.query('UPDATE samagra_guests SET user_id = ? WHERE id = ?', [userId, gid]);
      await conn.commit();
    } catch (err) {
      await conn.rollback().catch(() => {});
      throw err;
    } finally {
      conn.release();
    }
  } else {
    const s: any = db.localStore;
    const stats: any[] = s.userQuestionStats || [];
    for (const st of stats.filter(x => x.userId === gid)) {
      const mine = stats.find(x => x.userId === userId && x.questionId === st.questionId);
      if (!mine) { st.userId = userId; continue; }
      mine.attempts += st.attempts; mine.correct += st.correct; mine.wrong += st.wrong;
      if (st.lastSeenAt > mine.lastSeenAt) Object.assign(mine, { lastCorrect: st.lastCorrect, lastSeenAt: st.lastSeenAt, intervalDays: st.intervalDays, nextReviewAt: st.nextReviewAt });
      st.userId = '';
    }
    s.userQuestionStats = stats.filter(x => x.userId);
    const marks: any[] = s.questionBookmarks || [];
    for (const b of marks.filter(x => x.userId === gid)) b.userId = marks.some(x => x.userId === userId && x.questionId === b.questionId) ? '' : userId;
    s.questionBookmarks = marks.filter(x => x.userId);
    for (const t of s.practiceTests || []) if (t.userId === gid) t.userId = userId;
    const g = local().samagraGuests.find(x => x.id === gid);
    if (g) g.userId = userId;
    db.saveLocalData();
  }
  cache.clear();
  return true;
}

function ignoreMissing(err: any) { if (!missing(err)) throw err; }

/** The leads list for the admin panel: newest first, searchable by name or number. */
export async function listGuests(opts: { search?: string; page?: number; pageSize?: number; all?: boolean }) {
  const pageSize = opts.all ? 100_000 : Math.min(200, Math.max(10, Math.floor(opts.pageSize || 50)));
  const page = Math.max(1, Math.floor(opts.page || 1));
  const q = String(opts.search || '').trim().slice(0, 60);
  let rows: Guest[];
  let total: number;
  if (mysqlPool) {
    try {
      const where = q ? 'WHERE name LIKE ? OR mobile LIKE ?' : '';
      const params = q ? [`%${q}%`, `%${q.replace(/\D/g, '') || q}%`] : [];
      const [[c]]: any = await mysqlPool.query(`SELECT COUNT(*) AS n FROM samagra_guests ${where}`, params);
      total = Number(c.n) || 0;
      const [r]: any = await mysqlPool.query(`SELECT * FROM samagra_guests ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...params, pageSize, (page - 1) * pageSize]);
      rows = r.map(rowToGuest);
    } catch (err: any) {
      if (missing(err)) throw new GuestError(503, 'The leads list is not switched on yet. Run migrations/2027_09_samagra_guests_and_question_types.sql first.');
      throw err;
    }
  } else {
    const ql = q.toLowerCase();
    const all = local().samagraGuests.filter(g => !ql || g.name.toLowerCase().includes(ql) || g.mobile.includes(ql))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    total = all.length;
    rows = all.slice((page - 1) * pageSize, page * pageSize).map(rowToGuest);
  }
  return { total, page, pageSize, items: rows };
}

/** How much each guest answered, for the leads list. */
export async function answeredCounts(ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!ids.length) return out;
  if (mysqlPool) {
    try {
      const [rows]: any = await mysqlPool.query('SELECT user_id, COUNT(*) AS n FROM user_question_stats WHERE user_id IN (?) AND attempts > 0 GROUP BY user_id', [ids]);
      for (const r of rows) out.set(r.user_id, Number(r.n) || 0);
    } catch (err: any) { if (!missing(err)) throw err; }
  } else {
    for (const s of ((db.localStore as any).userQuestionStats || [])) if (ids.includes(s.userId) && s.attempts > 0) out.set(s.userId, (out.get(s.userId) || 0) + 1);
  }
  return out;
}
