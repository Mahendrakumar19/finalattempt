/**
 * Digital student ID card (Design 2), in light and dark themes matching the website.
 *
 * A student gets a card once they have at least one paid program
 * (a paid course enrollment or an active test-series entitlement).
 * The card shows: logo, roll number, photo, name, program, valid till and a QR.
 *
 * The QR carries a secret random token, never the roll number: roll numbers are
 * sequential, so a roll-number lookup would let anyone walk through every student.
 * Only someone holding the card (or its QR) can open its verify page.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import QRCode from 'qrcode';
import { mysqlPool, authDB } from '../db';
import { readEnv } from './envConfig';

export interface IdCardProgram {
  id: string;
  title: string;
  validTill: string | null; // ISO date, null = no expiry set
  active: boolean;
}

export interface IdCardData {
  eligible: boolean;
  userId: string;
  name: string;
  rollNumber: string | null;
  photoUrl: string | null;
  programs: IdCardProgram[];
  status: 'ACTIVE' | 'EXPIRED' | 'NONE';
  validTill: string | null;
  verifyUrl: string | null;
}

export type IdCardTheme = 'light' | 'dark';

const W = 2024;
const H = 1276;
const ORANGE = '#F28C00';
const MAROON = '#8B1A2B';

/** Website colour scheme (frontend/src/app/globals.css) mapped onto the card. */
export const THEMES = {
  dark: {
    bgFrom: '#070B16', bgTo: '#0F172A',   // --bg-color → --card-bg
    ribbon: '#0F1627',                   // --bg-color-accent
    text: '#FFFFFF', muted: '#94A3B8',
    roll: ORANGE, bar: ORANGE,
    expired: '#F87171',
    photoBg: '#1E293B', photoText: '#FFFFFF',
    qrTile: '#FFFFFF', qrInk: '#0F172A', qrLabel: ORANGE,
    logo: 'fa-logo-light.png',           // white logo on dark
  },
  light: {
    bgFrom: '#FFFBF2', bgTo: '#FFFFFF',   // --bg-color → --card-bg
    ribbon: '#FAF0DC',                   // warm tint of --bg-color-accent
    text: '#090E1A', muted: '#475569',   // --text-primary / slate-600
    roll: '#C46F00', bar: ORANGE,        // darker orange keeps contrast on cream
    expired: '#DC2626',
    photoBg: '#FFF1DC', photoText: '#8B1A2B',
    qrTile: '#FFFFFF', qrInk: '#090E1A', qrLabel: '#C46F00',
    logo: 'fa-logo-dark.png',            // black logo on light
  },
} as const;

export function assetPath(file: string): string {
  return [
    path.join(__dirname, '..', 'assets', file),
    path.join(__dirname, '..', '..', '..', 'assets', file),
    path.join(process.cwd(), 'assets', file),
    path.join(process.cwd(), 'backend', 'assets', file),
  ].find(p => fs.existsSync(p)) || path.join(__dirname, '..', 'assets', file);
}

export function siteUrl(): string {
  return (readEnv('PUBLIC_SITE_URL', 'SITE_URL') || 'https://finalattemptias.com').replace(/\/+$/, '');
}

function backendUrl(): string {
  return (readEnv('BACKEND_URL', 'NEXT_PUBLIC_BACKEND_URL') || '').replace(/\/+$/, '');
}

export function verifyUrlFor(token: string): string {
  return `${siteUrl()}/verify-id/${encodeURIComponent(token)}`;
}

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

/** The student's secret card token (created on first use, stays the same afterwards). */
async function getOrCreateCardToken(userId: string): Promise<string | null> {
  if (!mysqlPool) return null;
  const [[row]]: any = await mysqlPool.query('SELECT idCardToken FROM users WHERE id = ? LIMIT 1', [userId]);
  if (row?.idCardToken) return String(row.idCardToken);
  const token = crypto.randomBytes(18).toString('base64url'); // 24 chars, 144 bits
  await mysqlPool.query('UPDATE users SET idCardToken = ? WHERE id = ? AND idCardToken IS NULL', [token, userId]);
  const [[again]]: any = await mysqlPool.query('SELECT idCardToken FROM users WHERE id = ? LIMIT 1', [userId]);
  return again?.idCardToken ? String(again.idCardToken) : null;
}

export function esc(s: string): string {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c] as string));
}

function toIso(d: any): string | null {
  if (!d) return null;
  const t = new Date(d);
  return isNaN(t.getTime()) ? null : t.toISOString();
}

function fmtDate(iso: string | null): string {
  if (!iso) return 'Program Duration';
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

/** Paid programs of a user: paid course/series enrollments + active test-series packages. */
async function getPaidPrograms(userId: string): Promise<IdCardProgram[]> {
  if (!mysqlPool) return [];
  const now = Date.now();
  const byId = new Map<string, IdCardProgram>();
  const add = (id: string, title: string | null, expires: any) => {
    if (!id) return;
    const validTill = toIso(expires);
    const active = !validTill || new Date(validTill).getTime() > now;
    const prev = byId.get(id);
    // Keep the longest validity if the same program appears twice
    if (!prev || (prev.validTill && (!validTill || validTill > prev.validTill))) {
      byId.set(id, { id, title: (title || 'Final Attempt Program').trim(), validTill, active: active || Boolean(prev?.active) });
    }
  };

  try {
    const [rows]: any = await mysqlPool.query(
      `SELECT e.courseId, e.expiresAt, COALESCE(c.title, ts.title) AS title
         FROM lms_enrollments e
         LEFT JOIN lms_courses c ON c.id = e.courseId OR c.slug = e.courseId
         LEFT JOIN TestSeries ts ON ts.id = e.courseId OR ts.slug = e.courseId
        WHERE e.userId = ? AND (e.paymentStatus = 'paid' OR COALESCE(e.amountPaid, 0) > 0)`,
      [userId]
    );
    (rows || []).forEach((r: any) => add(String(r.courseId), r.title, r.expiresAt));
  } catch (err: any) {
    // Older DBs may lack expiresAt — retry without it
    if (err?.code === 'ER_BAD_FIELD_ERROR') {
      const [rows]: any = await mysqlPool.query(
        `SELECT e.courseId, COALESCE(c.title, ts.title) AS title
           FROM lms_enrollments e
           LEFT JOIN lms_courses c ON c.id = e.courseId OR c.slug = e.courseId
           LEFT JOIN TestSeries ts ON ts.id = e.courseId OR ts.slug = e.courseId
          WHERE e.userId = ? AND (e.paymentStatus = 'paid' OR COALESCE(e.amountPaid, 0) > 0)`,
        [userId]
      );
      (rows || []).forEach((r: any) => add(String(r.courseId), r.title, null));
    } else {
      console.error('[IdCard] enrollments query failed:', err?.message || err);
    }
  }

  try {
    const [rows]: any = await mysqlPool.query(
      `SELECT u.series_id, u.expires_at, u.status, ts.title
         FROM user_entitlements u
         LEFT JOIN TestSeries ts ON ts.id = u.series_id OR ts.slug = u.series_id
        WHERE u.user_id = ? AND u.status IN ('ACTIVE', 'EXPIRED') AND u.entitlement_type <> 'INDIVIDUAL_TEST'`,
      [userId]
    );
    (rows || []).forEach((r: any) => {
      // An EXPIRED entitlement without a date is treated as expired now
      const expires = r.status === 'EXPIRED' && !r.expires_at ? new Date(0) : r.expires_at;
      add(String(r.series_id), r.title, expires);
    });
  } catch (err: any) {
    if (err?.code !== 'ER_NO_SUCH_TABLE') console.error('[IdCard] entitlements query failed:', err?.message || err);
  }

  return [...byId.values()].sort((a, b) => Number(b.active) - Number(a.active));
}

export async function getIdCardData(userId: string): Promise<IdCardData | null> {
  const user: any = await authDB.findUserById(userId);
  if (!user) return null;
  const programs = await getPaidPrograms(userId);
  const eligible = programs.length > 0;

  let rollNumber: string | null = user.rollNumber ? String(user.rollNumber) : null;
  if (eligible && !rollNumber) {
    try { rollNumber = await authDB.assignRollNumber(userId); } catch (err: any) {
      console.error('[IdCard] roll number allotment failed:', err?.message || err);
    }
  }

  const activeOnes = programs.filter(p => p.active);
  const validDates = activeOnes.map(p => p.validTill).filter(Boolean) as string[];
  const validTill = activeOnes.length && validDates.length === activeOnes.length ? validDates.sort().slice(-1)[0] : null;

  return {
    eligible,
    userId,
    name: String(user.fullName || 'Student'),
    rollNumber,
    photoUrl: user.avatarUrl || null,
    programs,
    status: !eligible ? 'NONE' : activeOnes.length ? 'ACTIVE' : 'EXPIRED',
    validTill,
    verifyUrl: eligible ? await getOrCreateCardToken(userId).then(t => (t ? verifyUrlFor(t) : null)).catch(() => null) : null,
  };
}

/** Verification from the QR token — name, photo, roll number, programs and status only. */
export async function verifyByToken(token: string) {
  if (!mysqlPool || !TOKEN_RE.test(token || '')) return null;
  const [rows]: any = await mysqlPool.query('SELECT id FROM users WHERE idCardToken = ? LIMIT 1', [token]);
  if (!rows?.length) return null;
  const data = await getIdCardData(rows[0].id);
  if (!data || !data.eligible) return null;
  return {
    rollNumber: data.rollNumber,
    name: data.name,
    photoUrl: data.photoUrl,
    status: data.status,
    validTill: data.validTill,
    programs: data.programs.map(p => ({ title: p.title, validTill: p.validTill, active: p.active })),
  };
}

async function loadPhoto(photoUrl: string | null, size: number): Promise<Buffer | null> {
  if (!photoUrl) return null;
  try {
    let buf: Buffer | null = null;
    if (/^https?:\/\//i.test(photoUrl)) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(photoUrl, { signal: ctrl.signal }).finally(() => clearTimeout(timer));
      if (res.ok) buf = Buffer.from(await res.arrayBuffer());
    } else {
      const local = path.join(process.cwd(), photoUrl.replace(/^\/+/, '').replace(/^api\/files\//, 'uploads/'));
      if (fs.existsSync(local)) buf = fs.readFileSync(local);
      else if (backendUrl()) {
        const res = await fetch(`${backendUrl()}/${photoUrl.replace(/^\/+/, '')}`);
        if (res.ok) buf = Buffer.from(await res.arrayBuffer());
      }
    }
    if (!buf) return null;
    const circle = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`);
    return await sharp(buf).resize(size, size, { fit: 'cover' }).composite([{ input: circle, blend: 'dest-in' }]).png().toBuffer();
  } catch {
    return null;
  }
}

function fitText(text: string, maxWidth: number, startSize: number, minSize: number, charW = 0.56): number {
  let size = startSize;
  while (size > minSize && text.length * size * charW > maxWidth) size -= 2;
  return size;
}

/** Renders the Design 2 card as a PNG buffer, in the website's light or dark scheme. */
export async function renderIdCardPng(data: IdCardData, theme: IdCardTheme = 'dark'): Promise<Buffer> {
  const T = THEMES[theme] || THEMES.dark;
  const roll = data.rollNumber || 'PENDING';
  const name = data.name.toUpperCase();
  const primary = data.programs.find(p => p.active) || data.programs[0];
  const programTitle = primary?.title || 'Final Attempt Program';
  const extra = data.programs.filter(p => p.active).length - 1;
  const programLine = extra > 0 ? `${programTitle}  +${extra} more` : programTitle;
  const validLine = data.status === 'EXPIRED' ? 'Expired' : fmtDate(data.validTill);

  const nameSize = fitText(name, 1000, 66, 40, 0.62);
  const progSize = fitText(programLine, 1000, 46, 30);
  const font = `'Segoe UI', 'Noto Sans', 'DejaVu Sans', Arial, sans-serif`;
  const numFont = `'Bahnschrift', 'Noto Sans', 'DejaVu Sans', Arial, sans-serif`;

  const logo = await sharp(assetPath(T.logo)).trim().resize({ width: 900 }).png().toBuffer();
  const logoMeta = await sharp(logo).metadata();
  const logoH = logoMeta.height || 140;
  const top = 100;
  const rollY = top + logoH + 44;

  const bg = Buffer.from(`
  <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${T.bgFrom}"/><stop offset="1" stop-color="${T.bgTo}"/>
      </linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    <polygon points="${W - 900},0 ${W - 620},0 ${W - 1180},${H} ${W - 1460},${H}" fill="${T.ribbon}"/>
    <polygon points="${W - 520},0 ${W - 440},0 ${W - 1000},${H} ${W - 1080},${H}" fill="${ORANGE}"/>
    <polygon points="${W - 400},0 ${W - 360},0 ${W - 920},${H} ${W - 960},${H}" fill="${MAROON}"/>
    <g font-family="${font}">
      <text x="92" y="${rollY + 26}" font-size="30" font-weight="700" fill="${T.muted}" letter-spacing="5">ROLL NO.</text>
      <text x="88" y="${rollY + 118}" font-size="96" font-weight="700" fill="${T.roll}" font-family="${numFont}">${esc(roll)}</text>
      <rect x="92" y="${rollY + 160}" width="140" height="6" fill="${T.bar}"/>
      <text x="92" y="${rollY + 236}" font-size="30" font-weight="700" fill="${T.muted}" letter-spacing="4">STUDENT NAME</text>
      <text x="92" y="${rollY + 236 + 72}" font-size="${nameSize}" font-weight="700" fill="${T.text}">${esc(name)}</text>
      <text x="92" y="${rollY + 388}" font-size="30" font-weight="700" fill="${T.muted}" letter-spacing="4">PROGRAM</text>
      <text x="92" y="${rollY + 388 + 58}" font-size="${progSize}" font-weight="700" fill="${T.text}">${esc(programLine)}</text>
      <text x="92" y="${rollY + 506}" font-size="30" font-weight="700" fill="${T.muted}" letter-spacing="4">VALID TILL</text>
      <text x="92" y="${rollY + 506 + 58}" font-size="46" font-weight="700" fill="${data.status === 'EXPIRED' ? T.expired : T.text}">${esc(validLine)}</text>
      <text x="92" y="${H - 60}" font-size="30" font-weight="600" fill="${T.muted}">STUDENT ID  •  finalattemptias.com</text>
    </g>
  </svg>`);

  // QR (bottom-right) on a white tile
  const qs = 380;
  const qx = W - qs - 100;
  const qy = H - qs - 150;
  // No token yet (should not happen for an issued card) → QR to the site home, never to a roll-number lookup
  const qrSvg = await QRCode.toString(data.verifyUrl || siteUrl(), { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: T.qrInk, light: T.qrTile } });
  const qr = await sharp(Buffer.from(qrSvg)).resize(qs, qs).png().toBuffer();
  const qrTile = Buffer.from(`
  <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <rect x="${qx - 26}" y="${qy - 26}" width="${qs + 52}" height="${qs + 52}" rx="34" fill="${T.qrTile}"${theme === 'light' ? ' stroke="#E2E8F0" stroke-width="4"' : ''}/>
    <text x="${qx + qs / 2}" y="${qy + qs + 76}" text-anchor="middle" font-family="${font}" font-size="30" font-weight="700" fill="${T.qrLabel}">SCAN TO VERIFY</text>
  </svg>`);

  // Photo (top-right) — initials when there is no photo
  const ps = 300;
  const px = W - ps - 140;
  const py = 110;
  const photo = await loadPhoto(data.photoUrl, ps - 20);
  const initials = data.name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || 'FA';
  const photoFrame = Buffer.from(`
  <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <circle cx="${px + ps / 2}" cy="${py + ps / 2}" r="${ps / 2}" fill="${ORANGE}"/>
    ${photo ? '' : `<circle cx="${px + ps / 2}" cy="${py + ps / 2}" r="${ps / 2 - 10}" fill="${T.photoBg}"/>
    <text x="${px + ps / 2}" y="${py + ps / 2 + 38}" text-anchor="middle" font-family="${font}" font-size="110" font-weight="700" fill="${T.photoText}">${esc(initials)}</text>`}
  </svg>`);

  const layers: Array<{ input: Buffer; left: number; top: number }> = [
    { input: logo, left: 90, top },
    { input: qrTile, left: 0, top: 0 },
    { input: qr, left: qx, top: qy },
    { input: photoFrame, left: 0, top: 0 },
  ];
  if (photo) layers.push({ input: photo, left: px + 10, top: py + 10 });

  const card = await sharp(bg).composite(layers).png().toBuffer();
  // Rounded card corners
  const mask = Buffer.from(`<svg width="${W}" height="${H}"><rect width="${W}" height="${H}" rx="70" fill="#fff"/></svg>`);
  return sharp(card).composite([{ input: mask, blend: 'dest-in' }]).png({ compressionLevel: 9 }).toBuffer();
}

// ── Vertical (portrait) card ────────────────────────────────────────────────
// Text is drawn with the website's own font (Plus Jakarta Sans, bundled in assets/fonts),
// so the card looks the same on every server, whatever fonts it has installed.
const FONT_FILE = assetPath(path.join('fonts', 'PlusJakartaSans.ttf'));
const FONT_FAMILY = 'Plus Jakarta Sans';

export async function textLayer(
  markup: string,
  opts: { size: number; width?: number; align?: 'left' | 'centre' | 'right'; spacing?: number }
): Promise<{ buf: Buffer; w: number; h: number }> {
  const hasFont = fs.existsSync(FONT_FILE);
  const buf = await sharp({
    text: {
      text: markup,
      font: `${hasFont ? FONT_FAMILY : 'Noto Sans'} ${opts.size}`,
      ...(hasFont ? { fontfile: FONT_FILE } : {}),
      rgba: true,
      dpi: 72,
      width: opts.width,
      align: opts.align || 'left',
      spacing: opts.spacing,
      wrap: 'word',
    },
  }).png().toBuffer();
  const m = await sharp(buf).metadata();
  return { buf, w: m.width || 0, h: m.height || 0 };
}

export const span = (t: string, color: string, weight: number, extra = '') =>
  `<span foreground="${color}" weight="${weight}"${extra ? ' ' + extra : ''}>${esc(t)}</span>`;

/** Renders the vertical (portrait) card as a PNG buffer. */
export async function renderIdCardPortraitPng(data: IdCardData, theme: IdCardTheme = 'dark'): Promise<Buffer> {
  const T = THEMES[theme] || THEMES.dark;
  const PW = 1276;
  const PH = 2024;
  const roll = data.rollNumber || 'PENDING';
  const primary = data.programs.find(p => p.active) || data.programs[0];
  const programTitle = primary?.title || 'Final Attempt Program';
  const extra = data.programs.filter(p => p.active).length - 1;
  const validLine = data.status === 'EXPIRED' ? 'Expired' : fmtDate(data.validTill);
  const layers: Array<{ input: Buffer; left: number; top: number }> = [];

  // Background: theme gradient + orange/maroon ribbons across the top-right corner
  const bg = Buffer.from(`
  <svg width="${PW}" height="${PH}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1">
        <stop offset="0" stop-color="${T.bgFrom}"/><stop offset="1" stop-color="${T.bgTo}"/>
      </linearGradient>
    </defs>
    <rect width="${PW}" height="${PH}" fill="url(#bg)"/>
    <polygon points="${PW - 520},0 ${PW},0 ${PW},520" fill="${T.ribbon}"/>
    <polygon points="${PW - 330},0 ${PW - 250},0 ${PW},250 ${PW},330" fill="${ORANGE}"/>
    <polygon points="${PW - 210},0 ${PW - 170},0 ${PW},170 ${PW},210" fill="${MAROON}"/>
    <polygon points="0,${PH - 300} 0,${PH - 250} 250,${PH} 300,${PH}" fill="${ORANGE}" opacity="0.9"/>
    <polygon points="0,${PH - 200} 0,${PH - 176} 176,${PH} 200,${PH}" fill="${MAROON}"/>
  </svg>`);

  // Logo (top-left) and roll number right under it
  const logo = await sharp(assetPath(T.logo)).trim().resize({ width: 760 }).png().toBuffer();
  const logoH = (await sharp(logo).metadata()).height || 120;
  const top = 110;
  layers.push({ input: logo, left: 96, top });

  let y = top + logoH + 60;
  const rollLabel = await textLayer(span('ROLL NO.', T.muted, 700, 'letter_spacing="6144"'), { size: 30 });
  layers.push({ input: rollLabel.buf, left: 100, top: y });
  y += rollLabel.h + 18;
  const rollText = await textLayer(span(roll, T.roll, 800), { size: 104 });
  layers.push({ input: rollText.buf, left: 96, top: y });
  y += rollText.h + 90;

  // Photo, centred
  const ps = 440;
  const px = Math.round((PW - ps) / 2);
  const py = y;
  const photo = await loadPhoto(data.photoUrl, ps - 28);
  const initials = data.name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('') || 'FA';
  layers.push({
    input: Buffer.from(`
    <svg width="${ps + 40}" height="${ps + 40}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${ps / 2 + 20}" cy="${ps / 2 + 20}" r="${ps / 2 + 16}" fill="none" stroke="${ORANGE}" stroke-opacity="0.25" stroke-width="6"/>
      <circle cx="${ps / 2 + 20}" cy="${ps / 2 + 20}" r="${ps / 2}" fill="${ORANGE}"/>
      ${photo ? '' : `<circle cx="${ps / 2 + 20}" cy="${ps / 2 + 20}" r="${ps / 2 - 14}" fill="${T.photoBg}"/>`}
    </svg>`),
    left: px - 20,
    top: py - 20,
  });
  if (photo) layers.push({ input: photo, left: px + 14, top: py + 14 });
  else {
    const ini = await textLayer(span(initials, T.photoText, 800), { size: 150 });
    layers.push({ input: ini.buf, left: Math.round(px + (ps - ini.w) / 2), top: Math.round(py + (ps - ini.h) / 2) });
  }
  y = py + ps + 70;

  // Name and program, centred, wrapping onto a second line when long
  const nameSize = data.name.length > 22 ? 64 : 80;
  const name = await textLayer(span(data.name.toUpperCase(), T.text, 800), { size: nameSize, width: PW - 180, align: 'centre' });
  layers.push({ input: name.buf, left: Math.round((PW - name.w) / 2), top: y });
  y += name.h + 34;
  const prog = await textLayer(
    span(programTitle, T.roll, 700) + (extra > 0 ? span(`  +${extra} more`, T.muted, 600) : ''),
    { size: programTitle.length > 40 ? 38 : 44, width: PW - 220, align: 'centre' }
  );
  layers.push({ input: prog.buf, left: Math.round((PW - prog.w) / 2), top: y });
  y += prog.h;

  // Bottom block: valid till on the left, QR on the right
  const qs = 330;
  const qx = PW - qs - 110;
  const qy = PH - qs - 250;
  const divider = Buffer.from(`<svg width="${PW - 200}" height="4"><rect width="${PW - 200}" height="4" rx="2" fill="${T.muted}" fill-opacity="0.25"/></svg>`);
  layers.push({ input: divider, left: 100, top: Math.max(y + 60, qy - 90) });

  const vLabel = await textLayer(span('VALID TILL', T.muted, 700, 'letter_spacing="5120"'), { size: 28 });
  layers.push({ input: vLabel.buf, left: 100, top: qy + 30 });
  const vText = await textLayer(span(validLine, data.status === 'EXPIRED' ? T.expired : T.text, 800), { size: 56 });
  layers.push({ input: vText.buf, left: 100, top: qy + 30 + vLabel.h + 10 });

  const sLabel = await textLayer(span('STATUS', T.muted, 700, 'letter_spacing="5120"'), { size: 28 });
  layers.push({ input: sLabel.buf, left: 100, top: qy + 210 });
  const active = data.status === 'ACTIVE';
  const pill = await textLayer(span(active ? '●  ACTIVE STUDENT' : '●  EXPIRED', active ? '#16A34A' : T.expired, 800), { size: 32 });
  layers.push({
    input: Buffer.from(`<svg width="${pill.w + 56}" height="${pill.h + 28}"><rect width="${pill.w + 56}" height="${pill.h + 28}" rx="${(pill.h + 28) / 2}" fill="${active ? '#16A34A' : T.expired}" fill-opacity="0.14"/></svg>`),
    left: 100,
    top: qy + 210 + sLabel.h + 12,
  });
  layers.push({ input: pill.buf, left: 128, top: qy + 210 + sLabel.h + 26 });

  const qrSvg = await QRCode.toString(data.verifyUrl || siteUrl(), { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: T.qrInk, light: T.qrTile } });
  layers.push({
    input: Buffer.from(`<svg width="${qs + 48}" height="${qs + 48}"><rect width="${qs + 48}" height="${qs + 48}" rx="30" fill="${T.qrTile}"${theme === 'light' ? ' stroke="#E2E8F0" stroke-width="4"' : ''}/></svg>`),
    left: qx - 24,
    top: qy - 24,
  });
  layers.push({ input: await sharp(Buffer.from(qrSvg)).resize(qs, qs).png().toBuffer(), left: qx, top: qy });
  const scan = await textLayer(span('SCAN TO VERIFY', T.qrLabel, 800, 'letter_spacing="3072"'), { size: 26 });
  layers.push({ input: scan.buf, left: Math.round(qx + (qs - scan.w) / 2), top: qy + qs + 44 });

  const site = await textLayer(span('finalattemptias.com', T.muted, 600), { size: 30 });
  layers.push({ input: site.buf, left: Math.round((PW - site.w) / 2), top: PH - 110 });

  const card = await sharp(bg).composite(layers).png().toBuffer();
  const mask = Buffer.from(`<svg width="${PW}" height="${PH}"><rect width="${PW}" height="${PH}" rx="70" fill="#fff"/></svg>`);
  return sharp(card).composite([{ input: mask, blend: 'dest-in' }]).png({ compressionLevel: 9 }).toBuffer();
}
