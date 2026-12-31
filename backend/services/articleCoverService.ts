import fs from 'fs';
import { locatePlace, renderPlaceMap } from './placeMap';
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
 *  4. A public-domain photo from Wikimedia Commons (articles show no picture credits)
 *  5. A plain designed gradient
 */

const W = 1280;
const H = 720;
// tsc does not copy assets into dist/, so look in the source folder as well
// (compiled file lives at backend/dist/backend/services, source at backend/services)
const LOGO_PATH = [
  path.join(__dirname, '..', 'assets', 'fa-logo-banner.png'),
  path.join(__dirname, '..', '..', '..', 'assets', 'fa-logo-banner.png'),
  path.join(process.cwd(), 'assets', 'fa-logo-banner.png'),
  path.join(process.cwd(), 'backend', 'assets', 'fa-logo-banner.png'),
].find(p => fs.existsSync(p)) || path.join(__dirname, '..', 'assets', 'fa-logo-banner.png');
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
    const fullPrompt = `${prompt}\n\nStyle: vibrant cinematic photorealistic scene like a YouTube thumbnail background, rich saturated colours, golden-hour light, highly detailed. Put the main subject on the RIGHT half of the frame and keep the LEFT half open and simple (a headline will be placed there). Absolutely no text, letters, numbers, logos, flags with writing or watermarks.`;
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

const AI_STYLE = 'vibrant cinematic 16:9 wide scene, rich saturated colours, golden-hour light, highly detailed, photorealistic, main subject on the right half of the frame, open sky or soft background on the left half, no text, no letters, no logos, no watermark';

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
      // Public domain or CC0 only: a CC BY / BY-SA photo would need a credit, and articles show none
      if (!/^(cc0|public domain|pd\b|pd-)/i.test(license)) continue;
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

async function composeCover(bg: Buffer | null, title: string, category: string | undefined, _date: string | undefined, lang: 'en' | 'hi'): Promise<Buffer> {
  const cat = CATEGORY_LABEL[(category || 'NATIONAL').toUpperCase()] || CATEGORY_LABEL.NATIONAL;

  const background = bg
    ? await sharp(bg).resize(W, H, { fit: 'cover', position: 'attention' }).modulate({ saturation: 1.12, brightness: 1.02 }).toBuffer()
    : await sharp(Buffer.from(gradientSvg(cat.color))).png().toBuffer();

  const logoW = 440;
  const logo = await sharp(LOGO_PATH).resize({ width: logoW }).png().toBuffer();
  const logoH = (await sharp(logo).metadata()).height || 81;
  const logoTop = 24;

  const overlay = overlaySvg(title, lang, logoTop + logoH);
  return sharp(background)
    .composite([
      { input: Buffer.from(overlay), top: 0, left: 0 },
      { input: logo, top: logoTop, left: Math.round((W - logoW) / 2) },
    ])
    .webp({ quality: 86 })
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

const SITE_LABEL = 'FINALATTEMPTIAS.COM';

/**
 * Thumbnail-style layout: big bold title on the left (last line in yellow), black outline and
 * shadow so it reads on any photo, the site name under it, and the picture left visible on the right.
 */
function overlaySvg(title: string, lang: 'en' | 'hi', logoBottom: number): string {
  const len = [...title].length;
  const textW = 820;
  const charW = 0.6; // average glyph width of a heavy font, as a fraction of the font size
  // Balanced lines (e.g. "Wildlife Sanctuaries / in Bihar"), then the biggest font that fits
  const nLines = Math.min(4, Math.max(2, Math.ceil(len / (lang === 'hi' ? 16 : 18))));
  const lines = balanceLines(title, nLines);
  const longest = Math.max(...lines.map(l => [...l].length));
  const fontSize = Math.max(44, Math.min(lang === 'hi' ? 84 : 96, Math.floor(textW / (longest * charW))));

  const lineH = Math.round(fontSize * 1.12);
  const blockH = lines.length * lineH + 56; // title + site line
  const areaTop = logoBottom + 30;
  const areaBottom = H - 40;
  const firstBaseline = Math.round(areaTop + Math.max(0, (areaBottom - areaTop - blockH) / 2) + fontSize * 0.85);
  const x = 64;
  const italic = lang === 'en' ? ' font-style="italic"' : '';
  const family = lang === 'hi'
    ? `'Nirmala UI','Noto Sans Devanagari','Mangal','Lohit Devanagari',sans-serif`
    : `'Poppins','Montserrat','Arial Black','Segoe UI','DejaVu Sans',Arial,sans-serif`;
  const siteY = firstBaseline + (lines.length - 1) * lineH + 52;
  const siteTextW = SITE_LABEL.length * 17;

  const textLines = lines.map((l, i) => {
    const highlight = i === lines.length - 1 && lines.length > 1;
    return `<text x="${x}" y="${firstBaseline + i * lineH}" fill="${highlight ? 'url(#gold)' : '#ffffff'}">${xml(l)}</text>`;
  }).join('\n    ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="leftShade" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#000" stop-opacity="0.62"/>
      <stop offset="0.5" stop-color="#000" stop-opacity="0.3"/>
      <stop offset="0.8" stop-color="#000" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="topShade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity="0.35"/>
      <stop offset="0.3" stop-color="#000" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff7ad"/>
      <stop offset="0.45" stop-color="#fde047"/>
      <stop offset="1" stop-color="#f59e0b"/>
    </linearGradient>
    <filter id="ts" x="-5%" y="-25%" width="115%" height="150%">
      <feDropShadow dx="3" dy="5" stdDeviation="4" flood-color="#000" flood-opacity="0.8"/>
    </filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#leftShade)"/>
  <rect width="${W}" height="${H}" fill="url(#topShade)"/>
  <g filter="url(#ts)" font-family="${family}" font-weight="900"${italic} font-size="${fontSize}"
     stroke="#000000" stroke-width="${Math.round(fontSize / 11)}" stroke-linejoin="round" paint-order="stroke">
    ${textLines}
  </g>
  <g font-family="'Segoe UI','DejaVu Sans',Arial,sans-serif" font-weight="600" fill="#ffffff">
    <rect x="${x}" y="${siteY - 7}" width="70" height="2" fill="#ffffff" opacity="0.9"/>
    <text x="${x + 86}" y="${siteY}" font-size="20" letter-spacing="4">${SITE_LABEL}</text>
    <rect x="${x + 102 + siteTextW}" y="${siteY - 7}" width="70" height="2" fill="#ffffff" opacity="0.9"/>
  </g>
</svg>`;
}

/**
 * Split words into `n` lines with the shortest possible longest line; on a tie prefer longer
 * upper lines ("Wildlife Sanctuaries / in Bihar", not "Wildlife / Sanctuaries in Bihar").
 */
function balanceLines(text: string, n: number): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length <= 1) return [text.trim()];
  n = Math.min(n, words.length);
  const lenOf = (from: number, to: number) => [...words.slice(from, to).join(' ')].length;
  let best: number[] | null = null;
  let bestScore = Infinity;
  const cuts: number[] = [];
  const search = (start: number, linesLeft: number) => {
    if (linesLeft === 1) {
      const bounds = [0, ...cuts, words.length];
      const lens = bounds.slice(1).map((end, i) => lenOf(bounds[i], end));
      // longest line dominates; then prefer the first line longer than the last
      const score = Math.max(...lens) * 1000 + (lens[lens.length - 1] - lens[0]) + 500;
      if (score < bestScore) { bestScore = score; best = [...cuts]; }
      return;
    }
    for (let c = start + 1; c <= words.length - (linesLeft - 1); c++) {
      cuts.push(c);
      search(c, linesLeft - 1);
      cuts.pop();
    }
  };
  search(0, n);
  const bounds = [0, ...(best || []), words.length];
  return bounds.slice(1).map((end, i) => words.slice(bounds[i], end).join(' '));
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

export async function saveImage(filename: string, buffer: Buffer): Promise<string> {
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

// ─── In-article pictures: contextual map and personality photo ──────────────

export interface ArticlePicture { url: string; alt: string; credit: string }

const MAP_NAME = /map|projection|in its region|locator|location|claims/i;
// Legends, flags and emblems are found by the same searches but are not maps
const NOT_A_MAP = /\bkey\b|legend|bathymetr|flag|coat of arms|emblem|seal|logo|stamp/i;

/** Width-to-height ratio within the limits, so a tall legend or a thin strip is never used. */
function shapeOk(ii: any, minRatio: number, maxRatio: number): boolean {
  const w = Number(ii.width) || 0, h = Number(ii.height) || 0;
  return w > 0 && h > 0 && w / h >= minRatio && w / h <= maxRatio;
}

/** Words of a Commons file name that are not part of the person's name, years or "portrait". */
function extraNameWords(title: string, name: string): number {
  const own = new Set(name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const ignore = new Set(['file', 'jpg', 'jpeg', 'png', 'webp', 'portrait', 'photo', 'photograph', 'official', 'cropped', 'crop', 'img', 'dr', 'shri', 'sri', 'prof']);
  return title.toLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter(w => w && !own.has(w) && !ignore.has(w) && !/^\d+$/.test(w) && w.length > 1).length;
}

/** Freely licensed file from Wikimedia Commons whose name mentions every key word of `subject`. */
/**
 * Licences a commercial education site may reuse with credit: public domain, CC0, CC BY and CC BY-SA.
 * Non-commercial (NC) and no-derivatives (ND) files are never used.
 */
export function isReusableLicence(license: string): boolean {
  const l = license.toLowerCase();
  if (/\bnc\b|non-?commercial|\bnd\b|no-?deriv/.test(l)) return false;
  return /^(public domain|pd\b|pd-|cc0|cc by(-sa)?\b|cc-by(-sa)?\b)/.test(l);
}

const isPublicDomain = (license: string) => /^(public domain|pd\b|pd-|cc0)/i.test(license);

/**
 * Freely licensed file from Wikimedia Commons whose name mentions every key word of `subject`.
 * With `preferPublicDomain`, a public-domain match anywhere in the searches wins over an earlier CC BY / BY-SA one;
 * with 'only', CC BY / BY-SA files are skipped (pictures inside an article carry no credit line, so they must be public domain).
 */
async function commonsFile(
  queries: string[],
  subject: string,
  accept: (title: string, ii: any) => boolean,
  preferPublicDomain: boolean | 'only' = false,
  /** Maps only: skip an image on a dark or black background (it looks broken on the page) */
  lightBackground = false,
): Promise<{ buffer: Buffer; credit: string; title: string } | null> {
  const words = subject.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length >= 3);
  if (!words.length) return null;
  const candidates: { title: string; url: string; license: string; artist: string }[] = [];
  const download = async (c: (typeof candidates)[number]) => {
    const buf = await fetchBuffer(c.url, 20000);
    if (buf && lightBackground && await hasDarkEdges(buf)) return null;
    return buf ? { buffer: buf, credit: `${c.artist} / ${c.license}, via Wikimedia Commons`, title: c.title } : null;
  };
  for (const q of queries) {
    try {
      const api = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrnamespace=6&gsrlimit=10&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=720&format=json&origin=*`;
      // Commons answers bursts with 429: pause between searches and retry with a growing wait after a refusal
      let data: any = await fetchJson(api, 12000).catch(() => null);
      for (const wait of [3000, 8000, 15000]) {
        if (data) break;
        await sleep(wait);
        data = await fetchJson(api, 12000).catch(() => null);
      }
      if (!data) console.warn('[ArticlePicture] Wikimedia did not answer the search:', q);
      await sleep(700);
      const pages: any[] = Object.values(data?.query?.pages || {}).sort((a: any, b: any) => (a.index || 0) - (b.index || 0));
      for (const p of pages) {
        const ii = p.imageinfo?.[0];
        const title = String(p.title || '');
        if (!ii || !/image\/(jpeg|png|webp|svg\+xml)/.test(ii.mime || '')) continue;
        if (!words.every(w => title.toLowerCase().includes(w))) continue;
        const meta = ii.extmetadata || {};
        const license = stripTags(meta.LicenseShortName?.value || '');
        if (!isReusableLicence(license)) continue;
        if (preferPublicDomain === 'only' && !isPublicDomain(license)) continue;
        if (!accept(title, ii)) continue;
        if (candidates.some(c => c.title === title)) continue;
        const artist = stripTags(meta.Artist?.value || '').replace(/\s*[[(].*$/, '').slice(0, 60) || 'Unknown';
        const c = { title, url: ii.thumburl || ii.url, license, artist };
        if (!preferPublicDomain || isPublicDomain(license)) {
          const got = await download(c);
          if (got) return got;
        } else {
          candidates.push(c);
        }
      }
    } catch (err: any) {
      console.warn('[ArticlePicture] Wikimedia search failed:', err.message);
    }
  }
  for (const c of candidates) {
    const got = await download(c);
    if (got) return got;
  }
  return null;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Commons search terms that require every word of the name in the file name, e.g. intitle:"Madhav" intitle:"Gadgil". */
function titleWords(name: string): string {
  return name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length >= 3).map(w => `intitle:"${w}"`).join(' ');
}

/** True when the image's outer border is mostly dark (black map backgrounds), judged on a 32×32 copy. */
async function hasDarkEdges(buffer: Buffer): Promise<boolean> {
  try {
    const { data, info } = await sharp(buffer, { density: 72 }).flatten({ background: '#ffffff' }).resize(32, 32, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let dark = 0, total = 0;
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        if (x > 1 && x < info.width - 2 && y > 1 && y < info.height - 2) continue;
        const i = (y * info.width + x) * info.channels;
        total++;
        if ((data[i] + data[i + 1] + data[i + 2]) / 3 < 60) dark++;
      }
    }
    return dark / total > 0.4;
  } catch {
    return false;
  }
}

async function savePicture(prefix: string, name: string, buffer: Buffer, width = 720): Promise<string> {
  const webp = await sharp(buffer, { density: 144 }).resize({ width, withoutEnlargement: true }).flatten({ background: '#ffffff' }).webp({ quality: 88 }).toBuffer();
  return saveImage(`${prefix}-${slugish(name).slice(0, 40)}-${Date.now().toString(36)}.webp`, webp);
}

/**
 * Our own political map of the place (Natural Earth data, public domain; India's borders as on the official
 * map of India). Null when the place cannot be located.
 */
export async function drawPlaceMap(place: string, kind?: string, country?: string): Promise<ArticlePicture | null> {
  const p = place.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!p) return null;
  try {
    const where = await locatePlace(p, country, kind, fetchJson);
    const png = await renderPlaceMap({ name: p, kind, country, ...where });
    if (!png) return null;
    // a public-domain source needs no credit line (insertPicture checks for "public domain")
    return {
      url: await savePicture('ca-place-map', p, png, 1200), // shown full width: keep the names sharp
      alt: `Map: ${p}`,
      credit: where.shape ? 'Map: Final Attempt, from Natural Earth (public domain) and © OpenStreetMap contributors' : 'Map: Final Attempt, from Natural Earth (public domain)',
    };
  } catch (err: any) {
    console.warn(`[ArticlePicture] Drawing the map of "${p}" failed:`, err.message);
    return null;
  }
}

/** Map of a country, state, district or water body: our own map, else a public-domain locator map from Commons. */
export async function findContextMap(place: string, kind?: string): Promise<ArticlePicture | null> {
  const p = place.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!p) return null;
  const drawn = await drawPlaceMap(p, kind);
  if (drawn) return drawn;
  const file = await commonsFile(
    [`"in its region"`, `"orthographic projection"`, `"in India"`, `locator`, `location map`, `map`].map(t => `${titleWords(p)} intitle:${t.startsWith('"') ? t : `"${t}"`}`),
    p,
    // "Turkey in its region.svg", "Bihar in India.png", "Wayanad Locator map.svg"; never a photo that only mentions the place
    (title, ii) => (MAP_NAME.test(title) || title.toLowerCase().startsWith(`file:${p.toLowerCase()} in `))
      && !NOT_A_MAP.test(title) && shapeOk(ii, 0.6, 2.4),
    'only',
    true,
  );
  if (!file) return null;
  return { url: await savePicture('ca-map', p, file.buffer), alt: `Map: ${p}`, credit: `Map: ${file.credit}` };
}

// Countries whose CIA World Factbook maps draw India's borders (Jammu & Kashmir, Ladakh, Arunachal Pradesh)
// differently from the official Indian map: never used, a locator map is used instead
const NO_FOREIGN_BORDER_MAP = /^(india|pakistan|china|people's republic of china)$/i;

/**
 * Political map for "Places in News": the country with its neighbours, capital and main cities, like an
 * atlas page. Uses the CIA World Factbook map ("Nepal-CIA WFB Map.png"), which is public domain (a US
 * government work), so it needs no credit. For a state, sea or strait, `country` names the country whose
 * map shows it (e.g. Iran for the Strait of Hormuz). Falls back to a locator map.
 */
export async function findPoliticalMap(place: string, country?: string, kind?: string): Promise<ArticlePicture | null> {
  const p = place.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!p) return null;
  // our own map first: the place in the middle with its neighbours named
  const drawn = await drawPlaceMap(p, kind, country);
  if (drawn) return drawn;
  for (const c of Array.from(new Set([p, (country || '').replace(/\s+/g, ' ').trim().slice(0, 60)].filter(Boolean)))) {
    if (NO_FOREIGN_BORDER_MAP.test(c)) continue;
    const escaped = c.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
    // the English map only ("Nepal-CIA WFB Map.png", "Bangladesh-2024 CIA WFB Map.jpg"), not "-zh" or "PL" copies
    const exact = new RegExp('^File:' + escaped + '-(\\d{4} )?CIA WFB Map\\.(png|jpe?g|svg)$', 'i');
    const file = await commonsFile(
      [`${titleWords(c)} intitle:"CIA" intitle:"WFB" intitle:"Map"`],
      c,
      title => exact.test(title),
      'only',
      true,
    );
    if (file) return { url: await savePicture('ca-political-map', c, file.buffer), alt: `Political map: ${c}`, credit: `Map: ${file.credit}` };
  }
  return findContextMap(p, kind);
}

/** Public-domain portrait of a person in the news (anniversaries, obituaries, awards). */
export async function findPersonPhoto(name: string): Promise<ArticlePicture | null> {
  const n = name.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!n) return null;
  const file = await commonsFile([`${titleWords(n)} filetype:bitmap`, `${n} filetype:bitmap`, n], n,
    // A portrait is named after the person ("Madhav Gadgil.jpg", "C Rajagopalachari 1944.jpg"), not an event they attended
    (title, ii) => !MAP_NAME.test(title) && (ii.width || 0) >= 200 && extraNameWords(title, n) === 0 && shapeOk(ii, 0.5, 1.5),
    'only');
  if (!file) return null;
  return { url: await savePicture('ca-person', n, file.buffer), alt: n, credit: `Photo: ${file.credit}` };
}

/** HTML block placed at the top of the article, same markup as a full-width image from the editor. No credit line. */
export function coverImageHtml(url: string, alt: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return `<div class="image-wrap-container" style="margin:1.5rem 0; float:none; clear:both; width:100%; display:block; text-align:center;"><img src="${esc(url)}" alt="${esc(alt)}" style="max-width:100%; height:auto; border-radius:12px; border:1px solid #cbd5e1; box-shadow:0 4px 12px rgba(0,0,0,0.06); width:100%; aspect-ratio:16/9; object-fit:cover;" /></div>`;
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
