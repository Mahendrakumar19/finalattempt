// Practice tests built by students from previous year questions (Practice Lab, phases 2 to 5):
// the builder, weak-topic and review tests, the progress page and PYQ Samagra.
// Free for every logged-in student. The /tests/:id/* routes answer in the same shape as /api/quizzes/:id/*,
// so the existing test player (QuizEngine) runs them.

import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireRole } from '../middleware/role';
import { verifyAccessToken, TokenPayload } from '../services/jwt';
import * as guests from '../services/samagraGuests';
import { ContentLocalizer, getTargetLang } from '../services/contentLocalizer';
import * as practice from '../services/practiceTests';
import { EXAM_CODES } from '../data/exams';

const router = Router();

const lang = (req: AuthRequest): 'en' | 'hi' => (getTargetLang(req) === 'hi' ? 'hi' : 'en');

function fail(res: Response, err: any): void {
  if (err instanceof guests.GuestError) {
    res.status(err.status).json({ success: false, error: err.message });
    return;
  }
  if (err instanceof practice.PracticeError) {
    res.status(err.status).json({ success: false, error: err.message, ...(err.code ? { code: err.code } : {}) });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({ success: false, error: err.issues[0]?.message || 'Invalid request.' });
    return;
  }
  console.error('[Practice]', err);
  res.status(500).json({ success: false, error: 'Something went wrong. Please try again.' });
}

const GUEST_HEADER = 'x-samagra-guest';

/**
 * A logged-in student (Bearer token or cookie), or a PYQ Samagra guest (x-samagra-guest token), or null.
 * A guest who later logged in is served as that account.
 */
async function studentOf(req: AuthRequest): Promise<TokenPayload | null> {
  const header = req.headers.authorization;
  const jwt = (header && header.startsWith('Bearer ') ? header.split(' ')[1] : undefined) || (req.cookies?.accessToken as string | undefined);
  if (jwt) {
    try { return verifyAccessToken(jwt); } catch { /* try the guest token */ }
  }
  const token = req.headers[GUEST_HEADER];
  if (typeof token !== 'string' || !token) return null;
  const g = await guests.byToken(token);
  return g ? { userId: guests.practiceIdOf(g), email: '', role: 'student', sessionId: 'samagra-guest' } : null;
}

/** For the Samagra and practice test routes: a student or a guest must be there. */
async function studentOrGuest(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await studentOf(req);
    if (!user) {
      res.status(401).json({ success: false, error: 'Enter your name and number, or log in, to attempt the questions.', code: 'AUTH_MISSING_TOKEN' });
      return;
    }
    req.user = user;
    next();
  } catch (err) { fail(res, err); }
}

/** For public routes that show a student their own place. */
async function optionalGuest(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try { req.user = (await studentOf(req)) || undefined; next(); } catch (err) { fail(res, err); }
}

const joinLimiter = rateLimit({
  windowMs: 60 * 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => ipKeyGenerator(req.ip || ''),
  message: { success: false, error: 'Too many tries from this network. Please try again in an hour.' },
});

const year = z.coerce.number().int().min(1950).max(2100).nullable().optional();
const filterSchema = z.object({
  exam: z.enum(EXAM_CODES).nullable().optional(),
  nodeIds: z.array(z.string().max(100)).max(40).optional(),
  yearFrom: year,
  yearTo: year,
  difficulty: z.array(z.coerce.number().int().min(1).max(3)).max(3).optional(),
  skill: z.array(z.enum(['FACT', 'CONCEPT', 'APPLICATION'])).max(3).optional(),
});
const createSchema = filterSchema.extend({
  questions: z.coerce.number().int(),
  minutes: z.coerce.number().int(),
  mode: z.enum(['TOPICS', 'WEAK', 'REVIEW', 'PAPER', 'PICK']).optional(),
  questionIds: z.array(z.string().min(1).max(255)).max(200).optional(),
});
const examQuery = (v: unknown): string | null => (typeof v === 'string' && (EXAM_CODES as readonly string[]).includes(v) ? v : null);

const list = (v: unknown): string[] => (typeof v === 'string' && v ? v.split(',').filter(Boolean) : []);

// What the builder can offer for an exam and filters: topic tree with question counts, years, presets. Public.
router.get('/options', async (req, res) => {
  try {
    const f = filterSchema.parse({
      exam: typeof req.query.exam === 'string' && req.query.exam ? req.query.exam : null,
      yearFrom: req.query.yearFrom || null,
      yearTo: req.query.yearTo || null,
      difficulty: list(req.query.difficulty),
      skill: list(req.query.skill),
    });
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ success: true, data: await practice.practiceOptions(f) });
  } catch (err) { fail(res, err); }
});

// PYQ Samagra: question counts by subject, topic and year. Public.
router.get('/samagra/overview', async (req, res) => {
  try {
    res.set('Cache-Control', 'public, max-age=120');
    res.json({ success: true, data: await practice.samagraOverview(examQuery(req.query.exam)) });
  } catch (err) { fail(res, err); }
});

// PYQ Samagra: the questions themselves, with answers and explanations. Logged-in students.
router.get('/samagra/questions', studentOrGuest, async (req: AuthRequest, res) => {
  try {
    const yr = Number(req.query.year);
    const data = await practice.samagraQuestions({
      exam: examQuery(req.query.exam),
      year: Number.isInteger(yr) && yr > 1950 && yr < 2100 ? yr : null,
      nodeId: typeof req.query.nodeId === 'string' && req.query.nodeId ? req.query.nodeId.slice(0, 100) : null,
      page: Number(req.query.page) || 1,
      q: typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : null,
      status: (practice.SAMAGRA_STATUSES as string[]).includes(String(req.query.status)) ? req.query.status as practice.SamagraStatus : null,
      sort: req.query.sort === 'old' ? 'old' : 'new',
    }, req.user!.userId);
    res.json({ success: true, data });
  } catch (err) { fail(res, err); }
});

// PYQ Samagra: answer one question while reading; it counts in the student's record and review queue.
router.post('/samagra/answer', studentOrGuest, async (req: AuthRequest, res) => {
  try {
    const { questionId, answer } = req.body ?? {};
    if (typeof questionId !== 'string' || !questionId || questionId.length > 255 || typeof answer !== 'string' || !/^[A-E]$/.test(answer)) {
      res.status(400).json({ success: false, error: 'questionId and an answer from A to E are required.' });
      return;
    }
    res.json({ success: true, data: await practice.samagraAnswer(req.user!.userId, questionId, answer) });
  } catch (err) { fail(res, err); }
});

// PYQ Samagra: save a question for later, or remove it from the saved list.
router.post('/samagra/save', studentOrGuest, async (req: AuthRequest, res) => {
  try {
    const { questionId, saved } = req.body ?? {};
    if (typeof questionId !== 'string' || !questionId || questionId.length > 255 || typeof saved !== 'boolean') {
      res.status(400).json({ success: false, error: 'questionId and saved (true or false) are required.' });
      return;
    }
    res.json({ success: true, data: await practice.samagraSave(req.user!.userId, questionId, saved) });
  } catch (err) { fail(res, err); }
});

// PYQ Samagra filter page: every question as a short row, the exams and the topic tree. Public.
router.get('/samagra/index', async (_req, res) => {
  try {
    res.set('Cache-Control', 'public, max-age=120');
    res.json({ success: true, data: await practice.samagraIndex() });
  } catch (err) { fail(res, err); }
});

// PYQ Samagra: ids of the questions whose text has the words searched for. Public.
router.get('/samagra/search', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    res.json({ success: true, data: await practice.samagraSearch(q) });
  } catch (err) { fail(res, err); }
});

// PYQ Samagra: the student's right, wrong and saved questions, for the filter counts.
router.get('/samagra/mine', studentOrGuest, async (req: AuthRequest, res) => {
  try { res.json({ success: true, data: await practice.samagraMine(req.user!.userId) }); }
  catch (err) { fail(res, err); }
});

// PYQ Samagra: chosen questions with answers and explanations, for practice and reading. Logged-in students.
router.post('/samagra/items', studentOrGuest, async (req: AuthRequest, res) => {
  try {
    const ids = z.array(z.string().min(1).max(255)).min(1).max(practice.SAMAGRA_ITEMS_MAX).parse(req.body?.ids);
    res.json({ success: true, data: await practice.samagraItems(req.user!.userId, ids) });
  } catch (err) { fail(res, err); }
});

// PYQ Samagra: start with a name and mobile number (no OTP). The number is a lead for the admin panel.
router.post('/samagra/join', joinLimiter, async (req, res) => {
  try {
    const { token, guest } = await guests.join(req.body?.name, req.body?.mobile, req.ip || null);
    res.json({ success: true, data: { token, name: guest.name } });
  } catch (err) { fail(res, err); }
});

// PYQ Samagra: a guest who logged in with OTP; their record moves to the account.
router.post('/samagra/link', authenticate, async (req: AuthRequest, res) => {
  try {
    const token = req.headers[GUEST_HEADER];
    const g = typeof token === 'string' ? await guests.byToken(token) : null;
    if (!g) { res.json({ success: true, data: { linked: false } }); return; }
    res.json({ success: true, data: { linked: await guests.linkToUser(g, req.user!.userId) } });
  } catch (err) { fail(res, err); }
});

// Admin: students who started PYQ Samagra with their name and number. ?format=csv downloads all of them.
router.get('/admin/samagra-leads', authenticate, requireRole('admin', 'counselor', 'content_manager'), async (req: AuthRequest, res) => {
  try {
    const csv = req.query.format === 'csv';
    const r = await guests.listGuests({ search: typeof req.query.search === 'string' ? req.query.search : '', page: Number(req.query.page) || 1, all: csv });
    const answered = await guests.answeredCounts(r.items.map(g => guests.practiceIdOf(g)));
    const items = r.items.map(g => ({ ...g, answered: answered.get(guests.practiceIdOf(g)) || 0 }));
    if (csv) {
      const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [['Name', 'Mobile', 'Questions answered', 'Visits', 'Logged in later', 'First visit', 'Last visit'].map(cell).join(',')]
        .concat(items.map(g => [g.name, g.mobile, g.answered, g.visits, g.userId ? 'Yes' : 'No', g.createdAt, g.lastSeenAt].map(cell).join(',')));
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', `attachment; filename="pyq-samagra-leads-${new Date().toISOString().slice(0, 10)}.csv"`);
      res.send(`\ufeff${lines.join('\n')}`);
      return;
    }
    res.json({ success: true, data: { ...r, items } });
  } catch (err) { fail(res, err); }
});

// All India Rank over every PYQ answered on the site. Public; the student's own place when logged in.
router.get('/samagra/rank', optionalGuest, async (req: AuthRequest, res) => {
  try { res.json({ success: true, data: await practice.samagraRank(req.user?.userId || null) }); }
  catch (err) { fail(res, err); }
});

// Progress page: mastery by topic, weak topics, review queue, recent scores.
router.get('/progress', studentOrGuest, async (req: AuthRequest, res) => {
  try { res.json({ success: true, data: await practice.progressOf(req.user!.userId, examQuery(req.query.exam)) }); }
  catch (err) { fail(res, err); }
});

router.use('/tests', studentOrGuest);

router.get('/tests', async (req: AuthRequest, res) => {
  try { res.json({ success: true, data: await practice.listTests(req.user!.userId) }); }
  catch (err) { fail(res, err); }
});

router.post('/tests', async (req: AuthRequest, res) => {
  try {
    const input = createSchema.parse(req.body ?? {});
    const { test, requested } = await practice.createTest(req.user!.userId, input);
    res.status(201).json({ success: true, data: { id: test.id, title: lang(req) === 'hi' ? test.titleHi : test.title, questions: test.questionIds.length, requested, timeLimitMins: test.timeLimitMins } });
  } catch (err) { fail(res, err); }
});

router.post('/tests/:id/retake', async (req: AuthRequest, res) => {
  try {
    const test = await practice.retakeTest(req.user!.userId, String(req.params.id));
    res.status(201).json({ success: true, data: { id: test.id } });
  } catch (err) { fail(res, err); }
});

// ── Player routes (same shapes as /api/quizzes/:id/*) ──

router.get('/tests/:id/start', async (req: AuthRequest, res) => {
  try {
    const { quiz, session, questions } = await practice.startData(req.user!.userId, String(req.params.id), lang(req));
    const localized = await ContentLocalizer.localizeQuizQuestions(questions, getTargetLang(req));
    res.json({ success: true, data: { quiz, session, questions: localized } });
  } catch (err) { fail(res, err); }
});

router.post('/tests/:id/begin', async (req: AuthRequest, res) => {
  try { res.json({ success: true, data: await practice.beginTest(req.user!.userId, String(req.params.id)) }); }
  catch (err) { fail(res, err); }
});

router.post('/tests/:id/save-answer', async (req: AuthRequest, res) => {
  try {
    const { questionId, answer } = req.body ?? {};
    if (typeof questionId !== 'string' || !questionId || (answer && !/^[A-E]$/.test(answer))) {
      res.status(400).json({ success: false, error: 'questionId and an answer from A to E (or none) are required.' });
      return;
    }
    if (!(await practice.saveAnswer(req.user!.userId, String(req.params.id), questionId, answer || null))) {
      res.status(409).json({ success: false, code: 'ATTEMPT_OVER', error: 'The time for this test is over or it was already submitted.' });
      return;
    }
    res.json({ success: true });
  } catch (err) { fail(res, err); }
});

router.post('/tests/:id/submit', async (req: AuthRequest, res) => {
  try {
    const answers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    res.json({ success: true, data: await practice.submitTest(req.user!.userId, String(req.params.id), answers, lang(req)) });
  } catch (err) { fail(res, err); }
});

router.get('/tests/:id/my-result', async (req: AuthRequest, res) => {
  try { res.json({ success: true, data: await practice.resultOf(req.user!.userId, String(req.params.id), lang(req)) }); }
  catch (err) { fail(res, err); }
});

export default router;
