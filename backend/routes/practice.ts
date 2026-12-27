// Practice tests built by students from previous year questions (Practice Lab, phases 2 to 5):
// the builder, weak-topic and review tests, the progress page and PYQ Samagra.
// Free for every logged-in student. The /tests/:id/* routes answer in the same shape as /api/quizzes/:id/*,
// so the existing test player (QuizEngine) runs them.

import { Router, Response } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';
import { ContentLocalizer, getTargetLang } from '../services/contentLocalizer';
import * as practice from '../services/practiceTests';
import { EXAM_CODES } from '../data/exams';

const router = Router();

const lang = (req: AuthRequest): 'en' | 'hi' => (getTargetLang(req) === 'hi' ? 'hi' : 'en');

function fail(res: Response, err: any): void {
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
  mode: z.enum(['TOPICS', 'WEAK', 'REVIEW', 'PAPER']).optional(),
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
router.get('/samagra/questions', authenticate, async (req: AuthRequest, res) => {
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
router.post('/samagra/answer', authenticate, async (req: AuthRequest, res) => {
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
router.post('/samagra/save', authenticate, async (req: AuthRequest, res) => {
  try {
    const { questionId, saved } = req.body ?? {};
    if (typeof questionId !== 'string' || !questionId || questionId.length > 255 || typeof saved !== 'boolean') {
      res.status(400).json({ success: false, error: 'questionId and saved (true or false) are required.' });
      return;
    }
    res.json({ success: true, data: await practice.samagraSave(req.user!.userId, questionId, saved) });
  } catch (err) { fail(res, err); }
});

// Progress page: mastery by topic, weak topics, review queue, recent scores.
router.get('/progress', authenticate, async (req: AuthRequest, res) => {
  try { res.json({ success: true, data: await practice.progressOf(req.user!.userId, examQuery(req.query.exam)) }); }
  catch (err) { fail(res, err); }
});

router.use('/tests', authenticate);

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
