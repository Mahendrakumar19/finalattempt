import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import sharp from 'sharp';
import { PERSISTENT_DIR } from '../db';
import { minioStorage } from './minioStorage';
import { readEnv } from './envConfig';

/**
 * 16:9 article cover images in the Final Attempt style:
 * a background picture matched to the topic, the Final Attempt banner on top,
 * the article title in the centre and the category / date at the bottom.
 *
 * Background sources, in order:
 *  1. Gemini image model (needs a Gemini key with billing; free-tier keys have 0 image quota)
 *  2. Cloudflare Workers AI FLUX (free daily allowance; CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_AI_TOKEN)
 *  3. Hugging Face FLUX (HF_TOKEN)
 *  4. A freely licensed photo from Wikimedia Commons (credited under the image)
 *  5. A plain designed gradient
 */

const W = 1280;
const H = 720;
const LOGO_PATH = path.join(__dirname, '..', 'assets', 'fa-logo-banner.png');
const PERSISTENT_UPLOADS_DIR = path.join(PERSISTENT_DIR, 'uploads');
const LOCAL_UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const UA = 'FinalAttemptCoverBot/1.0 (education site; cover images)';

const IMAGE_MODELS = ['gemini-3.1-flash-image', 'gemini-2.5-flash-image'];

const CATEGORY_LABEL: Record<string, { en: string; hi: string; color: string }> = {
  NATIONAL: { en: 'National', hi: 'राष्ट्रीय', color: '#2563eb' },
  INTERNATIONAL: { en: 'International', hi: 'अंतरराष्ट्रीय', color: '#7c3aed' },
  BIHAR: { en: 'Bihar Special', hi: 'बिहार विशेष', color: '#059669' },
  UP: { en: 'UP Special', hi: 'उत्तर प्रदेश विशेष', color: '#0284c7' },
  ARUNACHAL: { en: 'Arunachal Special', hi: 'अरुणाचल विशेष', color: '#db2777' },
};

export interface CoverRequest {
  title: string;
  title_hi?: string;
  category?: string;
  date?: string; // YYYY-MM-DD
  slug?: string;
  /** Description of the background picture (English, no text in the image) */
  imagePrompt?: string;
  /** 2–4 word photo search query, e.g. "container port India" */
  imageSearch?: string;
}

export interface CoverResult {
  url: string;
  /** Hindi-title version, when a Devanagari font is available on the server */
  url_hi?: string;
  /** Attribution line for Wikimedia photos */
  credit?: string;
  backgroundSource: 'gemini' | 'cloudflare' | 'huggingface' | 'wikimedia' | 'gradient';
}

let imageQuotaBlockedUntil = 0;
let devanagariFontKnown: boolean | null = null;

export class ArticleCoverService {
  constructor(private getKeys: () => string[]) {}

  public async createCover(req: CoverRequest): Promise<CoverResult> {
    const prompt = req.imagePrompt || `A photograph that represents this Indian current-affairs news topic: "${req.title}"`;
    let credit: string | undefined;
    let backgroundSource: CoverResult['backgroundSource'] = 'gemini';
    let bg: Buffer | null = await this.geminiBackground(prompt);
    if (!bg) {
      bg = await cloudflareBackground(prompt);
      if (bg) backgroundSource = 'cloudflare';
    }
    if (!bg) {
      bg = await huggingFaceBackground(prompt);
      if (bg) backgroundSource = 'huggingface';
    }

    if (!bg) {
      const photo = await wikimediaBackground(req.imageSearch || req.title);
      if (photo) {
        bg = photo.buffer;
        credit = photo.credit;
        backgroundSource = 'wikimedia';
      } else {
        backgroundSource = 'gradient';
      }
    }

    const base = `ca-cover-${(req.slug || slugish(req.title)).slice(0, 50)}-${Date.now().toString(36)}`;
    const en = await composeCover(bg, req.title, req.category, req.date, 'en');
    const url = await saveImage(`${base}.webp`, en);

    let url_hi: string | undefined;
    if (req.title_hi && req.title_hi !== req.title && hasDevanagariFont()) {
      const hi = await composeCover(bg, req.title_hi, req.category, req.date, 'hi');
      url_hi = await saveImage(`${base}-hi.webp`, hi);
    }

    return { url, url_hi, credit, backgroundSource };
  }

  /** Try Gemini image models; returns null quickly when the keys have no image quota. */
  private async geminiBackground(prompt: string): Promise<Buffer | null> {
    if (Date.now() < imageQuotaBlockedUntil) return null;
    const keys = this.getKeys();
    const fullPrompt = `${prompt}\n\nStyle: photorealistic editorial news photograph, natural light, rich but not garish colours. Absolutely no text, letters, numbers, logos, flags with writing or watermarks. Keep the centre of the frame calm and uncluttered (a headline will be placed over it).`;
    let allQuotaZero = true;

    for (const model of IMAGE_MODELS) {
      for (const key of keys) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 60000);
        try {
          const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: fullPrompt }] }],
              generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '16:9' } },
            }),
            signal: ctrl.signal,
          });
          if (resp.ok) {
            const data: any = await resp.json();
            const part = data.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
            if (part) return Buffer.from(part.inlineData.data, 'base64');
            allQuotaZero = false;
          } else {
            const text = await resp.text().catch(() => '');
            if (!(resp.status === 429 && /limit:\s*0/.test(text))) allQuotaZero = false;
          }
        } catch {
          allQuotaZero = false;
        } finally {
          clearTimeout(timer);
        }
      }
    }
    if (allQuotaZero) {
      // Free-tier keys: don't retry the image models for every article of the run
      imageQuotaBlockedUntil = Date.now() + 30 * 60 * 1000;
      console.log('[ArticleCover] Gemini image models have no quota on these keys (billing needed); trying other image sources.');
    }
    return null;
  }
}

// ─── Background: other AI image generators (used only when configured in .env) ───

const AI_STYLE = 'photorealistic editorial news photograph, 16:9 wide shot, natural light, no text, no letters, no logos, no watermark, calm uncluttered centre';

/**
 * Cloudflare Workers AI (FLUX.1 schnell). Free daily allowance on any Cloudflare account.
 * .env: CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AI_TOKEN (API token with "Workers AI" permission).
 */
async function cloudflareBackground(prompt: string): Promise<Buffer | null> {
  const account = readEnv('CLOUDFLARE_ACCOUNT_ID', 'CF_ACCOUNT_ID', 'CLOUDFLARE_ACCOUNT');
  const token = readEnv('CLOUDFLARE_AI_TOKEN', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_WORKERS_AI_TOKEN', 'CF_API_TOKEN', 'CF_AI_TOKEN', 'CLOUDFLARE_TOKEN');
  if (token && !account) console.warn('[ArticleCover] Cloudflare token found but CLOUDFLARE_ACCOUNT_ID is missing; skipping Cloudflare AI.');
  if (!account || !token) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const resp = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: `${prompt}. ${AI_STYLE}`, steps: 8 }),
      signal: ctrl.signal,
    });
    if (!resp.ok) {
      console.warn(`[ArticleCover] Cloudflare AI HTTP ${resp.status}:`, (await resp.text().catch(() => '')).slice(0, 200));
      return null;
    }
    const data: any = await resp.json();
    const b64 = data?.result?.image;
    return b64 ? Buffer.from(b64, 'base64') : null;
  } catch (err: any) {
    console.warn('[ArticleCover] Cloudflare AI failed:', err.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Hugging Face Inference (FLUX.1 schnell). Small free monthly credit on a free account.
 * .env: HF_TOKEN (a "read" access token from huggingface.co/settings/tokens).
 */
async function huggingFaceBackground(prompt: string): Promise<Buffer | null> {
  const token = readEnv('HF_TOKEN', 'HUGGINGFACE_TOKEN', 'HUGGING_FACE_TOKEN');
  if (!token) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  try {
    const resp = await fetch('https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'image/png' },
      body: JSON.stringify({ inputs: `${prompt}. ${AI_STYLE}`, parameters: { width: 1280, height: 720 } }),
      signal: ctrl.signal,
    });
    const type = resp.headers.get('content-type') || '';
    if (!resp.ok || !type.startsWith('image/')) {
      console.warn(`[ArticleCover] Hugging Face HTTP ${resp.status}:`, (await resp.text().catch(() => '')).slice(0, 200));
      return null;
    }
    return Buffer.from(await resp.arrayBuffer());
  } catch (err: any) {
    console.warn('[ArticleCover] Hugging Face failed:', err.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ─── Background: Wikimedia Commons ──────────────────────────────────────────

async function wikimediaBackground(query: string): Promise<{ buffer: Buffer; credit: string } | null> {
  const q = query.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ');
  if (!q) return null;
  const GENERIC = new Set(['india', 'indian', 'government', 'news', 'scheme', 'minister', 'ministry', 'union', 'national', 'state', 'launch', 'approves', 'photo', 'meeting']);
  const keywords = q.toLowerCase().split(' ').filter(w => w.length >= 4 && !GENERIC.has(w));
  try {
    const api = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(`${q} filetype:bitmap`)}&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1600&format=json&origin=*`;
    const data: any = await fetchJson(api, 12000);
    const pages: any[] = Object.values(data?.query?.pages || {}).sort((a: any, b: any) => (a.index || 0) - (b.index || 0));
    for (const p of pages) {
      const ii = p.imageinfo?.[0];
      if (!ii || !/image\/(jpeg|png|webp)/.test(ii.mime || '')) continue;
      if ((ii.width || 0) < 900 || (ii.width || 0) < (ii.height || 0)) continue; // landscape, big enough
      const meta = ii.extmetadata || {};
      const license = stripTags(meta.LicenseShortName?.value || '');
      if (!/^(cc|public domain|pd)/i.test(license)) continue;
      // Search ranking is loose: only accept a photo whose file name mentions the topic
      const name = String(p.title || '').toLowerCase();
      if (keywords.length && !keywords.some(k => name.includes(k))) continue;
      const imgUrl = ii.thumburl || ii.url;
      const buf = await fetchBuffer(imgUrl, 20000);
      if (!buf) continue;
      const artist = stripTags(meta.Artist?.value || '').slice(0, 60) || 'Unknown';
      return { buffer: buf, credit: `Photo: ${artist} / ${license}, via Wikimedia Commons` };
    }
  } catch (err: any) {
    console.warn('[ArticleCover] Wikimedia search failed:', err.message);
  }
  return null;
}

// ─── Composition ────────────────────────────────────────────────────────────

async function composeCover(bg: Buffer | null, title: string, category: string | undefined, date: string | undefined, lang: 'en' | 'hi'): Promise<Buffer> {
  const cat = CATEGORY_LABEL[(category || 'NATIONAL').toUpperCase()] || CATEGORY_LABEL.NATIONAL;

  const background = bg
    ? await sharp(bg).resize(W, H, { fit: 'cover', position: 'attention' }).modulate({ saturation: 1.05 }).toBuffer()
    : await sharp(Buffer.from(gradientSvg(cat.color))).png().toBuffer();

  const logo = await sharp(LOGO_PATH).resize({ width: 560 }).png().toBuffer();
  const logoMeta = await sharp(logo).metadata();
  const logoH = logoMeta.height || 103;

  const overlay = overlaySvg(title, lang, cat, date, 40 + logoH);
  return sharp(background)
    .composite([
      { input: Buffer.from(overlay), top: 0, left: 0 },
      { input: logo, top: 40, left: Math.round((W - 560) / 2) },
    ])
    .webp({ quality: 84 })
    .toBuffer();
}

function gradientSvg(accent: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0f172a"/><stop offset="0.6" stop-color="#1e293b"/><stop offset="1" stop-color="${accent}"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <g stroke="#ffffff" stroke-opacity="0.05">${Array.from({ length: 24 }, (_, i) => `<line x1="${i * 60}" y1="0" x2="${i * 60 - 400}" y2="${H}"/>`).join('')}</g>
</svg>`;
}

function overlaySvg(title: string, lang: 'en' | 'hi', cat: { en: string; hi: string; color: string }, date: string | undefined, logoBottom: number): string {
  const len = [...title].length;
  const fontSize = lang === 'hi'
    ? (len <= 30 ? 60 : len <= 55 ? 52 : 44)
    : (len <= 38 ? 64 : len <= 64 ? 56 : 46);
  const maxChars = Math.floor(1060 / (fontSize * (lang === 'hi' ? 0.62 : 0.56)));
  const lines = wrap(title, maxChars, 3);
  const lineH = Math.round(fontSize * 1.22);
  const blockH = lines.length * lineH;
  const areaTop = logoBottom + 20;
  const areaBottom = H - 96;
  const firstBaseline = Math.round(areaTop + (areaBottom - areaTop - blockH) / 2 + fontSize * 0.9);
  const family = lang === 'hi'
    ? `'Nirmala UI','Noto Sans Devanagari','Mangal','Lohit Devanagari',sans-serif`
    : `'Poppins','Segoe UI','Helvetica Neue','DejaVu Sans',Arial,sans-serif`;
  const dateLabel = formatDate(date, lang);
  const catLabel = lang === 'hi' ? cat.hi : cat.en;
  const footer = lang === 'hi' ? 'दैनिक समसामयिकी' : 'Daily Current Affairs';
  const chipW = Math.max(150, [...catLabel].length * (lang === 'hi' ? 11 : 13) + 48);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#020617" stop-opacity="0.35"/>
      <stop offset="0.45" stop-color="#020617" stop-opacity="0.62"/>
      <stop offset="1" stop-color="#020617" stop-opacity="0.88"/>
    </linearGradient>
    <filter id="ts" x="-5%" y="-20%" width="110%" height="140%">
      <feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="#000" flood-opacity="0.75"/>
    </filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#shade)"/>
  <g filter="url(#ts)" font-family="${family}" font-weight="800" font-size="${fontSize}" fill="#ffffff" text-anchor="middle">
    ${lines.map((l, i) => `<text x="${W / 2}" y="${firstBaseline + i * lineH}">${xml(l)}</text>`).join('\n    ')}
  </g>
  <rect x="${W / 2 - 60}" y="${firstBaseline + (lines.length - 1) * lineH + 30}" width="120" height="6" rx="3" fill="#f59e0b"/>
  <g font-family="${family}" font-weight="700">
    <rect x="48" y="${H - 72}" width="${chipW}" height="40" rx="20" fill="${cat.color}"/>
    <text x="${48 + chipW / 2}" y="${H - 45}" font-size="20" fill="#ffffff" text-anchor="middle">${xml(catLabel)}</text>
    <text x="${W - 48}" y="${H - 45}" font-size="22" fill="#e2e8f0" text-anchor="end">${xml(footer)}${dateLabel ? ` • ${xml(dateLabel)}` : ''}</text>
  </g>
</svg>`;
}

function wrap(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if ([...next].length > maxChars && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[\s,.:;-]+$/, '')}…`;
    return kept;
  }
  return lines;
}

function formatDate(date: string | undefined, lang: 'en' | 'hi'): string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const d = new Date(`${date}T12:00:00+05:30`);
  return d.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

function hasDevanagariFont(): boolean {
  if (devanagariFontKnown !== null) return devanagariFontKnown;
  if (process.platform === 'win32') return (devanagariFontKnown = true); // Nirmala UI ships with Windows
  try {
    const out = execSync('fc-list :lang=hi family', { timeout: 5000 }).toString().trim();
    devanagariFontKnown = out.length > 0;
  } catch {
    devanagariFontKnown = false;
  }
  if (!devanagariFontKnown) console.log('[ArticleCover] No Devanagari font on this server (install fonts-noto-core); Hindi articles reuse the English cover.');
  return devanagariFontKnown;
}

// ─── Storage ────────────────────────────────────────────────────────────────

async function saveImage(filename: string, buffer: Buffer): Promise<string> {
  for (const dir of [PERSISTENT_UPLOADS_DIR, LOCAL_UPLOADS_DIR]) {
    try {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, filename), buffer);
    } catch (err: any) {
      console.warn(`[ArticleCover] Could not write ${filename} to ${dir}:`, err.message);
    }
  }
  try {
    await minioStorage.uploadBuffer(`images/${filename}`, buffer, 'image/webp', false);
  } catch (err: any) {
    console.warn(`[ArticleCover] MinIO upload for ${filename} failed:`, err.message);
  }
  const envBase = process.env.BACKEND_URL && !process.env.BACKEND_URL.includes('localhost') ? process.env.BACKEND_URL : `http://localhost:${process.env.PORT || 5000}`;
  return `${envBase.replace(/\/+$/, '')}/api/files/${filename}`;
}

/** HTML block placed at the top of the article, same markup as a full-width image from the editor. */
export function coverImageHtml(url: string, alt: string, credit?: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const caption = credit ? `<p style="font-size:11px; color:#64748b; margin-top:6px; font-weight:600; text-align:center;">${esc(credit)}</p>` : '';
  return `<div class="image-wrap-container" style="margin:1.5rem 0; float:none; clear:both; width:100%; display:block; text-align:center;"><img src="${esc(url)}" alt="${esc(alt)}" style="max-width:100%; height:auto; border-radius:12px; border:1px solid #cbd5e1; box-shadow:0 4px 12px rgba(0,0,0,0.06); width:100%; aspect-ratio:16/9; object-fit:cover;" />${caption}</div>`;
}

// ─── helpers ────────────────────────────────────────────────────────────────

async function fetchJson(url: string, timeoutMs: number): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: ctrl.signal });
    return r.ok ? await r.json() : null;
  } finally {
    clearTimeout(t);
  }
}

async function fetchBuffer(url: string, timeoutMs: number): Promise<Buffer | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: ctrl.signal });
    if (!r.ok) return null;
    return Buffer.from(await r.arrayBuffer());
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, ' ').trim();
}

function xml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function slugish(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'article';
}
