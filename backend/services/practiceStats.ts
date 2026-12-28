// How each student did on each question (Practice Lab, phases 3 and 4).
// Filled when a practice test is submitted. Used for "no repeats", weak topics, the progress page and
// the review queue: a question answered wrongly comes back after 1 day, then 3, 7, 15 and 30 days while
// it keeps being answered rightly; after that it counts as learnt and leaves the queue.
// MySQL: table from migrations/2027_06_user_question_stats.sql. Local JSON mode: db.localStore.userQuestionStats.

import { db, mysqlPool } from '../db';

export const REVIEW_STEPS = [1, 3, 7, 15, 30];
const DAY = 24 * 3600 * 1000;

export interface QuestionStat {
  userId: string;
  questionId: string;
  attempts: number;
  correct: number;
  wrong: number;
  lastCorrect: boolean | null;
  lastSeenAt: string;
  intervalDays: number | null;
  nextReviewAt: string | null;
}

export interface AnswerResult { questionId: string; studentAnswer: string | null; isCorrect: boolean }

function localStats(): QuestionStat[] {
  const store: any = db.localStore;
  if (!Array.isArray(store.userQuestionStats)) store.userQuestionStats = [];
  return store.userQuestionStats;
}

const missingTable = (err: any) => err?.code === 'ER_NO_SUCH_TABLE';

function rowToStat(r: any): QuestionStat {
  return {
    userId: r.user_id, questionId: r.question_id, attempts: Number(r.attempts) || 0, correct: Number(r.correct) || 0,
    wrong: Number(r.wrong) || 0, lastCorrect: r.last_correct == null ? null : Boolean(r.last_correct),
    lastSeenAt: new Date(r.last_seen_at).toISOString(), intervalDays: r.interval_days == null ? null : Number(r.interval_days),
    nextReviewAt: r.next_review_at ? new Date(r.next_review_at).toISOString() : null,
  };
}

/** Every stat of a student. Without the table yet, an empty list (the rest of practice keeps working). */
export async function statsOf(userId: string): Promise<QuestionStat[]> {
  if (mysqlPool) {
    try {
      const [rows]: any = await mysqlPool.query('SELECT * FROM user_question_stats WHERE user_id = ?', [userId]);
      return rows.map(rowToStat);
    } catch (err: any) {
      if (missingTable(err)) return [];
      throw err;
    }
  }
  return localStats().filter(s => s.userId === userId);
}

/** The next state of one question after an answer. Pure, so the schedule can be tested. */
export function nextStat(prev: QuestionStat | undefined, userId: string, a: AnswerResult, at: Date): QuestionStat {
  const base: QuestionStat = prev ? { ...prev } : {
    userId, questionId: a.questionId, attempts: 0, correct: 0, wrong: 0, lastCorrect: null,
    lastSeenAt: at.toISOString(), intervalDays: null, nextReviewAt: null,
  };
  base.lastSeenAt = at.toISOString();
  if (!a.studentAnswer) return base; // seen but skipped: only remembered as seen
  base.attempts++;
  if (a.isCorrect) {
    base.correct++;
    base.lastCorrect = true;
    if (base.intervalDays == null) {
      // Right the first time (or already learnt): nothing to review
      base.nextReviewAt = null;
    } else {
      const i = REVIEW_STEPS.indexOf(base.intervalDays);
      const next = i >= 0 ? REVIEW_STEPS[i + 1] : undefined;
      base.intervalDays = next ?? null;
      base.nextReviewAt = next ? new Date(at.getTime() + next * DAY).toISOString() : null;
    }
  } else {
    base.wrong++;
    base.lastCorrect = false;
    base.intervalDays = REVIEW_STEPS[0];
    base.nextReviewAt = new Date(at.getTime() + REVIEW_STEPS[0] * DAY).toISOString();
  }
  return base;
}

/** Records the answers of one submitted test. */
export async function recordAnswers(userId: string, answers: AnswerResult[], at: Date = new Date()): Promise<void> {
  if (answers.length === 0) return;
  const ids = answers.map(a => a.questionId);
  if (mysqlPool) {
    try {
      const [rows]: any = await mysqlPool.query('SELECT * FROM user_question_stats WHERE user_id = ? AND question_id IN (?)', [userId, ids]);
      const prev = new Map<string, QuestionStat>(rows.map((r: any) => [r.question_id, rowToStat(r)]));
      const values = answers.map(a => {
        const s = nextStat(prev.get(a.questionId), userId, a, at);
        return [s.userId, s.questionId, s.attempts, s.correct, s.wrong, s.lastCorrect == null ? null : (s.lastCorrect ? 1 : 0),
          new Date(s.lastSeenAt), s.intervalDays, s.nextReviewAt ? new Date(s.nextReviewAt) : null];
      });
      await mysqlPool.query(
        `INSERT INTO user_question_stats (user_id, question_id, attempts, correct, wrong, last_correct, last_seen_at, interval_days, next_review_at)
         VALUES ? ON DUPLICATE KEY UPDATE attempts = VALUES(attempts), correct = VALUES(correct), wrong = VALUES(wrong),
           last_correct = VALUES(last_correct), last_seen_at = VALUES(last_seen_at), interval_days = VALUES(interval_days),
           next_review_at = VALUES(next_review_at)`,
        [values]
      );
    } catch (err: any) {
      if (missingTable(err)) { console.warn('[PracticeStats] user_question_stats table missing: run migration 2027_06'); return; }
      throw err;
    }
    return;
  }
  const list = localStats();
  for (const a of answers) {
    const i = list.findIndex(s => s.userId === userId && s.questionId === a.questionId);
    const s = nextStat(i >= 0 ? list[i] : undefined, userId, a, at);
    if (i >= 0) list[i] = s; else list.push(s);
  }
  db.saveLocalData();
}

/** Questions waiting for review now, the longest-waiting first. */
export function dueOf(stats: QuestionStat[], now = Date.now()): string[] {
  return stats
    .filter(s => s.nextReviewAt && new Date(s.nextReviewAt).getTime() <= now)
    .sort((a, b) => new Date(a.nextReviewAt!).getTime() - new Date(b.nextReviewAt!).getTime())
    .map(s => s.questionId);
}

// ── Saved questions (PYQ Samagra) ──────────────────────────────────────────
// MySQL: table from migrations/2027_07_question_bookmarks.sql. Local JSON mode: db.localStore.questionBookmarks.

export class BookmarksMissing extends Error {}

function localBookmarks(): { userId: string; questionId: string; createdAt: string }[] {
  const store: any = db.localStore;
  if (!Array.isArray(store.questionBookmarks)) store.questionBookmarks = [];
  return store.questionBookmarks;
}

/** Question ids a student saved, newest first. Without the table yet, none. */
export async function bookmarksOf(userId: string): Promise<string[]> {
  if (mysqlPool) {
    try {
      const [rows]: any = await mysqlPool.query('SELECT question_id FROM user_question_bookmarks WHERE user_id = ? ORDER BY created_at DESC', [userId]);
      return rows.map((r: any) => r.question_id);
    } catch (err: any) {
      if (missingTable(err)) return [];
      throw err;
    }
  }
  return localBookmarks().filter(b => b.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(b => b.questionId);
}

export async function setBookmark(userId: string, questionId: string, on: boolean): Promise<void> {
  if (mysqlPool) {
    try {
      if (on) await mysqlPool.query('INSERT IGNORE INTO user_question_bookmarks (user_id, question_id, created_at) VALUES (?, ?, ?)', [userId, questionId, new Date()]);
      else await mysqlPool.query('DELETE FROM user_question_bookmarks WHERE user_id = ? AND question_id = ?', [userId, questionId]);
    } catch (err: any) {
      if (missingTable(err)) throw new BookmarksMissing('Saving questions is not ready yet.');
      throw err;
    }
    return;
  }
  const list = localBookmarks();
  const i = list.findIndex(b => b.userId === userId && b.questionId === questionId);
  if (on && i < 0) list.push({ userId, questionId, createdAt: new Date().toISOString() });
  if (!on && i >= 0) list.splice(i, 1);
  db.saveLocalData();
}

/**
 * Right and wrong questions of every student, for the All India Rank. A question counts as right only if the
 * student never answered it wrongly, so answering it again cannot turn a wrong answer into a right one.
 */
export async function scoresOfAll(): Promise<Array<{ userId: string; c: number; w: number }>> {
  if (mysqlPool) {
    try {
      const [rows]: any = await mysqlPool.query(
        `SELECT user_id, SUM(wrong = 0) AS c, SUM(wrong > 0) AS w FROM user_question_stats WHERE attempts > 0 GROUP BY user_id`);
      return rows.map((r: any) => ({ userId: r.user_id, c: Number(r.c) || 0, w: Number(r.w) || 0 }));
    } catch (err: any) {
      if (missingTable(err)) return [];
      throw err;
    }
  }
  const by = new Map<string, { userId: string; c: number; w: number }>();
  for (const s of localStats()) {
    if (s.attempts === 0) continue;
    const r = by.get(s.userId) || { userId: s.userId, c: 0, w: 0 };
    if (s.wrong === 0) r.c++; else r.w++;
    by.set(s.userId, r);
  }
  return [...by.values()];
}
