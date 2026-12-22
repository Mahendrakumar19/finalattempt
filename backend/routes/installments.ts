// /api/installments — student checkout + dashboard, and the admin installment desk.
import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate, optionalAuth, AuthRequest } from '../middleware/auth';
import { requireAdmin, requireCounselor } from '../middleware/role';
import { mysqlPool } from '../db';
import * as svc from '../services/installmentService';
import { listNotifications, markNotificationsRead, sendStudentReminder } from '../services/installmentNotify';
import { sendSimpleEmail } from '../services/email';
import { istToday, rupees } from '../services/installmentMath';
import { runInstallmentJob } from '../jobs/installmentCron';

const router = Router();

type Handler = (req: AuthRequest, res: Response) => Promise<any>;
const wrap = (fn: Handler) => (req: AuthRequest, res: Response, _next: NextFunction) => {
  fn(req, res).catch((err: any) => {
    if (err instanceof svc.InstallmentError) {
      res.status(err.status).json({ success: false, error: err.message, code: err.code });
      return;
    }
    console.error('[Installments API]', req.method, req.path, err);
    res.status(500).json({ success: false, error: 'Something went wrong. Please try again.' });
  });
};

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) throw new svc.InstallmentError(400, 'INVALID_INPUT', r.error.issues[0]?.message || 'Invalid input.');
  return r.data;
}

const toPaise = (rupeesValue: number) => Math.round(rupeesValue * 100);
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');
const note = z.string().trim().min(3, 'Please write a short note (why).').max(500);

// ── Student ─────────────────────────────────────────────────────────────────

router.get('/quote/:itemId', optionalAuth, wrap(async (req, res) => {
  res.json({ success: true, data: await svc.getQuote(String(req.params.itemId)) });
}));

router.post('/plans', authenticate, wrap(async (req, res) => {
  const body = parse(z.object({
    itemId: z.string().trim().min(1),
    acceptPolicy: z.literal(true, { message: 'Please accept the installment policy.' }),
    policyVersion: z.string().trim(),
  }), req.body);
  if (body.policyVersion !== svc.POLICY_VERSION) {
    throw new svc.InstallmentError(409, 'POLICY_CHANGED', 'The installment policy was updated. Please reload the page and accept it again.');
  }
  const { planId } = await svc.createPlan({
    userId: req.user!.userId, itemId: body.itemId, consentMethod: 'online_checkbox',
    ip: (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || null,
  });
  const order = await svc.createOnlineOrder(req.user!.userId, planId, null);
  res.status(201).json({ success: true, data: { planId, order } });
}));

router.post('/plans/:planId/order', authenticate, wrap(async (req, res) => {
  const body = parse(z.object({ amount: z.number().positive().optional() }), req.body || {});
  const order = await svc.createOnlineOrder(req.user!.userId, String(req.params.planId), body.amount ? toPaise(body.amount) : null);
  res.json({ success: true, data: order });
}));

router.post('/verify', authenticate, wrap(async (req, res) => {
  const b = req.body || {};
  const result = await svc.verifyOnlinePayment(
    req.user!.userId,
    String(b.razorpay_order_id || b.razorpayOrderId || ''),
    String(b.razorpay_payment_id || b.razorpayPaymentId || ''),
    String(b.razorpay_signature || b.razorpaySignature || ''),
  );
  res.json({ success: true, data: result });
}));

router.get('/me', authenticate, wrap(async (req, res) => {
  if (!(await svc.isInstallmentSchemaReady())) { res.json({ success: true, data: [] }); return; }
  res.json({ success: true, data: await svc.getMyPlans(req.user!.userId) });
}));

router.get('/me/plans/:planId', authenticate, wrap(async (req, res) => {
  res.json({ success: true, data: await svc.getPlanForUser(req.user!.userId, String(req.params.planId)) });
}));

router.get('/receipts/:paymentId', authenticate, wrap(async (req, res) => {
  res.json({ success: true, data: await svc.getReceipt(String(req.params.paymentId), req.user!.userId) });
}));

router.get('/access/:itemId', authenticate, wrap(async (req, res) => {
  res.json({ success: true, data: await svc.getSuspensionInfo(req.user!.userId, String(req.params.itemId)) });
}));

router.get('/notifications/me', authenticate, wrap(async (req, res) => {
  if (!(await svc.isInstallmentSchemaReady())) { res.json({ success: true, data: { unread: 0, items: [] } }); return; }
  res.json({ success: true, data: await listNotifications('student', req.user!.userId) });
}));

router.post('/notifications/me/read', authenticate, wrap(async (req, res) => {
  await markNotificationsRead('student', req.user!.userId, req.body?.id ? String(req.body.id) : undefined);
  res.json({ success: true });
}));

// ── Admin ───────────────────────────────────────────────────────────────────

router.get('/admin/plans', authenticate, requireCounselor, wrap(async (req, res) => {
  const qy = req.query as Record<string, string>;
  res.json({
    success: true,
    data: await svc.listPlansForAdmin({
      status: qy.status || undefined, itemId: qy.itemId || undefined, q: qy.q?.trim() || undefined,
      mode: qy.mode || undefined, overdue: qy.overdue === 'true',
      dueWithinDays: qy.dueWithinDays ? Number(qy.dueWithinDays) : undefined,
      page: Number(qy.page) || 1, pageSize: Number(qy.pageSize) || 50,
    }),
  });
}));

router.get('/admin/plans/:planId', authenticate, requireCounselor, wrap(async (req, res) => {
  res.json({ success: true, data: await svc.getPlanForAdmin(String(req.params.planId)) });
}));

/** Courses and test series with their installment setting, for the admin pickers. */
router.get('/admin/items', authenticate, requireCounselor, wrap(async (_req, res) => {
  const [courses]: any = await (mysqlPool as any).query(
    `SELECT id, title, fee, discountedFee, duration, installmentMonths FROM lms_courses
      WHERE isActive = 1 AND (category IS NULL OR category <> 'Test Series') AND id NOT LIKE 'ts-%' ORDER BY title`);
  const [series]: any = await (mysqlPool as any).query(
    `SELECT id, title, price, discountedPrice, duration, installmentMonths FROM TestSeries ORDER BY title`);
  res.json({
    success: true,
    data: [
      ...courses.map((c: any) => ({ id: c.id, type: 'course', title: c.title, pricePaise: Math.round(Number(c.discountedFee > 0 ? c.discountedFee : c.fee || 0) * 100), duration: c.duration, installmentMonths: c.installmentMonths, suggestedMonths: svc.monthsFromDurationText(c.duration) })),
      ...series.map((s: any) => ({ id: s.id, type: 'test_series', title: s.title, pricePaise: Math.round(Number(s.discountedPrice > 0 ? s.discountedPrice : s.price || 0) * 100), duration: s.duration, installmentMonths: s.installmentMonths, suggestedMonths: svc.monthsFromDurationText(s.duration) })),
    ],
  });
}));

router.put('/admin/items/:itemId/months', authenticate, requireAdmin, wrap(async (req, res) => {
  const body = parse(z.object({ months: z.number().int().min(0).max(36).nullable() }), req.body);
  const item = await svc.getInstallmentItem(String(req.params.itemId));
  if (!item) throw new svc.InstallmentError(404, 'ITEM_NOT_FOUND', 'Course or test series not found.');
  const months = body.months && body.months >= 2 ? body.months : null;
  const table = item.itemType === 'test_series' ? 'TestSeries' : 'lms_courses';
  const [[before]]: any = await (mysqlPool as any).query(`SELECT installmentMonths FROM ${table} WHERE id = ?`, [item.id]);
  await (mysqlPool as any).query(`UPDATE ${table} SET installmentMonths = ? WHERE id = ?`, [months, item.id]);
  await (mysqlPool as any).query(
    `INSERT INTO admin_audit_logs (id, admin_id, action, entity_type, entity_id, series_id, old_value, new_value, created_at)
     VALUES (?, ?, 'INSTALLMENT_MONTHS_CHANGE', ?, ?, ?, ?, ?, NOW(3))`,
    [`audit_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`, req.user!.userId, item.itemType.toUpperCase(), item.id, item.id,
     JSON.stringify({ installmentMonths: before?.installmentMonths ?? null }), JSON.stringify({ installmentMonths: months })]);
  res.json({ success: true, data: { itemId: item.id, installmentMonths: months } });
}));

/** Search students for the "existing student" path. */
router.get('/admin/students', authenticate, requireCounselor, wrap(async (req, res) => {
  const term = String(req.query.q || '').trim();
  if (term.length < 2) { res.json({ success: true, data: [] }); return; }
  const like = `%${term}%`;
  const [rows]: any = await (mysqlPool as any).query(
    `SELECT id, fullName, email, mobile, rollNumber FROM users WHERE role = 'student' AND (fullName LIKE ? OR email LIKE ? OR mobile LIKE ? OR rollNumber LIKE ?) ORDER BY fullName LIMIT 20`,
    [like, like, like, like]);
  res.json({ success: true, data: rows });
}));

/** Offline / cash enrolment: creates (or finds) the student, then the plan. */
router.post('/admin/enrol', authenticate, requireAdmin, wrap(async (req, res) => {
  const body = parse(z.object({
    userId: z.string().trim().optional(),
    fullName: z.string().trim().min(2).max(255).optional(),
    email: z.string().trim().email('A valid email is required.').optional(),
    mobile: z.string().trim().max(20).optional(),
    itemId: z.string().trim().min(1),
    startDate: dateStr.optional(),
    consentMethod: z.enum(['paper_signed', 'admin_recorded']).default('admin_recorded'),
    sendWelcomeEmail: z.boolean().default(true),
    installmentCount: z.coerce.number().int().min(2).max(36).optional(),
  }), req.body);

  let user: any;
  let created = false;
  if (body.userId) {
    const [[u]]: any = await (mysqlPool as any).query('SELECT id, fullName, email, mobile FROM users WHERE id = ?', [body.userId]);
    if (!u) throw new svc.InstallmentError(404, 'USER_NOT_FOUND', 'Student not found.');
    user = u;
  } else {
    if (!body.fullName || !body.email) throw new svc.InstallmentError(400, 'INVALID_INPUT', 'Name and email are required for a new student.');
    ({ user, created } = await svc.findOrCreateOfflineStudent(req.user!.userId, { fullName: body.fullName, email: body.email, mobile: body.mobile }));
  }

  const { planId, reused } = await svc.createPlan({
    userId: user.id, itemId: body.itemId, consentMethod: body.consentMethod,
    createdBy: req.user!.userId, startDate: body.startDate || istToday(), paymentMode: 'offline',
    installmentCount: body.installmentCount ?? null,
  });

  if (created && body.sendWelcomeEmail) {
    const site = (process.env.FRONTEND_URL || '').startsWith('https://') ? process.env.FRONTEND_URL : 'https://finalattemptias.com';
    sendSimpleEmail({
      to: user.email,
      subject: '[Final Attempt] Aapka student account ban gaya hai',
      heading: 'Welcome to Final Attempt',
      lines: [
        `Namaste ${user.fullName},`,
        `Final Attempt par aapka account bana diya gaya hai (email: ${user.email}).`,
        `Password set karne ke liye login page par "Forgot password" dabaiye aur isi email par aaya OTP daaliye.`,
        `Login ke baad dashboard mein aap apni fees ki kist, payment history aur receipts dekh sakte hain, aur online bhi pay kar sakte hain.`,
      ],
      action: { label: 'Login / set password', url: `${site}/auth/login/student` },
    }).catch(e => console.warn('[Installments] welcome email failed:', e?.message));
  }

  res.status(201).json({ success: true, data: { planId, reusedPlan: reused, user: { id: user.id, fullName: user.fullName, email: user.email, mobile: user.mobile }, accountCreated: created } });
}));

router.post('/admin/plans/:planId/payments', authenticate, requireAdmin, wrap(async (req, res) => {
  const body = parse(z.object({
    amount: z.number().positive('Amount must be more than zero.'),
    method: z.enum(svc.OFFLINE_METHODS),
    receivedOn: dateStr.optional(),
    referenceNo: z.string().trim().max(100).optional(),
    note: z.string().trim().max(500).optional(),
  }), req.body);
  if (body.receivedOn && body.receivedOn > istToday()) throw new svc.InstallmentError(400, 'FUTURE_DATE', 'Received date cannot be in the future.');
  if (body.method !== 'cash' && !body.referenceNo) {
    throw new svc.InstallmentError(400, 'REFERENCE_REQUIRED', 'UTR / cheque / bank reference is required for this method.');
  }
  const result = await svc.addOfflinePayment(req.user!.userId, String(req.params.planId), {
    amountPaise: toPaise(body.amount), method: body.method, receivedOn: body.receivedOn, referenceNo: body.referenceNo, note: body.note,
  });
  res.status(201).json({ success: true, data: result });
}));

router.post('/admin/payments/:paymentId/void', authenticate, requireAdmin, wrap(async (req, res) => {
  const body = parse(z.object({ reason: note }), req.body);
  await svc.voidPayment(req.user!.userId, String(req.params.paymentId), body.reason);
  res.json({ success: true });
}));

router.post('/admin/installments/:id/due-date', authenticate, requireAdmin, wrap(async (req, res) => {
  const body = parse(z.object({ dueDate: dateStr, note }), req.body);
  await svc.changeDueDate(req.user!.userId, String(req.params.id), body.dueDate, body.note);
  res.json({ success: true });
}));

router.post('/admin/installments/:id/waive', authenticate, requireAdmin, wrap(async (req, res) => {
  const body = parse(z.object({ note }), req.body);
  await svc.waiveInstallment(req.user!.userId, String(req.params.id), body.note);
  res.json({ success: true });
}));

// Change this one student's number of installments (unpaid balance is re-split; paid ones stay).
router.post('/admin/plans/:planId/reschedule', authenticate, requireAdmin, wrap(async (req, res) => {
  const body = parse(z.object({
    installmentCount: z.coerce.number().int().min(1).max(36),
    firstDueDate: dateStr.optional(),
    note,
  }), req.body);
  await svc.reschedulePlan(req.user!.userId, String(req.params.planId), body);
  res.json({ success: true });
}));

for (const [action, fn] of [
  ['suspend', svc.adminSuspend], ['restore', svc.adminRestore], ['grant-access', svc.grantAccessOverride], ['cancel', svc.cancelPlan],
] as const) {
  router.post(`/admin/plans/:planId/${action}`, authenticate, requireAdmin, wrap(async (req, res) => {
    const body = parse(z.object({ note }), req.body);
    await fn(req.user!.userId, String(req.params.planId), body.note);
    res.json({ success: true });
  }));
}

router.post('/admin/plans/:planId/remind', authenticate, requireCounselor, wrap(async (req, res) => {
  const plan = await svc.getPlanForAdmin(String(req.params.planId));
  if (!plan.nextDue) throw new svc.InstallmentError(400, 'NOTHING_DUE', 'Nothing is due on this plan.');
  const inst = plan.installments.find(i => i.id === plan.nextDue!.installmentId)!;
  // MANUAL reminders are keyed by today's date: one per installment per day.
  const r = await sendStudentReminder({ id: inst.id, plan_id: plan.id, due_date: inst.dueDate, amount: inst.amount, paid_amount: inst.paidAmount }, 'MANUAL', istToday());
  if (!r.sent) throw new svc.InstallmentError(429, 'ALREADY_REMINDED', 'A reminder for this installment was already sent today.');
  res.json({ success: true, data: { sentTo: plan.user?.email, owed: rupees(inst.amount - inst.paidAmount) } });
}));

router.get('/admin/payments', authenticate, requireCounselor, wrap(async (req, res) => {
  const qy = req.query as Record<string, string>;
  const today = istToday();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(qy.from || '') ? qy.from : today;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(qy.to || '') ? qy.to : today;
  const report = await svc.paymentReport({ from, to, method: qy.method || undefined });
  if (qy.format === 'csv') {
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Date', 'Receipt', 'Student', 'Email', 'Mobile', 'Program', 'Method', 'Amount (Rs)', 'Status', 'Reference', 'Razorpay payment', 'Collected by', 'Note'];
    const lines = report.rows.map((r: any) => [r.received_on, r.receipt_no, r.fullName, r.email, r.mobile, r.item_title, r.method, (r.amount / 100).toFixed(2), r.status, r.reference_no, r.razorpay_payment_id, r.collected_by_name, r.note].map(esc).join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="installment-payments-${from}-to-${to}.csv"`);
    res.send('\uFEFF' + [header.map(esc).join(','), ...lines].join('\r\n'));
    return;
  }
  res.json({ success: true, data: { from, to, ...report } });
}));

router.get('/admin/receipts/:paymentId', authenticate, requireCounselor, wrap(async (req, res) => {
  res.json({ success: true, data: await svc.getReceipt(String(req.params.paymentId)) });
}));

router.get('/admin/notifications', authenticate, requireCounselor, wrap(async (_req, res) => {
  if (!(await svc.isInstallmentSchemaReady())) { res.json({ success: true, data: { unread: 0, items: [] } }); return; }
  res.json({ success: true, data: await listNotifications('admin', null) });
}));

router.post('/admin/notifications/read', authenticate, requireCounselor, wrap(async (req, res) => {
  await markNotificationsRead('admin', null, req.body?.id ? String(req.body.id) : undefined);
  res.json({ success: true });
}));

/** Runs the daily job now (still idempotent). Only on a server with INSTALLMENT_CRON=on. */
router.post('/admin/run-daily-job', authenticate, requireAdmin, wrap(async (_req, res) => {
  if (String(process.env.INSTALLMENT_CRON || '').toLowerCase() !== 'on') {
    throw new svc.InstallmentError(400, 'CRON_DISABLED', 'INSTALLMENT_CRON is not on for this server.');
  }
  res.json({ success: true, data: await runInstallmentJob({ force: true }) });
}));

router.get('/admin/status', authenticate, requireCounselor, wrap(async (_req, res) => {
  res.json({
    success: true,
    data: {
      schemaReady: await svc.isInstallmentSchemaReady(),
      cron: String(process.env.INSTALLMENT_CRON || '').toLowerCase() === 'on',
      suspension: String(process.env.INSTALLMENT_SUSPEND || '').toLowerCase() !== 'off',
      policyVersion: svc.POLICY_VERSION,
    },
  });
}));

export default router;
