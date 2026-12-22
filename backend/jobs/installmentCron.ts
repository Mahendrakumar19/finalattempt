// Daily installment job: suspends plans 7+ days overdue, sends the −5/−1/0/+2/+5 reminders to
// students and admins, and the admin daily summary.
// Runs only when INSTALLMENT_CRON=on (set it on the server only: a laptop pointed at the live
// database must never send reminders or suspend students). A MySQL named lock plus reminder_log's
// unique key make it safe when several processes run it.

import { mysqlPool } from '../db';
import { istToday, addDays, reminderStage } from '../services/installmentMath';
import { isInstallmentSchemaReady, syncAllOpenPlans } from '../services/installmentService';
import { notify, sendStudentReminder, sendAdminReminder, sendAdminDailySummary } from '../services/installmentNotify';

const LOCK_NAME = 'fa_installment_cron';
const RUN_FROM_HOUR_IST = 9;

function hourIst(): number {
  return Number(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }));
}

async function q(sql: string, params: any[] = []): Promise<any[]> {
  const [rows] = await (mysqlPool as any).query(sql, params);
  return rows as any[];
}

/** The summary is sent once a day: reminder_log's unique key is the "already sent today" flag. */
async function claimDailySummary(today: string): Promise<boolean> {
  try {
    await q(`INSERT INTO reminder_log (installment_id, reminder_type, channel, due_date_snapshot, status) VALUES ('DAILY_SUMMARY', 'SUMMARY', 'admin', ?, 'sent')`, [today]);
    return true;
  } catch (e: any) {
    if (e?.code === 'ER_DUP_ENTRY') return false;
    throw e;
  }
}

export async function runInstallmentJob(opts: { force?: boolean } = {}) {
  if (!mysqlPool || !(await isInstallmentSchemaReady())) return { status: 'not-ready' };
  if (!opts.force && hourIst() < RUN_FROM_HOUR_IST) return { status: 'too-early' };

  const conn = await (mysqlPool as any).getConnection();
  try {
    const [[lock]]: any = await conn.query('SELECT GET_LOCK(?, 0) AS got', [LOCK_NAME]);
    if (!lock?.got) return { status: 'locked' };
    try {
      const today = istToday();

      // 1. Suspend / restore according to today's date.
      const events = await syncAllOpenPlans();
      await notify(events);
      const suspendedToday = events.filter(e => e.kind === 'SUSPENDED').length;

      // 2. Reminders.
      const rows = await q(
        `SELECT i.id, i.plan_id, i.due_date, i.amount, i.paid_amount
           FROM installments i JOIN installment_plans p ON p.id = i.plan_id
          WHERE p.status IN ('active','suspended') AND i.status IN ('due','partial')
            AND i.due_date BETWEEN ? AND ?`, [addDays(today, -6), addDays(today, 5)]);
      let reminders = 0;
      for (const r of rows) {
        const inst = { ...r, due_date: typeof r.due_date === 'string' ? r.due_date.slice(0, 10) : ymdLocal(r.due_date), amount: Number(r.amount), paid_amount: Number(r.paid_amount) };
        const stage = reminderStage(inst.due_date, today);
        if (!stage) continue;
        try {
          const res = await sendStudentReminder(inst, stage);
          if (res.sent) reminders++;
          await sendAdminReminder(inst, stage);
        } catch (e: any) {
          console.error('[InstallmentCron] reminder failed', inst.id, e?.message);
        }
      }

      // 3. Admin daily summary (once a day).
      let summarySent = false;
      if (await claimDailySummary(today)) {
        const open = await q(
          `SELECT i.due_date, i.amount - i.paid_amount AS owed, p.item_title, u.fullName, u.mobile, u.email
             FROM installments i JOIN installment_plans p ON p.id = i.plan_id LEFT JOIN users u ON u.id = p.user_id
            WHERE p.status IN ('active','suspended') AND i.status IN ('due','partial') AND i.due_date <= ?
            ORDER BY i.due_date`, [addDays(today, 7)]);
        const norm = open.map(r => ({ ...r, owed: Number(r.owed), due: typeof r.due_date === 'string' ? r.due_date.slice(0, 10) : ymdLocal(r.due_date) }));
        const collected = await q(
          `SELECT COALESCE(SUM(amount),0) AS s FROM installment_payments WHERE status = 'captured' AND received_on = ?`, [addDays(today, -1)]);
        await sendAdminDailySummary({
          dueToday: norm.filter(r => r.due === today),
          overdue: norm.filter(r => r.due < today),
          suspendSoon: norm.filter(r => r.due === addDays(today, -5) || r.due === addDays(today, -6)),
          suspendedToday,
          collectedYesterday: Number(collected[0]?.s || 0),
          dueWeek: norm.filter(r => r.due > today).length,
        });
        summarySent = true;
      }

      const result = { status: 'ran', today, plansChanged: events.length, suspendedToday, reminders, summarySent };
      if (events.length || reminders || summarySent) console.log('[InstallmentCron]', JSON.stringify(result));
      return result;
    } finally {
      await conn.query('SELECT RELEASE_LOCK(?)', [LOCK_NAME]);
    }
  } finally {
    conn.release();
  }
}

function ymdLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Called from server.ts after listen(). Every 30 minutes; the work itself is idempotent. */
export function startInstallmentCron() {
  if (String(process.env.INSTALLMENT_CRON || '').toLowerCase() !== 'on') {
    console.log('[InstallmentCron] disabled (set INSTALLMENT_CRON=on on the server to enable)');
    return;
  }
  const run = () => runInstallmentJob().catch(e => console.error('[InstallmentCron] error:', e?.message || e));
  setTimeout(run, 2 * 60 * 1000);
  setInterval(run, 30 * 60 * 1000);
  console.log('[InstallmentCron] enabled: runs every 30 min from 9:00 IST');
}
