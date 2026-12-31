/** Students' feedback on the current affairs articles and magazines. Anyone can send it, with or without a login. */
import { mysqlPool } from '../db';
import { CHAPTERS } from './magazinePlan';
import { ReviewError } from './reviewError';
import { cleanMobile, cleanName } from './samagraGuests';

export const SOURCES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const;
/** Parts rated from 1 to 5. A part without an answer was not used by the student. */
export const RATINGS = ['chapters', 'headings', 'pib50', 'aids', 'language', 'quizzes'] as const;
export const AMOUNTS = ['LESS', 'RIGHT', 'MORE'] as const; // too few or short, just right, too many or long
type Amount = (typeof AMOUNTS)[number];

export interface Answers {
  ratings: Partial<Record<(typeof RATINGS)[number], number>>;
  diagrams: Amount | null; length: Amount | null;
  improve: string[];
}
export interface Feedback extends Answers {
  id: number; source: string; lang: string; overall: number; comment: string;
  name: string; mobile: string; loggedIn: boolean; createdAt: string;
}

const PAGE_SIZE = 25;
const MOST_ROWS = 20_000; // the newest ones, more than a year of answers for this site

let table: Promise<unknown> | null = null;
async function q<T = any>(sql: string, params: unknown[] = []): Promise<T> {
  if (!mysqlPool) throw new ReviewError('The database is not connected.', 503);
  table ??= mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS current_affair_feedback (
      id         BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
      source     VARCHAR(10)  NOT NULL,
      lang       VARCHAR(2)   NOT NULL,
      overall    TINYINT      NOT NULL,
      answers    TEXT         NOT NULL,
      comment    TEXT         NOT NULL,
      name       VARCHAR(60)  NOT NULL DEFAULT '',
      mobile     VARCHAR(10)  NOT NULL DEFAULT '',
      user_id    VARCHAR(191) NULL,
      created_at DATETIME(3)  NOT NULL,
      KEY idx_ca_feedback_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `).catch(err => { table = null; throw err; });
  await table;
  const [rows] = await mysqlPool.query(sql, params);
  return rows as T;
}

const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => list.find(x => x === v) ?? null;
const star = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);

export async function saveFeedback(input: any, userId: string | null): Promise<void> {
  const source = oneOf(SOURCES, input?.source), overall = star(input?.overall);
  if (!source) throw new ReviewError('Choose what you read.');
  if (!overall) throw new ReviewError('Give an overall rating.');
  const ratings: Answers['ratings'] = {};
  for (const k of RATINGS) { const v = star(input?.ratings?.[k]); if (v) ratings[k] = v; }
  const answers: Answers = {
    ratings, diagrams: oneOf(AMOUNTS, input?.diagrams), length: oneOf(AMOUNTS, input?.length),
    improve: CHAPTERS.filter(c => Array.isArray(input?.improve) && input.improve.includes(c)),
  };
  const comment = String(input?.comment ?? '').replace(/\r\n?/g, '\n').trim();
  if (comment.length > 1500) throw new ReviewError('The suggestion is too long. Keep it within 1500 letters.');
  const typed = String(input?.mobile ?? '').trim(), mobile = typed ? cleanMobile(typed) : '';
  if (mobile === null) throw new ReviewError('Enter a valid 10-digit mobile number, or leave it empty.');
  await q('INSERT INTO current_affair_feedback (source, lang, overall, answers, comment, name, mobile, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [source, input?.lang === 'hi' ? 'hi' : 'en', overall, JSON.stringify(answers), comment, cleanName(input?.name), mobile, userId, new Date()]);
}

export interface Filter { source: string; days: number; onlyComments: boolean }

async function rowsFor(f: Filter): Promise<Feedback[]> {
  const where = ['1 = 1'], params: unknown[] = [];
  const source = oneOf(SOURCES, f.source);
  if (source) { where.push('source = ?'); params.push(source); }
  if (f.days > 0) { where.push('created_at >= ?'); params.push(new Date(Date.now() - f.days * 86_400_000)); }
  const rows = await q<any[]>(`SELECT * FROM current_affair_feedback WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ${MOST_ROWS}`, params);
  return rows.map(r => {
    let a: Partial<Answers> = {};
    try { a = JSON.parse(r.answers) || {}; } catch { /* an unreadable row still shows its rating and comment */ }
    return {
      id: Number(r.id), source: r.source, lang: r.lang, overall: Number(r.overall), comment: r.comment, name: r.name, mobile: r.mobile,
      loggedIn: Boolean(r.user_id), createdAt: new Date(r.created_at).toISOString(),
      ratings: a.ratings || {}, diagrams: a.diagrams ?? null, length: a.length ?? null, improve: a.improve || [],
    };
  });
}

const average = (list: number[]) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length * 10) / 10 : null);
const countOf = (keys: readonly string[], list: (string | null)[]) => Object.fromEntries(keys.map(k => [k, list.filter(x => x === k).length]));

export async function feedbackSummary(f: Filter, page: number) {
  const all = await rowsFor(f);
  const items = f.onlyComments ? all.filter(x => x.comment) : all;
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE)), at = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return {
    total: all.length, average: average(all.map(x => x.overall)), overall: [1, 2, 3, 4, 5].map(n => all.filter(x => x.overall === n).length),
    ratings: RATINGS.map(key => { const given = all.flatMap(x => x.ratings[key] ?? []); return { key, average: average(given), count: given.length }; }),
    diagrams: countOf(AMOUNTS, all.map(x => x.diagrams)), length: countOf(AMOUNTS, all.map(x => x.length)),
    improve: CHAPTERS.map(key => ({ key, count: all.filter(x => x.improve.includes(key)).length })).filter(x => x.count).sort((a, b) => b.count - a.count),
    listed: items.length, page: at, pages, items: items.slice((at - 1) * PAGE_SIZE, at * PAGE_SIZE),
  };
}

export async function feedbackCsv(f: Filter): Promise<string> {
  // A leading = + - or @ would run as a formula when the file is opened in Excel
  const cell = (v: unknown) => `"${String(v ?? '').replace(/^(?=[=+\-@\t])/, "'").replace(/"/g, '""')}"`;
  const items = (await rowsFor(f)).filter(x => !f.onlyComments || x.comment);
  const head = ['Date', 'Read', 'Form language', 'Overall', ...RATINGS, 'Diagrams', 'Length', 'Chapters to improve', 'Suggestion', 'Name', 'Mobile', 'Logged in'];
  const lines = items.map(x => [new Date(x.createdAt).toLocaleString('en-CA', { timeZone: 'Asia/Kolkata', hour12: false }), x.source, x.lang, x.overall, ...RATINGS.map(k => x.ratings[k]), x.diagrams, x.length, x.improve.join('; '), x.comment, x.name, x.mobile, x.loggedIn ? 'Yes' : 'No']);
  return `\ufeff${[head, ...lines].map(l => l.map(cell).join(',')).join('\r\n')}`;
}

export async function deleteFeedback(id: number): Promise<void> {
  const r = await q<any>('DELETE FROM current_affair_feedback WHERE id = ?', [id]);
  if (!r.affectedRows) throw new ReviewError('This feedback was already deleted.', 404);
}
