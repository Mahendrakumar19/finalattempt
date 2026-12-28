// Practice tests (Practice Lab, phase 2).
// A logged-in student picks an exam, topics and a size; the test is built from previous year questions (PYQs)
// tagged in question_tags. The section is free: only PYQs are used, never the questions of paid test series.
// MySQL: table from migrations/2027_05_practice_tests.sql. Local JSON mode: db.localStore.practiceTests.
// The answers go through the same scoring as every other test (quizScoring.ts).

import crypto from 'crypto';
import { db, mysqlPool, lmsLocalQuestions } from '../db';
import { cleanAnswers, scoreQuiz, QUIZ_SUBMIT_GRACE_MS } from './quizScoring';
import { localTags } from './questionTagger';
import { TAXONOMY, TAXONOMY_BY_ID, nodeFitsExam } from '../data/questionTaxonomy';
import { EXAM_LIST, isExamCode } from '../data/exams';
import { guestNames } from './samagraGuests';
import { statsOf, recordAnswers, dueOf, QuestionStat, bookmarksOf, setBookmark, BookmarksMissing, scoresOfAll } from './practiceStats';

export class PracticeError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

const NO_TABLE = 'Practice tests are not switched on yet. Run backend/migrations/2027_05_practice_tests.sql first.';

/** Sizes offered on the builder: questions and minutes. */
export const PRESETS = [
  { questions: 10, minutes: 12 },
  { questions: 25, minutes: 30 },
  { questions: 50, minutes: 60 },
  { questions: 100, minutes: 120 },
];
export const MIN_QUESTIONS = 5;
export const MAX_QUESTIONS = 100;
export const MAX_MINUTES = 180;
/** Tests one student may build in a day; keeps the whole bank from being pulled out test by test. */
export const DAILY_LIMIT = 40;

// ── The question pool ──────────────────────────────────────────────────────

interface PoolEntry {
  id: string;
  exam: string | null;
  subjectId: string | null;
  topicId: string | null;
  microTopicId: string | null;
  year: number | null;
  difficulty: number | null;
  skill: string | null;
  qtype?: string | null;
  /** The answer was worked out by AI, not taken from an official key. */
  ai?: boolean;
}

let poolCache: { at: number; list: PoolEntry[] } | null = null;
const POOL_TTL_MS = 60_000;

/**
 * Every PYQ with a usable tag (tagged by AI with confidence, or checked by an admin) whose question still exists
 * and has an answer key: a question without one could not be marked.
 */
async function loadPool(): Promise<PoolEntry[]> {
  if (poolCache && Date.now() - poolCache.at < POOL_TTL_MS) return poolCache.list;
  let list: PoolEntry[];
  if (mysqlPool) {
    try {
      // Two reads put together here, not a JOIN: question_tags and lms_questions may differ in collation.
      const read = (extra: string) => mysqlPool!.query(
        `SELECT question_id, exam, subject_id, topic_id, micro_topic_id, pyq_year, difficulty, skill${extra}
         FROM question_tags WHERE source_type = 'PYQ' AND status IN ('AUTO', 'REVIEWED') AND subject_id IS NOT NULL`);
      // question_type and ai_answer come with migration 2027_09; before it the pool is read without them.
      let rows: any;
      try { [rows] = await read(', question_type, ai_answer'); }
      catch (err: any) { if (err?.code !== 'ER_BAD_FIELD_ERROR') throw err; [rows] = await read(''); }
      const answered = new Set<string>();
      for (let i = 0; i < rows.length; i += 2000) {
        const ids = rows.slice(i, i + 2000).map((r: any) => r.question_id);
        const [qs]: any = await mysqlPool.query(
          "SELECT id, correctAnswer FROM lms_questions WHERE id IN (?)", [ids]);
        for (const q of qs) if (/^[A-E]$/.test(String(q.correctAnswer || ''))) answered.add(q.id);
      }
      list = rows.filter((r: any) => answered.has(r.question_id)).map((r: any) => ({
        id: r.question_id, exam: r.exam ?? null, subjectId: r.subject_id, topicId: r.topic_id ?? null,
        microTopicId: r.micro_topic_id ?? null, year: r.pyq_year ?? null, difficulty: r.difficulty ?? null, skill: r.skill ?? null,
        qtype: r.question_type ?? null, ai: !!Number(r.ai_answer || 0),
      }));
    } catch (err: any) {
      if (err?.code === 'ER_NO_SUCH_TABLE') throw new PracticeError(503, 'Practice questions are not ready yet. Please try again later.');
      throw err;
    }
  } else {
    const exists = new Set(lmsLocalQuestions.filter((q: any) => /^[A-E]$/.test(String(q.correctAnswer || ''))).map((q: any) => q.id));
    list = localTags()
      .filter(t => t.sourceType === 'PYQ' && (t.status === 'AUTO' || t.status === 'REVIEWED') && t.subjectId && exists.has(t.questionId))
      .map(t => ({ id: t.questionId, exam: t.exam, subjectId: t.subjectId, topicId: t.topicId, microTopicId: t.microTopicId,
        year: t.pyqYear, difficulty: t.difficulty, skill: t.skill, qtype: t.qtype ?? null, ai: !!t.aiAnswer }));
  }
  poolCache = { at: Date.now(), list };
  return list;
}

export function clearPoolCache(): void { poolCache = null; }

export interface PoolFilter {
  exam?: string | null;
  nodeIds?: string[];
  yearFrom?: number | null;
  yearTo?: number | null;
  difficulty?: number[];
  skill?: string[];
}

function inNode(e: PoolEntry, nodeId: string): boolean {
  return e.subjectId === nodeId || e.topicId === nodeId || e.microTopicId === nodeId;
}

function matches(e: PoolEntry, f: PoolFilter, ignoreNodes = false): boolean {
  if (f.exam && e.exam !== f.exam) return false;
  if (f.yearFrom && (e.year == null || e.year < f.yearFrom)) return false;
  if (f.yearTo && (e.year == null || e.year > f.yearTo)) return false;
  if (f.difficulty?.length && (e.difficulty == null || !f.difficulty.includes(e.difficulty))) return false;
  if (f.skill?.length && (e.skill == null || !f.skill.includes(e.skill))) return false;
  if (!ignoreNodes && f.nodeIds?.length && !f.nodeIds.some(n => inNode(e, n))) return false;
  return true;
}

/**
 * What the builder can offer: the exams with their question counts, and the topic tree with the number of
 * questions under each node for the chosen exam and filters. Nodes without questions are left out.
 */
export async function practiceOptions(f: PoolFilter): Promise<any> {
  const pool = await loadPool();
  const exams = EXAM_LIST.map(e => ({ code: e.code, en: e.en, hi: e.hi, count: pool.filter(p => p.exam === e.code).length }));
  const scoped = pool.filter(p => matches(p, { ...f, nodeIds: [] }, true));
  const counts = new Map<string, number>();
  const bump = (id: string | null) => { if (id) counts.set(id, (counts.get(id) || 0) + 1); };
  for (const p of scoped) { bump(p.subjectId); bump(p.topicId); bump(p.microTopicId); }
  const keep = (id: string) => (counts.get(id) || 0) > 0 && (!f.exam || nodeFitsExam(TAXONOMY_BY_ID.get(id)!, f.exam));
  const children = (parentId: string | null): any[] =>
    TAXONOMY.filter(n => n.parentId === parentId && keep(n.id))
      .sort((a, b) => a.sort - b.sort)
      .map(n => ({ id: n.id, level: n.level, en: n.en, hi: n.hi, count: counts.get(n.id) || 0, children: n.level < 3 ? children(n.id) : undefined }));
  const years = scoped.map(p => p.year).filter((y): y is number => y != null);
  return {
    total: scoped.length,
    allExamsTotal: pool.length,
    exams,
    tree: children(null),
    years: years.length ? { min: Math.min(...years), max: Math.max(...years) } : null,
    presets: PRESETS,
    limits: { minQuestions: MIN_QUESTIONS, maxQuestions: MAX_QUESTIONS, maxMinutes: MAX_MINUTES },
  };
}

function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Picks `count` questions spread evenly over the chosen topics, unseen ones first.
 * A topic with too few questions gives its share to the others. Returns fewer when the pool is smaller.
 */
export function pickQuestions(pool: PoolEntry[], f: PoolFilter, count: number, seen: Set<string>): string[] {
  const eligible = pool.filter(p => matches(p, f));
  const groups = (f.nodeIds?.length ? f.nodeIds : ['*']).map(nodeId => {
    const own = nodeId === '*' ? eligible : eligible.filter(p => inNode(p, nodeId));
    const fresh = shuffle(own.filter(p => !seen.has(p.id)));
    const old = shuffle(own.filter(p => seen.has(p.id)));
    return [...fresh, ...old].map(p => p.id);
  });
  const chosen: string[] = [];
  const taken = new Set<string>();
  // Round robin over the topics, so that 3 topics and 25 questions give 9, 8 and 8.
  let progress = true;
  while (chosen.length < count && progress) {
    progress = false;
    for (const g of groups) {
      while (g.length && taken.has(g[0])) g.shift();
      const id = g.shift();
      if (!id) continue;
      taken.add(id);
      chosen.push(id);
      progress = true;
      if (chosen.length >= count) break;
    }
  }
  // Unseen questions came first inside each topic; mix the final order so that topics do not come in turns.
  return shuffle(chosen);
}

// ── Storage ────────────────────────────────────────────────────────────────

export interface PracticeTest {
  id: string;
  userId: string;
  title: string;
  titleHi: string | null;
  exam: string | null;
  config: any;
  questionIds: string[];
  answers: Record<string, string>;
  status: 'READY' | 'IN_PROGRESS' | 'SUBMITTED';
  timeLimitMins: number;
  startedAt: string | null;
  expiresAt: string | null;
  submittedAt: string | null;
  score: number | null;
  maxScore: number | null;
  correctCount: number | null;
  incorrectCount: number | null;
  unansweredCount: number | null;
  timeTakenSecs: number | null;
  createdAt: string;
}

const iso = (v: any): string | null => (v ? new Date(v).toISOString() : null);
const json = (v: any, fallback: any) => (typeof v === 'string' ? JSON.parse(v || 'null') ?? fallback : v ?? fallback);
const num = (v: any): number | null => (v == null ? null : Number(v));

function rowToTest(r: any): PracticeTest {
  return {
    id: r.id, userId: r.user_id, title: r.title, titleHi: r.title_hi ?? null, exam: r.exam ?? null,
    config: json(r.config, {}), questionIds: json(r.question_ids, []), answers: json(r.answers, {}),
    status: r.status, timeLimitMins: Number(r.time_limit_mins) || 30,
    startedAt: iso(r.started_at), expiresAt: iso(r.expires_at), submittedAt: iso(r.submitted_at),
    score: num(r.score), maxScore: num(r.max_score), correctCount: num(r.correct_count), incorrectCount: num(r.incorrect_count),
    unansweredCount: num(r.unanswered_count), timeTakenSecs: num(r.time_taken_secs), createdAt: iso(r.created_at) || new Date().toISOString(),
  };
}

function localTests(): PracticeTest[] {
  const store: any = db.localStore;
  if (!Array.isArray(store.practiceTests)) store.practiceTests = [];
  return store.practiceTests;
}

async function sql<T = any>(query: string, params: any[]): Promise<T> {
  try {
    const [rows]: any = await mysqlPool!.query(query, params);
    return rows;
  } catch (err: any) {
    if (err?.code === 'ER_NO_SUCH_TABLE') throw new PracticeError(503, NO_TABLE);
    throw err;
  }
}

async function insertTest(t: PracticeTest): Promise<void> {
  if (mysqlPool) {
    await sql(
      `INSERT INTO practice_tests (id, user_id, title, title_hi, exam, config, question_ids, answers, status, time_limit_mins)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [t.id, t.userId, t.title, t.titleHi, t.exam, JSON.stringify(t.config), JSON.stringify(t.questionIds), JSON.stringify({}), t.status, t.timeLimitMins]
    );
    return;
  }
  localTests().push(t);
  db.saveLocalData();
}

/** The test, only for its owner. */
export async function getTest(userId: string, id: string): Promise<PracticeTest> {
  let t: PracticeTest | undefined;
  if (mysqlPool) {
    const rows: any[] = await sql('SELECT * FROM practice_tests WHERE id = ? AND user_id = ?', [id, userId]);
    t = rows[0] ? rowToTest(rows[0]) : undefined;
  } else {
    t = localTests().find(x => x.id === id && x.userId === userId);
  }
  if (!t) throw new PracticeError(404, 'Practice test not found.');
  return finishIfOverdue(t);
}

async function updateTest(t: PracticeTest, fields: Partial<PracticeTest>, onlyIfStatus?: PracticeTest['status']): Promise<boolean> {
  if (mysqlPool) {
    const cols: Record<string, any> = {};
    const map: Record<string, string> = {
      answers: 'answers', status: 'status', startedAt: 'started_at', expiresAt: 'expires_at', submittedAt: 'submitted_at',
      score: 'score', maxScore: 'max_score', correctCount: 'correct_count', incorrectCount: 'incorrect_count',
      unansweredCount: 'unanswered_count', timeTakenSecs: 'time_taken_secs',
    };
    for (const [k, v] of Object.entries(fields)) {
      const col = map[k];
      if (!col) continue;
      cols[col] = k === 'answers' ? JSON.stringify(v) : (k.endsWith('At') && v ? new Date(v as string) : v);
    }
    const where = onlyIfStatus ? ' AND status = ?' : '';
    const result: any = await sql(`UPDATE practice_tests SET ? WHERE id = ?${where}`, [cols, t.id, ...(onlyIfStatus ? [onlyIfStatus] : [])]);
    if (result.affectedRows === 0) return false;
    Object.assign(t, fields);
    return true;
  }
  const stored = localTests().find(x => x.id === t.id);
  if (!stored || (onlyIfStatus && stored.status !== onlyIfStatus)) return false;
  Object.assign(stored, fields);
  Object.assign(t, fields);
  db.saveLocalData();
  return true;
}

// ── Questions ──────────────────────────────────────────────────────────────

/** Full question rows in the order given; questions deleted since the test was made are skipped. */
async function questionsOf(ids: string[]): Promise<any[]> {
  if (ids.length === 0) return [];
  let rows: any[];
  if (mysqlPool) {
    const [r]: any = await mysqlPool.query('SELECT * FROM lms_questions WHERE id IN (?)', [ids]);
    rows = r;
  } else {
    const wanted = new Set(ids);
    rows = lmsLocalQuestions.filter((q: any) => wanted.has(q.id));
  }
  const byId = new Map(rows.map(r => [r.id, r]));
  return ids.map(id => byId.get(id)).filter(Boolean);
}

/** Without the answer and the explanation: what the student sees while taking the test. */
export function publicQuestion(q: any): any {
  const { correctAnswer, verifiedAnswer, explanation, explanationHi, ...rest } = q;
  void correctAnswer; void verifiedAnswer; void explanation; void explanationHi;
  return {
    ...rest,
    optionA: rest.optionA || '', optionB: rest.optionB || '', optionC: rest.optionC || '', optionD: rest.optionD || '', optionE: rest.optionE || '',
    optionAHi: rest.optionAHi || null, optionBHi: rest.optionBHi || null, optionCHi: rest.optionCHi || null,
    optionDHi: rest.optionDHi || null, optionEHi: rest.optionEHi || null,
  };
}

// ── Building a test ────────────────────────────────────────────────────────

/** TOPICS: the topics the student chose. WEAK: their weakest topics. REVIEW: questions due for review. */
/** PICK: the questions the student chose in PYQ Samagra, in their order. */
export type TestMode = 'TOPICS' | 'WEAK' | 'REVIEW' | 'PAPER' | 'PICK';
export const TEST_MODES: TestMode[] = ['TOPICS', 'WEAK', 'REVIEW', 'PAPER', 'PICK'];
/** A full year paper may be longer than a built test (UPPSC has 150 questions). */
export const MAX_PAPER_QUESTIONS = 200;

export interface CreateInput extends PoolFilter {
  questions: number;
  minutes: number;
  mode?: TestMode;
  questionIds?: string[];
}

function nodeName(id: string, lang: 'en' | 'hi'): string {
  const n = TAXONOMY_BY_ID.get(id);
  return n ? n[lang] : id;
}

function titleFor(input: CreateInput, count: number, lang: 'en' | 'hi'): string {
  const exam = input.exam ? EXAM_LIST.find(e => e.code === input.exam)?.code : null;
  const nodes = input.nodeIds || [];
  const topic = nodes.length === 0 ? (lang === 'hi' ? 'सभी विषय' : 'All subjects')
    : nodes.length <= 2 ? nodes.map(n => nodeName(n, lang)).join(lang === 'hi' ? ' एवं ' : ' and ')
    : `${nodeName(nodes[0], lang)} ${lang === 'hi' ? `+ ${nodes.length - 1} अन्य` : `+ ${nodes.length - 1} more`}`;
  const head = exam ? `${exam} PYQ` : 'PYQ';
  if (input.mode === 'PICK') return `PYQ Samagra: ${lang === 'hi' ? 'टेस्ट' : 'test'} · ${count} ${lang === 'hi' ? 'प्रश्न' : 'questions'}`;
  if (input.mode === 'PAPER') return `${exam || 'PYQ'} ${input.yearFrom} ${lang === 'hi' ? 'प्रश्न पत्र' : 'paper'} · ${count} ${lang === 'hi' ? 'प्रश्न' : 'questions'}`;
  if (input.mode === 'REVIEW') return `${head}: ${lang === 'hi' ? 'दोहराव' : 'Review'} · ${count} ${lang === 'hi' ? 'प्रश्न' : 'questions'}`;
  if (input.mode === 'WEAK') return `${head}: ${lang === 'hi' ? 'कमज़ोर टॉपिक' : 'Weak topics'} · ${count} ${lang === 'hi' ? 'प्रश्न' : 'questions'}`;
  return `${head}: ${topic} · ${count} ${lang === 'hi' ? 'प्रश्न' : 'questions'}`;
}

async function testsToday(userId: string): Promise<number> {
  const since = new Date(Date.now() - 24 * 3600 * 1000);
  if (mysqlPool) {
    const rows: any[] = await sql('SELECT COUNT(*) AS n FROM practice_tests WHERE user_id = ? AND created_at > ?', [userId, since]);
    return Number(rows[0]?.n) || 0;
  }
  return localTests().filter(t => t.userId === userId && new Date(t.createdAt) > since).length;
}

/** Questions the student met before (answered ones, and those of recent practice tests), to be given last. */
async function seenBy(userId: string, stats?: QuestionStat[]): Promise<Set<string>> {
  let lists: any[];
  if (mysqlPool) {
    const rows: any[] = await sql('SELECT question_ids FROM practice_tests WHERE user_id = ? ORDER BY created_at DESC LIMIT 60', [userId]);
    lists = rows.map(r => json(r.question_ids, []));
  } else {
    lists = localTests().filter(t => t.userId === userId).slice(-60).map(t => t.questionIds);
  }
  const seen = new Set<string>(lists.flat());
  for (const s of stats ?? await statsOf(userId)) seen.add(s.questionId);
  return seen;
}

function newId(): string {
  return `pt_${crypto.randomBytes(12).toString('hex')}`;
}

export function validateInput(raw: CreateInput): CreateInput {
  const exam = raw.exam && isExamCode(raw.exam) ? raw.exam : null;
  if (raw.exam && !exam) throw new PracticeError(400, 'Unknown exam.');
  const nodeIds = [...new Set(raw.nodeIds || [])];
  for (const id of nodeIds) if (!TAXONOMY_BY_ID.has(id)) throw new PracticeError(400, 'Unknown topic.');
  // A micro-topic under a chosen topic adds nothing: keep only the widest choice.
  const widest = nodeIds.filter(id => !nodeIds.some(o => o !== id && id.startsWith(`${o}.`)));
  const mode: TestMode = raw.mode && TEST_MODES.includes(raw.mode) ? raw.mode : 'TOPICS';
  const questions = mode === 'PICK' ? (raw.questionIds || []).length : Math.round(Number(raw.questions));
  if (mode === 'PICK' && !(questions >= 1 && questions <= MAX_PAPER_QUESTIONS)) throw new PracticeError(400, `Choose between 1 and ${MAX_PAPER_QUESTIONS} questions.`);
  if (mode !== 'PICK' && !(questions >= MIN_QUESTIONS && questions <= (mode === 'PAPER' ? MAX_PAPER_QUESTIONS : MAX_QUESTIONS))) throw new PracticeError(400, `Choose between ${MIN_QUESTIONS} and ${MAX_QUESTIONS} questions.`);
  const minutes = Math.round(Number(raw.minutes));
  if (!(minutes >= 1 && minutes <= MAX_MINUTES)) throw new PracticeError(400, `Choose a time between 1 and ${MAX_MINUTES} minutes.`);
  let yearFrom = raw.yearFrom ? Math.round(Number(raw.yearFrom)) : null;
  let yearTo = raw.yearTo ? Math.round(Number(raw.yearTo)) : null;
  if (yearFrom && yearTo && yearFrom > yearTo) [yearFrom, yearTo] = [yearTo, yearFrom];
  if (mode === 'PAPER') {
    if (!exam || !yearFrom) throw new PracticeError(400, 'Choose an exam and a year for a full paper.');
    yearTo = yearFrom;
  }
  return {
    mode, exam, nodeIds: mode === 'TOPICS' ? widest : [], questions, minutes, yearFrom, yearTo,
    difficulty: (raw.difficulty || []).filter(d => [1, 2, 3].includes(d)),
    skill: (raw.skill || []).filter(s => ['FACT', 'CONCEPT', 'APPLICATION'].includes(s)),
    ...(mode === 'PICK' ? { questionIds: [...new Set(raw.questionIds)] } : {}),
  };
}

export async function createTest(userId: string, raw: CreateInput): Promise<{ test: PracticeTest; requested: number }> {
  const input = validateInput(raw);
  if ((await testsToday(userId)) >= DAILY_LIMIT) {
    throw new PracticeError(429, `You can build up to ${DAILY_LIMIT} practice tests a day. Please come back tomorrow.`, 'DAILY_LIMIT');
  }
  const pool = await loadPool();
  const stats = await statsOf(userId);
  let ids: string[];
  if (input.mode === 'PICK') {
    const inPool = new Set(pool.map(p => p.id));
    ids = (input.questionIds || []).filter(id => inPool.has(id));
  } else if (input.mode === 'PAPER') {
    // The whole paper of that year, in one test (the size the student asked for is the cap).
    ids = shuffle(pool.filter(p => p.exam === input.exam && p.year === input.yearFrom).map(p => p.id)).slice(0, input.questions);
  } else if (input.mode === 'REVIEW') {
    const inScope = new Set(pool.filter(p => matches(p, { ...input, nodeIds: [] }, true)).map(p => p.id));
    ids = dueOf(stats).filter(id => inScope.has(id)).slice(0, input.questions);
    if (ids.length === 0) {
      throw new PracticeError(409, 'No questions are due for review now. Questions you answer wrongly come back here after a day.', 'NOTHING_DUE');
    }
  } else {
    if (input.mode === 'WEAK') {
      input.nodeIds = weakTopics(stats, pool, input.exam ?? null).slice(0, 5).map(w => w.id);
      if (input.nodeIds.length === 0) {
        throw new PracticeError(409, 'No weak topics yet. Take a few practice tests first: topics where you get less than 60% right show up here.', 'NO_WEAK');
      }
    }
    ids = pickQuestions(pool, input, input.questions, await seenBy(userId, stats));
  }
  if (ids.length < (input.mode === 'REVIEW' || input.mode === 'PAPER' || input.mode === 'PICK' ? 1 : MIN_QUESTIONS)) {
    throw new PracticeError(409, ids.length === 0
      ? 'No previous year questions match these choices yet. Choose more topics or remove a filter.'
      : `Only ${ids.length} questions match these choices. Choose more topics or remove a filter.`, 'TOO_FEW');
  }
  // Fewer questions than asked: keep the time per question the student chose.
  const minutes = input.mode !== 'PAPER' && input.mode !== 'PICK' && ids.length < input.questions ? Math.max(1, Math.round((input.minutes * ids.length) / input.questions)) : input.minutes;
  const test: PracticeTest = {
    id: newId(), userId, title: titleFor(input, ids.length, 'en'), titleHi: titleFor(input, ids.length, 'hi'), exam: input.exam ?? null,
    config: input, questionIds: ids, answers: {}, status: 'READY', timeLimitMins: minutes,
    startedAt: null, expiresAt: null, submittedAt: null, score: null, maxScore: null,
    correctCount: null, incorrectCount: null, unansweredCount: null, timeTakenSecs: null, createdAt: new Date().toISOString(),
  };
  await insertTest(test);
  return { test, requested: input.questions };
}

/** The same questions again, as a new test with a fresh clock. */
export async function retakeTest(userId: string, id: string): Promise<PracticeTest> {
  const old = await getTest(userId, id);
  if ((await testsToday(userId)) >= DAILY_LIMIT) {
    throw new PracticeError(429, `You can build up to ${DAILY_LIMIT} practice tests a day. Please come back tomorrow.`, 'DAILY_LIMIT');
  }
  const test: PracticeTest = {
    ...old, id: newId(), answers: {}, status: 'READY', startedAt: null, expiresAt: null, submittedAt: null, score: null, maxScore: null,
    correctCount: null, incorrectCount: null, unansweredCount: null, timeTakenSecs: null, createdAt: new Date().toISOString(),
  };
  await insertTest(test);
  return test;
}

export async function listTests(userId: string, limit = 50): Promise<any[]> {
  let tests: PracticeTest[];
  if (mysqlPool) {
    const rows: any[] = await sql('SELECT * FROM practice_tests WHERE user_id = ? ORDER BY created_at DESC LIMIT ?', [userId, limit]);
    tests = rows.map(rowToTest);
  } else {
    tests = localTests().filter(t => t.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }
  const out = [];
  for (const t of tests) out.push(summary(await finishIfOverdue(t)));
  return out;
}

function summary(t: PracticeTest) {
  return {
    id: t.id, title: t.title, titleHi: t.titleHi, exam: t.exam, questions: t.questionIds.length, timeLimitMins: t.timeLimitMins,
    status: t.status, score: t.score, maxScore: t.maxScore, correctCount: t.correctCount, incorrectCount: t.incorrectCount,
    unansweredCount: t.unansweredCount, createdAt: t.createdAt, submittedAt: t.submittedAt, nodeIds: t.config?.nodeIds || [],
  };
}

// ── Taking a test (same shapes as /api/quizzes/:id/*, so the test player works unchanged) ─────────────

export function quizInfo(t: PracticeTest, questions: any[], lang: 'en' | 'hi') {
  const totalMaxMarks = questions.reduce((s, q) => s + (Number(q.marks) || 1), 0);
  return {
    id: t.id, title: (lang === 'hi' && t.titleHi) || t.title, timeLimitMins: t.timeLimitMins, durationMins: t.timeLimitMins,
    totalQuestions: questions.length, totalMaxMarks, maxMarks: totalMaxMarks, passingScore: 40, isFree: true, isPractice: true,
    negativeMarks: questions[0]?.negativeMarks ?? null,
  };
}

function session(t: PracticeTest) {
  if (t.status !== 'IN_PROGRESS' || !t.expiresAt) return null;
  return {
    id: t.id, startedAt: t.startedAt, expiresAt: t.expiresAt, isActivated: true, savedAnswers: t.answers || {},
    secsLeft: Math.max(0, Math.floor((new Date(t.expiresAt).getTime() - Date.now()) / 1000)),
  };
}

export async function startData(userId: string, id: string, lang: 'en' | 'hi') {
  const t = await getTest(userId, id);
  if (t.status === 'SUBMITTED') {
    throw new PracticeError(403, 'You have already submitted this practice test. Open the result, or take it again from the practice page.', 'ALREADY_SUBMITTED');
  }
  const questions = await questionsOf(t.questionIds);
  return { test: t, quiz: quizInfo(t, questions, lang), session: session(t), questions: questions.map(publicQuestion) };
}

export async function beginTest(userId: string, id: string) {
  const t = await getTest(userId, id);
  if (t.status === 'SUBMITTED') throw new PracticeError(403, 'You have already submitted this practice test.', 'ALREADY_SUBMITTED');
  if (t.status === 'READY') {
    const startedAt = new Date();
    const expiresAt = new Date(startedAt.getTime() + t.timeLimitMins * 60_000);
    const ok = await updateTest(t, { status: 'IN_PROGRESS', startedAt: startedAt.toISOString(), expiresAt: expiresAt.toISOString(), answers: {} }, 'READY');
    if (!ok) return beginTest(userId, id); // started at the same moment from another tab
  }
  const s = session(t)!;
  return { session: s, secsLeft: s.secsLeft, durationMins: t.timeLimitMins };
}

export async function saveAnswer(userId: string, id: string, questionId: string, answer: string | null): Promise<boolean> {
  const t = await getTest(userId, id);
  if (t.status !== 'IN_PROGRESS' || !t.expiresAt || new Date(t.expiresAt).getTime() <= Date.now()) return false;
  if (!t.questionIds.includes(questionId)) throw new PracticeError(400, 'This question is not part of the test.');
  if (mysqlPool) {
    // Only this answer changes, so two saves at the same moment cannot undo each other.
    const path = `$.${JSON.stringify(questionId)}`;
    const result: any = await sql(
      `UPDATE practice_tests SET answers = ${answer ? "JSON_SET(COALESCE(answers, '{}'), ?, ?)" : "JSON_REMOVE(COALESCE(answers, '{}'), ?)"}
       WHERE id = ? AND user_id = ? AND status = 'IN_PROGRESS' AND expires_at > ?`,
      [path, ...(answer ? [answer] : []), id, userId, new Date()]
    );
    return result.affectedRows > 0;
  }
  const answers = { ...t.answers };
  if (answer) answers[questionId] = answer; else delete answers[questionId];
  return updateTest(t, { answers }, 'IN_PROGRESS');
}

async function score(t: PracticeTest, answers: Record<string, string>, submittedAt: Date): Promise<boolean> {
  const questions = await questionsOf(t.questionIds);
  const clean = cleanAnswers(questions, answers);
  const r = scoreQuiz(questions, clean, 40);
  const startedAt = t.startedAt ? new Date(t.startedAt).getTime() : submittedAt.getTime();
  const end = t.expiresAt ? Math.min(submittedAt.getTime(), new Date(t.expiresAt).getTime()) : submittedAt.getTime();
  const ok = await updateTest(t, {
    answers: clean, status: 'SUBMITTED', submittedAt: submittedAt.toISOString(), score: r.score, maxScore: r.maxScore,
    correctCount: r.correctCount, incorrectCount: r.incorrectCount, unansweredCount: r.unansweredCount,
    timeTakenSecs: Math.max(0, Math.round((end - startedAt) / 1000)),
  }, 'IN_PROGRESS');
  if (ok) {
    // Only the sitting that actually submitted records the answers, so a double submit counts once.
    try {
      await recordAnswers(t.userId, r.details.map((d: any) => ({ questionId: d.questionId, studentAnswer: d.studentAnswer, isCorrect: d.isCorrect })), submittedAt);
    } catch (err: any) {
      console.error('[Practice] Could not record answers:', err?.code || err?.message || err);
    }
  }
  return ok;
}

/** A test whose time ran out is submitted with the answers saved until then. */
async function finishIfOverdue(t: PracticeTest): Promise<PracticeTest> {
  if (t.status === 'IN_PROGRESS' && t.expiresAt && new Date(t.expiresAt).getTime() + QUIZ_SUBMIT_GRACE_MS < Date.now()) {
    await score(t, t.answers || {}, new Date(t.expiresAt));
  }
  return t;
}

export async function submitTest(userId: string, id: string, answers: Record<string, string>, lang: 'en' | 'hi') {
  const t = await getTest(userId, id);
  if (t.status === 'READY') throw new PracticeError(409, 'This practice test has not been started.');
  if (t.status === 'IN_PROGRESS') {
    // After the time limit only the answers saved until then count.
    const late = t.expiresAt && new Date(t.expiresAt).getTime() + QUIZ_SUBMIT_GRACE_MS < Date.now();
    await score(t, late ? t.answers : { ...t.answers, ...answers }, new Date());
  }
  return resultOf(userId, id, lang);
}

/** The result with every solution: practice tests always show answers and explanations. */
export async function resultOf(userId: string, id: string, lang: 'en' | 'hi') {
  const t = await getTest(userId, id);
  if (t.status !== 'SUBMITTED') throw new PracticeError(404, 'This practice test is not submitted yet.');
  const questions = await questionsOf(t.questionIds);
  const { details, ...r } = scoreQuiz(questions, t.answers || {}, 40);
  const tags = byTopic(t, details);
  const scoreNow = t.score ?? r.score;
  const max = t.maxScore ?? r.maxScore;
  return {
    attemptId: t.id, submittedAt: t.submittedAt, quiz: quizInfo(t, questions, lang),
    ...r, score: scoreNow, maxScore: max, percentage: max > 0 ? (scoreNow / max) * 100 : 0,
    timeTakenSecs: t.timeTakenSecs || 0, details, solutionsHidden: false, topics: await tags, exam: t.exam, mode: t.config?.mode || 'TOPICS',
  };
}

/** Right, wrong and skipped per topic, for the result screen and the "practise weak topics" step later. */
async function byTopic(t: PracticeTest, details: any[]): Promise<any[]> {
  const tagOf = new Map((await loadPool()).map(p => [p.id, p]));
  const rows = new Map<string, { id: string; en: string; hi: string; total: number; correct: number; wrong: number }>();
  for (const d of details) {
    const tag = tagOf.get(d.questionId);
    const nodeId = tag?.topicId || tag?.subjectId;
    if (!nodeId) continue;
    const n = TAXONOMY_BY_ID.get(nodeId);
    const row = rows.get(nodeId) || { id: nodeId, en: n?.en || nodeId, hi: n?.hi || nodeId, total: 0, correct: 0, wrong: 0 };
    row.total++;
    if (d.isCorrect) row.correct++; else if (d.studentAnswer) row.wrong++;
    rows.set(nodeId, row);
  }
  void t;
  return [...rows.values()].sort((a, b) => b.total - a.total);
}

// ── Weak topics and progress (phases 3 and 4) ──────────────────────────────

export type Mastery = 'NEW' | 'STARTED' | 'WEAK' | 'FAIR' | 'STRONG';

interface NodeScore { answered: number; attempts: number; correct: number }

/** STARTED until 3 questions are answered; then WEAK under 60% right (as in weakTopics), FAIR under 75%, else STRONG. */
export function masteryOf(s: NodeScore): Mastery {
  if (s.answered === 0) return 'NEW';
  if (s.answered < 3) return 'STARTED';
  const acc = s.attempts > 0 ? s.correct / s.attempts : 0;
  return acc < 0.6 ? 'WEAK' : acc < 0.75 ? 'FAIR' : 'STRONG';
}

/** The score of every subject, topic and micro-topic, from the questions the student answered. */
function scoresByNode(stats: QuestionStat[], pool: PoolEntry[], exam: string | null): Map<string, NodeScore> {
  const tagOf = new Map(pool.filter(p => !exam || p.exam === exam).map(p => [p.id, p]));
  const out = new Map<string, NodeScore>();
  for (const s of stats) {
    if (s.attempts === 0) continue;
    const p = tagOf.get(s.questionId);
    if (!p) continue;
    for (const id of [p.subjectId, p.topicId, p.microTopicId]) {
      if (!id) continue;
      const n = out.get(id) || { answered: 0, attempts: 0, correct: 0 };
      n.answered++; n.attempts += s.attempts; n.correct += s.correct;
      out.set(id, n);
    }
  }
  return out;
}

/** Topics with at least 3 answered questions and under 60% right, the weakest first. */
export function weakTopics(stats: QuestionStat[], pool: PoolEntry[], exam: string | null) {
  const scores = scoresByNode(stats, pool, exam);
  return [...scores.entries()]
    .filter(([id, s]) => TAXONOMY_BY_ID.get(id)?.level === 2 && s.answered >= 3 && s.correct / s.attempts < 0.6)
    .map(([id, s]) => ({ id, en: nodeName(id, 'en'), hi: nodeName(id, 'hi'), answered: s.answered, accuracy: Math.round((s.correct / s.attempts) * 100) }))
    .sort((a, b) => a.accuracy - b.accuracy || b.answered - a.answered);
}

/** Everything the progress page shows. */
export async function progressOf(userId: string, examRaw: string | null) {
  const exam = examRaw && isExamCode(examRaw) ? examRaw : null;
  const [pool, stats, tests] = await Promise.all([loadPool(), statsOf(userId), listTests(userId, 200)]);
  const scoped = pool.filter(p => !exam || p.exam === exam);
  const inScope = new Set(scoped.map(p => p.id));
  const mine = stats.filter(s => s.attempts > 0 && inScope.has(s.questionId));
  const scores = scoresByNode(stats, pool, exam);
  const available = new Map<string, number>();
  for (const p of scoped) for (const id of [p.subjectId, p.topicId, p.microTopicId]) if (id) available.set(id, (available.get(id) || 0) + 1);
  const node = (id: string) => {
    const s = scores.get(id) || { answered: 0, attempts: 0, correct: 0 };
    return { answered: s.answered, available: available.get(id) || 0, accuracy: s.attempts ? Math.round((s.correct / s.attempts) * 100) : null, mastery: masteryOf(s) };
  };
  const children = (parentId: string | null): any[] =>
    TAXONOMY.filter(n => n.parentId === parentId && (available.has(n.id) || scores.has(n.id)) && (!exam || nodeFitsExam(n, exam)))
      .sort((a, b) => a.sort - b.sort)
      .map(n => ({ id: n.id, level: n.level, en: n.en, hi: n.hi, ...node(n.id), children: n.level < 3 ? children(n.id) : undefined }));
  const attempts = mine.reduce((s, x) => s + x.attempts, 0);
  const correct = mine.reduce((s, x) => s + x.correct, 0);
  const done = tests.filter(t => t.status === 'SUBMITTED' && (!exam || t.exam === exam));
  return {
    exam,
    totals: {
      answered: mine.length, attempts, correct, accuracy: attempts ? Math.round((correct / attempts) * 100) : null,
      testsDone: done.length, dueForReview: dueOf(stats).filter(id => inScope.has(id)).length,
      learnt: mine.filter(s => s.lastCorrect && s.nextReviewAt == null && s.wrong > 0).length,
    },
    weakTopics: weakTopics(stats, pool, exam).slice(0, 8),
    tree: children(null),
    recent: done.slice(0, 12).map(t => ({
      id: t.id, title: t.title, titleHi: t.titleHi, submittedAt: t.submittedAt,
      percentage: t.maxScore ? Math.round(((t.score || 0) / t.maxScore) * 100) : 0,
    })),
  };
}

// ── PYQ Samagra (phase 5): previous year questions by exam, year and topic ──

/**
 * Counts by subject and topic for each paper year (the trend table), the year papers that can be taken as a
 * full test, and the micro-topics asked in the most years ("most asked"). Public.
 */
export async function samagraOverview(examRaw: string | null) {
  const exam = examRaw && isExamCode(examRaw) ? examRaw : null;
  const pool = await loadPool();
  const scoped = pool.filter(p => (!exam || p.exam === exam) && p.year != null);
  const years = [...new Set(scoped.map(p => p.year as number))].sort((a, b) => b - a);
  const count = (list: PoolEntry[]) => {
    const byYear: Record<string, number> = {};
    for (const p of list) byYear[p.year!] = (byYear[p.year!] || 0) + 1;
    return { total: list.length, byYear };
  };
  const subjects = TAXONOMY.filter(n => n.level === 1)
    .map(s => {
      const own = scoped.filter(p => p.subjectId === s.id);
      const topics = TAXONOMY.filter(t => t.parentId === s.id)
        .map(t => ({ id: t.id, en: t.en, hi: t.hi, ...count(own.filter(p => p.topicId === t.id)) }))
        .filter(t => t.total > 0)
        .sort((a, b) => b.total - a.total);
      return { id: s.id, en: s.en, hi: s.hi, ...count(own), topics };
    })
    .filter(s => s.total > 0)
    .sort((a, b) => b.total - a.total);
  const exams = EXAM_LIST.map(e => ({ code: e.code, en: e.en, hi: e.hi, count: pool.filter(p => p.exam === e.code && p.year != null).length }));

  const paperMap = new Map<string, { exam: string; year: number; count: number }>();
  for (const p of scoped) {
    if (!p.exam) continue;
    const k = `${p.exam}|${p.year}`;
    const e = paperMap.get(k) || { exam: p.exam, year: p.year!, count: 0 };
    e.count++;
    paperMap.set(k, e);
  }
  const papers = [...paperMap.values()].sort((a, b) => (b.year - a.year) || a.exam.localeCompare(b.exam));

  const microMap = new Map<string, PoolEntry[]>();
  for (const p of scoped) if (p.microTopicId) microMap.set(p.microTopicId, [...(microMap.get(p.microTopicId) || []), p]);
  const hot = [...microMap.entries()]
    .map(([id, list]) => {
      const n = TAXONOMY_BY_ID.get(id);
      const topic = n?.parentId ? TAXONOMY_BY_ID.get(n.parentId) : null;
      const c = count(list);
      return n ? { id, en: n.en, hi: n.hi, topic: topic ? { id: topic.id, en: topic.en, hi: topic.hi } : null, ...c, years: Object.keys(c.byYear).length } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => (b.years - a.years) || (b.total - a.total))
    .slice(0, 15);

  return { exam, total: scoped.length, years, subjects, exams, papers, hot, topicCount: microMap.size };
}

export const SAMAGRA_PAGE_SIZE = 20;
export type SamagraStatus = 'all' | 'new' | 'wrong' | 'right' | 'saved';
export const SAMAGRA_STATUSES: SamagraStatus[] = ['all', 'new', 'wrong', 'right', 'saved'];

let textCache: { at: number; map: Map<string, string> } | null = null;

/** Lower-case English and Hindi text of every pool question, for search. Kept for five minutes. */
async function searchTexts(pool: PoolEntry[]): Promise<Map<string, string>> {
  if (textCache && Date.now() - textCache.at < 5 * 60_000 && pool.every(p => textCache!.map.has(p.id))) return textCache.map;
  const map = new Map<string, string>();
  const join = (q: any) => [q.questionText, q.questionTextHi, q.optionA, q.optionB, q.optionC, q.optionD, q.optionAHi, q.optionBHi, q.optionCHi, q.optionDHi]
    .filter(Boolean).join(' ').toLowerCase();
  if (mysqlPool) {
    for (let i = 0; i < pool.length; i += 2000) {
      const ids = pool.slice(i, i + 2000).map(p => p.id);
      const [rows]: any = await mysqlPool.query(
        'SELECT id, questionText, questionTextHi, optionA, optionB, optionC, optionD, optionAHi, optionBHi, optionCHi, optionDHi FROM lms_questions WHERE id IN (?)', [ids]);
      for (const r of rows) map.set(r.id, join(r));
    }
  } else {
    const wanted = new Set(pool.map(p => p.id));
    for (const q of lmsLocalQuestions as any[]) if (wanted.has(q.id)) map.set(q.id, join(q));
  }
  textCache = { at: Date.now(), map };
  return map;
}


/** One PYQ Samagra question with its answer, explanation, tags and the student's record. */
function itemOf(p: PoolEntry, q: any, s: QuestionStat | undefined, isSaved: boolean) {
  const named = (id: string | null) => {
    const n = id ? TAXONOMY_BY_ID.get(id) : null;
    return n ? { id: n.id, en: n.en, hi: n.hi } : null;
  };
  return {
    id: p.id, exam: p.exam, year: p.year, difficulty: p.difficulty,
    subject: named(p.subjectId), topic: named(p.topicId), microTopic: named(p.microTopicId),
    questionText: q.questionText, questionTextHi: q.questionTextHi || null, questionImageUrl: q.questionImageUrl || null,
    options: { A: q.optionA, B: q.optionB, C: q.optionC, D: q.optionD, ...(q.optionE ? { E: q.optionE } : {}) },
    optionsHi: { A: q.optionAHi || null, B: q.optionBHi || null, C: q.optionCHi || null, D: q.optionDHi || null, ...(q.optionE ? { E: q.optionEHi || null } : {}) },
    correctAnswer: q.correctAnswer, explanation: q.explanation || null, explanationHi: q.explanationHi || null,
    qtype: p.qtype ?? null, aiAnswer: !!p.ai,
    mine: s ? { attempts: s.attempts, correct: s.correct, lastCorrect: s.lastCorrect } : null,
    saved: isSaved,
  };
}

export interface SamagraQuery {
  exam?: string | null; year?: number | null; nodeId?: string | null; page?: number;
  q?: string | null; status?: SamagraStatus | null; sort?: 'new' | 'old' | null;
}

/**
 * One page of questions with answers and explanations, for logged-in students. Can be narrowed by search text
 * and by the student's own record (not tried, answered wrongly, answered rightly, saved). Each question carries
 * the student's record and whether it is saved; `counts` gives the size of each status for the other filters.
 */
export async function samagraQuestions(f: SamagraQuery, userId?: string | null) {
  const exam = f.exam && isExamCode(f.exam) ? f.exam : null;
  if (f.nodeId && !TAXONOMY_BY_ID.has(f.nodeId)) throw new PracticeError(400, 'Unknown topic.');
  const pool = await loadPool();
  let list = pool.filter(p => p.year != null && (!exam || p.exam === exam) && (!f.year || p.year === f.year) && (!f.nodeId || inNode(p, f.nodeId)));
  const words = String(f.q || '').toLowerCase().trim().split(/\s+/).filter(w => w.length >= 2).slice(0, 6);
  if (words.length) {
    const texts = await searchTexts(list);
    list = list.filter(p => { const t = texts.get(p.id) || ''; return words.every(w => t.includes(w)); });
  }
  const stats = userId ? new Map((await statsOf(userId)).filter(s => s.attempts > 0).map(s => [s.questionId, s])) : new Map<string, QuestionStat>();
  const saved = new Set(userId ? await bookmarksOf(userId) : []);
  const statusOf = (id: string): Exclude<SamagraStatus, 'all' | 'saved'> => {
    const s = stats.get(id);
    return !s ? 'new' : s.lastCorrect ? 'right' : 'wrong';
  };
  const counts: Record<SamagraStatus, number> = { all: list.length, new: 0, wrong: 0, right: 0, saved: 0 };
  for (const p of list) { counts[statusOf(p.id)]++; if (saved.has(p.id)) counts.saved++; }
  const status = f.status && SAMAGRA_STATUSES.includes(f.status) ? f.status : 'all';
  if (status === 'saved') list = list.filter(p => saved.has(p.id));
  else if (status !== 'all') list = list.filter(p => statusOf(p.id) === status);
  const dir = f.sort === 'old' ? -1 : 1;
  list.sort((a, b) => dir * (b.year! - a.year!) || a.id.localeCompare(b.id));

  const pages = Math.max(1, Math.ceil(list.length / SAMAGRA_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.round(Number(f.page) || 1)), pages);
  const slice = list.slice((page - 1) * SAMAGRA_PAGE_SIZE, page * SAMAGRA_PAGE_SIZE);
  const rows = await questionsOf(slice.map(p => p.id));
  const byId = new Map(rows.map(r => [r.id, r]));
  const items = slice.filter(p => byId.has(p.id)).map(p => itemOf(p, byId.get(p.id), stats.get(p.id), saved.has(p.id)));
  return { total: list.length, page, pages, pageSize: SAMAGRA_PAGE_SIZE, counts, items };
}

/**
 * An answer given while reading PYQ Samagra: counts in the student's record like a test answer, so a wrong one
 * comes back in the review queue and the progress page includes it.
 */
export async function samagraAnswer(userId: string, questionId: string, answer: string) {
  const pool = await loadPool();
  if (!pool.some(p => p.id === questionId)) throw new PracticeError(404, 'Question not found.');
  const [q] = await questionsOf([questionId]);
  if (!q) throw new PracticeError(404, 'Question not found.');
  const isCorrect = String(q.correctAnswer).toUpperCase() === answer;
  await recordAnswers(userId, [{ questionId, studentAnswer: answer, isCorrect }]);
  return { isCorrect, correctAnswer: q.correctAnswer };
}

export async function samagraSave(userId: string, questionId: string, on: boolean) {
  const pool = await loadPool();
  if (!pool.some(p => p.id === questionId)) throw new PracticeError(404, 'Question not found.');
  try { await setBookmark(userId, questionId, on); }
  catch (err) {
    if (err instanceof BookmarksMissing) throw new PracticeError(503, 'Saving questions is not ready yet. Please try again later.');
    throw err;
  }
  return { saved: on };
}

// ── PYQ Samagra, filter page: the whole index is sent once and filtered in the browser ──

let indexCache: { at: number; pool: PoolEntry[]; data: any } | null = null;

/**
 * Every question as a short row [id, exam, year, subject, topic, micro-topic, difficulty, skill], the exams and
 * the full topic tree, so the page can count every filter against every other one without asking again. Public.
 */
export async function samagraIndex() {
  const pool = await loadPool();
  if (indexCache && indexCache.pool === pool) return indexCache.data;
  // Paper questions need their year; Question Bank questions have none.
  const usable = pool.filter(p => p.exam && (p.year != null || p.exam === 'QB'));
  const data = {
    exams: EXAM_LIST.map(e => ({ code: e.code, en: e.en, hi: e.hi, state: e.state })),
    nodes: TAXONOMY.map(n => [n.id, n.level, n.en, n.hi, n.exams.join(',')]),
    questions: usable.map(p => [p.id, p.exam, p.year ?? 0, p.subjectId, p.topicId, p.microTopicId, p.difficulty, p.skill, p.qtype ?? null, p.ai ? 1 : 0]),
  };
  indexCache = { at: Date.now(), pool, data };
  return data;
}

/** The student's record for the filter page: questions last answered rightly, wrongly, and saved ones. */
export async function samagraMine(userId: string) {
  const [stats, saved] = await Promise.all([statsOf(userId), bookmarksOf(userId).catch(() => [] as string[])]);
  const done = stats.filter(s => s.attempts > 0);
  return { right: done.filter(s => s.lastCorrect).map(s => s.questionId), wrong: done.filter(s => !s.lastCorrect).map(s => s.questionId), saved };
}

export const SAMAGRA_ITEMS_MAX = 200;

/** Chosen questions with answers and explanations, in the order asked, for practice and reading. */
export async function samagraItems(userId: string, ids: string[]) {
  const pool = await loadPool();
  const byPool = new Map(pool.map(p => [p.id, p]));
  const wanted = [...new Set(ids)].filter(id => byPool.has(id)).slice(0, SAMAGRA_ITEMS_MAX);
  const [rows, stats, saved] = await Promise.all([
    questionsOf(wanted), statsOf(userId), bookmarksOf(userId).catch(() => [] as string[]),
  ]);
  const statOf = new Map(stats.filter(s => s.attempts > 0).map(s => [s.questionId, s]));
  const savedSet = new Set(saved);
  return rows.map(q => itemOf(byPool.get(q.id)!, q, statOf.get(q.id), savedSet.has(q.id)));
}

/** Ids of the questions whose text has every word searched for (English or Hindi). Public. */
export async function samagraSearch(raw: string) {
  const words = String(raw || '').toLowerCase().trim().split(/\s+/).filter(w => w.length >= 2).slice(0, 6);
  if (!words.length) return [];
  const pool = await loadPool();
  const texts = await searchTexts(pool);
  return pool.filter(p => { const t = texts.get(p.id) || ''; return words.every(w => t.includes(w)); }).map(p => p.id);
}

let rankCache: { at: number; rows: Array<{ userId: string; c: number; w: number; score: number }> } | null = null;
const RANK_TTL_MS = 60_000;
const RANK_TOP = 50;
const pointsOf = (c: number, w: number) => Math.round((c - w / 3) * 100) / 100;

/** "Rahul K.": first name and the first letter of the last, so the rank list shows no full names. */
function shortName(full: string | null | undefined): string {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Student';
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
}

async function namesOf(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  // Guests typed their own name; it is shortened like an account name.
  for (const [id, name] of await guestNames(ids)) out.set(id, shortName(name));
  ids = ids.filter(id => !out.has(id));
  if (!ids.length) return out;
  if (mysqlPool) {
    const [rows]: any = await mysqlPool.query('SELECT id, fullName FROM users WHERE id IN (?)', [ids]);
    for (const r of rows) out.set(r.id, shortName(r.fullName));
  } else {
    const users: any[] = (db.localStore as any).users || [];
    for (const u of users) if (ids.includes(u.id)) out.set(u.id, shortName(u.fullName));
  }
  return out;
}

/**
 * All India Rank over every PYQ answered on the site: +1 for a right question, −1/3 for a wrong one.
 * The top of the list, and the student's own place when logged in. Public.
 */
export async function samagraRank(userId: string | null) {
  if (!rankCache || Date.now() - rankCache.at > RANK_TTL_MS) {
    const rows = (await scoresOfAll()).map(r => ({ ...r, score: pointsOf(r.c, r.w) }))
      .sort((a, b) => b.score - a.score || b.c - a.c || a.userId.localeCompare(b.userId));
    rankCache = { at: Date.now(), rows };
  }
  const rows = rankCache.rows;
  const rankOf = (score: number) => 1 + rows.filter(r => r.score > score).length;
  const top = rows.slice(0, RANK_TOP);
  const names = await namesOf(top.map(r => r.userId));
  let me: any = null;
  if (userId) {
    // The student's own answers are read fresh, so a test just submitted shows at once.
    const stats = (await statsOf(userId)).filter(s => s.attempts > 0);
    const c = stats.filter(s => s.wrong === 0).length;
    const w = stats.length - c;
    const score = pointsOf(c, w);
    const others = rows.filter(r => r.userId !== userId);
    me = stats.length ? { c, w, score, rank: 1 + others.filter(r => r.score > score).length } : { c: 0, w: 0, score: 0, rank: null };
  }
  const total = rows.length + (me && me.rank && !rows.some(r => r.userId === userId) ? 1 : 0);
  return {
    total,
    top: top.map(r => ({ rank: rankOf(r.score), name: names.get(r.userId) || 'Student', c: r.c, w: r.w, score: r.score, me: r.userId === userId })),
    me,
  };
}
