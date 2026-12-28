// /api/question-tags — topic tree (public) and the admin desk for question bank tags (Practice Lab, phase 1).
import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireContentManager } from '../middleware/role';
import * as tagger from '../services/questionTagger';
import { clearPoolCache } from '../services/practiceTests';
import { EXAM_LIST } from '../data/exams';

const router = Router();

type Handler = (req: AuthRequest, res: Response) => Promise<any>;
const wrap = (fn: Handler) => (req: AuthRequest, res: Response, _next: NextFunction) => {
  fn(req, res).catch((err: any) => {
    if (err instanceof tagger.TagError) {
      res.status(err.status).json({ success: false, error: err.message });
      return;
    }
    console.error('[QuestionTags API]', req.method, req.path, err);
    // Only staff reach these routes: show what failed, so a database problem can be named without the server log.
    const detail = err?.code ? `${err.code}${err.sqlMessage ? `: ${String(err.sqlMessage).slice(0, 200)}` : ''}` : String(err?.message || '').slice(0, 200);
    res.status(500).json({ success: false, error: `Something went wrong (${detail || 'unknown error'}). Please try again.` });
  });
};

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) throw new tagger.TagError(400, r.error.issues[0]?.message || 'Invalid input.');
  return r.data;
}

// Public: the topic tree, for the admin desk now and the student test builder later.
router.get('/taxonomy', wrap(async (req, res) => {
  const exam = typeof req.query.exam === 'string' && (tagger.EXAMS as readonly string[]).includes(req.query.exam) ? req.query.exam : undefined;
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ success: true, data: await tagger.taxonomyTree(exam) });
}));

// Public: the exams a question can belong to.
router.get('/exams', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ success: true, data: EXAM_LIST.map(({ code, en, hi }) => ({ code, en, hi })) });
});

router.use('/admin', authenticate, requireContentManager);
// An admin change to tags shows in the practice builder at once.
router.use('/admin', (req, _res, next) => { if (req.method !== 'GET') clearPoolCache(); next(); });

router.get('/admin/stats', wrap(async (_req, res) => {
  res.json({ success: true, data: { ...(await tagger.tagStats()), job: tagger.tagJobStatus() } });
}));

const listQuery = z.object({
  status: z.enum(['UNTAGGED', ...tagger.STATUSES]).optional(),
  subjectId: z.string().max(100).optional(),
  topicId: z.string().max(100).optional(),
  microTopicId: z.string().max(100).optional(),
  quizId: z.string().max(100).optional(),
  maxConfidence: z.coerce.number().min(0).max(1).optional(),
  search: z.string().max(200).optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(5).max(100).optional(),
});

router.get('/admin/questions', wrap(async (req, res) => {
  const f = parse(listQuery, Object.fromEntries(Object.entries(req.query).filter(([, v]) => v !== '' && v != null)));
  res.json({ success: true, data: await tagger.listQuestions(f) });
}));

const manualTag = z.object({
  exam: z.enum(tagger.EXAMS).nullable().optional(),
  nodeId: z.string().max(100).nullable().optional(),
  sourceType: z.enum(tagger.SOURCE_TYPES).optional(),
  pyqYear: z.number().int().min(1979).max(2100).nullable().optional(),
  caYear: z.number().int().min(2000).max(2100).nullable().optional(),
  caMonth: z.number().int().min(1).max(12).nullable().optional(),
  difficulty: z.number().int().min(1).max(3).nullable().optional(),
  skill: z.enum(tagger.SKILLS).nullable().optional(),
  qtype: z.enum(tagger.QTYPES).nullable().optional(),
  aiAnswer: z.boolean().optional(),
  note: z.string().max(500).nullable().optional(),
});

router.put('/admin/questions/:id', wrap(async (req, res) => {
  const input = parse(manualTag, req.body);
  const tag = await tagger.setManualTag(String(req.params.id), input, String(req.user?.userId || 'admin'));
  res.json({ success: true, data: tag });
}));

router.post('/admin/accept', wrap(async (req, res) => {
  const { ids } = parse(z.object({ ids: z.array(z.string().max(255)).min(1).max(200) }), req.body);
  res.json({ success: true, data: { accepted: await tagger.acceptTags(ids, String(req.user?.userId || 'admin')) } });
}));

router.post('/admin/run', wrap(async (req, res) => {
  const opts = parse(z.object({
    limit: z.number().int().min(1).max(2000).optional(),
    quizId: z.string().max(100).optional(),
    retag: z.boolean().optional(),
  }), req.body || {});
  res.status(202).json({ success: true, data: await tagger.startTagJob(opts) });
}));

router.get('/admin/run', wrap(async (_req, res) => {
  res.json({ success: true, data: tagger.tagJobStatus() });
}));

export default router;
