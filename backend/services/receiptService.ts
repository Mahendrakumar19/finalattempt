/**
 * Payment receipts.
 *
 * Every successful payment gets exactly one receipt with a fixed number
 * (FA-RCPT-<year>-<n>). The row is keyed by an order key, so the browser verify
 * call and the Razorpay webhook can both report the same payment and the student
 * still gets one receipt and one email.
 *
 * Kinds:
 *   - 'full'        course / test-series bought in one payment (key = gateway order id)
 *   - 'installment' one installment payment, online or recorded by the admin
 *                   (key = "inst:<installment_payments.id>")
 *
 * The receipt is a vertical, torn-paper style slip (PNG), also wrapped in a
 * one-page PDF. The email carries the receipt and the student's ID card.
 */
import sharp from 'sharp';
import QRCode from 'qrcode';
import { mysqlPool, authDB } from '../db';
import { prisma } from '../prisma';
import { sendMail } from './email';
import {
  assetPath, esc, siteUrl, textLayer, span,
  getIdCardData, renderIdCardPortraitPng,
} from './idCardService';

export type ReceiptKind = 'full' | 'installment';

export interface ReceiptMeta {
  /** Installment numbers this payment was applied to, e.g. [2] or [2, 3] */
  installmentNos?: number[];
  installmentCount?: number;
  programFeePaise?: number;
  paidToDatePaise?: number;
  balancePaise?: number;
  /** The installment system's own payment number (FA-INST-…), kept for reference */
  internalRef?: string | null;
  referenceNo?: string | null;
}

export interface ReceiptRecord {
  id: number;
  receiptNumber: string;
  orderId: string;
  paymentId: string | null;
  userId: string;
  itemId: string;
  itemTitle: string;
  amountPaise: number;
  paidAt: string;
  emailSentAt: string | null;
  kind: ReceiptKind;
  status: 'paid' | 'void';
  method: string | null;
  meta: ReceiptMeta;
  voidReason: string | null;
}

export interface IssueReceiptInput {
  userId: string;
  orderId: string;          // gateway order id, or "inst:<paymentId>" for installments
  paymentId?: string | null;
  itemId: string;
  itemTitle: string;
  amountPaise: number;
  paidAt?: Date;
  kind?: ReceiptKind;
  method?: string | null;
  meta?: ReceiptMeta;
}

let tableReady: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  if (!mysqlPool) return Promise.resolve();
  if (!tableReady) {
    tableReady = (async () => {
      await mysqlPool!.query(`
        CREATE TABLE IF NOT EXISTS payment_receipts (
          id INT AUTO_INCREMENT PRIMARY KEY,
          receiptNumber VARCHAR(40) NULL,
          orderId VARCHAR(255) NOT NULL,
          paymentId VARCHAR(255) NULL,
          userId VARCHAR(36) NOT NULL,
          itemId VARCHAR(100) NOT NULL,
          itemTitle VARCHAR(255) NOT NULL,
          amountPaise INT NOT NULL,
          paidAt DATETIME NOT NULL,
          emailSentAt DATETIME NULL,
          createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY uniq_receipt_order (orderId),
          UNIQUE KEY uniq_receipt_number (receiptNumber),
          KEY idx_receipt_user (userId)
        ) AUTO_INCREMENT = 1001
      `);
      // Added later: receipt type (full / installment), void status, payment method, extra details
      const add = async (sql: string) => { try { await mysqlPool!.query(sql); } catch (_) { /* column exists */ } };
      await add(`ALTER TABLE payment_receipts ADD COLUMN kind VARCHAR(20) NOT NULL DEFAULT 'full'`);
      await add(`ALTER TABLE payment_receipts ADD COLUMN status VARCHAR(10) NOT NULL DEFAULT 'paid'`);
      await add(`ALTER TABLE payment_receipts ADD COLUMN method VARCHAR(30) NULL`);
      await add(`ALTER TABLE payment_receipts ADD COLUMN meta JSON NULL`);
      await add(`ALTER TABLE payment_receipts ADD COLUMN voidReason VARCHAR(255) NULL`);
      await add(`ALTER TABLE payment_receipts ADD INDEX idx_receipt_kind (kind)`);
    })().catch(err => {
      tableReady = null;
      throw err;
    });
  }
  return tableReady;
}

function rowToRecord(r: any): ReceiptRecord {
  let meta: ReceiptMeta = {};
  try { meta = typeof r.meta === 'string' ? JSON.parse(r.meta) : (r.meta || {}); } catch (_) { meta = {}; }
  return {
    id: Number(r.id),
    receiptNumber: String(r.receiptNumber),
    orderId: String(r.orderId),
    paymentId: r.paymentId ? String(r.paymentId) : null,
    userId: String(r.userId),
    itemId: String(r.itemId),
    itemTitle: String(r.itemTitle),
    amountPaise: Number(r.amountPaise),
    paidAt: new Date(r.paidAt).toISOString(),
    emailSentAt: r.emailSentAt ? new Date(r.emailSentAt).toISOString() : null,
    kind: r.kind === 'installment' ? 'installment' : 'full',
    status: r.status === 'void' ? 'void' : 'paid',
    method: r.method ? String(r.method) : null,
    meta,
    voidReason: r.voidReason ? String(r.voidReason) : null,
  };
}

function receiptNumberFor(id: number, paidAt: Date): string {
  const year = new Intl.DateTimeFormat('en-IN', { year: 'numeric', timeZone: 'Asia/Kolkata' }).format(paidAt);
  return `FA-RCPT-${year}-${String(id).padStart(4, '0')}`;
}

/**
 * Creates the receipt for a payment (once) and emails it.
 * Safe to call from both the verify route and the webhook; never throws.
 */
export async function issueReceipt(input: IssueReceiptInput): Promise<void> {
  try {
    if (!mysqlPool || !input.userId || !input.orderId || !(input.amountPaise > 0)) return;
    await ensureTable();
    const paidAt = input.paidAt || new Date();
    const [ins]: any = await mysqlPool.query(
      `INSERT IGNORE INTO payment_receipts (orderId, paymentId, userId, itemId, itemTitle, amountPaise, paidAt, kind, method, meta)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.orderId, input.paymentId || null, input.userId, String(input.itemId || '').slice(0, 100),
        (input.itemTitle || input.itemId).slice(0, 255), Math.round(input.amountPaise), paidAt,
        input.kind || 'full', input.method || 'razorpay', JSON.stringify(input.meta || {}),
      ]
    );
    // Someone else (verify or webhook) already created it → nothing more to do
    if (!ins?.affectedRows) return;
    const id = Number(ins.insertId);
    await mysqlPool.query('UPDATE payment_receipts SET receiptNumber = ? WHERE id = ?', [receiptNumberFor(id, paidAt), id]);
    const [[row]]: any = await mysqlPool.query('SELECT * FROM payment_receipts WHERE id = ?', [id]);
    if (row) await emailReceipt(rowToRecord(row));
  } catch (err: any) {
    console.error('[Receipt] issue failed:', err?.message || err);
  }
}

/** Receipt for a test-series package order (orders / order_items tables). */
export async function issueReceiptForTestSeriesOrder(orderId: string): Promise<void> {
  try {
    const order: any = await prisma.orders.findUnique({ where: { id: orderId }, include: { order_items: true } });
    if (!order || String(order.status) !== 'PAID' || !(Number(order.net_amount) > 0)) return;
    let seriesTitle = '';
    try {
      const [[ts]]: any = await mysqlPool!.query('SELECT title FROM TestSeries WHERE id = ? OR slug = ? LIMIT 1', [order.series_id, order.series_id]);
      seriesTitle = ts?.title || '';
    } catch (_) {}
    const items = (order.order_items || []).map((i: any) => i.item_title).filter(Boolean);
    const itemTitle = [seriesTitle, items.join(', ')].filter(Boolean).join(' — ') || 'Test Series';
    await issueReceipt({
      userId: order.user_id,
      orderId: order.gateway_order_id || order.id,
      paymentId: order.payment_reference_id || null,
      itemId: order.series_id,
      itemTitle,
      amountPaise: Number(order.net_amount) * 100, // orders.net_amount is in rupees
      paidAt: order.paid_at ? new Date(order.paid_at) : new Date(),
    });
  } catch (err: any) {
    console.error('[Receipt] test-series order receipt failed:', err?.message || err);
  }
}

/**
 * Receipt for one installment payment (online or recorded by the admin).
 * Reads the installment tables directly; amounts there are in paise.
 */
export async function issueInstallmentReceipt(installmentPaymentId: string): Promise<void> {
  try {
    if (!mysqlPool || !installmentPaymentId) return;
    const [[p]]: any = await mysqlPool.query(
      `SELECT x.id, x.user_id, x.plan_id, x.amount, x.method, x.status, x.receipt_no, x.reference_no, x.razorpay_payment_id,
              x.received_on, x.captured_at, pl.course_id, pl.item_title, pl.total_amount, pl.installment_count
         FROM installment_payments x JOIN installment_plans pl ON pl.id = x.plan_id
        WHERE x.id = ?`,
      [installmentPaymentId]
    );
    if (!p || p.status !== 'captured' || !(Number(p.amount) > 0)) return;

    const [alloc]: any = await mysqlPool.query(
      `SELECT DISTINCT i.seq_no FROM installment_payment_allocations a JOIN installments i ON i.id = a.installment_id
        WHERE a.payment_id = ? ORDER BY i.seq_no`,
      [installmentPaymentId]
    );
    const [[paid]]: any = await mysqlPool.query(
      `SELECT COALESCE(SUM(amount), 0) AS s FROM installment_payments WHERE plan_id = ? AND status = 'captured'`, [p.plan_id]);
    let waived = 0;
    try {
      const [[w]]: any = await mysqlPool.query(
        `SELECT COALESCE(SUM(amount - paid_amount), 0) AS w FROM installments WHERE plan_id = ? AND status = 'waived'`, [p.plan_id]);
      waived = Number(w?.w || 0);
    } catch (_) { /* treat as no waiver */ }

    const total = Number(p.total_amount);
    const paidToDate = Number(paid?.s || 0);
    const paidAt = p.captured_at || p.received_on || new Date();
    await issueReceipt({
      userId: p.user_id,
      orderId: `inst:${p.id}`,
      paymentId: p.razorpay_payment_id || p.reference_no || null,
      itemId: String(p.course_id || p.plan_id),
      itemTitle: String(p.item_title || 'Final Attempt Program'),
      amountPaise: Number(p.amount),
      paidAt: new Date(paidAt),
      kind: 'installment',
      method: String(p.method || 'razorpay'),
      meta: {
        installmentNos: (alloc || []).map((a: any) => Number(a.seq_no)),
        installmentCount: Number(p.installment_count) || undefined,
        programFeePaise: total,
        paidToDatePaise: paidToDate,
        balancePaise: Math.max(0, total - paidToDate - waived),
        internalRef: p.receipt_no || null,
        referenceNo: p.reference_no || null,
      },
    });
  } catch (err: any) {
    console.error('[Receipt] installment receipt failed:', err?.message || err);
  }
}

/** Marks the receipt of a voided installment payment as VOID (it stays on record). */
export async function voidInstallmentReceipt(installmentPaymentId: string, reason: string): Promise<void> {
  try {
    if (!mysqlPool) return;
    await ensureTable();
    await mysqlPool.query(`UPDATE payment_receipts SET status = 'void', voidReason = ? WHERE orderId = ?`,
      [String(reason || '').slice(0, 255), `inst:${installmentPaymentId}`]);
  } catch (err: any) {
    console.error('[Receipt] void failed:', err?.message || err);
  }
}

export async function listReceiptsForUser(userId: string): Promise<ReceiptRecord[]> {
  if (!mysqlPool) return [];
  await ensureTable();
  const [rows]: any = await mysqlPool.query('SELECT * FROM payment_receipts WHERE userId = ? AND receiptNumber IS NOT NULL ORDER BY paidAt DESC', [userId]);
  return (rows || []).map(rowToRecord);
}

export async function getReceiptForUser(userId: string, receiptNumber: string): Promise<ReceiptRecord | null> {
  if (!mysqlPool) return null;
  await ensureTable();
  const [[row]]: any = await mysqlPool.query('SELECT * FROM payment_receipts WHERE receiptNumber = ? AND userId = ? LIMIT 1', [receiptNumber, userId]);
  return row ? rowToRecord(row) : null;
}

/** Admin: any receipt by number. */
export async function getReceiptByNumber(receiptNumber: string): Promise<ReceiptRecord | null> {
  if (!mysqlPool) return null;
  await ensureTable();
  const [[row]]: any = await mysqlPool.query('SELECT * FROM payment_receipts WHERE receiptNumber = ? LIMIT 1', [receiptNumber]);
  return row ? rowToRecord(row) : null;
}

// ── Rendering ───────────────────────────────────────────────────────────────

export interface ReceiptView {
  receiptNumber: string;
  studentName: string;
  rollNumber: string | null;
  email: string | null;
  mobile: string | null;
  itemTitle: string;
  amountPaise: number;
  orderId: string;
  paymentId: string | null;
  paidAt: string;
  kind: ReceiptKind;
  status: 'paid' | 'void';
  method: string | null;
  meta: ReceiptMeta;
}

const inr = (paise: number) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
const fmtDateTime = (iso: string) => `${fmtDate(iso)}, ${fmtTime(iso)}`;

const METHOD_LABEL: Record<string, string> = {
  razorpay: 'Online (Razorpay)',
  cash: 'Cash',
  upi: 'UPI',
  bank_transfer: 'Bank Transfer',
  bank: 'Bank Transfer',
  cheque: 'Cheque',
  card: 'Card',
};
export const methodLabel = (m: string | null) => (m ? METHOD_LABEL[m] || m.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'Online (Razorpay)');

/** "Installment 2 of 3" / "Installments 2–3 of 4" */
export function installmentLabel(meta: ReceiptMeta): string | null {
  const nos = (meta.installmentNos || []).filter(n => n > 0);
  if (!nos.length) return meta.installmentCount ? `Installment payment (plan of ${meta.installmentCount})` : 'Installment payment';
  const of = meta.installmentCount ? ` of ${meta.installmentCount}` : '';
  if (nos.length === 1) return `Installment ${nos[0]}${of}`;
  const consecutive = nos.every((n, i) => i === 0 || n === nos[i - 1] + 1);
  return `Installments ${consecutive ? `${nos[0]}–${nos[nos.length - 1]}` : nos.join(', ')}${of}`;
}

export async function receiptView(r: ReceiptRecord): Promise<ReceiptView> {
  const user: any = await authDB.findUserById(r.userId).catch(() => null);
  return {
    receiptNumber: r.receiptNumber,
    studentName: String(user?.fullName || 'Student'),
    rollNumber: user?.rollNumber ? String(user.rollNumber) : null,
    email: user?.email || null,
    mobile: user?.mobile || null,
    itemTitle: r.itemTitle,
    amountPaise: r.amountPaise,
    orderId: r.orderId,
    paymentId: r.paymentId,
    paidAt: r.paidAt,
    kind: r.kind,
    status: r.status,
    method: r.method,
    meta: r.meta || {},
  };
}

const maskMobile = (m: string | null) => (m && m.replace(/\D/g, '').length >= 10 ? `+91 ••••• ${m.replace(/\D/g, '').slice(-5)}` : null);

/**
 * Vertical receipt in a torn-paper slip style: a white paper with jagged top and
 * bottom edges and a perforated tear line, on the website's cream background.
 */
export async function renderReceiptPng(v: ReceiptView): Promise<Buffer> {
  const W = 1276;
  const NAVY = '#0C1220';
  const ORANGE = '#F28C00';
  const DEEP_ORANGE = '#C46F00';
  const MAROON = '#8B1A2B';
  const INK = '#090E1A';
  const MUTED = '#64748B';
  const LINE = '#E2E8F0';
  const GREEN = '#15803D';
  const RED = '#B91C1C';
  const isInst = v.kind === 'installment';
  const isVoid = v.status === 'void';
  const layers: Array<{ input: Buffer; left: number; top: number }> = [];
  const px0 = 80;
  const px1 = W - 80;
  const pTop = 70;
  const L = px0 + 70;  // content left
  const R = px1 - 70;  // content right
  const CW = R - L;

  // Paper outline with torn (zig-zag) top and bottom edges; height follows the content
  const tooth = 26;
  const depth = 16;
  let tearY = 0;
  let pBot = 0;
  let H = 0;
  const makeBg = () => {
  let d = `M ${px0} ${pTop + depth}`;
  for (let x = px0, i = 0; x < px1; x += tooth, i++) d += ` L ${Math.min(px1, x + tooth / 2)} ${pTop + (i % 2 ? depth : 0)} L ${Math.min(px1, x + tooth)} ${pTop + depth}`;
  d += ` L ${px1} ${pBot - depth}`;
  for (let x = px1, i = 0; x > px0; x -= tooth, i++) d += ` L ${Math.max(px0, x - tooth / 2)} ${pBot - (i % 2 ? depth : 0)} L ${Math.max(px0, x - tooth)} ${pBot - depth}`;
  d += ' Z';

  return Buffer.from(`
  <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <filter id="sh" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="14"/></filter>
      <linearGradient id="band" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="${ORANGE}"/><stop offset="1" stop-color="${MAROON}"/>
      </linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="#FAF6EC"/>
    <path d="${d}" fill="#0C1220" opacity="0.16" filter="url(#sh)" transform="translate(0,12)"/>
    <path d="${d}" fill="#FFFFFF"/>
    <rect x="${px0}" y="${pTop + depth}" width="${px1 - px0}" height="10" fill="url(#band)"/>
    <!-- perforated tear line with side notches -->
    <line x1="${px0 + 40}" y1="${tearY}" x2="${px1 - 40}" y2="${tearY}" stroke="#CBD5E1" stroke-width="4" stroke-dasharray="14 12"/>
    <circle cx="${px0}" cy="${tearY}" r="26" fill="#FAF6EC"/>
    <circle cx="${px1}" cy="${tearY}" r="26" fill="#FAF6EC"/>
  </svg>`);
  };

  // ── Header: logo, title, receipt no. and date
  const logo = await sharp(assetPath('fa-logo-dark.png')).trim().resize({ width: 620 }).png().toBuffer();
  const logoMeta = await sharp(logo).metadata();
  layers.push({ input: logo, left: Math.round((W - (logoMeta.width || 620)) / 2), top: 140 });
  let y = 140 + (logoMeta.height || 92) + 50;

  const title = await textLayer(span(isInst ? 'INSTALLMENT RECEIPT' : 'PAYMENT RECEIPT', INK, 800, 'letter_spacing="6144"'), { size: 40 });
  layers.push({ input: title.buf, left: Math.round((W - title.w) / 2), top: y });
  y += title.h + 22;

  const tagText = (isInst ? (installmentLabel(v.meta) || 'Installment') : 'Full Payment').toUpperCase();
  const tag = await textLayer(span(tagText, '#FFFFFF', 800, 'letter_spacing="3072"'), { size: 22 });
  const tagW = tag.w + 44;
  const tagH = tag.h + 18;
  layers.push({
    input: Buffer.from(`<svg width="${tagW}" height="${tagH}"><rect width="${tagW}" height="${tagH}" rx="${tagH / 2}" fill="${isInst ? MAROON : NAVY}"/></svg>`),
    left: Math.round((W - tagW) / 2), top: y,
  });
  layers.push({ input: tag.buf, left: Math.round((W - tag.w) / 2), top: y + 9 });
  y += tagH + 44;

  const kv = async (label: string, value: string, x: number, top: number, align: 'left' | 'right' = 'left', valueColor = INK, valueSize = 34) => {
    const l = await textLayer(span(label, MUTED, 700, 'letter_spacing="3072"'), { size: 22 });
    const vv = await textLayer(span(value, valueColor, 800), { size: valueSize });
    layers.push({ input: l.buf, left: align === 'left' ? x : x - l.w, top });
    layers.push({ input: vv.buf, left: align === 'left' ? x : x - vv.w, top: top + l.h + 8 });
    return l.h + 8 + vv.h;
  };
  const hRow = Math.max(
    await kv('RECEIPT NO.', v.receiptNumber, L, y, 'left', DEEP_ORANGE),
    await kv('DATE', fmtDateTime(v.paidAt), R, y, 'right'),
  );
  tearY = y + hRow + 56;

  // ── Billed to
  y = tearY + 56;
  const billLabel = await textLayer(span('RECEIVED FROM', MUTED, 700, 'letter_spacing="3072"'), { size: 22 });
  layers.push({ input: billLabel.buf, left: L, top: y });
  y += billLabel.h + 10;
  const name = await textLayer(span(v.studentName, INK, 800), { size: 42, width: CW });
  layers.push({ input: name.buf, left: L, top: y });
  y += name.h + 8;
  const contact = [v.rollNumber ? `Roll No. ${v.rollNumber}` : '', v.email || '', maskMobile(v.mobile) || ''].filter(Boolean).join('   •   ');
  if (contact) {
    const c = await textLayer(span(contact, MUTED, 600), { size: 26, width: CW });
    layers.push({ input: c.buf, left: L, top: y });
    y += c.h;
  }
  y += 44;

  // ── Item table
  const headH = 64;
  layers.push({ input: Buffer.from(`<svg width="${CW}" height="${headH}"><rect width="${CW}" height="${headH}" rx="14" fill="${NAVY}"/></svg>`), left: L, top: y });
  const th1 = await textLayer(span('DESCRIPTION', '#FFFFFF', 800, 'letter_spacing="3072"'), { size: 22 });
  const th2 = await textLayer(span('AMOUNT', '#FFFFFF', 800, 'letter_spacing="3072"'), { size: 22 });
  layers.push({ input: th1.buf, left: L + 28, top: y + Math.round((headH - th1.h) / 2) });
  layers.push({ input: th2.buf, left: R - 28 - th2.w, top: y + Math.round((headH - th2.h) / 2) });
  y += headH + 26;

  const amtText = await textLayer(span(inr(v.amountPaise), INK, 800), { size: 36 });
  const desc = await textLayer(span(v.itemTitle, INK, 800), { size: 34, width: CW - amtText.w - 110 });
  layers.push({ input: desc.buf, left: L + 28, top: y });
  layers.push({ input: amtText.buf, left: R - 28 - amtText.w, top: y });
  y += desc.h + 8;
  const sub = isInst ? installmentLabel(v.meta) : 'Full program fee';
  if (sub) {
    const s = await textLayer(span(sub || '', isInst ? MAROON : MUTED, 700), { size: 26 });
    layers.push({ input: s.buf, left: L + 28, top: y });
    y += s.h;
  }
  y += 30;
  layers.push({ input: Buffer.from(`<svg width="${CW}" height="3"><rect width="${CW}" height="3" fill="${LINE}"/></svg>`), left: L, top: y });
  y += 34;

  // ── Total paid
  const totLabel = await textLayer(span('TOTAL PAID', MUTED, 800, 'letter_spacing="4096"'), { size: 26 });
  const tot = await textLayer(span(inr(v.amountPaise), isVoid ? MUTED : INK, 800, isVoid ? 'strikethrough="true"' : ''), { size: 76 });
  layers.push({ input: totLabel.buf, left: R - 28 - totLabel.w, top: y });
  layers.push({ input: tot.buf, left: R - 28 - tot.w, top: y + totLabel.h + 6 });
  const totBottom = y + totLabel.h + 6 + tot.h;

  // PAID / VOID stamp on the left of the total
  const stampColor = isVoid ? RED : GREEN;
  const stampText = isVoid ? 'VOID' : 'PAID';
  const stampWord = await textLayer(span(stampText, stampColor, 800, 'letter_spacing="4096"'), { size: 64 });
  const sw = Math.max(300, stampWord.w + 90);
  const sh = 150;
  const stamp = await sharp({ create: { width: sw, height: sh, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      { input: Buffer.from(`<svg width="${sw}" height="${sh}"><rect x="6" y="6" width="${sw - 12}" height="${sh - 12}" rx="22" fill="none" stroke="${stampColor}" stroke-width="7"/><rect x="18" y="18" width="${sw - 36}" height="${sh - 36}" rx="14" fill="none" stroke="${stampColor}" stroke-width="2.5"/></svg>`), left: 0, top: 0 },
      { input: stampWord.buf, left: Math.round((sw - stampWord.w) / 2), top: Math.round((sh - stampWord.h) / 2) },
    ])
    .png().toBuffer();
  const stampRot = await sharp(stamp).rotate(-12, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const sm = await sharp(stampRot).metadata();
  const stampOpacity = await sharp(stampRot).ensureAlpha().composite([{
    input: Buffer.from(`<svg width="${sm.width}" height="${sm.height}"><rect width="100%" height="100%" fill="#fff" fill-opacity="0.85"/></svg>`), blend: 'dest-in',
  }]).png().toBuffer();
  layers.push({ input: stampOpacity, left: L + 10, top: y - 18 });
  y = Math.max(totBottom, y - 18 + (sm.height || sh)) + 40;

  // ── Installment summary (fee / paid so far / balance)
  if (isInst && v.meta.programFeePaise) {
    const boxH = 140;
    layers.push({
      input: Buffer.from(`<svg width="${CW}" height="${boxH}"><rect width="${CW}" height="${boxH}" rx="22" fill="#FFF6E8" stroke="#F7C77A" stroke-width="3"/></svg>`),
      left: L, top: y,
    });
    const cols: Array<[string, string, string]> = [
      ['PROGRAM FEE', inr(v.meta.programFeePaise || 0), INK],
      ['PAID TILL DATE', inr(v.meta.paidToDatePaise || 0), GREEN],
      ['BALANCE DUE', inr(v.meta.balancePaise || 0), (v.meta.balancePaise || 0) > 0 ? MAROON : GREEN],
    ];
    const colW = CW / 3;
    for (let i = 0; i < cols.length; i++) {
      const [k, val, col] = cols[i];
      const kl = await textLayer(span(k, MUTED, 700, 'letter_spacing="2048"'), { size: 20 });
      const vl = await textLayer(span(val, col, 800), { size: 38 });
      const cx = L + colW * i + colW / 2;
      layers.push({ input: kl.buf, left: Math.round(cx - kl.w / 2), top: y + 30 });
      layers.push({ input: vl.buf, left: Math.round(cx - vl.w / 2), top: y + 30 + kl.h + 12 });
    }
    y += boxH + 40;
  }

  // ── Payment details
  const details: Array<[string, string]> = [
    ['Payment method', methodLabel(v.method)],
    ...(v.paymentId ? [[v.method && v.method !== 'razorpay' ? 'Reference no.' : 'Payment ID', v.paymentId] as [string, string]] : []),
    ...(!v.orderId.startsWith('inst:') ? [['Order ID', v.orderId] as [string, string]] : []),
    ...(v.meta.internalRef ? [['Installment ref.', v.meta.internalRef] as [string, string]] : []),
  ];
  for (const [k, val] of details) {
    const kl = await textLayer(span(k, MUTED, 600), { size: 26 });
    const vl = await textLayer(span(val, INK, 700), { size: 26 });
    layers.push({ input: kl.buf, left: L, top: y });
    layers.push({ input: vl.buf, left: R - vl.w, top: y });
    y += Math.max(kl.h, vl.h) + 18;
  }

  // ── Footer: note, contact, QR to the site
  const qs = 170;
  const fy = y + 50 + (isVoid ? 60 : 0);
  pBot = fy + qs + 70 + depth;
  H = pBot + 70;
  layers.push({ input: Buffer.from(`<svg width="${CW}" height="3"><rect width="${CW}" height="3" fill="${LINE}"/></svg>`), left: L, top: fy - 40 });
  const qrSvg = await QRCode.toString(siteUrl(), { type: 'svg', margin: 0, color: { dark: INK, light: '#FFFFFF' } });
  layers.push({ input: await sharp(Buffer.from(qrSvg)).resize(qs, qs).png().toBuffer(), left: R - qs, top: fy });
  const note = await textLayer(
    span('Thank you for choosing Final Attempt.', INK, 800) + '\n' +
    span('This is a computer-generated receipt and does not need a signature. Fees once paid are subject to the refund policy at finalattemptias.com. Help: +91 97099 92093', MUTED, 500),
    { size: 23, width: CW - qs - 50, spacing: 8 }
  );
  layers.push({ input: note.buf, left: L, top: fy });

  if (isVoid) {
    const vw = await textLayer(span('This receipt has been cancelled (VOID).', RED, 800), { size: 26 });
    layers.push({ input: vw.buf, left: L, top: fy - 90 });
  }

  return sharp(makeBg()).composite(layers).flatten({ background: '#FAF6EC' }).png({ compressionLevel: 9 }).toBuffer();
}

/** Wraps a PNG in a one-page PDF (image embedded as JPEG), no PDF library needed. */
export async function pngToPdf(png: Buffer): Promise<Buffer> {
  const meta = await sharp(png).metadata();
  const w = meta.width || 1276;
  const h = meta.height || 2024;
  const jpg = await sharp(png).flatten({ background: '#FFFFFF' }).jpeg({ quality: 92 }).toBuffer();
  // Page: A5-ish width (420pt), height kept to the image's aspect ratio
  const pw = 420;
  const ph = Math.round((pw * h) / w);
  const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
  const parts: Buffer[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (b: Buffer | string) => {
    const buf = typeof b === 'string' ? Buffer.from(b, 'binary') : b;
    parts.push(buf);
    len += buf.length;
  };
  const obj = (n: number, body: Buffer | string, stream?: Buffer) => {
    offsets[n] = len;
    push(`${n} 0 obj\n`);
    push(body);
    if (stream) {
      push('\nstream\n');
      push(stream);
      push('\nendstream');
    }
    push('\nendobj\n');
  };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg);
  obj(5, `<< /Length ${content.length} >>`, Buffer.from(content, 'binary'));
  const xref = len;
  push(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map(n => `${String(offsets[n]).padStart(10, '0')} 00000 n \n`).join('')}`);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(parts);
}

// ── Email ───────────────────────────────────────────────────────────────────

export function receiptEmailHtml(v: ReceiptView): string {
  const isInst = v.kind === 'installment';
  const row = (k: string, val: string) =>
    `<tr><td style="padding:10px 0;color:#64748B;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:1px;width:130px;vertical-align:top;">${esc(k)}</td>
     <td style="padding:10px 0;color:#090E1A;font-size:14px;font-weight:700;">${esc(val)}</td></tr>`;
  const instBox = isInst && v.meta.programFeePaise ? `
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#FFF6E8;border:1px solid #F7C77A;border-radius:16px;margin:0 0 22px;">
      <tr>
        <td align="center" style="padding:14px 6px;"><div style="color:#64748B;font-size:10px;font-weight:800;letter-spacing:1px;">PROGRAM FEE</div><div style="color:#090E1A;font-size:17px;font-weight:800;margin-top:4px;">${esc(inr(v.meta.programFeePaise || 0))}</div></td>
        <td align="center" style="padding:14px 6px;"><div style="color:#64748B;font-size:10px;font-weight:800;letter-spacing:1px;">PAID TILL DATE</div><div style="color:#15803D;font-size:17px;font-weight:800;margin-top:4px;">${esc(inr(v.meta.paidToDatePaise || 0))}</div></td>
        <td align="center" style="padding:14px 6px;"><div style="color:#64748B;font-size:10px;font-weight:800;letter-spacing:1px;">BALANCE DUE</div><div style="color:${(v.meta.balancePaise || 0) > 0 ? '#8B1A2B' : '#15803D'};font-size:17px;font-weight:800;margin-top:4px;">${esc(inr(v.meta.balancePaise || 0))}</div></td>
      </tr>
    </table>` : '';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>${isInst ? 'Installment Receipt' : 'Payment Receipt'} – Final Attempt</title></head>
<body style="margin:0;padding:0;background:#FFFBF2;font-family:'Plus Jakarta Sans',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#FFFBF2;padding:32px 12px;"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border:1px solid #F1E4CC;border-radius:24px;overflow:hidden;">
  <tr><td style="background:#0C1220;padding:22px 28px;">
    <span style="color:#FFFFFF;font-size:20px;font-weight:800;letter-spacing:1px;">FINAL ATTEMPT</span>
    <span style="float:right;color:#F28C00;font-size:11px;font-weight:800;letter-spacing:2px;line-height:28px;">${isInst ? 'INSTALLMENT RECEIPT' : 'PAYMENT RECEIPT'}</span>
  </td></tr>
  <tr><td style="height:5px;background:linear-gradient(90deg,#F28C00,#8B1A2B);background-color:#F28C00;"></td></tr>
  <tr><td style="padding:28px;">
    <p style="margin:0 0 6px;color:#090E1A;font-size:16px;font-weight:800;">Namaste ${esc(v.studentName)},</p>
    <p style="margin:0 0 22px;color:#475569;font-size:14px;line-height:1.6;">${isInst
      ? `Aapki installment payment mil gayi hai${installmentLabel(v.meta) ? ` (${esc(installmentLabel(v.meta) || '')})` : ''}. Receipt is mail ke saath attached hai.`
      : 'Aapki payment safal rahi. Aapka access shuru ho gaya hai. Receipt aur aapka digital Student ID card is mail ke saath attached hain.'}</p>
    <div style="background:#FFF6E8;border:1px solid #F7C77A;border-radius:18px;padding:20px;text-align:center;margin-bottom:22px;">
      <div style="color:#64748B;font-size:11px;font-weight:800;letter-spacing:2px;">AMOUNT PAID</div>
      <div style="color:#090E1A;font-size:34px;font-weight:800;margin:6px 0;">${esc(inr(v.amountPaise))}</div>
      <div style="color:#16A34A;font-size:12px;font-weight:800;">● PAID SUCCESSFULLY</div>
    </div>
    ${instBox}
    <table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #EEF2F7;">
      ${row('Receipt No.', v.receiptNumber)}
      ${v.rollNumber ? row('Roll No.', v.rollNumber) : ''}
      ${row('Program', v.itemTitle)}
      ${isInst && installmentLabel(v.meta) ? row('Installment', installmentLabel(v.meta) || '') : ''}
      ${row('Date', fmtDateTime(v.paidAt))}
      ${row('Method', methodLabel(v.method))}
      ${v.paymentId ? row(v.method && v.method !== 'razorpay' ? 'Reference' : 'Payment ID', v.paymentId) : ''}
    </table>
    <div style="text-align:center;margin-top:26px;">
      <a href="${esc(siteUrl())}/student/dashboard${isInst ? '#installments' : ''}" style="display:inline-block;background:#F28C00;color:#0C1220;text-decoration:none;font-weight:800;font-size:14px;padding:13px 28px;border-radius:14px;">${isInst ? 'View My Installments' : 'Go to My Dashboard'}</a>
    </div>
  </td></tr>
  <tr><td style="padding:18px 28px;background:#FAF6EC;color:#64748B;font-size:12px;line-height:1.6;text-align:center;">
    Koi sawaal ho to is mail ka reply karein ya WhatsApp karein: +91 97099 92093<br/>
    <a href="${esc(siteUrl())}" style="color:#C46F00;text-decoration:none;font-weight:700;">finalattemptias.com</a>
  </td></tr>
</table></td></tr></table></body></html>`;
}

/** Sends the receipt mail. Returns 'sent' or a short reason it did not go. */
async function emailReceipt(r: ReceiptRecord): Promise<string> {
  if (!mysqlPool) return 'Database not available.';
  try {
    const v = await receiptView(r);
    if (!v.email) {
      console.warn('[Receipt] no email for user', r.userId);
      return 'This student has no email address.';
    }
    if (v.status === 'void') return 'This receipt is void; it is not emailed.';
    const png = await renderReceiptPng(v);
    const pdf = await pngToPdf(png);
    const attachments: Array<{ filename: string; content: Buffer; contentType: string }> = [
      { filename: `${v.receiptNumber}.pdf`, content: pdf, contentType: 'application/pdf' },
      { filename: `${v.receiptNumber}.png`, content: png, contentType: 'image/png' },
    ];
    try {
      const card = await getIdCardData(r.userId);
      if (card?.eligible) {
        attachments.push({
          filename: `FinalAttempt-ID-${card.rollNumber || 'card'}.png`,
          content: await renderIdCardPortraitPng(card, 'dark'),
          contentType: 'image/png',
        });
      }
    } catch (err: any) {
      console.error('[Receipt] ID card attachment failed:', err?.message || err);
    }
    const label = v.kind === 'installment' ? `Installment Receipt${installmentLabel(v.meta) ? ` (${installmentLabel(v.meta)})` : ''}` : 'Payment Receipt';
    await sendMail({
      to: v.email,
      subject: `[Final Attempt] ${label} ${v.receiptNumber} — ${inr(v.amountPaise)}`,
      html: receiptEmailHtml(v),
      attachments,
    });
    await mysqlPool.query('UPDATE payment_receipts SET emailSentAt = NOW() WHERE id = ?', [r.id]);
    return 'sent';
  } catch (err: any) {
    console.error('[Receipt] email failed:', err?.message || err);
    return 'Email could not be sent. Check the mail (Zoho SMTP) settings.';
  }
}

/** Sends the receipt email again (admin / retry). */
export async function resendReceiptEmail(receiptNumber: string): Promise<string> {
  if (!mysqlPool) return 'not_found';
  await ensureTable();
  const [[row]]: any = await mysqlPool.query('SELECT * FROM payment_receipts WHERE receiptNumber = ? LIMIT 1', [receiptNumber]);
  if (!row) return 'not_found';
  return emailReceipt(rowToRecord(row));
}

/** Admin list: latest receipts with student name/email, optional search and type filter. */
export async function listReceiptsForAdmin(q: string, limit = 100, kind?: string) {
  if (!mysqlPool) return [];
  await ensureTable();
  const term = String(q || '').trim();
  const like = `%${term}%`;
  const where: string[] = ['r.receiptNumber IS NOT NULL'];
  const params: any[] = [];
  if (term) {
    where.push('(r.receiptNumber LIKE ? OR r.orderId LIKE ? OR r.paymentId LIKE ? OR r.itemTitle LIKE ? OR u.fullName LIKE ? OR u.email LIKE ? OR u.mobile LIKE ? OR u.rollNumber LIKE ?)');
    params.push(like, like, like, like, like, like, like, like);
  }
  if (kind === 'installment' || kind === 'full') {
    where.push('r.kind = ?');
    params.push(kind);
  }
  params.push(Math.min(500, Math.max(1, limit)));
  const [rows]: any = await mysqlPool.query(
    `SELECT r.*, u.fullName, u.email, u.rollNumber
       FROM payment_receipts r
       LEFT JOIN users u ON u.id = r.userId
      WHERE ${where.join(' AND ')}
      ORDER BY r.paidAt DESC
      LIMIT ?`,
    params
  );
  return (rows || []).map((r: any) => {
    const rec = rowToRecord(r);
    return {
      ...rec,
      studentName: r.fullName || null,
      email: r.email || null,
      rollNumber: r.rollNumber || null,
      methodLabel: methodLabel(rec.method),
      installmentLabel: rec.kind === 'installment' ? installmentLabel(rec.meta) : null,
    };
  });
}
