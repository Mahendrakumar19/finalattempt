// Admin: turn the site's own Prelims PYQ papers (PDF downloads with their official answer keys) into questions
// for PYQ Samagra. Reading runs in the background; the admin checks the draft, then saves it to the question bank,
// after which the new questions are sent for topic tagging.

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import multer from 'multer';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireContentManager } from '../middleware/role';
import * as importer from '../services/pyqImporter';
import { startTagJob, TagError } from '../services/questionTagger';
import { clearPoolCache } from '../services/practiceTests';

const router = Router();
router.use(authenticate, requireContentManager);

function fail(res: Response, err: any): void {
  if (err instanceof importer.ImportError || err instanceof TagError) {
    res.status(err.status).json({ success: false, error: err.message });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({ success: false, error: err.issues[0]?.message || 'Invalid request.' });
    return;
  }
  console.error('[PyqImports]', err);
  res.status(500).json({ success: false, error: `Something went wrong: ${String(err?.message || err).slice(0, 200)}` });
}

const id = (req: Request) => String(req.params.pyqId || '');

// Prelims papers with their import state.
router.get('/', async (_req, res) => {
  try {
    const papers = await importer.listPapers();
    const drafts = importer.draftSummaries();
    const queued = importer.queuedPapers();
    res.json({ success: true, data: papers.map(p => ({ ...p, draft: drafts[p.id] || null, queued: queued.indexOf(p.id) + 1 || null, queueError: drafts[p.id] ? null : importer.queueErrorOf(p.id) })) });
  } catch (err) { fail(res, err); }
});

// A paper PDF uploaded here directly (with its answer key, if there is one), instead of under Downloads → PYQ.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: importer.OWN_MAX_BYTES, files: 2 } });
const uploadFields = upload.fields([{ name: 'paper', maxCount: 1 }, { name: 'key', maxCount: 1 }]);
router.post('/upload', (req, res, next) => uploadFields(req, res, err => {
  if (!err) { next(); return; }
  const tooBig = err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE';
  res.status(tooBig ? 413 : 400).json({ success: false, error: tooBig ? 'A file is larger than 60 MB.' : `The upload failed: ${err.message}` });
}), (req, res) => {
  try {
    const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
    const paper = files.paper?.[0];
    if (!paper) { res.status(400).json({ success: false, error: 'Choose the question paper PDF.' }); return; }
    const key = files.key?.[0];
    const p = importer.addOwnPaper({
      paperName: String(req.body?.paperName || ''), year: Number(req.body?.year), examCode: req.body?.exam ? String(req.body.exam) : null,
      paper: { buffer: paper.buffer, name: paper.originalname }, key: key ? { buffer: key.buffer, name: key.originalname } : null,
    });
    const { path: _p, ...qp } = p.questionPaper!;
    void _p;
    res.status(201).json({ success: true, data: { id: p.id, paperName: p.paperName, year: p.year, examCode: p.examCode, questionPaper: qp, answerKey: p.answerKey ? { name: p.answerKey.name, size: p.answerKey.size } : null } });
  } catch (err) { fail(res, err); }
});

// Read many papers one after another in the background.
router.post('/queue', (req, res) => {
  try {
    const ids = z.array(z.string().min(1).max(64)).min(1).max(100).parse(req.body?.ids);
    res.status(202).json({ success: true, data: { added: importer.queueImports(ids), queued: importer.queuedPapers().length } });
  } catch (err) { fail(res, err); }
});

router.delete('/queue/:pyqId', (req, res) => {
  try { res.json({ success: true, data: { removed: importer.unqueue(id(req)) } }); }
  catch (err) { fail(res, err); }
});

router.delete('/uploaded/:pyqId', (req, res) => {
  try { importer.removeOwnPaper(id(req)); res.json({ success: true }); }
  catch (err) { fail(res, err); }
});

router.get('/:pyqId', (req, res) => {
  try {
    const d = importer.getDraft(id(req));
    if (!d) { res.status(404).json({ success: false, error: 'No import for this paper yet.' }); return; }
    const { keys, ...rest } = d;
    void keys;
    res.json({ success: true, data: rest });
  } catch (err) { fail(res, err); }
});

router.post('/:pyqId/start', async (req, res) => {
  try {
    const series = typeof req.body?.series === 'string' && /^[A-D]$/.test(req.body.series) ? req.body.series : null;
    // replace: read a saved paper again; saving the new reading replaces its questions.
    const d = await importer.startImport(id(req), { series, replace: req.body?.replace === true });
    res.status(202).json({ success: true, data: { status: d.status, progress: d.progress } });
  } catch (err) { fail(res, err); }
});

const letters = z.object({ A: z.string().max(4000), B: z.string().max(4000), C: z.string().max(4000), D: z.string().max(4000) }).partial();
const patchSchema = z.object({
  quizTitle: z.string().max(200).optional(),
  series: z.enum(['A', 'B', 'C', 'D']).optional(),
  questions: z.array(z.object({
    number: z.number().int().min(1).max(200),
    questionText: z.string().max(10000).optional(),
    questionTextHi: z.string().max(10000).optional(),
    options: letters.optional(),
    optionsHi: letters.optional(),
    correctAnswer: z.enum(['A', 'B', 'C', 'D']).nullable().optional(),
    include: z.boolean().optional(),
  })).max(200).optional(),
});

router.patch('/:pyqId', (req, res) => {
  try {
    const { keys, ...rest } = importer.updateDraft(id(req), patchSchema.parse(req.body ?? {}));
    void keys;
    res.json({ success: true, data: rest });
  } catch (err) { fail(res, err); }
});

router.post('/:pyqId/save', async (req: AuthRequest, res) => {
  try {
    const result = await importer.saveDraftToBank(id(req));
    clearPoolCache();
    let tagging: string;
    try {
      await startTagJob({ quizId: result.quizId, limit: 2000 });
      tagging = 'started';
    } catch (err: any) {
      tagging = err instanceof TagError ? 'busy' : `failed: ${String(err?.message || err).slice(0, 120)}`;
    }
    res.json({ success: true, data: { ...result, tagging } });
  } catch (err) { fail(res, err); }
});

router.delete('/:pyqId', (req, res) => {
  try { importer.deleteDraft(id(req)); res.json({ success: true }); }
  catch (err) { fail(res, err); }
});

export default router;
