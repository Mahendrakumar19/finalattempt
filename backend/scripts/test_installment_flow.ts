/**
 * End-to-end check of the installment service against a LOCAL, throwaway MySQL/MariaDB.
 *
 *   1. Start a local server and create an empty database with the base tables, then run
 *      migrations/2027_01_installments.sql on it.
 *   2. Write a scratch env file with ONLY: DB_HOST=127.0.0.1, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME
 *      (no SMTP, Razorpay or Telegram keys, so nothing leaves the machine).
 *   3. DOTENV_CONFIG_PATH=<that file> npx ts-node -T scripts/test_installment_flow.ts
 *
 * It refuses to run unless DB_HOST is a loopback address: never point it at the live database.
 */
import assert from 'assert';
import fs from 'fs';

const envPath = process.env.DOTENV_CONFIG_PATH;
if (!envPath || !fs.existsSync(envPath)) {
  console.error('Set DOTENV_CONFIG_PATH to a scratch env file that points at a local database.');
  process.exit(2);
}
const host = /^DB_HOST=(.*)$/m.exec(fs.readFileSync(envPath, 'utf8'))?.[1]?.trim();
if (!host || !['127.0.0.1', 'localhost', '::1'].includes(host)) {
  console.error('Refusing to run: DB_HOST in the scratch env file is not a local address.');
  process.exit(2);
}

async function main() {
  const db = await import('../db');
  // Wait for the pool and the bootstrap tables
  for (let i = 0; i < 120 && !(db.mysqlPool); i++) await new Promise(r => setTimeout(r, 250));
  assert.ok(db.mysqlPool, 'no local pool');
  await new Promise(r => setTimeout(r, 8000));
  const pool = db.mysqlPool!;
  const [[{ h }]]: any = await pool.query('SELECT @@hostname AS h');
  console.log('connected to local server', h);

  const svc = await import('../services/installmentService');
  const math = await import('../services/installmentMath');
  const { runInstallmentJob } = await import('../jobs/installmentCron');

  assert.equal(await svc.isInstallmentSchemaReady(), true, 'schema not ready');

  // Seed: an admin, a course (₹10,000, 4 months) and a test series (₹999, 3 months)
  const run = Date.now().toString(36);
  const adminId = `adm-${run}`;
  await pool.query(`INSERT INTO users (id, fullName, email, role) VALUES (?, 'Test Admin', ?, 'admin')`, [adminId, `admin-${run}@example.test`]);
  const courseId = `course-${run}`;
  await pool.query(`INSERT INTO lms_courses (id, title, slug, category, fee, discountedFee, duration, installmentMonths) VALUES (?, 'Test Course', ?, 'gs', 12000, 10000, '6 Months', 4)`, [courseId, courseId]);

  const quote = await svc.getQuote(courseId);
  assert.equal(quote.installmentsOffered, true);
  assert.deepEqual(quote.schedule.map((s: any) => s.amountPaise), [250000, 250000, 250000, 250000]);

  // Offline student created by the admin
  const { user, created } = await svc.findOrCreateOfflineStudent(adminId, { fullName: 'Cash Student', email: `cash-${run}@example.test`, mobile: `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}` });
  assert.equal(created, true);
  const studentId = user.id;
  const startDate = math.addDays(math.istToday(), -20);
  const plan = await svc.createPlan({ userId: studentId, itemId: courseId, consentMethod: 'paper_signed', createdBy: adminId, startDate, paymentMode: 'offline' });
  const planId = (plan as any).planId || (plan as any).id;
  assert.ok(planId, 'createPlan returned no id: ' + JSON.stringify(plan));
  assert.equal(await db.lmsDB.isEnrolled(studentId, courseId), false, 'access before any payment');

  // Partial first payment: no access yet
  const p1 = await svc.addOfflinePayment(adminId, planId, { amountPaise: 100000, method: 'cash', receivedOn: startDate });
  assert.equal(await db.lmsDB.isEnrolled(studentId, courseId), false, 'access after partial first installment');
  // Rest of installment 1 + part of 2 by UPI
  await svc.addOfflinePayment(adminId, planId, { amountPaise: 200000, method: 'upi_direct', referenceNo: `UTR${run}`, receivedOn: startDate });
  assert.equal(await db.lmsDB.isEnrolled(studentId, courseId), true, 'no access after installment 1 is complete');
  let d: any = await svc.getPlanForAdmin(planId);
  assert.equal(d.paid, 300000); assert.equal(d.balance, 700000);
  assert.deepEqual(d.installments.map((i: any) => [i.status, i.paidAmount]), [['paid', 250000], ['partial', 50000], ['due', 0], ['due', 0]]);
  assert.ok(d.payments.every((p: any) => /^FA-INST-\d{4}-\d{6}$/.test(p.receiptNo)), 'receipt numbers');

  // Same UTR twice is refused
  await assert.rejects(svc.addOfflinePayment(adminId, planId, { amountPaise: 100, method: 'upi_direct', referenceNo: `UTR${run}` }));
  // Overpayment is refused
  await assert.rejects(svc.addOfflinePayment(adminId, planId, { amountPaise: 700001, method: 'cash' }));

  // Not overdue yet: the sync keeps access
  await svc.syncAllOpenPlans();
  assert.equal(await db.lmsDB.isEnrolled(studentId, courseId), true, 'lost access before grace ended');
  // Installment 2 due 6 days ago: inside the 7-day grace, still open
  const i2 = d.installments.find((i: any) => i.seqNo === 2);
  await svc.changeDueDate(adminId, i2.id, math.addDays(math.istToday(), -6), 'test: inside grace');
  await svc.syncAllOpenPlans();
  assert.equal(await db.lmsDB.isEnrolled(studentId, courseId), true, 'suspended inside grace');
  // Due 8 days ago → past the 7-day grace → suspended by the daily sync
  await svc.changeDueDate(adminId, i2.id, math.addDays(math.istToday(), -8), 'test: past grace');
  await svc.syncAllOpenPlans();
  d = await svc.getPlanForAdmin(planId);
  assert.equal(d.status, 'suspended', 'not suspended after grace: ' + d.status);
  assert.equal(await db.lmsDB.isEnrolled(studentId, courseId), false, 'still has access while suspended');
  const susp = await svc.getSuspensionInfo(studentId, courseId);
  assert.ok(susp, 'no suspension info');

  // Admin restore is refused while still overdue
  await assert.rejects(svc.adminRestore(adminId, planId, 'try restore'), /STILL_OVERDUE|overdue/i);

  // Paying the overdue amount restores access
  await svc.addOfflinePayment(adminId, planId, { amountPaise: 200000, method: 'cash' });
  d = await svc.getPlanForAdmin(planId);
  assert.equal(d.status, 'active', 'not restored after payment: ' + d.status);
  assert.equal(await db.lmsDB.isEnrolled(studentId, courseId), true, 'access not restored');

  // Voiding that payment makes it overdue again → suspended again by the sync
  const last = d.payments.find((p: any) => p.amount === 200000 && p.method === 'cash');
  await svc.voidPayment(adminId, last.id, 'entered by mistake');
  await svc.syncAllOpenPlans();
  d = await svc.getPlanForAdmin(planId);
  assert.equal(d.status, 'suspended', 'void did not re-suspend: ' + d.status);
  assert.equal(d.balance, 700000);

  // Moving the due date forward lifts the suspension
  const inst2 = d.installments.find((i: any) => i.seqNo === 2);
  await svc.changeDueDate(adminId, inst2.id, math.addDays(math.istToday(), 3), 'student asked for a week');
  d = await svc.getPlanForAdmin(planId);
  assert.equal(d.status, 'active', 'due-date change did not restore: ' + d.status);

  // Waive the last installment
  const inst4 = d.installments.find((i: any) => i.seqNo === 4);
  await svc.waiveInstallment(adminId, inst4.id, 'scholarship');
  d = await svc.getPlanForAdmin(planId);
  assert.equal(d.balance, 450000);
  assert.ok(d.audit.length >= 5, 'audit rows missing');

  // Pay everything → completed
  await svc.addOfflinePayment(adminId, planId, { amountPaise: 450000, method: 'bank_transfer', referenceNo: `NEFT${run}` });
  d = await svc.getPlanForAdmin(planId);
  assert.equal(d.status, 'completed'); assert.equal(d.balance, 0);
  assert.equal(await db.lmsDB.isEnrolled(studentId, courseId), true);

  // Receipt + reports
  const rc: any = await svc.getReceipt(p1.paymentId, studentId);
  assert.ok(rc.receiptNo);
  const list: any = await svc.listPlansForAdmin({ q: 'Cash Student' });
  assert.ok(list.plans.some((p: any) => p.id === planId));
  const report: any = await svc.paymentReport({ from: math.addDays(math.istToday(), -60), to: math.istToday() });
  assert.ok(report.grandTotal >= 950000, 'report total ' + report.grandTotal);
  const mine: any = await svc.getMyPlans(studentId);
  assert.equal(mine.length, 1);

  // Second plan for the same course is refused while one is open / already enrolled
  await assert.rejects(svc.createPlan({ userId: studentId, itemId: courseId, consentMethod: 'admin_recorded', createdBy: adminId }));

  // ── Per-student installment count ────────────────────────────────────────
  // At enrolment: 3 instead of the course default 4
  const s3 = await svc.findOrCreateOfflineStudent(adminId, { fullName: 'Three Kist', email: `three-${run}@example.test` });
  const p3: any = await svc.createPlan({ userId: s3.user.id, itemId: courseId, consentMethod: 'admin_recorded', createdBy: adminId, paymentMode: 'offline', installmentCount: 3 });
  let d3: any = await svc.getPlanForAdmin(p3.planId);
  assert.deepEqual(d3.installments.map((i: any) => i.amount), [333300, 333300, 333400], 'custom count at enrolment');
  // Asking again with a different count re-splits the unpaid plan
  await svc.createPlan({ userId: s3.user.id, itemId: courseId, consentMethod: 'admin_recorded', createdBy: adminId, paymentMode: 'offline', installmentCount: 5 });
  d3 = await svc.getPlanForAdmin(p3.planId);
  assert.equal(d3.installments.length, 5);
  // A student cannot pick the count (no admin)
  const s4 = await svc.findOrCreateOfflineStudent(adminId, { fullName: 'Online Kid', email: `online-${run}@example.test` });
  await assert.rejects(svc.createPlan({ userId: s4.user.id, itemId: courseId, consentMethod: 'online_checkbox', installmentCount: 3 }));
  // A course with no installment default still works for a specific student
  const course2 = `course2-${run}`;
  await pool.query(`INSERT INTO lms_courses (id, title, slug, category, fee, duration) VALUES (?, 'No Default', ?, 'gs', 6000, '3 Months')`, [course2, course2]);
  await assert.rejects(svc.createPlan({ userId: s4.user.id, itemId: course2, consentMethod: 'online_checkbox' }));
  const p5: any = await svc.createPlan({ userId: s4.user.id, itemId: course2, consentMethod: 'admin_recorded', createdBy: adminId, paymentMode: 'offline', installmentCount: 2 });
  assert.equal((await svc.getPlanForAdmin(p5.planId) as any).installments.length, 2);

  // Running plan: 4 × 2500, paid 2500 + 500 → change to 3 → [2500 paid, 3750 (500 in), 3750]
  const s6 = await svc.findOrCreateOfflineStudent(adminId, { fullName: 'Resched Kid', email: `resched-${run}@example.test` });
  const p6: any = await svc.createPlan({ userId: s6.user.id, itemId: courseId, consentMethod: 'admin_recorded', createdBy: adminId, paymentMode: 'offline' });
  await svc.addOfflinePayment(adminId, p6.planId, { amountPaise: 300000, method: 'cash' });
  await svc.reschedulePlan(adminId, p6.planId, { installmentCount: 3, note: 'student asked' });
  let d6: any = await svc.getPlanForAdmin(p6.planId);
  assert.deepEqual(d6.installments.map((i: any) => [i.seqNo, i.amount, i.paidAmount, i.status]),
    [[1, 250000, 250000, 'paid'], [2, 375000, 50000, 'partial'], [3, 375000, 0, 'due']], 'reschedule 4→3: ' + JSON.stringify(d6.installments));
  assert.equal(d6.installmentCount, 3); assert.equal(d6.balance, 700000);
  assert.equal(await db.lmsDB.isEnrolled(s6.user.id, courseId), true, 'access lost after reschedule');
  // Up to 6, with a chosen first due date
  const firstDue = math.addDays(math.istToday(), 10);
  await svc.reschedulePlan(adminId, p6.planId, { installmentCount: 6, firstDueDate: firstDue, note: 'more time' });
  d6 = await svc.getPlanForAdmin(p6.planId);
  assert.equal(d6.installments.length, 6);
  assert.equal(d6.installments[1].dueDate, firstDue);
  assert.equal(d6.installments.slice(1).reduce((s: number, i: any) => s + i.amount, 0), 750000, 'sum after reschedule');
  assert.equal(d6.installments[1].paidAmount, 50000);
  // Cannot go below paid installments + 1
  await assert.rejects(svc.reschedulePlan(adminId, p6.planId, { installmentCount: 1, note: 'too few' }), /at least 2/);
  // Waived money is kept on a void: waive #2 (500 already on it), then void a later payment
  await svc.waiveInstallment(adminId, d6.installments[1].id, 'part scholarship');
  const extra = await svc.addOfflinePayment(adminId, p6.planId, { amountPaise: 10000, method: 'cash' });
  let before: any = await svc.getPlanForAdmin(p6.planId);
  await svc.voidPayment(adminId, extra.paymentId, 'mistake');
  let after: any = await svc.getPlanForAdmin(p6.planId);
  assert.equal(after.installments[1].status, 'waived');
  assert.equal(after.installments[1].paidAmount, 50000, 'waived row lost its paid money on void');
  assert.equal(after.balance, before.balance + 10000, 'balance after void');
  const sumPaid = after.installments.reduce((s: number, i: any) => s + i.paidAmount, 0);
  assert.equal(sumPaid, after.paid, 'installment paid amounts != captured payments');

  // Reminders: a second student whose installment 2 is due tomorrow
  const s2 = await svc.findOrCreateOfflineStudent(adminId, { fullName: 'Reminder Student', email: `rem-${run}@example.test` });
  const plan2: any = await svc.createPlan({ userId: s2.user.id, itemId: courseId, consentMethod: 'admin_recorded', createdBy: adminId, paymentMode: 'offline' });
  await svc.addOfflinePayment(adminId, plan2.planId, { amountPaise: 250000, method: 'cash' });
  const d2: any = await svc.getPlanForAdmin(plan2.planId);
  await svc.changeDueDate(adminId, d2.installments[1].id, math.addDays(math.istToday(), 1), 'test: reminder');

  // Daily job runs without SMTP/Telegram configured (failures are logged, not thrown)
  await runInstallmentJob({ force: true });
  const [rem]: any = await pool.query(
    `SELECT reminder_type, channel, status FROM reminder_log WHERE installment_id = ?`, [d2.installments[1].id]);
  console.log('reminders for the due-tomorrow installment:', rem.map((r: any) => `${r.reminder_type}/${r.channel}/${r.status}`).join(', '));
  assert.ok(rem.some((r: any) => r.reminder_type === 'D_MINUS_1' && r.channel === 'in_app'), 'no in-app D-1 reminder');
  // Running again the same day sends nothing new
  await runInstallmentJob({ force: true });
  const [rem2]: any = await pool.query(`SELECT COUNT(*) AS n FROM reminder_log WHERE installment_id = ?`, [d2.installments[1].id]);
  assert.equal(Number(rem2[0].n), rem.length, 'duplicate reminders on the second run');

  // Webhook for an unknown order is ignored safely
  const code = await svc.handleInstallmentWebhook({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_x', order_id: 'order_unknown', amount: 100, notes: { kind: 'installment' } } } } }, `evt_${run}`);
  console.log('webhook (unknown order) ->', code);
  const again = await svc.handleInstallmentWebhook({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_x', order_id: 'order_unknown', amount: 100, notes: { kind: 'installment' } } } } }, `evt_${run}`);
  console.log('webhook (same event id) ->', again);

  console.log('installment flow: all checks passed');
  process.exit(0);
}

main().catch(e => { console.error('FAILED:', e); process.exit(1); });
