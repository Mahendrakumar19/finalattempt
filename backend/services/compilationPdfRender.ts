/**
 * Compilation PDFs for Final Attempt and Orbit360: the book's HTML and the Puppeteer print. No database
 * or storage here, so it can be tested on its own. The watermark is added afterwards (pdfWatermark.ts).
 *
 * Rendering runs with JavaScript off and blocks every request except the web fonts, so nothing in an
 * article body can run or fetch anything while the PDF is made.
 */
import type { CompilationSite } from '../db';
import { COVER_LOGO_PNG } from './brandLogos';

export type PdfLang = 'en' | 'hi';
export const PDF_LANGS: PdfLang[] = ['en', 'hi'];

const SECTION_ORDER = ['NATIONAL', 'INTERNATIONAL', 'EDITORIAL', 'STATE', 'PLACES', 'ALSO'];
export const SITE_NAME: Record<CompilationSite, string> = { FA: 'Final Attempt', ORBIT: 'Orbit360' };
const SITE_HOST: Record<CompilationSite, string> = { FA: 'finalattemptias.com', ORBIT: 'orbit360.in' };
export const BOOK_TEXT = {
  en: {
    types: { WEEKLY: 'Weekly', MONTHLY: 'Monthly', YEARLY: 'Yearly' } as Record<string, string>,
    title: 'Current Affairs', for: 'For UPSC, BPSC, UPPSC and other State PCS',
    initiative: 'A Final Attempt initiative', contents: 'Contents', stories: (n: number) => `${n} stories`,
    sections: { NATIONAL: 'National', INTERNATIONAL: 'International', EDITORIAL: 'Editorial', STATE: 'State special', PLACES: 'Places in news', ALSO: 'Also in news' } as Record<string, string>,
    states: { BIHAR: 'Bihar', UP: 'Uttar Pradesh', ARUNACHAL: 'Arunachal Pradesh' } as Record<string, string>,
    englishOnly: '', free: 'Free to read and share for study. Not for sale.', page: 'Page',
  },
  hi: {
    types: { WEEKLY: 'साप्ताहिक', MONTHLY: 'मासिक', YEARLY: 'वार्षिक' } as Record<string, string>,
    title: 'करेंट अफेयर्स', for: 'UPSC, BPSC, UPPSC और अन्य राज्य PCS के लिए',
    initiative: 'फ़ाइनल अटेम्प्ट की पहल', contents: 'विषय-सूची', stories: (n: number) => `${n} ख़बरें`,
    sections: { NATIONAL: 'राष्ट्रीय', INTERNATIONAL: 'अंतरराष्ट्रीय', EDITORIAL: 'संपादकीय', STATE: 'राज्य विशेष', PLACES: 'चर्चित स्थल', ALSO: 'अन्य ख़बरें' } as Record<string, string>,
    states: { BIHAR: 'बिहार', UP: 'उत्तर प्रदेश', ARUNACHAL: 'अरुणाचल प्रदेश' } as Record<string, string>,
    englishOnly: '(अभी केवल अंग्रेज़ी में)', free: 'पढ़ाई के लिए पढ़ने और साझा करने हेतु निःशुल्क। बिक्री के लिए नहीं।', page: 'पृष्ठ',
  },
};

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Article HTML for print: no scripts, frames, forms, handlers or images (images make yearly books huge). */
export function printableHtml(html: unknown): string {
  return String(html ?? '')
    .replace(/<\s*(script|style|iframe|object|embed|form|svg|video|audio|noscript)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|iframe|object|embed|link|meta|img|source|input|button)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(style|class|id)\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/(href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

export const plain = (html: unknown) => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

export function formatDate(lang: PdfLang, ymd: string) {
  const d = new Date(`${String(ymd).slice(0, 10)}T12:00:00+05:30`);
  if (Number.isNaN(d.getTime())) return String(ymd);
  return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

export function periodLabel(lang: PdfLang, c: { type: string; periodKey: string; fromDate: string; toDate: string }) {
  if (c.type === 'MONTHLY' && /^\d{4}-\d{2}$/.test(c.periodKey)) {
    const d = new Date(`${c.periodKey}-15T12:00:00+05:30`);
    return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', month: 'long', year: 'numeric' }).format(d);
  }
  if (c.type === 'YEARLY') return c.periodKey;
  return `${formatDate(lang, c.fromDate)} – ${formatDate(lang, c.toDate)}`;
}

export type Story = { id: string; title: string; summary: string; body: string; section: string; state: string; gs: string | null; date: string; englishOnly: boolean };

/** Stories by section, in reading order. */
export const groupStories = (stories: Story[]) => SECTION_ORDER.map(section => ({ section, list: stories.filter(x => x.section === section) })).filter(g => g.list.length);

/** The whole book as one HTML document. Exported for testing without a browser. */
export function bookHtml(site: CompilationSite, lang: PdfLang, c: { type: string; periodKey: string; fromDate: string; toDate: string }, stories: Story[]): string {
  const t = BOOK_TEXT[lang];
  const groups = groupStories(stories);
  const label = periodLabel(lang, c);
  const toc = groups.map(g => `
    <h3>${esc(t.sections[g.section])} <span>${esc(t.stories(g.list.length))}</span></h3>
    <ol>${g.list.map(x => `<li><a href="#s-${esc(x.id)}">${esc(x.title)}</a>${x.englishOnly ? ` <em>${esc(t.englishOnly)}</em>` : ''}</li>`).join('')}</ol>`).join('');
  const body = groups.map(g => `
    <section class="sec">
      <h2 class="sec-title">${esc(t.sections[g.section])}</h2>
      ${g.list.map(x => `
      <article id="s-${esc(x.id)}"${x.englishOnly ? ' lang="en"' : ''}>
        <div class="meta">${esc(formatDate(lang, x.date))}${x.state ? ` · ${esc(t.states[x.state] || x.state)}` : ''}${x.gs ? ` · <b>${esc(x.gs)}</b>` : ''}</div>
        <h3>${esc(x.title)}</h3>
        ${x.summary ? `<p class="lede">${esc(x.summary)}</p>` : ''}
        <div class="body">${x.body}</div>
      </article>`).join('')}
    </section>`).join('');

  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Newsreader:opsz,wght@6..72,500;6..72,700&family=Noto+Sans+Devanagari:wght@400;600;700&display=block" rel="stylesheet">
<style>
  @page { size: A4; margin: 18mm 16mm 20mm; }
  @page :first { margin: 0; }
  * { box-sizing: border-box; }
  :root { color-scheme: light; }
  html { background: #fff; }
  body { margin: 0; font: 10.5pt/1.55 Inter, "Noto Sans Devanagari", sans-serif; color: #14182A; }
  html[lang="hi"] body { font-family: "Noto Sans Devanagari", Inter, sans-serif; line-height: 1.7; }
  h1, h2, h3 { font-family: Newsreader, "Noto Sans Devanagari", serif; color: #0C1E3B; line-height: 1.25; }
  html[lang="hi"] h1, html[lang="hi"] h2, html[lang="hi"] h3 { font-family: "Noto Sans Devanagari", serif; }
  .cover { height: 297mm; background: #0C1E3B; color: #fff; padding: 30mm 22mm; display: flex; flex-direction: column; page-break-after: always; position: relative; overflow: hidden; }
  .cover .ring { position: absolute; right: -60mm; top: -40mm; width: 200mm; height: 80mm; border: 2.2mm solid #FBB12E; border-radius: 50%; transform: rotate(-25deg); opacity: .8; }
  .cover .globe { position: absolute; right: 10mm; top: 15mm; width: 70mm; height: 70mm; border-radius: 50%; border: 1.2mm solid #3A4A80; }
  .cover .brand { font: 700 22pt Inter, sans-serif; letter-spacing: .02em; }
  .cover .brand span { color: #FBB12E; }
  .cover .brand img { height: 22mm; display: block; }
  .cover .bar { position: absolute; left: 0; top: 0; bottom: 0; width: 5mm; background: #FBB12E; }
  .cover .kind { margin-top: 70mm; color: #FBB12E; font: 600 14pt Inter, "Noto Sans Devanagari", sans-serif; }
  .cover h1 { color: #fff; font-size: 40pt; margin: 4mm 0 2mm; }
  .cover .period { font-size: 20pt; color: #fff; font-family: Newsreader, "Noto Sans Devanagari", serif; }
  .cover .for { margin-top: 8mm; color: #C9CEDF; font-size: 13pt; }
  .cover .count { margin-top: 4mm; color: #C9CEDF; }
  .cover .foot { margin-top: auto; color: #A9B0C6; font-size: 10pt; display: flex; justify-content: space-between; gap: 10mm; }
  .toc { page-break-after: always; }
  .toc h2 { font-size: 22pt; margin: 0 0 6mm; }
  .toc h3 { font: 700 11pt Inter, "Noto Sans Devanagari", sans-serif; color: #7A4A04; margin: 5mm 0 2mm; }
  .toc h3 span { color: #5A6072; font-weight: 400; }
  .toc ol { margin: 0; padding-left: 6mm; }
  .toc li { margin: 1mm 0; }
  .toc a { color: inherit; text-decoration: none; }
  .toc em { color: #5A6072; font-size: 9pt; }
  .sec-title { font: 700 15pt Inter, "Noto Sans Devanagari", sans-serif; color: #fff; background: #0C1E3B; padding: 3mm 5mm; border-radius: 2mm; margin: 0 0 5mm; break-after: avoid; }
  .sec { break-before: page; }
  article { margin: 0 0 7mm; padding-bottom: 5mm; border-bottom: .3mm solid #E4E0D6; }
  article h3 { font-size: 15pt; margin: 1mm 0 2mm; break-after: avoid; }
  .meta { color: #5A6072; font-size: 9pt; }
  .meta b { color: #0C1E3B; }
  .lede { font-size: 11pt; color: #3B4157; margin: 0 0 3mm; }
  .body h2, .body h3, .body h4 { font-size: 12pt; margin: 4mm 0 1.5mm; font-family: Inter, "Noto Sans Devanagari", sans-serif; break-after: avoid; }
  .body p { margin: 0 0 2mm; }
  .body ul, .body ol { margin: 0 0 2mm; padding-left: 6mm; }
  .body table { border-collapse: collapse; width: 100%; margin: 2mm 0; font-size: 9.5pt; break-inside: avoid; }
  .body th, .body td { border: .3mm solid #D9D4C8; padding: 1.2mm 2mm; text-align: left; vertical-align: top; }
  .body th { background: #F1EDE3; }
  .body a { color: #1D4E9E; text-decoration: none; }
</style></head><body>
<div class="cover">
  ${site === 'FA'
    ? `<div class="bar"></div><div class="brand"><img src="data:image/png;base64,${COVER_LOGO_PNG}" alt="Final Attempt"></div>`
    : '<div class="globe"></div><div class="ring"></div><div class="brand">orbit<span>360</span>.in</div>'}
  <div class="kind">${esc(t.types[c.type] || c.type)}</div>
  <h1>${esc(t.title)}</h1>
  <div class="period">${esc(label)}</div>
  <div class="for">${esc(t.for)}</div>
  <div class="count">${esc(t.stories(stories.length))}</div>
  <div class="foot"><span>${esc(site === 'FA' ? SITE_HOST.FA : t.initiative)}</span><span>${esc(t.free)}</span></div>
</div>
<div class="toc"><h2>${esc(t.contents)}</h2>${toc}</div>
${body}
</body></html>`;
}

// ─────────────────────────── Rendering ───────────────────────────────────────

const ALLOWED = /^(data:|https:\/\/fonts\.googleapis\.com\/|https:\/\/fonts\.gstatic\.com\/)/;

export async function renderPdf(html: string, site: CompilationSite): Promise<Buffer> {
  const puppeteer = (await import('puppeteer')).default;
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  });
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', r => (ALLOWED.test(r.url()) || r.url() === 'about:blank' ? r.continue() : r.abort()));
    await page.setContent(html, { waitUntil: 'load', timeout: 120_000 });
    // Web fonts load after the page; Hindi printed before Noto Devanagari arrives would fall back to a system font
    await page.evaluate('document.fonts.ready.then(() => true)').catch(() => {});
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      // Latin text only: header and footer cannot use the web fonts, and a server may have no Devanagari font
      footerTemplate: `<div style="width:100%;font-size:8pt;color:#5A6072;padding:0 16mm;display:flex;justify-content:space-between;font-family:Arial,Helvetica,sans-serif"><span>${SITE_HOST[site]}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
      timeout: 300_000,
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close().catch(() => {});
  }
}


// ─────────────────────────── Share cards (Hindi) ─────────────────────────────
// Link-preview images for Hindi pages. The Orbit360 app draws English cards itself, but its image
// library cannot join Devanagari letters (matras land in the wrong place), so Chrome draws these.

export type CardText = { kicker: string; title: string; footer: string; items?: string[] };

/** 1080x1080 daily post: date, heading, up to five numbered stories. */
export function postHtml(c: CardText): string {
  const items = (c.items || []).slice(0, 5).map(x => (x.length > 110 ? x.slice(0, 107).trimEnd() + '…' : x));
  return `<!DOCTYPE html><html lang="hi"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@700&family=Noto+Sans+Devanagari:wght@400;700&display=block" rel="stylesheet">
<style>
  html, body { margin: 0; width: 1080px; height: 1080px; overflow: hidden; background: #0C1E3B; }
  body { font-family: "Noto Sans Devanagari", Inter, sans-serif; color: #fff; box-sizing: border-box; padding: 72px; display: flex; flex-direction: column; position: relative; }
  .ring { position: absolute; right: -200px; top: -150px; width: 640px; height: 300px; border-radius: 50%; border: 10px solid #FBB12E; transform: rotate(-22deg); opacity: .8; }
  .brand { font: 700 44px Inter, sans-serif; position: relative; } .brand span { color: #FBB12E; }
  .kicker { color: #FBB12E; font-size: 32px; font-weight: 700; margin-top: 56px; }
  h1 { margin: 8px 0 32px; font-size: 60px; line-height: 1.25; }
  ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 22px; counter-reset: n; }
  li { display: grid; grid-template-columns: 52px 1fr; gap: 20px; font-size: 31px; line-height: 1.4; counter-increment: n; }
  li::before { content: counter(n); background: #FBB12E; color: #0C1E3B; font: 700 28px Inter, sans-serif; border-radius: 50%; width: 52px; height: 52px; display: grid; place-items: center; }
  .foot { margin-top: auto; font-size: 27px; color: #C9CEDF; border-top: 2px solid #24406E; padding-top: 24px; }
</style></head><body>
<div class="ring"></div>
<div class="brand">orbit<span>360</span>.in</div>
<div class="kicker">${esc(c.kicker)}</div>
<h1>${esc(c.title)}</h1>
<ol>${items.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
<div class="foot">${esc(c.footer)}</div>
</body></html>`;
}

export function cardHtml(c: CardText): string {
  const title = c.title.length > 160 ? c.title.slice(0, 157).trimEnd() + '…' : c.title;
  const size = title.length > 110 ? 44 : title.length > 80 ? 52 : title.length > 50 ? 60 : 68;
  return `<!DOCTYPE html><html lang="hi"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@700&family=Noto+Sans+Devanagari:wght@400;700&display=block" rel="stylesheet">
<style>
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #0C1E3B; }
  body { font-family: Inter, "Noto Sans Devanagari", sans-serif; color: #fff; position: relative; box-sizing: border-box; padding: 64px 72px; display: flex; flex-direction: column; }
  .ring { position: absolute; right: -170px; top: -120px; width: 620px; height: 300px; border-radius: 50%; border: 10px solid #FBB12E; transform: rotate(-22deg); opacity: .85; }
  .globe { position: absolute; right: 40px; top: 40px; width: 240px; height: 240px; border-radius: 50%; border: 5px solid #3A4A80; }
  .brand { font: 700 40px Inter, sans-serif; letter-spacing: 1px; position: relative; }
  .brand span { color: #FBB12E; }
  .bottom { margin-top: auto; position: relative; }
  .kicker { color: #FBB12E; font-size: 30px; font-weight: 700; margin-bottom: 14px; font-family: "Noto Sans Devanagari", Inter, sans-serif; }
  h1 { margin: 0; font-size: ${size}px; line-height: 1.32; font-weight: 700; max-width: 1040px; font-family: "Noto Sans Devanagari", Inter, sans-serif; }
  .foot { margin-top: 28px; font-size: 26px; color: #C9CEDF; font-family: "Noto Sans Devanagari", Inter, sans-serif; }
</style></head><body>
<div class="ring"></div><div class="globe"></div>
<div class="brand">orbit<span>360</span>.in</div>
<div class="bottom"><div class="kicker">${esc(c.kicker)}</div><h1>${esc(title)}</h1><div class="foot">${esc(c.footer)}</div></div>
</body></html>`;
}

let cardBrowser: Promise<any> | null = null;
let cardsRunning = 0;

/** One Chrome kept open for cards, at most two cards at a time. Null when busy, so the caller can fall back. */
export async function renderCardPng(c: CardText, layout: 'card' | 'post' = 'card'): Promise<Buffer | null> {
  if (cardsRunning >= 2) return null;
  cardsRunning++;
  try {
    if (!cardBrowser) {
      const puppeteer = (await import('puppeteer')).default;
      cardBrowser = puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] });
      cardBrowser.then((b: any) => b.on('disconnected', () => { cardBrowser = null; })).catch(() => { cardBrowser = null; });
    }
    const browser = await cardBrowser;
    const page = await browser.newPage();
    try {
      await page.setJavaScriptEnabled(false);
      await page.setRequestInterception(true);
      page.on('request', (r: any) => (ALLOWED.test(r.url()) || r.url() === 'about:blank' ? r.continue() : r.abort()));
      await page.setViewport(layout === 'post' ? { width: 1080, height: 1080 } : { width: 1200, height: 630 });
      await page.setContent(layout === 'post' ? postHtml(c) : cardHtml(c), { waitUntil: 'load', timeout: 20_000 });
      await page.evaluate('document.fonts.ready.then(() => true)').catch(() => {});
      return Buffer.from(await page.screenshot({ type: 'png' }));
    } finally {
      await page.close().catch(() => {});
    }
  } finally {
    cardsRunning--;
  }
}
