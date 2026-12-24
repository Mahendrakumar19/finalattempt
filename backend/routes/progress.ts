// /api/progress — study streak, weekly leaderboard and study planner for students.
import { Router, Response } from 'express';
import { z } from 'zod';
import { authenticate, AuthRequest } from '../middleware/auth';
import * as progress from '../services/progressService';

const router = Router();

const fail = (res: Response, err: any) => {
  const status = Number(err?.status) || 500;
  if (status >= 500) console.error('[Progress API]', err);
  res.status(status).json({ success: false, error: status >= 500 ? 'Something went wrong. Please try again.' : err.message });
};

router.get('/streak', authenticate, async (req: AuthRequest, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data: await progress.getStreak(req.user!.userId) });
  } catch (err) { fail(res, err); }
});

router.get('/leaderboard', authenticate, async (req: AuthRequest, res) => {
  try {
    const period = req.query.period === 'all' ? 'all' : 'week';
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data: await progress.getLeaderboard(req.user!.userId, period) });
  } catch (err) { fail(res, err); }
});

// ── Planner ──
router.get('/planner', authenticate, async (req: AuthRequest, res) => {
  try {
    const today = progress.istDate(new Date());
    const from = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from || '')) ? String(req.query.from) : today;
    const days = Math.min(31, Math.max(1, Number(req.query.days) || 7));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data: { exams: progress.PLANNER_EXAMS, plan: await progress.planDays(req.user!.userId, from, days) } });
  } catch (err) { fail(res, err); }
});

router.post('/planner', authenticate, async (req: AuthRequest, res) => {
  try {
    const today = progress.istDate(new Date());
    const parsed = z.object({
      exam: z.enum(progress.PLANNER_EXAMS as [string, ...string[]]),
      examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Exam date must be YYYY-MM-DD'),
      hoursPerDay: z.number().int().min(1).max(12),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Invalid input.' });
      return;
    }
    const { examDate } = parsed.data;
    if (examDate <= today || examDate > progress.addDays(today, 730)) {
      res.status(400).json({ success: false, error: 'Please choose an exam date within the next two years.' });
      return;
    }
    await progress.savePlan(req.user!.userId, parsed.data);
    res.json({ success: true, data: await progress.planDays(req.user!.userId, today, 7) });
  } catch (err) { fail(res, err); }
});

router.delete('/planner', authenticate, async (req: AuthRequest, res) => {
  try {
    await progress.deletePlan(req.user!.userId);
    res.json({ success: true });
  } catch (err) { fail(res, err); }
});

router.post('/planner/tasks/:taskId', authenticate, async (req: AuthRequest, res) => {
  try {
    const taskId = String(req.params.taskId);
    if (!/^\d{4}-\d{2}-\d{2}-\d{1,2}$/.test(taskId)) {
      res.status(400).json({ success: false, error: 'Unknown task.' });
      return;
    }
    await progress.setTaskDone(req.user!.userId, taskId, req.body?.done !== false);
    res.json({ success: true });
  } catch (err) { fail(res, err); }
});

export default router;
