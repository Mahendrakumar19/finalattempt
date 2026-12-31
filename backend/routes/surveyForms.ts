/** /api/forms: students open and answer a form. /api/admin/forms: the team makes forms and reads the answers. */
import { Router, Response } from 'express';
import rateLimit from 'express-rate-limit';
import QRCode from 'qrcode';
import { authenticate, AuthRequest, optionalAuth } from '../middleware/auth';
import { requireAdmin, requireContentManager, requireRole } from '../middleware/role';
import { ReviewError } from '../services/reviewError';
import {
  AnswerError, copyForm, createForm, deleteForm, deleteResponse, listForms, oneResponse, openForm, publicForm, responseToLead, results, resultsCsv, saveForm, saveResponse, setStatus,
} from '../services/surveyForms';

const handle = (fn: (req: AuthRequest, res: Response, id: string) => Promise<unknown>) => async (req: AuthRequest, res: Response) => {
  try {
    const data = await fn(req, res, String(req.params.id || ''));
    if (!res.headersSent) res.json({ success: true, data });
  } catch (err: any) {
    if (err instanceof AnswerError) return res.status(err.status).json({ success: false, error: err.message, code: err.code, question: err.question });
    if (err instanceof ReviewError) return res.status(err.status).json({ success: false, error: err.message });
    console.error('[SurveyForms]', err?.message || err);
    res.status(500).json({ success: false, error: 'Something went wrong. Please try again.' });
  }
};

export const publicForms = Router();
// A whole class may answer from one internet connection
const limiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 200, standardHeaders: true, legacyHeaders: false, message: { success: false, code: 'MANY', error: 'Too many forms were sent from this connection. Please try again after some time.' } });
publicForms.get('/:slug', handle(async (req, res) => { res.set('Cache-Control', 'no-store'); return publicForm(String(req.params.slug)); }));
publicForms.post('/:slug/responses', limiter, optionalAuth, handle(async req => {
  // People do not see this field, so only a robot fills it. It is told that all went well.
  if (!req.body?.website) await saveResponse(String(req.params.slug), req.body, req.user?.userId || null);
}));

export const adminForms = Router();
const readers = requireRole('admin', 'content_manager', 'counselor'); // counselors follow up the answers
const filterOf = (req: AuthRequest) => ({ days: Math.max(0, Math.min(3650, Number(req.query.days) || 0)), search: String(req.query.search || '').slice(0, 100) });
adminForms.use(authenticate);
adminForms.get('/', readers, handle(() => listForms()));
adminForms.post('/', requireContentManager, handle(async req => ({ id: await createForm(req.body) })));
adminForms.get('/responses/:id', readers, handle((_req, _res, id) => oneResponse(Number(id))));
adminForms.post('/responses/:id/lead', readers, handle((_req, _res, id) => responseToLead(Number(id))));
adminForms.delete('/responses/:id', requireAdmin, handle((_req, _res, id) => deleteResponse(Number(id))));
adminForms.get('/:id', readers, handle((_req, _res, id) => openForm(id)));
adminForms.put('/:id', requireContentManager, handle((req, _res, id) => saveForm(id, req.body)));
adminForms.put('/:id/status', requireContentManager, handle((req, _res, id) => setStatus(id, req.body?.status)));
adminForms.post('/:id/copy', requireContentManager, handle(async (_req, _res, id) => ({ id: await copyForm(id) })));
adminForms.delete('/:id', requireAdmin, handle((_req, _res, id) => deleteForm(id)));
adminForms.get('/:id/results', readers, handle((req, _res, id) => results(id, filterOf(req), Number(req.query.page))));
adminForms.get('/:id/csv', readers, handle(async (req, res, id) => {
  const { name, csv } = await resultsCsv(id, filterOf(req));
  res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="${name}.csv"`).send(csv);
}));
adminForms.get('/:id/qr', readers, handle(async (_req, res, id) => {
  const site = (process.env.PUBLIC_SITE_URL || process.env.SITE_URL || 'https://finalattemptias.com').replace(/\/+$/, '');
  res.type('png').send(await QRCode.toBuffer(`${site}/forms/${(await openForm(id)).slug}`, { margin: 2, scale: 16, errorCorrectionLevel: 'M' }));
}));
