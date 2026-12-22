// Student + admin notifications for installments: email, in-app (user_notifications) and the admin
// Telegram channel. Reminders are de-duplicated through reminder_log's unique key, so a cron that runs
// twice (two pm2 instances, a restart) never sends the same reminder twice.

import { v4 as uuidv4 } from 'uuid';
import { mysqlPool } from '../db';
import { sendSimpleEmail } from './email';
import { alertService } from './alertService';
import { rupees, ReminderType, GRACE_DAYS } from './installmentMath';

export type NotifyEvent =
  | { kind: 'PAYMENT_RECEIVED'; planId: string; userId: string; paymentId: string; amount: number; receiptNo: string; method: string }
  | { kind: 'ACCESS_GRANTED'; planId: string; userId: string }
  | { kind: 'SUSPENDED'; planId: string; userId: string; installmentId?: string }
  | { kind: 'RESTORED'; planId: string; userId: string };

const SITE = (() => {
  const url = process.env.FRONTEND_URL || '';
  return url.startsWith('https://') ? url.replace(/\/$/, '') : 'https://finalattemptias.com';
})();
const DASHBOARD_URL = `${SITE}/student/dashboard#installments`;
const ADMIN_URL = `${SITE}/admin?tab=Installments`;

async function q(sql: string, params: any[] = []): Promise<any[]> {
  if (!mysqlPool) return [];
  const [rows] = await mysqlPool.query(sql, params);
  return rows as any[];
}

async function planContext(planId: string) {
  const rows = await q(
    `SELECT p.id, p.item_title, p.user_id, p.total_amount, u.fullName, u.email, u.mobile,
            (SELECT COALESCE(SUM(amount),0) FROM installment_payments x WHERE x.plan_id = p.id AND x.status = 'captured') AS paid
       FROM installment_plans p LEFT JOIN users u ON u.id = p.user_id WHERE p.id = ?`, [planId]);
  const r = rows[0];
  if (!r) return null;
  return { ...r, paid: Number(r.paid), balance: Number(r.total_amount) - Number(r.paid) };
}

export async function addInAppNotification(n: {
  userId: string | null; audience: 'student' | 'admin'; type: string; title: string; message: string; actionUrl?: string; refId?: string;
}) {
  await q(
    `INSERT INTO user_notifications (id, user_id, audience, type, title, message, action_url, ref_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [uuidv4(), n.userId, n.audience, n.type, n.title.slice(0, 255), n.message, n.actionUrl || null, n.refId || null]);
}

async function safeEmail(to: string | null | undefined, subject: string, heading: string, lines: string[], action?: { label: string; url: string }) {
  if (!to) return { ok: false, error: 'no email' };
  try {
    await sendSimpleEmail({ to, subject, heading, lines, action });
    return { ok: true };
  } catch (e: any) {
    console.warn('[InstallmentNotify] email failed:', e?.message);
    return { ok: false, error: String(e?.message || e).slice(0, 250) };
  }
}

/** Notifications right after a payment / access change (called after the transaction commits). */
export async function notify(events: { kind: string; [k: string]: any }[]) {
  for (const ev of events as NotifyEvent[]) {
    const ctx = await planContext(ev.planId);
    if (!ctx) continue;
    const name = ctx.fullName || 'Student';
    if (ev.kind === 'PAYMENT_RECEIVED') {
      const msg = `${rupees(ev.amount)} mil gaye (${ctx.item_title}). Receipt: ${ev.receiptNo}. Ab tak ${rupees(ctx.paid)} jama, baki ${rupees(ctx.balance)}.`;
      await addInAppNotification({ userId: ctx.user_id, audience: 'student', type: 'PAYMENT_RECEIVED', title: 'Payment received', message: msg, actionUrl: DASHBOARD_URL, refId: ev.paymentId });
      await safeEmail(ctx.email, `[Final Attempt] Payment received — ${rupees(ev.amount)} (${ev.receiptNo})`, 'Payment received', [
        `Namaste ${name},`,
        `Humein ${ctx.item_title} ke liye ${rupees(ev.amount)} mil gaye hain. Receipt number: ${ev.receiptNo}.`,
        `Ab tak jama: ${rupees(ctx.paid)}. Baki: ${rupees(ctx.balance)}.`,
        `We have received ${rupees(ev.amount)} for ${ctx.item_title}. Paid so far ${rupees(ctx.paid)}, balance ${rupees(ctx.balance)}.`,
      ], { label: 'View installments', url: DASHBOARD_URL });
      await addInAppNotification({ userId: null, audience: 'admin', type: 'PAYMENT_RECEIVED', title: `${name}: ${rupees(ev.amount)} received`,
        message: `${ctx.item_title} · ${ev.method} · ${ev.receiptNo} · balance ${rupees(ctx.balance)}`, actionUrl: ADMIN_URL, refId: ev.planId });
      alertService.notifyPaymentSuccess({ studentName: name, studentEmail: ctx.email, courseTitle: `${ctx.item_title} (installment)`, amount: ev.amount, orderId: ev.receiptNo }).catch(() => {});
    } else if (ev.kind === 'ACCESS_GRANTED') {
      await addInAppNotification({ userId: ctx.user_id, audience: 'student', type: 'ACCESS_GRANTED', title: 'Course access active',
        message: `${ctx.item_title} ab aapke account mein khul gaya hai.`, actionUrl: DASHBOARD_URL, refId: ev.planId });
    } else if (ev.kind === 'SUSPENDED') {
      await addInAppNotification({ userId: ctx.user_id, audience: 'student', type: 'ACCESS_SUSPENDED', title: 'Access paused: installment overdue',
        message: `${ctx.item_title} ka access ruk gaya hai kyunki kist ${GRACE_DAYS} din se zyada baki hai. Baki ${rupees(ctx.balance)}. Payment karte hi access wapas khul jayega; aapka progress safe hai.`,
        actionUrl: DASHBOARD_URL, refId: ev.planId });
      await safeEmail(ctx.email, `[Final Attempt] Access paused — ${ctx.item_title}`, 'Course access paused', [
        `Namaste ${name},`,
        `${ctx.item_title} ki kist ${GRACE_DAYS} din se zyada baki hone ki wajah se access abhi ruk gaya hai.`,
        `Payment karte hi access apne-aap wapas khul jayega. Aapka progress, notes aur test results safe hain.`,
        `Your access is paused because an installment is more than ${GRACE_DAYS} days overdue. Pay to restore it instantly; your progress is safe.`,
      ], { label: 'Pay now', url: DASHBOARD_URL });
      await addInAppNotification({ userId: null, audience: 'admin', type: 'ACCESS_SUSPENDED', title: `Suspended: ${name}`,
        message: `${ctx.item_title} · baki ${rupees(ctx.balance)} · ${ctx.mobile || ctx.email}`, actionUrl: ADMIN_URL, refId: ev.planId });
      alertService.notifyAdminText(`⛔ *Access suspended*\n👤 ${name} (${ctx.mobile || ctx.email})\n🎓 ${ctx.item_title}\n💵 Baki: ${rupees(ctx.balance)}`, 'INSTALLMENT_SUSPENDED', { planId: ev.planId }).catch(() => {});
    } else if (ev.kind === 'RESTORED') {
      await addInAppNotification({ userId: ctx.user_id, audience: 'student', type: 'ACCESS_RESTORED', title: 'Access restored',
        message: `${ctx.item_title} ka access wapas chalu ho gaya hai.`, actionUrl: DASHBOARD_URL, refId: ev.planId });
      await safeEmail(ctx.email, `[Final Attempt] Access restored — ${ctx.item_title}`, 'Course access restored', [
        `Namaste ${name},`, `${ctx.item_title} ka access wapas chalu ho gaya hai. Wahi se padhai shuru karein jahan chhodi thi.`,
      ], { label: 'Open dashboard', url: DASHBOARD_URL });
      await addInAppNotification({ userId: null, audience: 'admin', type: 'ACCESS_RESTORED', title: `Restored: ${name}`,
        message: ctx.item_title, actionUrl: ADMIN_URL, refId: ev.planId });
    }
  }
}

const REMINDER_COPY: Record<ReminderType, (amt: string, date: string, title: string) => { title: string; hi: string; en: string }> = {
  D_MINUS_5: (a, d, t) => ({ title: `Installment due on ${d}`, hi: `${t} ki agli kist ${a} ${d} ko due hai (5 din baki).`, en: `Your next installment of ${a} for ${t} is due on ${d}.` }),
  D_MINUS_1: (a, d, t) => ({ title: 'Installment due tomorrow', hi: `${t} ki kist ${a} kal (${d}) due hai.`, en: `Your installment of ${a} for ${t} is due tomorrow (${d}).` }),
  D_DUE: (a, d, t) => ({ title: 'Installment due today', hi: `${t} ki kist ${a} aaj due hai.`, en: `Your installment of ${a} for ${t} is due today.` }),
  D_PLUS_2: (a, d, t) => ({ title: 'Installment overdue', hi: `${t} ki kist ${a} 2 din se baki hai. ${GRACE_DAYS} din ke baad access ruk jayega.`, en: `Your installment of ${a} for ${t} is 2 days overdue. Access pauses after ${GRACE_DAYS} days.` }),
  D_PLUS_5: (a, d, t) => ({ title: 'Access pauses in 2 days', hi: `${t} ki kist ${a} 5 din se baki hai. 2 din mein access ruk jayega.`, en: `Your installment of ${a} for ${t} is 5 days overdue. Access pauses in 2 days.` }),
};

/** Claims a reminder slot; false if it was already sent (unique key). */
async function claim(installmentId: string, type: string, channel: 'email' | 'in_app' | 'admin', dueDate: string): Promise<number | null> {
  try {
    const [res]: any = await (mysqlPool as any).query(
      `INSERT INTO reminder_log (installment_id, reminder_type, channel, due_date_snapshot, status) VALUES (?, ?, ?, ?, 'pending')`,
      [installmentId, type, channel, dueDate]);
    return res.insertId;
  } catch (e: any) {
    if (e?.code === 'ER_DUP_ENTRY') return null;
    throw e;
  }
}

async function finish(id: number, ok: boolean, error?: string) {
  await q(`UPDATE reminder_log SET status = ?, error = ? WHERE id = ?`, [ok ? 'sent' : 'failed', error || null, id]);
}

/** Sends one reminder stage for one installment to the student (email + in-app). */
export async function sendStudentReminder(inst: { id: string; plan_id: string; due_date: string; amount: number; paid_amount: number }, stage: ReminderType | 'MANUAL', snapshot?: string) {
  const ctx = await planContext(inst.plan_id);
  if (!ctx) return { sent: false };
  const owed = rupees(inst.amount - inst.paid_amount);
  const copy = REMINDER_COPY[stage === 'MANUAL' ? 'D_DUE' : stage](owed, inst.due_date, ctx.item_title);
  const key = snapshot || inst.due_date;
  let sent = false;
  const inApp = await claim(inst.id, stage, 'in_app', key);
  if (inApp) {
    await addInAppNotification({ userId: ctx.user_id, audience: 'student', type: `INSTALLMENT_${stage}`, title: copy.title, message: `${copy.hi} ${copy.en}`, actionUrl: DASHBOARD_URL, refId: inst.id });
    await finish(inApp, true);
    sent = true;
  }
  const mail = await claim(inst.id, stage, 'email', key);
  if (mail) {
    const r = await safeEmail(ctx.email, `[Final Attempt] ${copy.title} — ${owed}`, copy.title,
      [`Namaste ${ctx.fullName || 'Student'},`, copy.hi, copy.en, `Kul baki: ${rupees(ctx.balance)}.`], { label: 'Pay now', url: DASHBOARD_URL });
    await finish(mail, r.ok, r.error);
    sent = sent || r.ok;
  }
  return { sent, student: ctx.fullName, mobile: ctx.mobile, email: ctx.email, title: ctx.item_title, owed };
}

/** Admin side of a reminder stage (in-app, once per stage per installment). */
export async function sendAdminReminder(inst: { id: string; plan_id: string; due_date: string; amount: number; paid_amount: number }, stage: ReminderType) {
  if (stage !== 'D_PLUS_2' && stage !== 'D_PLUS_5') return; // admin hears about due-soon in the daily summary
  const ctx = await planContext(inst.plan_id);
  if (!ctx) return;
  const slot = await claim(inst.id, stage, 'admin', inst.due_date);
  if (!slot) return;
  const owed = rupees(inst.amount - inst.paid_amount);
  await addInAppNotification({
    userId: null, audience: 'admin', type: `INSTALLMENT_${stage}`,
    title: stage === 'D_PLUS_5' ? `Suspends in 2 days: ${ctx.fullName}` : `Overdue: ${ctx.fullName}`,
    message: `${ctx.item_title} · ${owed} · due ${inst.due_date} · ${ctx.mobile || ctx.email}`, actionUrl: ADMIN_URL, refId: inst.plan_id,
  });
  await finish(slot, true);
}

export async function sendAdminDailySummary(summary: { dueToday: any[]; overdue: any[]; suspendSoon: any[]; suspendedToday: number; collectedYesterday: number; dueWeek: number }) {
  const lines = [
    `📋 *Installments — daily summary*`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `📅 Aaj due: ${summary.dueToday.length}`,
    ...summary.dueToday.slice(0, 15).map(r => `   • ${r.fullName} (${r.mobile || r.email}) — ${rupees(r.owed)} · ${r.item_title}`),
    `⚠️ Overdue: ${summary.overdue.length}`,
    `⏳ 2 din mein suspend: ${summary.suspendSoon.length}`,
    ...summary.suspendSoon.slice(0, 15).map(r => `   • ${r.fullName} (${r.mobile || r.email}) — ${rupees(r.owed)}`),
    `⛔ Aaj suspend hue: ${summary.suspendedToday}`,
    `📆 Agle 7 din mein due: ${summary.dueWeek}`,
    `💰 Kal ka collection: ${rupees(summary.collectedYesterday)}`,
  ];
  await alertService.notifyAdminText(lines.join('\n'), 'INSTALLMENT_DAILY_SUMMARY', summary);
  await addInAppNotification({
    userId: null, audience: 'admin', type: 'INSTALLMENT_DAILY_SUMMARY', title: 'Installments: daily summary',
    message: `Aaj due ${summary.dueToday.length} · overdue ${summary.overdue.length} · 2 din mein suspend ${summary.suspendSoon.length} · aaj suspend ${summary.suspendedToday} · kal collection ${rupees(summary.collectedYesterday)}`,
    actionUrl: ADMIN_URL,
  });
  const adminEmail = process.env.INSTALLMENT_ADMIN_EMAIL || process.env.ZOHO_EMAIL;
  if (adminEmail) {
    await safeEmail(adminEmail, `[Final Attempt] Installments summary — ${summary.dueToday.length} due today, ${summary.overdue.length} overdue`,
      'Installments: daily summary', lines.slice(2).map(l => l.replace(/\*/g, '')), { label: 'Open admin', url: ADMIN_URL });
  }
}

// ── Reads for the notification bell ─────────────────────────────────────────

export async function listNotifications(audience: 'student' | 'admin', userId: string | null, limit = 30) {
  const rows = audience === 'student'
    ? await q(`SELECT * FROM user_notifications WHERE audience = 'student' AND user_id = ? ORDER BY created_at DESC LIMIT ?`, [userId, limit])
    : await q(`SELECT * FROM user_notifications WHERE audience = 'admin' ORDER BY created_at DESC LIMIT ?`, [limit]);
  const unread = audience === 'student'
    ? await q(`SELECT COUNT(*) AS n FROM user_notifications WHERE audience = 'student' AND user_id = ? AND read_at IS NULL`, [userId])
    : await q(`SELECT COUNT(*) AS n FROM user_notifications WHERE audience = 'admin' AND read_at IS NULL`);
  return {
    unread: Number(unread[0]?.n || 0),
    items: rows.map(r => ({ id: r.id, type: r.type, title: r.title, message: r.message, actionUrl: r.action_url, read: Boolean(r.read_at), createdAt: r.created_at })),
  };
}

export async function markNotificationsRead(audience: 'student' | 'admin', userId: string | null, id?: string) {
  if (audience === 'student') {
    await q(`UPDATE user_notifications SET read_at = NOW(3) WHERE audience = 'student' AND user_id = ? AND read_at IS NULL${id ? ' AND id = ?' : ''}`, id ? [userId, id] : [userId]);
  } else {
    await q(`UPDATE user_notifications SET read_at = NOW(3) WHERE audience = 'admin' AND read_at IS NULL${id ? ' AND id = ?' : ''}`, id ? [id] : []);
  }
}
