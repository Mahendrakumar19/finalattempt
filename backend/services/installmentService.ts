// Installment plans: schedule, payments (online + offline, any amount), access suspension/restore.
// All money is in paise. All dates are IST calendar dates (YYYY-MM-DD).
// Every write runs in one MySQL transaction with row locks, so a browser verify and a Razorpay
// webhook arriving together (or a double click) can never record a payment twice.

import crypto from 'crypto';
import { voidInstallmentReceipt } from './receiptService';
import { v4 as uuidv4 } from 'uuid';
import type { PoolConnection } from 'mysql2/promise';
import { mysqlPool, lmsDB } from '../db';
import { razorpay } from './razorpay';
import {
  buildSchedule, allocatePayment, istToday, isPastGrace, rupees, monthsFromDurationText,
} from './installmentMath';
import { notify, NotifyEvent } from './installmentNotify';

export const POLICY_VERSION = '2027-01';
export const MIN_ONLINE_PAYMENT_PAISE = 10000; // ₹100
export const OFFLINE_METHODS = ['cash', 'upi_direct', 'bank_transfer', 'cheque', 'other'] as const;
export type OfflineMethod = typeof OFFLINE_METHODS[number];

export class InstallmentError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

// ── Schema readiness ────────────────────────────────────────────────────────
// The tables come from backend/migrations/2027_01_installments.sql, run by hand on the server.
// Until then every installment endpoint answers 503 and the access checks behave as before.
let schemaReady: boolean | null = null;
let schemaCheckedAt = 0;

export async function isInstallmentSchemaReady(): Promise<boolean> {
  if (schemaReady === true) return true;
  if (!mysqlPool) return false;
  if (Date.now() - schemaCheckedAt < 60_000 && schemaReady !== null) return schemaReady;
  schemaCheckedAt = Date.now();
  try {
    const [rows]: any = await mysqlPool.query(
      `SELECT
         (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN
           ('installment_plans','installments','installment_payments','installment_payment_allocations','receipt_counters','reminder_log','access_suspensions','user_notifications','razorpay_webhook_events')) AS t,
         (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lms_enrollments' AND COLUMN_NAME = 'accessStatus') AS c`
    );
    schemaReady = Number(rows?.[0]?.t) === 9 && Number(rows?.[0]?.c) === 1;
  } catch {
    schemaReady = false;
  }
  return schemaReady;
}

async function requireSchema() {
  if (!(await isInstallmentSchemaReady())) {
    throw new InstallmentError(503, 'INSTALLMENTS_NOT_READY', 'Installment system is not set up on this server yet.');
  }
}

async function withTx<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  await requireSchema();
  const conn = await (mysqlPool as any).getConnection() as PoolConnection;
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try { await conn.rollback(); } catch (_) {}
    throw err;
  } finally {
    conn.release();
  }
}

async function q(conn: PoolConnection | null, sql: string, params: any[] = []): Promise<any[]> {
  const exec: any = conn || mysqlPool;
  const [rows] = await exec.query(sql, params);
  return rows as any[];
}

function ymd(value: any): string {
  if (!value) return value;
  if (typeof value === 'string') return value.slice(0, 10);
  // mysql2 returns DATE as a JS Date at local midnight
  const d = value as Date;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ── Items (course or test series) ───────────────────────────────────────────

export interface InstallmentItem {
  itemType: 'course' | 'test_series';
  id: string;          // canonical id
  title: string;
  pricePaise: number;
  installmentMonths: number | null;
  targetIds: string[]; // id + slug variants used by lms_enrollments / user_entitlements
}

function priceFromRow(row: any, type: 'course' | 'test_series'): number {
  if (type === 'test_series') {
    const discounted = Number(row.discountedPrice);
    const rupeesValue = discounted > 0 ? discounted : Number(row.price || 0);
    return Math.round(rupeesValue * 100);
  }
  let r = 0;
  if (row.discountedFee && Number(row.discountedFee) > 0) r = Number(row.discountedFee);
  else if (row.discount && Number(row.discount) > 0) r = Number(row.discount);
  else if (row.fee !== undefined && row.fee !== null) {
    r = typeof row.fee === 'string' ? (parseFloat(row.fee.replace(/[^0-9.]/g, '')) || 0) : (Number(row.fee) || 0);
  }
  return Math.round(r * 100);
}

export async function getInstallmentItem(itemId: string): Promise<InstallmentItem | null> {
  if (!mysqlPool || !itemId) return null;
  const ts = await q(null, 'SELECT * FROM TestSeries WHERE id = ? OR slug = ? LIMIT 1', [itemId, itemId]);
  if (ts[0]) {
    const r = ts[0];
    return {
      itemType: 'test_series', id: r.id, title: r.title,
      pricePaise: priceFromRow(r, 'test_series'),
      installmentMonths: r.installmentMonths ?? null,
      targetIds: Array.from(new Set([r.id, r.slug].filter(Boolean))),
    };
  }
  const c = await q(null, 'SELECT * FROM lms_courses WHERE id = ? OR slug = ? LIMIT 1', [itemId, itemId]);
  if (c[0]) {
    const r = c[0];
    return {
      itemType: 'course', id: r.id, title: r.title,
      pricePaise: priceFromRow(r, 'course'),
      installmentMonths: r.installmentMonths ?? null,
      targetIds: Array.from(new Set([r.id, r.slug].filter(Boolean))),
    };
  }
  return null;
}

function assertInstallable(item: InstallmentItem) {
  if (!item.installmentMonths || item.installmentMonths < 2) {
    throw new InstallmentError(400, 'INSTALLMENTS_NOT_OFFERED', 'Installments are not available for this program.');
  }
  if (item.pricePaise < item.installmentMonths * 100) {
    throw new InstallmentError(400, 'PRICE_TOO_LOW', 'This program is too cheap to split into installments.');
  }
}

export async function getQuote(itemId: string) {
  await requireSchema();
  const item = await getInstallmentItem(itemId);
  if (!item) throw new InstallmentError(404, 'ITEM_NOT_FOUND', 'Course or test series not found.');
  const offered = Boolean(item.installmentMonths && item.installmentMonths >= 2 && item.pricePaise >= item.installmentMonths * 100);
  return {
    itemId: item.id,
    itemType: item.itemType,
    title: item.title,
    fullPricePaise: item.pricePaise,
    installmentsOffered: offered,
    months: offered ? item.installmentMonths : null,
    schedule: offered ? buildSchedule(item.pricePaise, item.installmentMonths!, istToday()) : [],
    policyVersion: POLICY_VERSION,
    graceDays: 7,
  };
}

/** Suggestion for the admin editor: months read from the free-text duration ("6 Months"). */
export { monthsFromDurationText };

// ── Plans ───────────────────────────────────────────────────────────────────

async function loadPlan(conn: PoolConnection | null, planId: string, lock = false) {
  const rows = await q(conn, `SELECT * FROM installment_plans WHERE id = ?${lock ? ' FOR UPDATE' : ''}`, [planId]);
  return rows[0] || null;
}

async function loadInstallments(conn: PoolConnection | null, planId: string, lock = false) {
  const rows = await q(conn, `SELECT * FROM installments WHERE plan_id = ? ORDER BY seq_no${lock ? ' FOR UPDATE' : ''}`, [planId]);
  return rows.map(r => ({ ...r, due_date: ymd(r.due_date), original_due_date: ymd(r.original_due_date) }));
}

export async function createPlan(params: {
  userId: string;
  itemId: string;
  consentMethod: 'online_checkbox' | 'paper_signed' | 'admin_recorded';
  ip?: string | null;
  createdBy?: string | null;
  startDate?: string | null;
  paymentMode?: 'online' | 'offline';
  /** Admin only: this student's number of installments instead of the program's default (works even if the program offers none). */
  installmentCount?: number | null;
}) {
  const item = await getInstallmentItem(params.itemId);
  if (!item) throw new InstallmentError(404, 'ITEM_NOT_FOUND', 'Course or test series not found.');
  const months = params.installmentCount ?? null;
  if (months != null) {
    if (!params.createdBy) throw new InstallmentError(403, 'FORBIDDEN', 'Only an admin can choose the number of installments.');
    if (!Number.isInteger(months) || months < 2 || months > 36) throw new InstallmentError(400, 'BAD_COUNT', 'Installments must be between 2 and 36.');
    if (item.pricePaise < months * 100) throw new InstallmentError(400, 'PRICE_TOO_LOW', `This program is too cheap to split into ${months} installments.`);
  } else {
    assertInstallable(item);
  }

  // Already has access through a normal purchase or admin assignment → no plan needed.
  const enrolled = await q(null,
    `SELECT id, installmentPlanId FROM lms_enrollments WHERE userId = ? AND courseId IN (?) LIMIT 1`,
    [params.userId, item.targetIds]);
  if (enrolled[0] && !enrolled[0].installmentPlanId) {
    throw new InstallmentError(409, 'ALREADY_ENROLLED', 'You are already enrolled in this program.');
  }

  return withTx(async conn => {
    const open = await q(conn,
      `SELECT * FROM installment_plans WHERE user_id = ? AND course_id = ? AND open_flag = 1 FOR UPDATE`,
      [params.userId, item.id]);
    if (open[0]) {
      if (open[0].status === 'pending_first') {
        // An admin asking for a different count on an unpaid plan: re-split it instead of failing.
        if (months != null && Number(open[0].installment_count) !== months) {
          await respread(conn, open[0], months, null);
          await audit(conn, params.createdBy!, 'INSTALLMENT_PLAN_RESCHEDULE', 'INSTALLMENT_PLAN', open[0].id, item.id,
            { installmentCount: open[0].installment_count }, { installmentCount: months, note: 'set at enrolment' });
        }
        return { planId: open[0].id as string, reused: true };
      }
      throw new InstallmentError(409, 'PLAN_EXISTS', 'An installment plan for this program already exists.');
    }
    // A finished plan already gave full access: never sell the same program twice.
    const done = await q(conn,
      `SELECT id FROM installment_plans WHERE user_id = ? AND course_id = ? AND status = 'completed' LIMIT 1`,
      [params.userId, item.id]);
    if (done[0]) throw new InstallmentError(409, 'ALREADY_ENROLLED', 'You have already paid for this program in full.');
    const start = params.startDate || istToday();
    const schedule = buildSchedule(item.pricePaise, months ?? item.installmentMonths!, start);
    const planId = uuidv4();
    await q(conn,
      `INSERT INTO installment_plans
        (id, user_id, item_type, course_id, item_title, total_amount, installment_count, start_date, status, open_flag,
         payment_mode, created_by, consent_method, policy_version, policy_accepted_at, policy_accepted_ip)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_first', 1, ?, ?, ?, ?, NOW(3), ?)`,
      [planId, params.userId, item.itemType, item.id, item.title.slice(0, 255), item.pricePaise, schedule.length, start,
       params.paymentMode || 'online', params.createdBy || null, params.consentMethod, POLICY_VERSION, params.ip || null]);
    for (const row of schedule) {
      await q(conn,
        `INSERT INTO installments (id, plan_id, seq_no, amount, due_date) VALUES (?, ?, ?, ?, ?)`,
        [uuidv4(), planId, row.seqNo, row.amountPaise, row.dueDate]);
    }
    if (params.createdBy) {
      await audit(conn, params.createdBy, 'INSTALLMENT_PLAN_CREATE', 'INSTALLMENT_PLAN', planId, item.id, null,
        { userId: params.userId, total: item.pricePaise, months: schedule.length, start });
    }
    return { planId, reused: false };
  });
}

// ── Receipts ────────────────────────────────────────────────────────────────

async function nextReceiptNo(conn: PoolConnection): Promise<string> {
  const year = Number(istToday().slice(0, 4));
  await q(conn, 'INSERT IGNORE INTO receipt_counters (year, last_no) VALUES (?, 0)', [year]);
  const rows = await q(conn, 'SELECT last_no FROM receipt_counters WHERE year = ? FOR UPDATE', [year]);
  const next = Number(rows[0].last_no) + 1;
  await q(conn, 'UPDATE receipt_counters SET last_no = ? WHERE year = ?', [next, year]);
  return `FA-INST-${year}-${String(next).padStart(6, "0")}`;
}

// ── Audit ───────────────────────────────────────────────────────────────────

async function audit(conn: PoolConnection, adminId: string, action: string, entityType: string, entityId: string,
  seriesId: string | null, oldValue: any, newValue: any) {
  await q(conn,
    `INSERT INTO admin_audit_logs (id, admin_id, action, entity_type, entity_id, series_id, old_value, new_value, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(3))`,
    [`audit_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`, adminId, action, entityType, entityId, seriesId,
     oldValue == null ? null : JSON.stringify(oldValue), newValue == null ? null : JSON.stringify(newValue)]);
}

// ── Allocation ──────────────────────────────────────────────────────────────

/** Places a captured payment on the oldest unpaid installments. Caller holds the plan lock. */
async function allocate(conn: PoolConnection, planId: string, paymentId: string, amount: number) {
  const insts = await loadInstallments(conn, planId, true);
  const { parts, leftover } = allocatePayment(
    insts.map(i => ({ id: i.id, seqNo: i.seq_no, amount: i.amount, paidAmount: i.paid_amount, status: i.status })),
    amount);
  if (leftover > 0) throw new InstallmentError(400, 'OVERPAYMENT', `This is ${rupees(leftover)} more than the balance of the plan.`);
  for (const p of parts) {
    await q(conn, 'INSERT INTO installment_payment_allocations (payment_id, installment_id, amount) VALUES (?, ?, ?)',
      [paymentId, p.installmentId, p.amount]);
    await q(conn,
      `UPDATE installments SET paid_amount = paid_amount + ?, status = ?, paid_at = ${'IF(? = \'paid\', NOW(3), paid_at)'} WHERE id = ?`,
      [p.amount, p.becomesPaid ? 'paid' : 'partial', p.becomesPaid ? 'paid' : 'partial', p.installmentId]);
  }
  return parts;
}

/** Rebuilds all allocations of a plan from its captured payments (after a void). Caller holds the plan lock. */
async function reallocateAll(conn: PoolConnection, planId: string) {
  // Money already sitting on a waived installment stays there (the waiver only covered the rest);
  // everything else is taken off and placed again, oldest installment first.
  await q(conn,
    `DELETE a FROM installment_payment_allocations a
       JOIN installment_payments p ON p.id = a.payment_id
       LEFT JOIN installments i ON i.id = a.installment_id
      WHERE p.plan_id = ? AND (p.status <> 'captured' OR i.id IS NULL OR i.status <> 'waived')`, [planId]);
  await q(conn,
    `UPDATE installments SET paid_amount = 0, paid_at = NULL, status = IF(status = 'cancelled', status, 'due')
      WHERE plan_id = ? AND status <> 'waived'`, [planId]);
  await q(conn,
    `UPDATE installments i SET paid_amount = (SELECT COALESCE(SUM(a.amount), 0) FROM installment_payment_allocations a WHERE a.installment_id = i.id)
      WHERE i.plan_id = ? AND i.status = 'waived'`, [planId]);
  const payments = await q(conn,
    `SELECT p.id, p.amount - COALESCE((SELECT SUM(a.amount) FROM installment_payment_allocations a WHERE a.payment_id = p.id), 0) AS free
       FROM installment_payments p WHERE p.plan_id = ? AND p.status = 'captured' ORDER BY p.captured_at, p.created_at`, [planId]);
  for (const p of payments) if (Number(p.free) > 0) await allocate(conn, planId, p.id, Number(p.free));
}

async function planBalance(conn: PoolConnection | null, planId: string) {
  const plan = await loadPlan(conn, planId);
  const rows = await q(conn,
    `SELECT COALESCE(SUM(amount), 0) AS paid FROM installment_payments WHERE plan_id = ? AND status = 'captured'`, [planId]);
  const waived = await q(conn,
    `SELECT COALESCE(SUM(amount - paid_amount), 0) AS w FROM installments WHERE plan_id = ? AND status = 'waived'`, [planId]);
  const paid = Number(rows[0].paid);
  return { total: Number(plan.total_amount), paid, waived: Number(waived[0].w), balance: Number(plan.total_amount) - paid - Number(waived[0].w) };
}

// ── Access sync ─────────────────────────────────────────────────────────────

/**
 * Brings course access in line with the plan: grants it once installment 1 is complete (or the
 * admin overrode), suspends it when an installment is 7+ days overdue or an admin suspended it,
 * and restores it otherwise. Enrollments, entitlements and progress are never deleted.
 * Returns the events to notify about after commit.
 */
async function syncAccess(conn: PoolConnection, planId: string, actorId: string | null = null,
  restoreReason: 'payment' | 'admin_manual' | 'waiver' = 'payment'): Promise<NotifyEvent[]> {
  const events: NotifyEvent[] = [];
  const plan = await loadPlan(conn, planId, true);
  if (!plan) return events;
  const insts = await loadInstallments(conn, planId, true);
  const today = istToday();
  const settled = (i: any) => i.status === 'paid' || i.status === 'waived' || i.status === 'cancelled';
  const firstDone = insts.length > 0 && settled(insts[0]);
  const allDone = insts.every(settled);
  // INSTALLMENT_SUSPEND=off: reminders only, never suspend for an overdue installment (first rollout week).
  const suspensionEnabled = String(process.env.INSTALLMENT_SUSPEND || '').toLowerCase() !== 'off';
  const overdue = suspensionEnabled ? insts.find(i => !settled(i) && isPastGrace(i.due_date, today)) : undefined;
  const targetIds = (await getInstallmentItem(plan.course_id))?.targetIds || [plan.course_id];

  const openSusp = (await q(conn,
    `SELECT * FROM access_suspensions WHERE user_id = ? AND course_id = ? AND open_flag = 1 FOR UPDATE`,
    [plan.user_id, plan.course_id]))[0];
  const adminHold = openSusp && openSusp.reason === 'admin_manual';

  if (plan.status === 'cancelled') {
    await setAccess(conn, plan, targetIds, false);
    return events;
  }

  const hasAccessRight = firstDone || plan.access_override;
  if (!hasAccessRight) {
    // e.g. a voided cash entry took installment 1 below its amount: close access again.
    await setAccess(conn, plan, targetIds, false);
    if (plan.status !== 'pending_first') await q(conn, `UPDATE installment_plans SET status = 'pending_first' WHERE id = ?`, [planId]);
    return events;
  }

  const enrollmentExists = (await q(conn,
    `SELECT id FROM lms_enrollments WHERE userId = ? AND courseId IN (?) LIMIT 1`, [plan.user_id, targetIds]))[0];
  if (!enrollmentExists) {
    await grantAccess(conn, plan, targetIds);
    events.push({ kind: 'ACCESS_GRANTED', planId, userId: plan.user_id });
  }

  const shouldSuspend = Boolean(overdue) || adminHold;
  if (shouldSuspend) {
    await setAccess(conn, plan, targetIds, false);
    if (!openSusp) {
      await q(conn,
        `INSERT INTO access_suspensions (id, user_id, course_id, plan_id, installment_id, reason, suspended_by, open_flag)
         VALUES (?, ?, ?, ?, ?, 'installment_overdue', ?, 1)`,
        [uuidv4(), plan.user_id, plan.course_id, planId, overdue?.id || null, actorId]);
      events.push({ kind: 'SUSPENDED', planId, userId: plan.user_id, installmentId: overdue?.id });
    }
    await q(conn, `UPDATE installment_plans SET status = 'suspended' WHERE id = ?`, [planId]);
  } else {
    await setAccess(conn, plan, targetIds, true);
    if (openSusp) {
      await q(conn,
        `UPDATE access_suspensions SET restored_at = NOW(3), restored_by = ?, restore_reason = ?, open_flag = NULL WHERE id = ?`,
        [actorId, restoreReason, openSusp.id]);
      events.push({ kind: 'RESTORED', planId, userId: plan.user_id });
    }
    await q(conn, `UPDATE installment_plans SET status = ?, open_flag = ? WHERE id = ?`,
      [allDone ? 'completed' : 'active', allDone ? null : 1, planId]);
  }
  const bal = await planBalance(conn, planId);
  await q(conn, `UPDATE lms_enrollments SET amountPaid = ? WHERE userId = ? AND courseId IN (?)`,
    [Math.round(bal.paid / 100), plan.user_id, targetIds]);
  return events;
}

async function ensureCourseRow(conn: PoolConnection, id: string, title: string, isTestSeries: boolean, feeRupees: number) {
  const existing = await q(conn, 'SELECT id FROM lms_courses WHERE id = ?', [id]);
  if (existing[0]) return;
  const slugTaken = await q(conn, 'SELECT id FROM lms_courses WHERE slug = ?', [id]);
  const slug = slugTaken[0] ? `${id}-${Date.now().toString(36)}` : id;
  await q(conn,
    `INSERT INTO lms_courses (id, title, slug, description, category, fee, isPublished) VALUES (?, ?, ?, '', ?, ?, 1)`,
    [id, title, slug, isTestSeries ? 'Test Series' : 'Course', feeRupees]);
}

async function grantAccess(conn: PoolConnection, plan: any, targetIds: string[]) {
  const isTs = plan.item_type === 'test_series';
  for (const sid of targetIds) {
    await ensureCourseRow(conn, sid, plan.item_title, isTs, Math.round(plan.total_amount / 100));
    await q(conn,
      `INSERT INTO lms_enrollments (id, userId, courseId, paymentOrderId, paymentStatus, amountPaid, accessStatus, installmentPlanId)
       VALUES (?, ?, ?, ?, 'paid', 0, 'active', ?)
       ON DUPLICATE KEY UPDATE installmentPlanId = VALUES(installmentPlanId), accessStatus = 'active', suspendedAt = NULL`,
      [uuidv4(), plan.user_id, sid, `INSTALLMENT_${plan.id}`.slice(0, 100), plan.id]);
    const ent = await q(conn,
      `SELECT id FROM user_entitlements WHERE user_id = ? AND series_id = ? AND entitlement_type = 'FULL' AND status IN ('ACTIVE','SUSPENDED') LIMIT 1`,
      [plan.user_id, sid]);
    if (!ent[0]) {
      await q(conn,
        `INSERT INTO user_entitlements (id, user_id, series_id, entitlement_type, max_sequence_number, snapshot_max_sequence, status, granted_at, updated_at)
         VALUES (?, ?, ?, 'FULL', 999, 999, 'ACTIVE', NOW(3), NOW(3))`,
        [uuidv4(), plan.user_id, sid]);
    }
  }
}

/** Turns access on or off for the plan's enrollment rows and the FULL entitlements the plan granted. */
async function setAccess(conn: PoolConnection, plan: any, targetIds: string[], active: boolean) {
  await q(conn,
    `UPDATE lms_enrollments SET accessStatus = ?, suspendedAt = ${active ? 'NULL' : 'COALESCE(suspendedAt, NOW())'}
     WHERE userId = ? AND courseId IN (?) AND installmentPlanId = ?`,
    [active ? 'active' : 'suspended', plan.user_id, targetIds, plan.id]);
  await q(conn,
    `UPDATE user_entitlements SET status = ?, updated_at = NOW(3)
     WHERE user_id = ? AND series_id IN (?) AND entitlement_type = 'FULL' AND status = ?`,
    [active ? 'ACTIVE' : 'SUSPENDED', plan.user_id, targetIds, active ? 'SUSPENDED' : 'ACTIVE']);
}

// ── Payments ────────────────────────────────────────────────────────────────

/** Records a captured payment (any method) and allocates it. Idempotent on the Razorpay ids / receipt. */
async function captureAndApply(conn: PoolConnection, paymentRowId: string, planId: string, actorId: string | null) {
  const pay = (await q(conn, 'SELECT * FROM installment_payments WHERE id = ? FOR UPDATE', [paymentRowId]))[0];
  const receiptNo = pay.receipt_no || await nextReceiptNo(conn);
  await q(conn, `UPDATE installment_payments SET receipt_no = ? WHERE id = ?`, [receiptNo, paymentRowId]);
  const parts = await allocate(conn, planId, paymentRowId, Number(pay.amount));
  const events = await syncAccess(conn, planId, null);
  events.unshift({ kind: 'PAYMENT_RECEIVED', planId, userId: pay.user_id, paymentId: paymentRowId, amount: Number(pay.amount), receiptNo, method: pay.method });
  if (actorId) {
    // mixed mode once both kinds of payment exist
    const kinds = await q(conn, `SELECT DISTINCT method FROM installment_payments WHERE plan_id = ? AND status = 'captured'`, [planId]);
    const online = kinds.some(k => k.method === 'razorpay');
    const offline = kinds.some(k => k.method !== 'razorpay');
    await q(conn, `UPDATE installment_plans SET payment_mode = ? WHERE id = ?`, [online && offline ? 'mixed' : offline ? 'offline' : 'online', planId]);
  }
  return { parts, events, receiptNo };
}

/** Creates (or reuses) a Razorpay order for part or all of the plan's balance. */
export async function createOnlineOrder(userId: string, planId: string, requestedPaise?: number | null) {
  const prep = await withTx(async conn => {
    const plan = await loadPlan(conn, planId, true);
    if (!plan || plan.user_id !== userId) throw new InstallmentError(404, 'PLAN_NOT_FOUND', 'Installment plan not found.');
    if (plan.status === 'cancelled' || plan.status === 'completed') throw new InstallmentError(400, 'PLAN_CLOSED', 'This plan has no balance to pay.');
    const insts = await loadInstallments(conn, planId);
    const open = insts.filter(i => i.status === 'due' || i.status === 'partial');
    if (open.length === 0) throw new InstallmentError(400, 'NOTHING_DUE', 'Nothing is due on this plan.');
    const bal = await planBalance(conn, planId);
    const currentDue = open[0].amount - open[0].paid_amount;
    let amount = requestedPaise ? Math.round(requestedPaise) : currentDue;
    if (plan.status === 'pending_first' && amount < currentDue) {
      throw new InstallmentError(400, 'FIRST_INSTALLMENT_FULL', `The first installment of ${rupees(currentDue)} must be paid in full.`);
    }
    if (amount > bal.balance) throw new InstallmentError(400, 'OVERPAYMENT', `The balance is ${rupees(bal.balance)}.`);
    if (amount < Math.min(MIN_ONLINE_PAYMENT_PAISE, bal.balance)) throw new InstallmentError(400, 'AMOUNT_TOO_LOW', `Minimum online payment is ${rupees(MIN_ONLINE_PAYMENT_PAISE)}.`);
    const reuse = (await q(conn,
      `SELECT * FROM installment_payments WHERE plan_id = ? AND method = 'razorpay' AND status = 'created' AND amount = ?
       AND created_at > NOW(3) - INTERVAL 30 MINUTE ORDER BY created_at DESC LIMIT 1`, [planId, amount]))[0];
    return { plan, amount, reuse };
  });

  if (prep.reuse) return { paymentId: prep.reuse.id, orderId: prep.reuse.razorpay_order_id, amount: prep.amount, currency: 'INR', key: process.env.RAZORPAY_KEY_ID || '', title: prep.plan.item_title };

  let order: any;
  try {
    order = await razorpay.orders.create({
      amount: prep.amount,
      currency: 'INR',
      receipt: `inst_${planId.slice(0, 30)}`,
      notes: { kind: 'installment', planId, userId, courseId: prep.plan.course_id },
    });
  } catch (e: any) {
    console.error('[Installments] Razorpay order create failed:', e?.error?.description || e?.message);
    throw new InstallmentError(502, 'GATEWAY_ERROR', 'Could not start the payment. Please try again.');
  }
  const paymentId = uuidv4();
  await withTx(conn => q(conn,
    `INSERT INTO installment_payments (id, plan_id, user_id, amount, method, status, razorpay_order_id) VALUES (?, ?, ?, ?, 'razorpay', 'created', ?)`,
    [paymentId, planId, userId, prep.amount, order.id]));
  return { paymentId, orderId: order.id, amount: prep.amount, currency: 'INR', key: process.env.RAZORPAY_KEY_ID || '', title: prep.plan.item_title };
}

function safeEqualHex(a: string, b: string) {
  const ab = Buffer.from(String(a)), bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/** Browser-side confirmation after Razorpay checkout. Signature is always required. */
export async function verifyOnlinePayment(userId: string, orderId: string, paymentId: string, signature: string) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) throw new InstallmentError(500, 'GATEWAY_NOT_CONFIGURED', 'Payment gateway is not configured.');
  if (!orderId || !paymentId || !signature) throw new InstallmentError(400, 'MISSING_FIELDS', 'Payment details are missing.');
  const expected = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  if (!safeEqualHex(expected, signature)) throw new InstallmentError(400, 'BAD_SIGNATURE', 'Payment signature verification failed.');
  return applyRazorpayPayment(orderId, paymentId, 'checkout_verify', userId);
}

/** Shared by verify and webhook: confirms with Razorpay, then records the payment once. */
export async function applyRazorpayPayment(orderId: string, paymentId: string, source: 'checkout_verify' | 'webhook', expectedUserId?: string) {
  await requireSchema();
  const row = (await q(null, 'SELECT * FROM installment_payments WHERE razorpay_order_id = ?', [orderId]))[0];
  if (!row) throw new InstallmentError(404, 'ORDER_NOT_FOUND', 'Installment order not found.');
  if (expectedUserId && row.user_id !== expectedUserId) throw new InstallmentError(403, 'NOT_YOUR_ORDER', 'This payment belongs to another account.');
  if (row.status === 'captured') return { alreadyApplied: true, planId: row.plan_id, receiptNo: row.receipt_no };

  let payment: any;
  try {
    payment = await razorpay.payments.fetch(paymentId);
  } catch (e: any) {
    throw new InstallmentError(502, 'GATEWAY_LOOKUP_FAILED', 'Could not confirm the payment with Razorpay. Please retry.');
  }
  if (payment?.order_id !== orderId || Number(payment?.amount) !== Number(row.amount)) {
    throw new InstallmentError(400, 'PAYMENT_MISMATCH', 'This payment does not match the order.');
  }
  if (payment.status === 'authorized') {
    try { payment = await razorpay.payments.capture(paymentId, Number(row.amount), 'INR'); } catch (_) {}
  }
  if (payment.status !== 'captured') throw new InstallmentError(400, 'NOT_CAPTURED', 'Payment is not complete yet.');

  const result = await withTx(async conn => {
    await loadPlan(conn, row.plan_id, true); // plan lock first: one payment applies at a time
    const locked = (await q(conn, 'SELECT * FROM installment_payments WHERE id = ? FOR UPDATE', [row.id]))[0];
    if (locked.status === 'captured') return { alreadyApplied: true, planId: row.plan_id, receiptNo: locked.receipt_no, events: [] as NotifyEvent[] };
    await q(conn,
      `UPDATE installment_payments SET status = 'captured', razorpay_payment_id = ?, captured_at = NOW(3), source = ?, received_on = ? WHERE id = ?`,
      [paymentId, source, istToday(), row.id]);
    const r = await captureAndApply(conn, row.id, row.plan_id, null);
    return { alreadyApplied: false, planId: row.plan_id, receiptNo: r.receiptNo, events: r.events };
  });
  notify(result.events).catch(err => console.error('[Installments] notify error:', err?.message));
  return { alreadyApplied: result.alreadyApplied, planId: result.planId, receiptNo: result.receiptNo };
}

export async function markOnlinePaymentFailed(orderId: string, reason: string) {
  if (!(await isInstallmentSchemaReady())) return;
  await q(null, `UPDATE installment_payments SET status = 'failed', failure_reason = ? WHERE razorpay_order_id = ? AND status = 'created'`,
    [String(reason || '').slice(0, 255), orderId]);
}

/** Admin records money received outside Razorpay (any amount). */
export async function addOfflinePayment(adminId: string, planId: string, input: {
  amountPaise: number; method: OfflineMethod; receivedOn?: string | null; referenceNo?: string | null; note?: string | null;
}) {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) throw new InstallmentError(400, 'BAD_AMOUNT', 'Amount must be more than zero.');
  if (!OFFLINE_METHODS.includes(input.method)) throw new InstallmentError(400, 'BAD_METHOD', 'Unknown payment method.');
  const result = await withTx(async conn => {
    const plan = await loadPlan(conn, planId, true);
    if (!plan) throw new InstallmentError(404, 'PLAN_NOT_FOUND', 'Installment plan not found.');
    if (plan.status === 'cancelled') throw new InstallmentError(400, 'PLAN_CLOSED', 'This plan is cancelled.');
    const bal = await planBalance(conn, planId);
    if (input.amountPaise > bal.balance) throw new InstallmentError(400, 'OVERPAYMENT', `The balance is only ${rupees(bal.balance)}.`);
    const id = uuidv4();
    try {
      await q(conn,
        `INSERT INTO installment_payments (id, plan_id, user_id, amount, method, status, reference_no, collected_by, received_on, note, source, captured_at)
         VALUES (?, ?, ?, ?, ?, 'captured', ?, ?, ?, ?, 'admin_entry', NOW(3))`,
        [id, planId, plan.user_id, input.amountPaise, input.method, input.referenceNo?.trim() || null, adminId,
         input.receivedOn || istToday(), input.note?.slice(0, 500) || null]);
    } catch (e: any) {
      if (e?.code === 'ER_DUP_ENTRY') throw new InstallmentError(409, 'DUPLICATE_REFERENCE', 'A payment with this reference number is already recorded.');
      throw e;
    }
    const r = await captureAndApply(conn, id, planId, adminId);
    await audit(conn, adminId, 'INSTALLMENT_PAYMENT_ADD', 'INSTALLMENT_PAYMENT', id, plan.course_id, null,
      { planId, amount: input.amountPaise, method: input.method, referenceNo: input.referenceNo || null, receiptNo: r.receiptNo, note: input.note || null });
    return { paymentId: id, receiptNo: r.receiptNo, events: r.events };
  });
  notify(result.events).catch(err => console.error('[Installments] notify error:', err?.message));
  return { paymentId: result.paymentId, receiptNo: result.receiptNo };
}

export async function voidPayment(adminId: string, paymentId: string, reason: string) {
  if (!reason?.trim()) throw new InstallmentError(400, 'REASON_REQUIRED', 'A reason is required.');
  const events = await withTx(async conn => {
    const pay = (await q(conn, 'SELECT * FROM installment_payments WHERE id = ?', [paymentId]))[0];
    if (!pay) throw new InstallmentError(404, 'PAYMENT_NOT_FOUND', 'Payment not found.');
    if (pay.method === 'razorpay') throw new InstallmentError(400, 'ONLINE_PAYMENT', 'Online payments are refunded from Razorpay, not voided here.');
    await loadPlan(conn, pay.plan_id, true);
    if (pay.status !== 'captured') throw new InstallmentError(400, 'NOT_CAPTURED', 'Only recorded payments can be voided.');
    await q(conn, `UPDATE installment_payments SET status = 'voided', voided_at = NOW(3), voided_by = ?, void_reason = ? WHERE id = ?`,
      [adminId, reason.slice(0, 255), paymentId]);
    await reallocateAll(conn, pay.plan_id);
    const ev = await syncAccess(conn, pay.plan_id, null);
    await audit(conn, adminId, 'INSTALLMENT_PAYMENT_VOID', 'INSTALLMENT_PAYMENT', paymentId, null,
      { amount: pay.amount, method: pay.method, receiptNo: pay.receipt_no }, { reason });
    return ev;
  });
  voidInstallmentReceipt(paymentId, reason).catch(() => {});
  notify(events).catch(() => {});
}

// ── Admin plan actions ──────────────────────────────────────────────────────

export async function changeDueDate(adminId: string, installmentId: string, newDate: string, note: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) throw new InstallmentError(400, 'BAD_DATE', 'Date must be YYYY-MM-DD.');
  const events = await withTx(async conn => {
    const inst = (await q(conn, 'SELECT * FROM installments WHERE id = ?', [installmentId]))[0];
    if (!inst) throw new InstallmentError(404, 'INSTALLMENT_NOT_FOUND', 'Installment not found.');
    await loadPlan(conn, inst.plan_id, true);
    await q(conn, `UPDATE installments SET original_due_date = COALESCE(original_due_date, due_date), due_date = ? WHERE id = ?`, [newDate, installmentId]);
    await audit(conn, adminId, 'INSTALLMENT_DUE_DATE_CHANGE', 'INSTALLMENT', installmentId, null, { dueDate: ymd(inst.due_date) }, { dueDate: newDate, note });
    return syncAccess(conn, inst.plan_id, adminId, 'admin_manual');
  });
  notify(events).catch(() => {});
}

export async function waiveInstallment(adminId: string, installmentId: string, note: string) {
  const events = await withTx(async conn => {
    const inst = (await q(conn, 'SELECT * FROM installments WHERE id = ?', [installmentId]))[0];
    if (!inst) throw new InstallmentError(404, 'INSTALLMENT_NOT_FOUND', 'Installment not found.');
    await loadPlan(conn, inst.plan_id, true);
    if (inst.status === 'paid') throw new InstallmentError(400, 'ALREADY_PAID', 'This installment is already paid.');
    await q(conn, `UPDATE installments SET status = 'waived' WHERE id = ?`, [installmentId]);
    await audit(conn, adminId, 'INSTALLMENT_WAIVE', 'INSTALLMENT', installmentId, null,
      { status: inst.status, owed: inst.amount - inst.paid_amount }, { status: 'waived', note });
    return syncAccess(conn, inst.plan_id, adminId, 'waiver');
  });
  notify(events).catch(() => {});
}

/**
 * Changes how many installments a plan has, for this one student. Paid and waived installments stay as
 * they are; everything still unpaid (including part-paid ones) is re-split evenly into the new count, and
 * money already received is placed again on the new schedule. Due dates start at `firstDueDate`, or at the
 * earliest unpaid installment's date, and then go month by month. Plan total never changes.
 */
async function respread(conn: PoolConnection, plan: any, newCount: number, firstDueDate: string | null) {
  const insts = await loadInstallments(conn, plan.id, true);
  const keep = insts.filter(i => i.status === 'paid' || i.status === 'waived');
  const open = insts.filter(i => i.status === 'due' || i.status === 'partial');
  if (open.length === 0) throw new InstallmentError(400, 'NOTHING_DUE', 'Nothing is left to pay on this plan.');
  const parts = newCount - keep.length;
  if (parts < 1) {
    throw new InstallmentError(400, 'BAD_COUNT', `${keep.length} installment(s) are already paid or waived, so the plan needs at least ${keep.length + 1}.`);
  }
  const openTotal = open.reduce((sum, i) => sum + Number(i.amount), 0);
  const start = firstDueDate || open.map(i => i.due_date).sort()[0];
  let rows: { amountPaise: number; dueDate: string }[];
  try {
    rows = parts === 1 ? [{ amountPaise: openTotal, dueDate: start }] : buildSchedule(openTotal, parts, start);
  } catch {
    throw new InstallmentError(400, 'PRICE_TOO_LOW', `The balance is too small to split into ${parts} installments.`);
  }

  // Take every allocation off the unpaid rows, drop them, renumber what stays, add the new rows, re-place the money.
  const openIds = open.map(i => i.id);
  await q(conn, `DELETE FROM installment_payment_allocations WHERE installment_id IN (?)`, [openIds]);
  await q(conn, `DELETE FROM installments WHERE id IN (?)`, [openIds]);
  await q(conn, `UPDATE installments SET seq_no = -seq_no WHERE plan_id = ?`, [plan.id]);
  let seq = 0;
  for (const k of [...keep].sort((a, b) => a.seq_no - b.seq_no)) {
    await q(conn, `UPDATE installments SET seq_no = ? WHERE id = ?`, [++seq, k.id]);
  }
  for (const r of rows) {
    await q(conn, `INSERT INTO installments (id, plan_id, seq_no, amount, due_date) VALUES (?, ?, ?, ?, ?)`,
      [uuidv4(), plan.id, ++seq, r.amountPaise, r.dueDate]);
  }
  await q(conn, `UPDATE installment_plans SET installment_count = ? WHERE id = ?`, [seq, plan.id]);
  await reallocateAll(conn, plan.id);
}

export async function reschedulePlan(adminId: string, planId: string, input: { installmentCount: number; firstDueDate?: string | null; note: string }) {
  const n = input.installmentCount;
  if (!Number.isInteger(n) || n < 1 || n > 36) throw new InstallmentError(400, 'BAD_COUNT', 'Installments must be between 1 and 36.');
  if (input.firstDueDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.firstDueDate)) throw new InstallmentError(400, 'BAD_DATE', 'Date must be YYYY-MM-DD.');
  const events = await withTx(async conn => {
    const plan = await loadPlan(conn, planId, true);
    if (!plan) throw new InstallmentError(404, 'PLAN_NOT_FOUND', 'Installment plan not found.');
    if (plan.status === 'cancelled' || plan.status === 'completed') throw new InstallmentError(400, 'PLAN_CLOSED', `This plan is ${plan.status}.`);
    const before = (await loadInstallments(conn, planId)).map(i => ({ seq: i.seq_no, amount: i.amount, paid: i.paid_amount, due: i.due_date, status: i.status }));
    await respread(conn, plan, n, input.firstDueDate || null);
    const after = (await loadInstallments(conn, planId)).map(i => ({ seq: i.seq_no, amount: i.amount, paid: i.paid_amount, due: i.due_date, status: i.status }));
    await audit(conn, adminId, 'INSTALLMENT_PLAN_RESCHEDULE', 'INSTALLMENT_PLAN', planId, plan.course_id,
      { installmentCount: plan.installment_count, schedule: before }, { installmentCount: after.length, schedule: after, note: input.note });
    return syncAccess(conn, planId, adminId, 'admin_manual');
  });
  notify(events).catch(() => {});
}

export async function adminSuspend(adminId: string, planId: string, note: string) {
  const events = await withTx(async conn => {
    const plan = await loadPlan(conn, planId, true);
    if (!plan) throw new InstallmentError(404, 'PLAN_NOT_FOUND', 'Installment plan not found.');
    const open = (await q(conn, `SELECT id FROM access_suspensions WHERE user_id = ? AND course_id = ? AND open_flag = 1`, [plan.user_id, plan.course_id]))[0];
    if (open) {
      await q(conn, `UPDATE access_suspensions SET reason = 'admin_manual', suspended_by = ? WHERE id = ?`, [adminId, open.id]);
    } else {
      await q(conn,
        `INSERT INTO access_suspensions (id, user_id, course_id, plan_id, reason, suspended_by, open_flag) VALUES (?, ?, ?, ?, 'admin_manual', ?, 1)`,
        [uuidv4(), plan.user_id, plan.course_id, planId, adminId]);
    }
    await audit(conn, adminId, 'ACCESS_SUSPEND_MANUAL', 'INSTALLMENT_PLAN', planId, plan.course_id, { status: plan.status }, { note });
    const ev = await syncAccess(conn, planId, adminId);
    return open ? ev : [{ kind: 'SUSPENDED', planId, userId: plan.user_id } as NotifyEvent, ...ev];
  });
  notify(events).catch(() => {});
}

export async function adminRestore(adminId: string, planId: string, note: string) {
  const events = await withTx(async conn => {
    const plan = await loadPlan(conn, planId, true);
    if (!plan) throw new InstallmentError(404, 'PLAN_NOT_FOUND', 'Installment plan not found.');
    const open = (await q(conn, `SELECT * FROM access_suspensions WHERE user_id = ? AND course_id = ? AND open_flag = 1`, [plan.user_id, plan.course_id]))[0];
    if (open) {
      await q(conn, `UPDATE access_suspensions SET restored_at = NOW(3), restored_by = ?, restore_reason = 'admin_manual', open_flag = NULL WHERE id = ?`, [adminId, open.id]);
    }
    await audit(conn, adminId, 'ACCESS_RESTORE_MANUAL', 'INSTALLMENT_PLAN', planId, plan.course_id, { status: plan.status }, { note });
    const ev = await syncAccess(conn, planId, adminId, 'admin_manual');
    // Still overdue? syncAccess suspended it again. Tell the admin instead of pretending.
    const after = await loadPlan(conn, planId);
    if (after.status === 'suspended') {
      throw new InstallmentError(400, 'STILL_OVERDUE', 'An installment is more than 7 days overdue. Change its due date, record a payment or waive it first.');
    }
    return open ? [{ kind: 'RESTORED', planId, userId: plan.user_id } as NotifyEvent, ...ev.filter(e => e.kind !== 'RESTORED')] : ev;
  });
  notify(events).catch(() => {});
}

export async function grantAccessOverride(adminId: string, planId: string, note: string) {
  const events = await withTx(async conn => {
    const plan = await loadPlan(conn, planId, true);
    if (!plan) throw new InstallmentError(404, 'PLAN_NOT_FOUND', 'Installment plan not found.');
    await q(conn, `UPDATE installment_plans SET access_override = 1 WHERE id = ?`, [planId]);
    await audit(conn, adminId, 'INSTALLMENT_ACCESS_OVERRIDE', 'INSTALLMENT_PLAN', planId, plan.course_id, { access_override: plan.access_override }, { access_override: 1, note });
    return syncAccess(conn, planId, null);
  });
  notify(events).catch(() => {});
}

export async function cancelPlan(adminId: string, planId: string, note: string) {
  await withTx(async conn => {
    const plan = await loadPlan(conn, planId, true);
    if (!plan) throw new InstallmentError(404, 'PLAN_NOT_FOUND', 'Installment plan not found.');
    await q(conn, `UPDATE installment_plans SET status = 'cancelled', open_flag = NULL WHERE id = ?`, [planId]);
    await q(conn, `UPDATE installments SET status = 'cancelled' WHERE plan_id = ? AND status IN ('due','partial')`, [planId]);
    await audit(conn, adminId, 'INSTALLMENT_PLAN_CANCEL', 'INSTALLMENT_PLAN', planId, plan.course_id, { status: plan.status }, { status: 'cancelled', note });
    await syncAccess(conn, planId, adminId);
  });
}

/** Re-checks every open plan (cron). Returns the events; reminders are sent by the cron. */
export async function syncAllOpenPlans(): Promise<NotifyEvent[]> {
  await requireSchema();
  const plans = await q(null, `SELECT id FROM installment_plans WHERE status IN ('active','suspended')`);
  const all: NotifyEvent[] = [];
  for (const p of plans) {
    try {
      all.push(...await withTx(conn => syncAccess(conn, p.id, null)));
    } catch (e: any) {
      console.error('[Installments] sync failed for plan', p.id, e?.message);
    }
  }
  return all;
}

// ── Offline students ────────────────────────────────────────────────────────

export async function findOrCreateOfflineStudent(adminId: string, input: { fullName: string; email: string; mobile?: string | null }) {
  await requireSchema();
  const email = input.email.trim().toLowerCase();
  const mobile = input.mobile?.replace(/\D/g, '').slice(-10) || null;
  const byEmail = (await q(null, 'SELECT id, fullName, email, mobile FROM users WHERE LOWER(email) = ? LIMIT 1', [email]))[0];
  if (byEmail) return { user: byEmail, created: false };
  if (mobile) {
    const byMobile = (await q(null, 'SELECT id, fullName, email, mobile FROM users WHERE mobile = ? LIMIT 1', [mobile]))[0];
    if (byMobile) {
      throw new InstallmentError(409, 'MOBILE_TAKEN', `This mobile number belongs to another account (${byMobile.email}). Use that email instead.`);
    }
  }
  const { authDB } = await import('../db');
  const id = uuidv4();
  await authDB.createUser({
    id, fullName: input.fullName.trim(), email, mobile: mobile || undefined, role: 'student',
    isEmailVerified: false, isActive: true,
  } as any);
  await q(null, `UPDATE users SET accountSource = 'admin_offline', createdBy = ? WHERE id = ?`, [adminId, id]);
  return { user: { id, fullName: input.fullName.trim(), email, mobile }, created: true };
}

// ── Reads ───────────────────────────────────────────────────────────────────

async function planDetail(planId: string, forAdmin: boolean) {
  const plan = await loadPlan(null, planId);
  if (!plan) return null;
  const installments = await loadInstallments(null, planId);
  const payments = await q(null,
    `SELECT id, amount, method, status, receipt_no, reference_no, received_on, captured_at, created_at, note, source,
            voided_at, void_reason${forAdmin ? ', collected_by, voided_by, razorpay_order_id, razorpay_payment_id' : ''}
       FROM installment_payments WHERE plan_id = ? AND status IN ('captured','voided'${forAdmin ? ",'failed','refunded'" : ''})
      ORDER BY created_at DESC`, [planId]);
  const allocations = await q(null,
    `SELECT a.payment_id, a.installment_id, a.amount FROM installment_payment_allocations a
       JOIN installment_payments p ON p.id = a.payment_id WHERE p.plan_id = ?`, [planId]);
  const bal = await planBalance(null, planId);
  const today = istToday();
  const next = installments.find(i => i.status === 'due' || i.status === 'partial');
  const suspension = (await q(null,
    `SELECT reason, suspended_at FROM access_suspensions WHERE user_id = ? AND course_id = ? AND open_flag = 1`, [plan.user_id, plan.course_id]))[0] || null;
  return {
    id: plan.id, userId: plan.user_id, itemType: plan.item_type, itemId: plan.course_id, itemTitle: plan.item_title,
    status: plan.status, paymentMode: plan.payment_mode, totalAmount: Number(plan.total_amount), installmentCount: plan.installment_count,
    startDate: ymd(plan.start_date), createdAt: plan.created_at, createdBy: forAdmin ? plan.created_by : undefined,
    accessOverride: Boolean(plan.access_override), policyVersion: plan.policy_version, consentMethod: plan.consent_method,
    paid: bal.paid, waived: bal.waived, balance: bal.balance,
    nextDue: next ? { installmentId: next.id, seqNo: next.seq_no, dueDate: next.due_date, amountDue: next.amount - next.paid_amount, overdueDays: Math.max(0, Math.round((Date.parse(today) - Date.parse(next.due_date)) / 86400000)) } : null,
    suspension: suspension ? { reason: suspension.reason, since: suspension.suspended_at } : null,
    installments: installments.map(i => ({
      id: i.id, seqNo: i.seq_no, amount: i.amount, paidAmount: i.paid_amount, dueDate: i.due_date, originalDueDate: i.original_due_date,
      status: i.status, paidAt: i.paid_at,
    })),
    payments: payments.map(p => ({
      id: p.id, amount: p.amount, method: p.method, status: p.status, receiptNo: p.receipt_no, referenceNo: p.reference_no,
      receivedOn: ymd(p.received_on), capturedAt: p.captured_at, note: p.note, source: p.source, voidedAt: p.voided_at, voidReason: p.void_reason,
      ...(forAdmin ? { collectedBy: p.collected_by, voidedBy: p.voided_by, razorpayOrderId: p.razorpay_order_id, razorpayPaymentId: p.razorpay_payment_id } : {}),
      allocations: allocations.filter(a => a.payment_id === p.id).map(a => ({ installmentId: a.installment_id, amount: a.amount })),
    })),
  };
}

export async function getMyPlans(userId: string) {
  await requireSchema();
  const rows = await q(null, `SELECT id FROM installment_plans WHERE user_id = ? AND status <> 'cancelled' ORDER BY created_at DESC`, [userId]);
  return Promise.all(rows.map(r => planDetail(r.id, false)));
}

export async function getPlanForUser(userId: string, planId: string) {
  await requireSchema();
  const d = await planDetail(planId, false);
  if (!d || d.userId !== userId) throw new InstallmentError(404, 'PLAN_NOT_FOUND', 'Installment plan not found.');
  return d;
}

export async function getPlanForAdmin(planId: string) {
  await requireSchema();
  const d = await planDetail(planId, true);
  if (!d) throw new InstallmentError(404, 'PLAN_NOT_FOUND', 'Installment plan not found.');
  const user = (await q(null, 'SELECT id, fullName, email, mobile, rollNumber FROM users WHERE id = ?', [d.userId]))[0] || null;
  const reminders = await q(null,
    `SELECT r.reminder_type, r.channel, r.status, r.sent_at, r.error, i.seq_no FROM reminder_log r
       JOIN installments i ON i.id = r.installment_id WHERE i.plan_id = ? ORDER BY r.sent_at DESC LIMIT 100`, [planId]);
  const auditRows = await q(null,
    `SELECT l.action, l.entity_type, l.entity_id, l.old_value, l.new_value, l.created_at, l.admin_id, u.fullName AS admin_name
       FROM admin_audit_logs l LEFT JOIN users u ON u.id = l.admin_id
      WHERE l.entity_id = ? OR l.entity_id IN (SELECT id FROM installments WHERE plan_id = ?)
         OR l.entity_id IN (SELECT id FROM installment_payments WHERE plan_id = ?)
      ORDER BY l.created_at DESC LIMIT 200`, [planId, planId, planId]);
  const suspensions = await q(null,
    `SELECT reason, suspended_at, suspended_by, restored_at, restored_by, restore_reason FROM access_suspensions WHERE plan_id = ? OR (user_id = ? AND course_id = ?) ORDER BY suspended_at DESC`,
    [planId, d.userId, d.itemId]);
  return { ...d, user, reminders, audit: auditRows, suspensions };
}

export async function listPlansForAdmin(filter: { status?: string; itemId?: string; q?: string; dueWithinDays?: number; overdue?: boolean; mode?: string; page?: number; pageSize?: number }) {
  await requireSchema();
  const where: string[] = ['1=1'];
  const params: any[] = [];
  if (filter.status) { where.push('p.status = ?'); params.push(filter.status); }
  if (filter.itemId) { where.push('p.course_id = ?'); params.push(filter.itemId); }
  if (filter.mode) { where.push('p.payment_mode = ?'); params.push(filter.mode); }
  if (filter.q) {
    where.push('(u.fullName LIKE ? OR u.email LIKE ? OR u.mobile LIKE ? OR u.rollNumber LIKE ?)');
    const like = `%${filter.q}%`; params.push(like, like, like, like);
  }
  const today = istToday();
  if (filter.overdue) {
    where.push(`EXISTS (SELECT 1 FROM installments i WHERE i.plan_id = p.id AND i.status IN ('due','partial') AND i.due_date < ?)`); params.push(today);
  }
  if (filter.dueWithinDays != null) {
    where.push(`EXISTS (SELECT 1 FROM installments i WHERE i.plan_id = p.id AND i.status IN ('due','partial') AND i.due_date BETWEEN ? AND ? + INTERVAL ? DAY)`);
    params.push(today, today, filter.dueWithinDays);
  }
  const pageSize = Math.min(Math.max(filter.pageSize || 50, 1), 200);
  const page = Math.max(filter.page || 1, 1);
  const rows = await q(null,
    `SELECT p.id, p.user_id, p.item_type, p.course_id, p.item_title, p.status, p.payment_mode, p.total_amount, p.installment_count, p.created_at,
            u.fullName, u.email, u.mobile, u.rollNumber,
            (SELECT COALESCE(SUM(amount),0) FROM installment_payments x WHERE x.plan_id = p.id AND x.status = 'captured') AS paid,
            (SELECT MIN(due_date) FROM installments i WHERE i.plan_id = p.id AND i.status IN ('due','partial')) AS next_due,
            (SELECT amount - paid_amount FROM installments i WHERE i.plan_id = p.id AND i.status IN ('due','partial') ORDER BY seq_no LIMIT 1) AS next_amount
       FROM installment_plans p LEFT JOIN users u ON u.id = p.user_id
      WHERE ${where.join(' AND ')}
      ORDER BY (p.status = 'suspended') DESC, next_due IS NULL, next_due, p.created_at DESC
      LIMIT ? OFFSET ?`, [...params, pageSize, (page - 1) * pageSize]);
  const summary = (await q(null,
    `SELECT
       (SELECT COUNT(*) FROM installments i JOIN installment_plans p ON p.id = i.plan_id WHERE p.status IN ('active','suspended') AND i.status IN ('due','partial') AND i.due_date = ?) AS due_today,
       (SELECT COUNT(DISTINCT i.plan_id) FROM installments i JOIN installment_plans p ON p.id = i.plan_id WHERE p.status IN ('active','suspended') AND i.status IN ('due','partial') AND i.due_date < ?) AS overdue_plans,
       (SELECT COUNT(*) FROM installment_plans WHERE status = 'suspended') AS suspended,
       (SELECT COALESCE(SUM(amount),0) FROM installment_payments WHERE status = 'captured' AND received_on >= DATE_FORMAT(?, '%Y-%m-01')) AS collected_this_month,
       (SELECT COALESCE(SUM(i.amount - i.paid_amount),0) FROM installments i JOIN installment_plans p ON p.id = i.plan_id WHERE p.status IN ('active','suspended') AND i.status IN ('due','partial')) AS outstanding`,
    [today, today, today]))[0];
  return {
    summary: Object.fromEntries(Object.entries(summary).map(([k, v]) => [k, Number(v)])),
    page, pageSize,
    plans: rows.map(r => ({
      id: r.id, userId: r.user_id, student: { fullName: r.fullName, email: r.email, mobile: r.mobile, rollNumber: r.rollNumber },
      itemType: r.item_type, itemId: r.course_id, itemTitle: r.item_title, status: r.status, paymentMode: r.payment_mode,
      totalAmount: Number(r.total_amount), paid: Number(r.paid), balance: Number(r.total_amount) - Number(r.paid),
      installmentCount: r.installment_count, nextDue: r.next_due ? ymd(r.next_due) : null, nextAmount: r.next_amount != null ? Number(r.next_amount) : null,
      createdAt: r.created_at,
    })),
  };
}

export async function paymentReport(filter: { from: string; to: string; method?: string }) {
  await requireSchema();
  const params: any[] = [filter.from, filter.to];
  let methodSql = '';
  if (filter.method) { methodSql = ' AND x.method = ?'; params.push(filter.method); }
  const rows = await q(null,
    `SELECT x.id, x.amount, x.method, x.status, x.receipt_no, x.reference_no, x.received_on, x.captured_at, x.note,
            x.razorpay_payment_id, p.item_title, p.id AS plan_id, u.fullName, u.email, u.mobile, c.fullName AS collected_by_name
       FROM installment_payments x
       JOIN installment_plans p ON p.id = x.plan_id
       LEFT JOIN users u ON u.id = x.user_id
       LEFT JOIN users c ON c.id = x.collected_by
      WHERE x.status IN ('captured','voided') AND x.received_on BETWEEN ? AND ?${methodSql}
      ORDER BY x.received_on DESC, x.captured_at DESC`, params);
  const totals: Record<string, number> = {};
  for (const r of rows) if (r.status === 'captured') totals[r.method] = (totals[r.method] || 0) + Number(r.amount);
  return {
    totals,
    grandTotal: Object.values(totals).reduce((a, b) => a + b, 0),
    rows: rows.map(r => ({ ...r, amount: Number(r.amount), received_on: ymd(r.received_on) })),
  };
}

/** Receipt data for printing (design comes later). Students may only read their own. */
export async function getReceipt(paymentId: string, userId?: string) {
  await requireSchema();
  const r = (await q(null,
    `SELECT x.*, p.item_title, p.total_amount, u.fullName, u.email, u.mobile, u.rollNumber
       FROM installment_payments x JOIN installment_plans p ON p.id = x.plan_id LEFT JOIN users u ON u.id = x.user_id
      WHERE x.id = ? AND x.status IN ('captured','voided')`, [paymentId]))[0];
  if (!r || (userId && r.user_id !== userId)) throw new InstallmentError(404, 'RECEIPT_NOT_FOUND', 'Receipt not found.');
  const bal = await planBalance(null, r.plan_id);
  const alloc = await q(null,
    `SELECT i.seq_no, a.amount FROM installment_payment_allocations a JOIN installments i ON i.id = a.installment_id WHERE a.payment_id = ? ORDER BY i.seq_no`, [paymentId]);
  return {
    receiptNo: r.receipt_no, status: r.status, date: ymd(r.received_on), amount: Number(r.amount), method: r.method,
    referenceNo: r.reference_no, razorpayPaymentId: r.razorpay_payment_id,
    student: { fullName: r.fullName, email: r.email, mobile: r.mobile, rollNumber: r.rollNumber },
    program: r.item_title, programFee: Number(r.total_amount), paidToDate: bal.paid, balance: bal.balance,
    appliedTo: alloc.map(a => ({ installment: a.seq_no, amount: Number(a.amount) })),
  };
}

/** For the course lock screen: is this user's access to an item suspended, and what is due? */
export async function getSuspensionInfo(userId: string, itemId: string) {
  if (!(await isInstallmentSchemaReady())) return null;
  const item = await getInstallmentItem(itemId);
  const ids = item?.targetIds || [itemId];
  const plan = (await q(null,
    `SELECT id FROM installment_plans WHERE user_id = ? AND course_id IN (?) AND status = 'suspended' LIMIT 1`, [userId, ids]))[0];
  if (!plan) return null;
  const d = await planDetail(plan.id, false);
  return d ? { planId: d.id, reason: d.suspension?.reason || 'installment_overdue', nextDue: d.nextDue, balance: d.balance } : null;
}

export { lmsDB };

// ── Webhook ─────────────────────────────────────────────────────────────────

/** Razorpay webhook for an installment order (notes.kind === 'installment'). Signature is checked by the caller. */
export async function handleInstallmentWebhook(event: any, eventId?: string | null): Promise<string> {
  if (!(await isInstallmentSchemaReady())) return 'not-ready';
  const type = String(event?.event || '');
  const pay = event?.payload?.payment?.entity;
  const orderId = pay?.order_id || event?.payload?.order?.entity?.id;
  if (eventId) {
    try {
      await q(null, `INSERT INTO razorpay_webhook_events (event_id, event_type, entity_id) VALUES (?, ?, ?)`, [String(eventId).slice(0, 64), type.slice(0, 50), pay?.id || orderId || null]);
    } catch (e: any) {
      if (e?.code === 'ER_DUP_ENTRY') {
        const prev = (await q(null, `SELECT result FROM razorpay_webhook_events WHERE event_id = ?`, [eventId]))[0];
        if (prev?.result !== 'error') return 'duplicate';
      } else throw e;
    }
  }
  let result = 'ignored';
  try {
    if ((type === 'payment.captured' || type === 'order.paid') && orderId && pay?.id) {
      const r = await applyRazorpayPayment(orderId, pay.id, 'webhook');
      result = r.alreadyApplied ? 'already-applied' : 'processed';
    } else if (type === 'payment.failed' && orderId) {
      await markOnlinePaymentFailed(orderId, pay?.error_description || pay?.error_reason || 'failed');
      result = 'failed-recorded';
    }
  } catch (e: any) {
    result = 'error';
    if (eventId) await q(null, `UPDATE razorpay_webhook_events SET processed_at = NOW(3), result = 'error' WHERE event_id = ?`, [eventId]).catch(() => {});
    // An unknown order is not worth a retry storm; real errors are retried by Razorpay.
    if (e instanceof InstallmentError && (e.code === 'ORDER_NOT_FOUND' || e.code === 'PAYMENT_MISMATCH')) {
      console.warn('[Installments webhook]', e.code, orderId);
      return e.code;
    }
    throw e;
  }
  if (eventId) await q(null, `UPDATE razorpay_webhook_events SET processed_at = NOW(3), result = ? WHERE event_id = ?`, [result, eventId]).catch(() => {});
  return result;
}
