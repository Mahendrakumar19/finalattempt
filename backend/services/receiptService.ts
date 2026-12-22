/**
 * Payment receipts.
 *
 * Every successful paid order gets exactly one receipt with a fixed number
 * (FA-RCPT-<year>-<n>). The row is keyed by the gateway order id, so the browser
 * verify call and the Razorpay webhook can both report the same payment and the
 * student still gets one receipt and one email.
 *
 * The receipt is a vertical card in the website's colours (PNG), also wrapped
 * in a one-page PDF. The email carries the receipt and the student's ID card.
 */
import sharp from 'sharp';
import QRCode from 'qrcode';
import { mysqlPool, authDB } from '../db';
import { prisma } from '../prisma';
import { sendMail } from './email';
import {
  THEMES, assetPath, esc, siteUrl, textLayer, span,
  getIdCardData, renderIdCardPortraitPng,
} from './idCardService';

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
}

export interface IssueReceiptInput {
  userId: string;
  orderId: string;          // gateway order id (or internal order id when there is none)
  paymentId?: string | null;
  itemId: string;
  itemTitle: string;
  amountPaise: number;
  paidAt?: Date;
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
    })().catch(err => {
      tableReady = null;
      throw err;
    });
  }
  return tableReady;
}

function rowToRecord(r: any): ReceiptRecord {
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
  };
}

function receiptNumberFor(id: number, paidAt: Date): string {
  const year = new Intl.DateTimeFormat('en-IN', { year: 'numeric', timeZone: 'Asia/Kolkata' }).format(paidAt);
  return `FA-RCPT-${year}-${String(id).padStart(4, '0')}`;
}

/**
 * Creates the receipt for a paid order (once) and emails it.
 * Safe to call from both the verify route and the webhook; never throws.
 */
export async function issueReceipt(input: IssueReceiptInput): Promise<void> {
  try {
    if (!mysqlPool || !input.userId || !input.orderId || !(input.amountPaise > 0)) return;
    await ensureTable();
    const paidAt = input.paidAt || new Date();
    const [ins]: any = await mysqlPool.query(
      `INSERT IGNORE INTO payment_receipts (orderId, paymentId, userId, itemId, itemTitle, amountPaise, paidAt)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [input.orderId, input.paymentId || null, input.userId, input.itemId, (input.itemTitle || input.itemId).slice(0, 255), Math.round(input.amountPaise), paidAt]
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

// ── Rendering ───────────────────────────────────────────────────────────────

export interface ReceiptView {
  receiptNumber: string;
  studentName: string;
  rollNumber: string | null;
  email: string | null;
  itemTitle: string;
  amountPaise: number;
  orderId: string;
  paymentId: string | null;
  paidAt: string;
}

const inr = (paise: number) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });

export async function receiptView(r: ReceiptRecord): Promise<ReceiptView> {
  const user: any = await authDB.findUserById(r.userId).catch(() => null);
  return {
    receiptNumber: r.receiptNumber,
    studentName: String(user?.fullName || 'Student'),
    rollNumber: user?.rollNumber ? String(user.rollNumber) : null,
    email: user?.email || null,
    itemTitle: r.itemTitle,
    amountPaise: r.amountPaise,
    orderId: r.orderId,
    paymentId: r.paymentId,
    paidAt: r.paidAt,
  };
}

/** Vertical receipt in the website's light scheme (prints well). */
export async function renderReceiptPng(v: ReceiptView): Promise<Buffer> {
  const T = THEMES.light;
  const PW = 1276;
  const PH = 2024;
  const ORANGE = '#F28C00';
  const MAROON = '#8B1A2B';
  const layers: Array<{ input: Buffer; left: number; top: number }> = [];

  const bg = Buffer.from(`
  <svg width="${PW}" height="${PH}" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="${T.bgFrom}"/><stop offset="1" stop-color="${T.bgTo}"/></linearGradient></defs>
    <rect width="${PW}" height="${PH}" fill="url(#bg)"/>
    <polygon points="${PW - 520},0 ${PW},0 ${PW},520" fill="${T.ribbon}"/>
    <polygon points="${PW - 330},0 ${PW - 250},0 ${PW},250 ${PW},330" fill="${ORANGE}"/>
    <polygon points="${PW - 210},0 ${PW - 170},0 ${PW},170 ${PW},210" fill="${MAROON}"/>
    <polygon points="0,${PH - 300} 0,${PH - 250} 250,${PH} 300,${PH}" fill="${ORANGE}" opacity="0.9"/>
    <polygon points="0,${PH - 200} 0,${PH - 176} 176,${PH} 200,${PH}" fill="${MAROON}"/>
  </svg>`);

  const logo = await sharp(assetPath(T.logo)).trim().resize({ width: 700 }).png().toBuffer();
  const logoH = (await sharp(logo).metadata()).height || 110;
  layers.push({ input: logo, left: 96, top: 110 });
  let y = 110 + logoH + 80;

  const title = await textLayer(span('PAYMENT RECEIPT', T.muted, 800, 'letter_spacing="8192"'), { size: 34 });
  layers.push({ input: title.buf, left: 100, top: y });
  y += title.h + 20;
  const no = await textLayer(span(v.receiptNumber, T.roll, 800), { size: 72 });
  layers.push({ input: no.buf, left: 96, top: y });
  y += no.h + 60;

  // Amount block
  const amtBoxH = 300;
  layers.push({
    input: Buffer.from(`<svg width="${PW - 200}" height="${amtBoxH}"><rect width="${PW - 200}" height="${amtBoxH}" rx="40" fill="${ORANGE}" fill-opacity="0.10" stroke="${ORANGE}" stroke-opacity="0.45" stroke-width="3"/></svg>`),
    left: 100,
    top: y,
  });
  const amtLabel = await textLayer(span('AMOUNT PAID', T.muted, 700, 'letter_spacing="5120"'), { size: 28 });
  layers.push({ input: amtLabel.buf, left: Math.round((PW - amtLabel.w) / 2), top: y + 50 });
  const amt = await textLayer(span(inr(v.amountPaise), T.text, 800), { size: 110 });
  layers.push({ input: amt.buf, left: Math.round((PW - amt.w) / 2), top: y + 50 + amtLabel.h + 14 });
  const paid = await textLayer(span('●  PAID SUCCESSFULLY', '#16A34A', 800), { size: 28 });
  layers.push({ input: paid.buf, left: Math.round((PW - paid.w) / 2), top: y + amtBoxH - paid.h - 34 });
  y += amtBoxH + 70;

  // Detail rows
  const rows: Array<[string, string]> = [
    ['Student', v.studentName],
    ...(v.rollNumber ? [['Roll No.', v.rollNumber] as [string, string]] : []),
    ['Program', v.itemTitle],
    ['Date', fmtDateTime(v.paidAt)],
    ['Order ID', v.orderId],
    ...(v.paymentId ? [['Payment ID', v.paymentId] as [string, string]] : []),
  ];
  const labelW = 300;
  for (const [k, val] of rows) {
    const kl = await textLayer(span(k.toUpperCase(), T.muted, 700, 'letter_spacing="3072"'), { size: 26 });
    const vl = await textLayer(span(val, T.text, k === 'Program' ? 800 : 700), { size: k === 'Order ID' || k === 'Payment ID' ? 30 : 36, width: PW - 200 - labelW });
    layers.push({ input: kl.buf, left: 100, top: y + 6 });
    layers.push({ input: vl.buf, left: 100 + labelW, top: y });
    y += Math.max(kl.h, vl.h) + 26;
    layers.push({ input: Buffer.from(`<svg width="${PW - 200}" height="2"><rect width="${PW - 200}" height="2" fill="${T.muted}" fill-opacity="0.18"/></svg>`), left: 100, top: y });
    y += 28;
  }

  // Footer: small QR to the website + note
  const qs = 200;
  const qy = PH - qs - 230;
  const qrSvg = await QRCode.toString(siteUrl(), { type: 'svg', margin: 1, color: { dark: T.qrInk, light: '#FFFFFF' } });
  layers.push({ input: await sharp(Buffer.from(qrSvg)).resize(qs, qs).png().toBuffer(), left: PW - qs - 110, top: qy });
  const note = await textLayer(
    span('Thank you for choosing Final Attempt.', T.text, 800) + '\n' +
    span('This is a computer-generated receipt and needs no signature. For any help, reply to this email or WhatsApp +91 97099 92093.', T.muted, 600),
    { size: 28, width: PW - qs - 300, spacing: 10 }
  );
  layers.push({ input: note.buf, left: 100, top: qy + 10 });
  const site = await textLayer(span('finalattemptias.com', T.muted, 600), { size: 30 });
  layers.push({ input: site.buf, left: Math.round((PW - site.w) / 2), top: PH - 110 });

  const card = await sharp(bg).composite(layers).png().toBuffer();
  const mask = Buffer.from(`<svg width="${PW}" height="${PH}"><rect width="${PW}" height="${PH}" rx="60" fill="#fff"/></svg>`);
  return sharp(card).composite([{ input: mask, blend: 'dest-in' }]).flatten({ background: '#FFFFFF' }).png({ compressionLevel: 9 }).toBuffer();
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
  const row = (k: string, val: string) =>
    `<tr><td style="padding:10px 0;color:#64748B;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:1px;width:120px;vertical-align:top;">${esc(k)}</td>
     <td style="padding:10px 0;color:#090E1A;font-size:14px;font-weight:700;">${esc(val)}</td></tr>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>Payment Receipt – Final Attempt</title></head>
<body style="margin:0;padding:0;background:#FFFBF2;font-family:'Plus Jakarta Sans',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#FFFBF2;padding:32px 12px;"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border:1px solid #F1E4CC;border-radius:24px;overflow:hidden;">
  <tr><td style="background:#0C1220;padding:22px 28px;">
    <span style="color:#FFFFFF;font-size:20px;font-weight:800;letter-spacing:1px;">FINAL ATTEMPT</span>
    <span style="float:right;color:#F28C00;font-size:11px;font-weight:800;letter-spacing:2px;line-height:28px;">PAYMENT RECEIPT</span>
  </td></tr>
  <tr><td style="height:5px;background:linear-gradient(90deg,#F28C00,#8B1A2B);background-color:#F28C00;"></td></tr>
  <tr><td style="padding:28px;">
    <p style="margin:0 0 6px;color:#090E1A;font-size:16px;font-weight:800;">Namaste ${esc(v.studentName)},</p>
    <p style="margin:0 0 22px;color:#475569;font-size:14px;line-height:1.6;">Aapki payment safal rahi. Aapka access shuru ho gaya hai. Receipt aur aapka digital Student ID card is mail ke saath attached hain.</p>
    <div style="background:#FFF6E8;border:1px solid #F7C77A;border-radius:18px;padding:20px;text-align:center;margin-bottom:22px;">
      <div style="color:#64748B;font-size:11px;font-weight:800;letter-spacing:2px;">AMOUNT PAID</div>
      <div style="color:#090E1A;font-size:34px;font-weight:800;margin:6px 0;">${esc(inr(v.amountPaise))}</div>
      <div style="color:#16A34A;font-size:12px;font-weight:800;">● PAID SUCCESSFULLY</div>
    </div>
    <table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #EEF2F7;">
      ${row('Receipt No.', v.receiptNumber)}
      ${v.rollNumber ? row('Roll No.', v.rollNumber) : ''}
      ${row('Program', v.itemTitle)}
      ${row('Date', fmtDateTime(v.paidAt))}
      ${row('Order ID', v.orderId)}
      ${v.paymentId ? row('Payment ID', v.paymentId) : ''}
    </table>
    <div style="text-align:center;margin-top:26px;">
      <a href="${esc(siteUrl())}/student/dashboard" style="display:inline-block;background:#F28C00;color:#0C1220;text-decoration:none;font-weight:800;font-size:14px;padding:13px 28px;border-radius:14px;">Go to My Dashboard</a>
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
    await sendMail({
      to: v.email,
      subject: `[Final Attempt] Payment Receipt ${v.receiptNumber} — ${inr(v.amountPaise)}`,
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

/** Admin list: latest receipts with student name/email, optional search. */
export async function listReceiptsForAdmin(q: string, limit = 100) {
  if (!mysqlPool) return [];
  await ensureTable();
  const term = String(q || '').trim();
  const like = `%${term}%`;
  const [rows]: any = await mysqlPool.query(
    `SELECT r.*, u.fullName, u.email, u.rollNumber
       FROM payment_receipts r
       LEFT JOIN users u ON u.id = r.userId
      WHERE r.receiptNumber IS NOT NULL
        ${term ? 'AND (r.receiptNumber LIKE ? OR r.orderId LIKE ? OR r.paymentId LIKE ? OR r.itemTitle LIKE ? OR u.fullName LIKE ? OR u.email LIKE ? OR u.mobile LIKE ? OR u.rollNumber LIKE ?)' : ''}
      ORDER BY r.paidAt DESC
      LIMIT ?`,
    term ? [like, like, like, like, like, like, like, like, Math.min(500, Math.max(1, limit))] : [Math.min(500, Math.max(1, limit))]
  );
  return (rows || []).map((r: any) => ({
    ...rowToRecord(r),
    studentName: r.fullName || null,
    email: r.email || null,
    rollNumber: r.rollNumber || null,
  }));
}
