/** /api/current-affairs-feedback: students send feedback; admins and content managers read it. */
import { Router, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate, AuthRequest, optionalAuth } from '../middleware/auth';
import { requireAdmin, requireContentManager } from '../middleware/role';
import { deleteFeedback, feedbackCsv, feedbackSummary, Filter, saveFeedback } from '../services/caFeedback';
import { ReviewError } from '../services/reviewError';

const router = Router();

const handle = (fn: (req: AuthRequest, res: Response) => Promise<unknown>) => async (req: AuthRequest, res: Response) => {
  try { await fn(req, res); } catch (err: any) {
    if (err instanceof ReviewError) return res.status(err.status).json({ success: false, error: err.message });
    console.error('[CurrentAffairsFeedback]', err?.message || err);
    res.status(500).json({ success: false, error: 'Something went wrong. Please try again.' });
  }
};
// A whole class may send it from one internet connection
const limiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false, message: { success: false, error: 'Too many forms were sent from this connection. Please try again after some time.' } });
const filterOf = (req: AuthRequest): Filter => ({ source: String(req.query.source || ''), days: Math.max(0, Math.min(3650, Number(req.query.days) || 0)), onlyComments: req.query.comments === '1' });

router.post('/', limiter, optionalAuth, handle(async (req, res) => {
  // People do not see this field, so only a robot fills it. It is told that all went well.
  if (!req.body?.website) await saveFeedback(req.body, req.user?.userId || null);
  res.status(201).json({ success: true });
}));

router.get('/admin', authenticate, requireContentManager, handle(async (req, res) => {
  if (req.query.format === 'csv') {
    res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', 'attachment; filename="current-affairs-feedback.csv"').send(await feedbackCsv(filterOf(req)));
    return;
  }
  res.json({ success: true, data: await feedbackSummary(filterOf(req), Number(req.query.page)) });
}));
router.delete('/admin/:id', authenticate, requireAdmin, handle(async (req, res) => { await deleteFeedback(Number(req.params.id)); res.json({ success: true }); }));

export default router;
