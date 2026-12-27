// Admin: turn the site's own Prelims PYQ papers (PDF downloads with their official answer keys) into questions
// for PYQ Samagra. Reading runs in the background; the admin checks the draft, then saves it to the question bank,
// after which the new questions are sent for topic tagging.

import { Router, Request, Response } from 'express';
import { z } from 'zod';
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
    res.json({ success: true, data: papers.map(p => ({ ...p, draft: drafts[p.id] || null })) });
  } catch (err) { fail(res, err); }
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
