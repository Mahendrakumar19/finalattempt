/**
 * What the pages of the Press Information Bureau have besides their text: infographics and tables, and the daily
 * "Backgrounders", which explain one topic with several of both.
 *
 * PIB lets its material be reproduced free of charge when it is accurate and the source is named, but not what
 * belongs to others. So every picture carries "Source: PIB", and photos are never taken.
 */
import * as cheerio from 'cheerio';
import crypto from 'crypto';
import sharp from 'sharp';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const LIST = 'https://pib.gov.in/ViewBackgrounder.aspx?MenuId=473';
const MAX_LOOKED_AT = 10;
const MAX_IN_ARTICLE = 3;

export interface PibPicture { url: string; alt: string; alt_hi: string; section: number; hindi: boolean }

export const isPibPage = (url: string) => /^https:\/\/(www\.)?pib\.gov\.in\//i.test(url);
const words = (s: string) => s.replace(/\s+/g, ' ').trim();
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** PIB is slow at times and leaves requests unanswered, so a second try follows. pib.gov.in only sends one on to www. */
async function get(url: string, secondTry = false): Promise<Response> {
  try {
    const res = await fetch(url.replace(/^https:\/\/pib\.gov\.in\//i, 'https://www.pib.gov.in/'), { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(secondTry ? 20000 : 12000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res;
  } catch (e) {
    if (secondTry) throw e;
    return get(url, true);
  }
}

/** Backgrounders on PIB's list, with the date each was posted (YYYY-MM-DD). */
export async function listBackgrounders(): Promise<{ title: string; link: string; date: string }[]> {
  const $ = cheerio.load(await (await get(LIST)).text());
  const seen = new Set<string>();
  return $('a[href*="PressNoteDetails.aspx"]').toArray().flatMap(a => {
    const id = /NoteId=(\d+)/i.exec($(a).attr('href') || '')?.[1], title = words($(a).text());
    const posted = /Posted on:\s*(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})/.exec(words($(a).parent().text()));
    const month = posted ? 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(posted[2].toLowerCase()) / 3 + 1 : 0;
    if (!id || seen.has(id) || title.length < 5 || !posted || month < 1) return [];
    seen.add(id);
    return [{ title, link: `https://pib.gov.in/PressNoteDetails.aspx?NoteId=${id}&ModuleId=3`, date: `${posted[3]}-${String(month).padStart(2, '0')}-${posted[1].padStart(2, '0')}` }];
  });
}

const pages = new Map<string, Promise<string>>();
/** The page of a release. Its text, tables and pictures are read at different times, so it is kept for a while. */
function page(url: string): Promise<string> {
  let p = pages.get(url);
  if (!p) {
    p = get(url).then(r => r.text());
    p.catch(() => pages.delete(url));
    pages.set(url, p);
    if (pages.size > 30) pages.delete(pages.keys().next().value!);
  }
  return p;
}

/** The data tables of a release, one line for each row. Tables that only lay out the page or frame a text are left out. */
export async function pibTables(url: string): Promise<string> {
  if (!isPibPage(url)) return '';
  const $ = cheerio.load(await page(url));
  const out = new Set<string>();
  $('table').each((_, t) => {
    if ($(t).find('table').length) return;
    const rows = $(t).find('tr').toArray().map(r => $(r).children('td,th').toArray().map(c => words($(c).text()))).filter(r => r.some(Boolean));
    const full = rows.filter(r => r.length >= 2 && r.length <= 8);
    if (full.length < 3 || full.length < rows.length - 2 || rows.flat().some(c => c.length > 300) || !full.slice(1).some(r => r.some(c => /\d/.test(c)))) return;
    out.add(rows.slice(0, 25).map(r => r.join(' | ')).join('\n'));
  });
  return [...out].slice(0, 4).join('\n\n').slice(0, 5000);
}

/** Pictures of a release that are big enough to read, and not cut in strange shapes. */
async function candidates(urls: string[]): Promise<Buffer[]> {
  const links = new Set<string>();
  let failed = 0; // so that a release that could not be read is not taken for one without pictures
  for (const url of urls.filter(isPibPage)) {
    const $ = cheerio.load(await page(url).catch(() => { failed++; return ''; }));
    $('img').each((_, el) => { const src = $(el).attr('src') || ''; if (/^https:\/\/static\.pib\.gov\.in\/WriteReadData\/userfiles\//i.test(src)) links.add(src); });
  }
  const found = await Promise.all([...links].slice(0, 20).map(async src => {
    try {
      const data = Buffer.from(await (await get(src)).arrayBuffer());
      const { width = 0, height = 0 } = await sharp(data).metadata();
      return width >= 340 && height >= 180 && width / height > 0.6 && width / height < 3.2 ? data : null;
    } catch { failed++; return null; }
  }));
  const good = found.filter((b): b is Buffer => !!b).slice(0, MAX_LOOKED_AT);
  if (!good.length && failed) throw new Error('PIB did not send the page or its pictures.');
  return good;
}

/**
 * Infographics of these releases that help the article, each with the section it belongs after. `store` keeps the file
 * and gives its address. `patient` asks a busy AI once more after a while, for work that nobody is waiting for.
 */
export async function pibPictures(
  urls: string[], article: { title: string; headings: string[] },
  look: (prompt: string, images: Buffer[]) => Promise<any>, store: (name: string, data: Buffer) => Promise<string>, patient = true,
): Promise<PibPicture[]> {
  const images = await candidates(urls);
  if (!images.length || !article.headings.length) return [];
  const small = await Promise.all(images.map(b => sharp(b).resize({ width: 700, withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 80 }).toBuffer()));
  const ask = () => look(`These ${images.length} pictures, numbered from 1 in the order given, are from releases of the Press Information Bureau of India. Choose those that belong in this note for UPSC and State PCS students.

Title: ${article.title}
Sections:
${article.headings.map((h, i) => `${i + 1}. ${h}`).join('\n')}

- "kind": exactly one of
  "infographic": a designed graphic that teaches facts by itself: a chart, timeline, map, diagram, process, or list of provisions, features or figures;
  "photo": anything taken with a camera, also a stage, a screen or slide in a hall, a banner behind people, a collage of photos, or photos of a device or place with labels on them;
  "poster": announces or advertises an event, a day, a launch, a challenge, a grant, or a call for applications or proposals, with a big name or slogan, theme, date, venue, QR code or contact details, even when it also has some facts;
  "document": a page, letter, book cover, certificate, or a long list or table of plain text;
  "other": logo, icon, invitation, screenshot of social media.
- "fits" is true only when the facts in it are about the topic of this note. A graphic on another scheme or topic of the same release does not fit.
- "score" from 1 to 10: how useful it is for the exam and how easily its text can be read. Prize money, winners and schedules of an event are not useful.
- "section": the number of the section it should follow.
- "language": "en", or "hi" when most of its text is Hindi.
- "title" and "title_hi": what it shows, in 3 to 10 words, in English and in Hindi.
Return ONLY JSON: {"pictures":[{"n":1,"kind":"infographic","fits":true,"score":8,"section":2,"language":"en","title":"…","title_hi":"…"}]}`, small);
  // The free keys allow a few requests a minute; this runs in the background, so it can wait for the next minute
  const reply = await ask().catch(async e => { if (!patient) throw e; await new Promise(r => setTimeout(r, 45000)); return ask(); });

  const list = (Array.isArray(reply?.pictures) ? reply.pictures : Array.isArray(reply?.items) ? reply.items : Array.isArray(reply) ? reply : [])
    .filter((p: any) => p?.kind === 'infographic' && p.fits === true && Number(p.score) >= 7 && images[Number(p.n) - 1])
    .sort((a: any, b: any) => Number(b.score) - Number(a.score));
  const used = new Set<number>(), out: PibPicture[] = [];
  for (const p of list) {
    if (out.length >= MAX_IN_ARTICLE || used.has(Number(p.n))) continue;
    used.add(Number(p.n));
    const data = images[Number(p.n) - 1];
    const url = await store(`ca-pib-${crypto.createHash('sha1').update(data).digest('hex').slice(0, 16)}.webp`, await sharp(data).resize({ width: 1200, withoutEnlargement: true }).flatten({ background: '#ffffff' }).webp({ quality: 90 }).toBuffer());
    const alt = words(String(p.title || article.title)).slice(0, 120);
    out.push({ url, alt, alt_hi: words(String(p.title_hi || alt)).slice(0, 120), section: Math.min(Math.max(Math.round(Number(p.section)) || 1, 1), article.headings.length), hindi: p.language === 'hi' });
  }
  return out;
}

const WHY = /^(why in (the )?news|चर्चा में क्यों|खबरों में क्यों)/i;

/** The sections of an article without "Why in News?", each with the place in the text where its points end. Older articles have plain h2 or h3 headings. */
export function articleSections(html: string): { text: string; end: number }[] {
  const $ = cheerio.load(html, { sourceCodeLocationInfo: true } as cheerio.CheerioParserOptions);
  const own = (sel: string) => $(sel).toArray().filter(h => !$(h).closest('aside,figure,table').length && words($(h).text()));
  const level = own('h2.fa-h').length ? 'h2.fa-h' : own('h2').length ? 'h2' : 'h3';
  const stop = `h1,h2,${level === 'h3' ? 'h3,' : ''}aside,.fa-conclusion,.fa-source`;
  return own(level).filter(h => !$(h).hasClass('fa-why') && !WHY.test(words($(h).text()))).flatMap(h => {
    // Right after the points of the section, before a diagram of ours that follows them
    const last = ($(h).nextUntil(stop).filter('ul,ol,p').last()[0] || h) as { sourceCodeLocation?: { endOffset: number } };
    const end = last.sourceCodeLocation?.endOffset;
    return end ? [{ text: words($(h).text()), end }] : [];
  });
}

/** Puts the pictures after their sections and changes nothing else. A Hindi graphic goes in the Hindi article only. */
export function insertPibPictures(html: string, pictures: PibPicture[], lang: 'en' | 'hi'): string {
  const sections = articleSections(html);
  if (!sections.length) return html;
  const at = pictures.filter(p => !(p.hindi && lang === 'en') && !html.includes(p.url)).map(p => {
    const alt = esc(lang === 'hi' ? p.alt_hi : p.alt);
    return {
      end: sections[Math.min(Math.max(p.section, 1), sections.length) - 1].end,
      figure: `<figure class="fa-pic fa-pib"><img src="${esc(p.url)}" alt="${alt}" loading="lazy" /><figcaption>${lang === 'hi' ? 'स्रोत: PIB' : 'Source: PIB'}</figcaption></figure>`,
    };
  });
  // From the last place to the first, so that the places before stay right; pictures of one section keep their order
  for (const { end, figure } of at.reverse().sort((a, b) => b.end - a.end)) html = html.slice(0, end) + figure + html.slice(end);
  return html;
}
