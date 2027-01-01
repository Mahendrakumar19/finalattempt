/**
 * The compilation magazine of Final Attempt and Orbit360: its chapters, its HTML and the Puppeteer print. No database
 * or storage here, so it can be tested on its own. The watermark is added afterwards (pdfWatermark.ts).
 *
 * Rendering runs with JavaScript off and blocks every request except the web fonts, so nothing in an
 * article body can run or fetch anything while the PDF is made. Pictures are already inside the HTML.
 */
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRef, PDFString } from 'pdf-lib';
import type { CompilationSite } from '../db';
import { COVER_LOGO_PNG } from './brandLogos';
import { COVER, Cover } from './magazineCover';
import type { MonthMaps } from './compilationMaps';
import { CHAPTERS, Chapter, DIGEST, sameHeadline, titleWords } from './magazinePlan';
import { KIND_COLOR, MapPlace, MapSide, monthMapSvg, PlaceKind } from './monthMap';

export type PdfLang = 'en' | 'hi';
export const PDF_LANGS: PdfLang[] = ['en', 'hi'];

export const SITE_NAME: Record<CompilationSite, string> = { FA: 'Final Attempt', ORBIT: 'Orbit360' };
export const SITE_HOST: Record<CompilationSite, string> = { FA: 'finalattemptias.com', ORBIT: 'orbit360.in' };
export const BOOK_TEXT = {
  en: {
    types: { WEEKLY: 'Weekly', MONTHLY: 'Monthly', YEARLY: 'Yearly' } as Record<string, string>,
    kinds: { WEEKLY: 'Weekly Magazine', MONTHLY: 'Monthly Magazine', YEARLY: 'Yearly Compilation' } as Record<string, string>,
    title: 'Current Affairs', orbit: 'Orbit', factsNote: 'Important news from the Press Information Bureau (PIB), in brief for the exam', for: 'For UPSC, BPSC, UPPSC and other State PCS',
    initiative: 'A Final Attempt initiative', contents: 'Contents', issue: 'In this issue', numbers: ['Chapters', 'Topics', 'Maps', 'Topics with a quiz'], shorts: 'News in Shorts', editorial: 'Editorial',
    chapters: {
      POLITY: 'Polity and Governance', IR: 'International Relations', ECONOMY: 'Economy', SECURITY: 'Security and Defence', ENVIRONMENT: 'Environment and Geography',
      SOCIAL: 'Social Issues', SCIENCE: 'Science and Technology', CULTURE: 'History, Art and Culture', ETHICS: 'Ethics', SCHEMES: 'Schemes in News',
      STATE: 'State Special', PLACES: 'Places in News', PERSONALITIES: 'Personalities in News',
    } as Record<Chapter, string>,
    states: { BIHAR: 'Bihar', UP: 'Uttar Pradesh', ARUNACHAL: 'Arunachal Pradesh' } as Record<string, string>,
    englishOnly: '', free: 'Free to read and share for study. Not for sale.', quiz: 'Scan the code to take the quiz on this topic',
    guide: 'How to use this magazine', source: 'Source', map: 'Map of the Month', maps: { WORLD: 'World Map', INDIA: 'India Map' } as Record<MapSide, string>,
    mapKinds: { PLACE: 'Place', ROUTE: 'Sea route', PARK: 'Protected area', RIVER: 'River', CONFLICT: 'Conflict zone' } as Record<PlaceKind, string>,
    trackers: { WEEKLY: 'Weekly Reading Tracker', MONTHLY: 'Monthly Reading Tracker', YEARLY: 'Yearly Reading Tracker' } as Record<string, string>, tracker: ['Chapter', 'Topics', 'Read', 'MCQs', 'Revised'],
    guideRows: [['Box', 'Static background to revise along with the news'], ['Diagram', 'Flowcharts, tables, timelines and key numbers for quick recall'], ['QR code', 'Scan it to take the quiz on that topic'], ['News in Shorts', 'Brief facts, useful for Prelims']],
  },
  hi: {
    types: { WEEKLY: 'साप्ताहिक', MONTHLY: 'मासिक', YEARLY: 'वार्षिक' } as Record<string, string>,
    kinds: { WEEKLY: 'साप्ताहिक पत्रिका', MONTHLY: 'मासिक पत्रिका', YEARLY: 'वार्षिक संकलन' } as Record<string, string>,
    title: 'समसामयिकी', orbit: 'ऑर्बिट', factsNote: 'पत्र सूचना कार्यालय (PIB) के महत्वपूर्ण समाचार, परीक्षा के लिए संक्षेप में', for: 'UPSC, BPSC, UPPSC और अन्य राज्य PCS के लिए',
    initiative: 'फ़ाइनल अटेम्प्ट की पहल', contents: 'विषय-सूची', issue: 'इस अंक में', numbers: ['अध्याय', 'विषय', 'मानचित्र', 'क्विज़ वाले विषय'], shorts: 'संक्षिप्त समाचार', editorial: 'संपादकीय',
    chapters: {
      POLITY: 'राजव्यवस्था और शासन', IR: 'अंतरराष्ट्रीय संबंध', ECONOMY: 'अर्थव्यवस्था', SECURITY: 'सुरक्षा और रक्षा', ENVIRONMENT: 'पर्यावरण और भूगोल',
      SOCIAL: 'सामाजिक मुद्दे', SCIENCE: 'विज्ञान एवं प्रौद्योगिकी', CULTURE: 'इतिहास, कला एवं संस्कृति', ETHICS: 'नीतिशास्त्र', SCHEMES: 'चर्चित योजनाएँ',
      STATE: 'राज्य विशेष', PLACES: 'चर्चित स्थल', PERSONALITIES: 'चर्चित व्यक्तित्व',
    } as Record<Chapter, string>,
    states: { BIHAR: 'बिहार', UP: 'उत्तर प्रदेश', ARUNACHAL: 'अरुणाचल प्रदेश' } as Record<string, string>,
    englishOnly: '(अभी केवल अंग्रेज़ी में)', quiz: 'इस विषय की क्विज़ के लिए कोड स्कैन करें', free: 'पढ़ाई के लिए पढ़ने और साझा करने हेतु निःशुल्क। बिक्री के लिए नहीं।',
    guide: 'इस पत्रिका का उपयोग कैसे करें', source: 'स्रोत', map: 'माह का मानचित्र', maps: { WORLD: 'विश्व मानचित्र', INDIA: 'भारत का मानचित्र' } as Record<MapSide, string>,
    mapKinds: { PLACE: 'स्थान', ROUTE: 'समुद्री मार्ग', PARK: 'संरक्षित क्षेत्र', RIVER: 'नदी', CONFLICT: 'संघर्ष क्षेत्र' } as Record<PlaceKind, string>,
    trackers: { WEEKLY: 'साप्ताहिक अध्ययन ट्रैकर', MONTHLY: 'मासिक अध्ययन ट्रैकर', YEARLY: 'वार्षिक अध्ययन ट्रैकर' } as Record<string, string>, tracker: ['अध्याय', 'विषय', 'पढ़ा', 'MCQ हल किए', 'दोहराया'],
    guideRows: [['बॉक्स', 'समाचार के साथ दोहराने योग्य स्थैतिक जानकारी'], ['आरेख', 'प्रवाह चार्ट, तालिकाएँ, समयरेखा और मुख्य आँकड़े'], ['QR कोड', 'इसे स्कैन करके उस विषय की क्विज़ हल करें'], ['संक्षिप्त समाचार', 'प्रारंभिक परीक्षा के लिए उपयोगी संक्षिप्त तथ्य']],
  },
};

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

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

type Period = { type: string; periodKey: string; fromDate: string; toDate: string; facts?: { en: string; hi: string }[]; maps?: MonthMaps | null };

/** The facts before Chapter 1, or null when none are saved. The name says how many there are. */
export function factSection(lang: PdfLang, c: Pick<Period, 'facts'>): { id: string; name: string; note: string; list: string[]; html: string } | null {
  const list = (c.facts || []).map(f => f[lang]).filter(Boolean);
  if (!list.length) return null;
  const t = BOOK_TEXT[lang];
  return { id: 'pib-facts', name: `PIB-${list.length} ${t.orbit}`, note: t.factsNote, list, html: `<ol>${list.map(x => `<li>${esc(x).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</li>`).join('')}</ol>` };
}

/** The two maps of the month with their lists, or null when none are saved. */
export function mapSection(lang: PdfLang, c: Pick<Period, 'maps'>): { id: string; name: string; maps: { name: string; image: Buffer; places: { kind: PlaceKind; kindName: string; name: string; note: string }[] }[] } | null {
  const t = BOOK_TEXT[lang];
  const maps = (['WORLD', 'INDIA'] as const).flatMap(side => {
    const m = c.maps?.[side];
    return m?.image[lang] ? [{ name: t.maps[side], image: m.image[lang], places: m.places.map(p => ({ kind: p.kind, kindName: t.mapKinds[p.kind], name: lang === 'hi' ? p.name_hi : p.name, note: lang === 'hi' ? p.note_hi : p.note })) }] : [];
  });
  return maps.length ? { id: 'month-map', name: t.map, maps } : null;
}

/** What the reading tracker lists: every chapter with the number of its topics, the PIB news before them and the maps after them. */
export function trackerRows(lang: PdfLang, c: Period, chapters: BookChapter[]): { no: string; name: string; count: number }[] {
  const facts = factSection(lang, c), maps = mapSection(lang, c);
  return [
    ...(facts ? [{ no: '', name: facts.name, count: facts.list.length }] : []),
    ...chapters.map(ch => ({ no: ch.no, name: ch.name, count: ch.full.length + ch.shorts.length })),
    ...(maps ? [{ no: '', name: maps.name, count: maps.maps.reduce((n, m) => n + m.places.length, 0) }] : []),
  ];
}

/** One article, ready to print. `body` is the full text, or only its gist when the article goes in the shorts. */
export type Story = {
  id: string; title: string; subject: Chapter | typeof DIGEST; full: boolean; body: string; picture: string;
  items: { title: string; body: string }[]; // the parts of a daily "Also in News" note
  labels: string[]; state: string; date: string; englishOnly: boolean;
  source?: string; // the newspaper or agency named under the heading
  quiz?: { url: string; png: string } | null; // the quiz on this article, and its QR code
};
export type Entry = { id: string; no: string; title: string; story: Story | null; body: string };
export type BookChapter = { id: string; no: string; key: Chapter | typeof DIGEST; name: string; full: Entry[]; shortsNo: string; shorts: Entry[] };

/** The explanations in front of the magazine. The one about QR codes is only there when a topic has one. */
export const guideRows = (lang: PdfLang, chapters: BookChapter[]) => {
  const codes = chapters.some(ch => ch.key !== DIGEST && [...ch.full, ...ch.shorts].some(e => e.story?.quiz));
  return BOOK_TEXT[lang].guideRows.filter(([name]) => codes || !name.startsWith('QR'));
};

/** The main stories named on the cover: the first full article of each subject. */
export const leadEntries = (chapters: BookChapter[]): Entry[] =>
  chapters.filter(ch => ch.full.length && !['PLACES', 'PERSONALITIES', 'STATE', DIGEST].includes(ch.key)).map(ch => ch.full[0]).slice(0, 6);

/** What the magazine holds, for the band at the foot of the cover. */
export function coverNumbers(lang: PdfLang, chapters: BookChapter[]): [number, string][] {
  const names = BOOK_TEXT[lang].numbers;
  const all = chapters.flatMap(ch => [...ch.full, ...ch.shorts]);
  const maps = all.filter(e => /class="fa-pic"/.test(`${e.story?.picture || ''}${e.body}`)).length;
  const quizzes = chapters.filter(ch => ch.key !== DIGEST).flatMap(ch => [...ch.full, ...ch.shorts]).filter(e => e.story?.quiz).length;
  return ([[chapters.length, names[0]], [all.length, names[1]], [maps, names[2]], [quizzes, names[3]]] as [number, string][]).filter(([n]) => n > 0);
}

/** Chapters with their numbers: full articles first, then the chapter's shorts. The PDF and the Word file both use this. */
export function bookChapters(lang: PdfLang, stories: Story[]): BookChapter[] {
  const t = BOOK_TEXT[lang];
  const out: BookChapter[] = [];
  for (const key of CHAPTERS) {
    const list = stories.filter(s => s.subject === key);
    if (!list.length) continue;
    const no = String(out.length + 1);
    const entry = (s: Story, n: string): Entry => ({ id: `a-${n.replace(/\./g, '-')}`, no: n, title: s.title, story: s, body: s.body });
    const full = list.filter(s => s.full).map((s, i) => entry(s, `${no}.${i + 1}`));
    const shortsNo = `${no}.${full.length + 1}`;
    const shorts = list.filter(s => !s.full).map((s, i) => entry(s, `${shortsNo}.${i + 1}`));
    out.push({ id: `c-${no}`, no, key, name: `${t.chapters[key]} ${t.orbit}`, full, shortsNo, shorts });
  }
  // The daily notes repeat news that has its own article, and each other
  const seen = stories.filter(s => s.subject !== DIGEST).map(s => titleWords(s.title));
  const no = String(out.length + 1);
  const shorts: Entry[] = [];
  for (const s of stories) if (s.subject === DIGEST) for (const item of s.items) {
    const words = titleWords(item.title);
    if (seen.some(w => sameHeadline(w, words))) continue;
    seen.push(words);
    const n = `${no}.${shorts.length + 1}`;
    shorts.push({ id: `a-${n.replace(/\./g, '-')}`, no: n, title: item.title, story: s, body: item.body });
  }
  if (shorts.length) out.push({ id: `c-${no}`, no, key: DIGEST, name: t.shorts, full: [], shortsNo: '', shorts });
  return out;
}

const cssText = (s: string) => `"${s.replace(/["\\\n<]/g, ' ')}"`;

/** The whole magazine as one HTML document. `pages` holds the page of each entry, known after a first print. */
export function bookHtml(site: CompilationSite, lang: PdfLang, c: Period, stories: Story[], pages: Record<string, number> = {}, cover: Cover | null = null): string {
  const t = BOOK_TEXT[lang];
  const chapters = bookChapters(lang, stories);
  const label = periodLabel(lang, c);
  const lead = leadEntries(chapters);
  const line = (cls: string, id: string, no: string, title: string) =>
    `<li class="${cls}"><a href="#${id}"><span class="n">${no}</span><span class="x">${esc(title)}</span><span class="p">${pages[id] || ''}</span></a></li>`;
  const only = (e: Entry) => (e.story?.englishOnly && t.englishOnly ? ` ${t.englishOnly}` : '');
  const facts = factSection(lang, c);
  const maps = mapSection(lang, c);
  const toc = (facts ? line('ch', facts.id, '', facts.name) : '') + chapters.map(ch => [
    line('ch', ch.id, ch.no, ch.name),
    ...ch.full.map(e => line('ar', e.id, e.no, e.title + only(e))),
    ch.shortsNo && ch.shorts.length ? line('ar', `s-${ch.no}`, ch.shortsNo, t.shorts) : '',
    // A year has well over a thousand of these
    ...(c.type === 'YEARLY' ? [] : ch.shorts.map(e => line('sh', e.id, e.no, e.title + only(e)))),
  ].join('')).join('') + (maps ? line('ch', maps.id, '', maps.name) : '');

  const en = (e: Entry) => (e.story?.englishOnly ? ' lang="en"' : '');
  // The code stands beside the heading; on a screen it is a link
  const withCode = (e: Entry, top: string, hint: boolean) => {
    const quiz = e.story?.quiz;
    if (!quiz) return top;
    return `<div class="head"><div>${top}${hint ? `<a class="hint" href="${esc(quiz.url)}">${esc(t.quiz)}</a>` : ''}</div><a href="${esc(quiz.url)}"><img src="data:image/png;base64,${quiz.png}" alt="${esc(t.quiz)}"></a></div>`;
  };
  const full = (ch: BookChapter, e: Entry) => {
    const s = e.story!;
    const labels = [s.state && (t.states[s.state] || s.state), ...s.labels].filter(Boolean).map(x => `<b>${esc(x)}</b>`).join('') + (s.source ? `<span>${esc(t.source)}: ${esc(s.source)}</span>` : '');
    if (ch.key === 'PLACES') return `<article class="place"${en(e)}>${withCode(e, `<h2 id="${e.id}"><i>${e.no}</i><span>${esc(e.title)}</span></h2>${labels ? `<div class="labels">${labels}</div>` : ''}`, true)}${s.picture}<div>${e.body}</div></article>`;
    return `<article${en(e)}>${withCode(e, `<h2 id="${e.id}"><i>${e.no}</i><span>${esc(e.title)}</span></h2>${labels ? `<div class="labels">${labels}</div>` : ''}`, true)}<div class="body">${e.body}</div></article>`;
  };
  const shortHead = (e: Entry) => `<h3 id="${e.id}"><i>${e.no}</i><span>${esc(e.title)}</span></h3>`;
  const shorts = (ch: BookChapter) => (ch.shorts.length ? `${ch.shortsNo ? `<h2 class="shorts-title" id="s-${ch.no}"><i>${ch.shortsNo}</i><span>${esc(t.shorts)}</span></h2>` : ''}
    <div class="shorts">${ch.shorts.map(e => `<div class="short"${en(e)}>${ch.key === DIGEST ? shortHead(e) : withCode(e, shortHead(e), false)}${e.body}${ch.key !== DIGEST && e.story?.source ? `<div class="labels"><span>${esc(t.source)}: ${esc(e.story.source)}</span></div>` : ''}</div>`).join('')}</div>` : '');
  const body = (facts ? `<section class="chapter facts"><h1 id="${facts.id}">${esc(facts.name)}</h1><p class="note">${esc(facts.note)}</p>${facts.html}</section>` : '') + chapters.map(ch => `<section class="chapter"><h1 id="${ch.id}"><span>${ch.no}</span>${esc(ch.name)}</h1>${ch.full.map(e => full(ch, e)).join('')}${shorts(ch)}</section>`).join('') + (maps ? `<section class="chapter maps"><h1 id="${maps.id}">${esc(maps.name)}</h1>${maps.maps.map(m => `<div class="map"><h2>${esc(m.name)}</h2><img src="data:image/jpeg;base64,${m.image.toString('base64')}" alt="${esc(m.name)}"><p class="key">${[...new Set(m.places.map(p => p.kind))].map(k => `<span><i style="background:${KIND_COLOR[k]}"></i>${esc(t.mapKinds[k])}</span>`).join('')}</p><ol>${m.places.map((p, i) => `<li><i style="background:${KIND_COLOR[p.kind]}">${i + 1}</i><span><b>${esc(p.name)}:</b> ${esc(p.note)}</span></li>`).join('')}</ol></div>`).join('')}</section>` : '');
  const rule = 'border-bottom: .4mm solid #F28C00; padding-bottom: 1.5mm; margin-bottom: 3mm; vertical-align: bottom;';

  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(`${t.kinds[c.type] || ''} ${t.title}: ${label}`.trim())}</title>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700;800&family=Noto+Sans+Devanagari:wght@400;600;700&display=block" rel="stylesheet">
<style>
  @page { size: A4; margin: 19mm 14mm 15mm;
    @top-left { content: ${cssText(SITE_NAME[site])}; font: 700 10pt Poppins, Arial; color: #0C1E3B; ${rule} }
    @top-center { content: ""; ${rule} }
    @top-right { content: ${cssText(`${t.title} | ${label}`)}; font: 600 8.5pt Poppins, "Noto Sans Devanagari", Arial; color: #5A6072; text-align: right; ${rule} }
    @bottom-left { content: ${cssText(SITE_HOST[site])}; font: 8pt Poppins, Arial; color: #5A6072; }
    @bottom-right { content: counter(page); font: 700 9pt Poppins, Arial; color: #0C1E3B; } }
  @page :first { margin: 0;
    @top-left { content: none; border: 0; } @top-center { content: none; border: 0; } @top-right { content: none; border: 0; }
    @bottom-left { content: none; } @bottom-right { content: none; } }
  * { box-sizing: border-box; }
  :root { color-scheme: light; }
  body { margin: 0; background: #fff; color: #1A1F2E; font: 8.8pt/1.5 Poppins, "Noto Sans Devanagari", sans-serif; }
  html[lang="hi"] body { font-size: 9pt; line-height: 1.6; }
  h1, h2, h3 { line-height: 1.3; break-after: avoid; }
  p { margin: 0 0 1.2mm; orphans: 2; widows: 2; }
  ul, ol { margin: 0 0 1.2mm; padding-left: 5mm; }
  li { margin: .3mm 0; }
  li::marker { color: #A85B00; }
  a { color: inherit; text-decoration: none; }
  h2 i, h3 i { font-style: normal; color: #A85B00; flex: none; }

  .cover { height: 296.5mm; background: #0C1E3B center top / 210mm 297mm no-repeat; color: #fff; position: relative; break-after: page; overflow: hidden; box-shadow: 0 1mm #0C1E3B; }
  .cover > * { position: absolute; left: 14mm; right: 14mm; }
  .cover .top { top: 13mm; display: flex; justify-content: space-between; align-items: center; gap: 8mm; }
  .cover .top img { height: 13mm; }
  .cover .word { font-weight: 800; font-size: 26pt; } .cover .word span { color: #FBB12E; }
  .cover .when { background: #F28C00; color: #0C1E3B; font-weight: 700; font-size: 12.5pt; line-height: 1.3; padding: 2mm 5mm; border-radius: 2mm; text-align: center; max-width: 74mm; }
  .cover .mid { top: 40mm; }
  .cover .kind { display: inline-block; background: #FBB12E; color: #0C1E3B; font-weight: 700; font-size: 14pt; line-height: 1.3; padding: 1.3mm 4mm; }
  .cover .name { font-size: ${lang === 'hi' ? 60 : 62}pt; font-weight: 800; line-height: ${lang === 'hi' ? 1.35 : 0.98}; margin: ${lang === 'hi' ? '3mm 0 4mm' : '4mm 0 3.5mm'}; max-width: 150mm; }
  .cover .for { color: #fff; font-size: 11.5pt; font-weight: 600; }
  .cover .issue { top: ${COVER.photosTop + COVER.photosHeight + 6}mm; }
  .cover .issue b.t { color: #FBB12E; font-size: 12pt; }
  .cover ol { list-style: none; margin: 1.5mm 0 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 0 8mm; }
  .cover li { border-top: .25mm solid #3A4A70; margin: 0; padding: 1.7mm 0; font-size: 9.2pt; line-height: 1.35; font-weight: 600; display: flex; gap: 3mm; }
  .cover li b { color: #FBB12E; flex: none; min-width: 7mm; }
  .cover .chapters { top: 122mm; } .cover .chapters li { font-size: 12pt; padding: 3.2mm 0; }
  .cover .stats { top: 259mm; height: 22mm; left: 0; right: 0; padding: 0 14mm; background: #F28C00; display: flex; align-items: center; color: #0C1E3B; }
  .cover .stats div { flex: 1; text-align: center; font-size: 9.5pt; font-weight: 600; line-height: 1.3; } .cover .stats div + div { border-left: .3mm solid #0C1E3B; }
  .cover .stats b { display: block; font-size: 19pt; font-weight: 800; line-height: 1.15; }
  .cover .foot { top: 285.5mm; color: #C9CEDF; font-size: 8.6pt; display: flex; justify-content: space-between; gap: 10mm; }

  .toc { break-after: page; }
  .toc > h1 { font-size: 19pt; color: #0C1E3B; margin: 0 0 4mm; }
  .toc ul { columns: 2; column-gap: 9mm; list-style: none; margin: 0; padding: 0; }
  .toc li { break-inside: avoid; margin: 0; }
  .toc a { display: flex; gap: 2mm; font-size: 8.8pt; line-height: 1.4; padding: .6mm 0; }
  .toc .n { flex: none; min-width: 9mm; } .toc .x { flex: 1; } .toc .p { font-weight: 600; }
  .toc .ch { break-after: avoid; }
  .toc .ch a { font-weight: 700; color: #0C1E3B; font-size: 10pt; border-bottom: .3mm solid #F28C00; margin: 3mm 0 1mm; }
  .toc .ch:first-child a { margin-top: 0; }
  .toc .ar a { font-weight: 600; }
  .toc .sh a { padding-left: 4mm; font-size: 8.2pt; color: #3B4157; } .toc .sh .n { min-width: 12mm; }
  .guide { margin-top: 9mm; background: #FFF6E6; border-radius: 2mm; padding: 4mm 5mm; break-inside: avoid; }
  .guide b { font-size: 11pt; color: #0C1E3B; }
  .guide dl { display: grid; grid-template-columns: 36mm 1fr; gap: 1mm 3mm; margin: 2mm 0 0; } .guide dt { font-weight: 700; } .guide dd { margin: 0; }

  .chapter { break-before: ${c.type === 'WEEKLY' ? 'auto' : 'page'}; }
  .toc + .chapter { break-before: auto; }
  .chapter > h1 { background: #0C1E3B; color: #fff; font-size: 16pt; font-weight: 800; margin: 0 0 5mm; padding: 3mm 5mm; border-radius: 1.5mm; display: flex; gap: 5mm; clear: both; }
  .chapter > h1 span { color: #FBB12E; }
  .facts .note { color: #5A6072; margin-bottom: 3mm; }
  .facts ol { padding-left: 0; list-style-position: outside; margin-bottom: 7mm; }
  .facts li { break-inside: avoid; margin: 0 0 2mm 7mm; } .facts li::marker { font-weight: 700; }
  .facts + .chapter, .maps { break-before: page; }
  .map + .map { break-before: page; }
  .map h2 { font-size: 13pt; color: #0C1E3B; margin: 0 0 2.5mm; }
  .map > img { display: block; max-width: 100%; max-height: 150mm; margin: 0 auto 2.5mm; }
  .map .key { display: flex; flex-wrap: wrap; gap: 1mm 6mm; justify-content: center; font-size: 8.4pt; margin-bottom: 3mm; } .map .key span { display: flex; align-items: center; gap: 1.5mm; }
  .map .key i { width: 3mm; height: 3mm; border-radius: 50%; }
  .map ol { columns: 2; column-gap: 8mm; list-style: none; padding: 0; }
  .map li { display: flex; gap: 2.5mm; break-inside: avoid; margin: 0 0 2mm; } .map li > i { flex: none; width: 5mm; height: 5mm; border-radius: 50%; color: #fff; font: 700 7.5pt/5mm Poppins, sans-serif; text-align: center; }
  .tracker { margin-top: 9mm; break-inside: avoid; }
  .tracker > b { font-size: 13pt; color: #0C1E3B; } .tracker table { margin-top: 2.5mm; }
  .tracker td { padding: 1.7mm 2.5mm; vertical-align: middle; } .tracker .t { text-align: center; width: 24mm; } .tracker td:first-child { font-weight: 600; }
  .tracker td i { display: inline-block; width: 4.2mm; height: 4.2mm; border: .4mm solid #0C1E3B; border-radius: .8mm; vertical-align: middle; }
  article { margin: 0 0 7mm; }
  article::after { content: ""; display: block; clear: both; }
  article h2, .shorts-title { background: #E8EEF8; color: #0C1E3B; font-size: 12.5pt; margin: 0 0 1.5mm; padding: 2mm 4mm; display: flex; gap: 3mm; clear: both; }
  .shorts-title { margin-bottom: 3mm; }
  .head { display: flex; gap: 3mm; align-items: flex-start; clear: both; break-inside: avoid; break-after: avoid; margin-bottom: 1mm; }
  .head > div { flex: 1; } .head > a { flex: none; } .head img { display: block; width: 19mm; height: 19mm; image-rendering: pixelated; }
  .hint { display: block; font-size: 8.4pt; font-weight: 600; color: #A85B00; }
  .short .head img { width: 16mm; height: 16mm; }
  .labels { display: flex; gap: 2mm; margin-bottom: 1mm; break-after: avoid; }
  .labels b { font-size: 8pt; color: #A85B00; border: .25mm solid #E9B667; border-radius: 1mm; padding: .2mm 2mm; }
  .labels span { font-size: 8pt; color: #5A6072; padding: .2mm 0; }
  .body .fa-key { font-size: 13pt; font-weight: 600; line-height: 1.42; color: #0C1E3B; border-left: 1.4mm solid #F28C00; padding: .5mm 0 .5mm 4mm; margin: 2mm 0 3mm; break-inside: avoid; } .fa-key b { color: #A85B00; }
  .body h3 { font-size: 9.6pt; font-weight: 700; color: #0C1E3B; margin: 2.4mm 0 1.2mm; background: #F1F5FB; border-left: 1mm solid #F28C00; padding: .7mm 2.5mm; }
  .fa-conclusion { border-top: .25mm solid #D5DAE5; padding-top: 1.5mm; margin-top: 2.5mm; }
  .fa-box { clear: both; background: #FFF6E6; border: .25mm solid #EBC98F; border-radius: 1.5mm; padding: 2mm 4mm; margin: 2.5mm 0; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
  .body .fa-box h3 { margin: 0 0 1mm; padding: 0; background: none; border: 0; font-size: 10pt; } .fa-box ul { margin: 0; }
  .fa-pic { float: right; clear: right; width: 40%; margin: 1mm 0 3mm 5mm; border: .25mm solid #CBD5E1; border-radius: 1.5mm; padding: 1mm; break-inside: avoid; }
  .fa-pic img { width: 100%; max-height: 80mm; object-fit: contain; display: block; }
  .fa-pic.fa-pib { float: none; clear: both; width: 66%; margin: 2mm auto 3mm; }
  .fa-pic.fa-pib img { max-height: 95mm; }
  figcaption { font-size: 7.5pt; color: #5A6072; text-align: center; }
  .fa-fig { clear: both; margin: 2.5mm 0; break-inside: avoid; border: .3mm solid #9DB2D6; border-radius: 1.5mm; padding: 0 3mm 3mm; background: #F6F9FD; }
  .fa-fig > figcaption { font-size: 9.6pt; font-weight: 700; color: #fff; background: #1D3A6E; margin: 0 -3mm 3mm; padding: 1.3mm 3mm; border-radius: 1.2mm 1.2mm 0 0; }
  .fa-stats, .fa-flow, .fa-timeline, .fa-tree { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 2.5mm; }
  :is(.fa-stats, .fa-flow, .fa-timeline, .fa-tree) > li { flex: 1 1 28mm; margin: 0; font-size: 8.5pt; line-height: 1.4; background: #fff; border: .25mm solid #D5DDEC; border-radius: 1mm; padding: 2mm 2.5mm; position: relative; }
  :is(.fa-flow, .fa-timeline, .fa-tree) > li > b { color: #0C1E3B; font-size: 9.4pt; }
  .fa-stats > li > b { color: #0C1E3B; font-size: 13pt; line-height: 1.25; display: block; } .fa-stats span { color: #4A5166; }
  .fa-flow { gap: 3.5mm 6mm; counter-reset: step; }
  .fa-flow > li { counter-increment: step; background: #FFF6E6; border: .35mm solid #F28C00; border-radius: 1.5mm; }
  .fa-flow > li > b::before { content: counter(step); display: inline-block; width: 4.6mm; height: 4.6mm; margin-right: 1.5mm; border-radius: 50%; background: #F28C00; color: #0C1E3B; font-size: 7.6pt; line-height: 4.6mm; text-align: center; }
  .fa-flow > li:not(:last-child)::after { content: "→"; position: absolute; right: -5.4mm; top: 50%; transform: translateY(-50%); font-size: 12pt; color: #A85B00; font-weight: 700; }
  .fa-timeline > li { border-top: 1mm solid #F28C00; }
  .fa-tree > li { flex-basis: 40%; border-top: 1mm solid #0C1E3B; } .fa-tree ul { margin: 0; padding-left: 3.5mm; }
  table { border-collapse: collapse; width: 100%; font-size: 8.7pt; margin: 1.5mm 0; }
  th, td { border: .25mm solid #C6D2E8; padding: 1.3mm 2mm; text-align: left; vertical-align: top; background: #fff; overflow-wrap: anywhere; }
  th { background: #0C1E3B; color: #fff; }
  tr { break-inside: avoid; }
  .fa-fig table { margin: 0; } .fa-fig tr:nth-child(even) > td { background: #EEF3FB; } .fa-fig td:first-child { font-weight: 600; color: #0C1E3B; }
  .place { break-inside: avoid; }
  .place > .fa-pic { float: left; clear: left; width: 46%; margin: 1mm 5mm 1mm 0; }
  .place ul { padding-left: 0; list-style-position: inside; }
  .shorts { columns: 2; column-gap: 8mm; margin-bottom: 7mm; }
  .short { margin-bottom: 4mm; break-inside: avoid; }
  .short h3 { font-size: 9.8pt; color: #0C1E3B; margin: 0 0 1mm; border-bottom: .3mm solid #C6D2E8; padding-bottom: 1mm; display: flex; gap: 2mm; }
  .short p, .short li { font-size: 8.9pt; }
</style></head><body>
<div class="cover"${cover ? ` style="background-image:url(data:image/jpeg;base64,${cover.jpeg.toString('base64')})"` : ''}>
  <div class="top">${site === 'FA' ? `<img src="data:image/png;base64,${COVER_LOGO_PNG}" alt="Final Attempt">` : '<div class="word">orbit<span>360</span>.in</div>'}<div class="when">${esc(label).replace('– ', '–<br>')}</div></div>
  <div class="mid"><div class="kind">${esc(t.kinds[c.type] || c.type)}</div><div class="name">${esc(t.title)}</div><div class="for">${esc(t.for)}</div></div>
  ${cover?.photos && lead.length ? `<div class="issue"><b class="t">${esc(t.issue)}</b><ol>${lead.map(e => `<li><b>${e.no}</b><span>${esc(e.title)}</span></li>`).join('')}</ol></div>`
    : `<ol class="chapters">${chapters.map(ch => `<li><b>${ch.no}</b>${esc(ch.name)}</li>`).join('')}</ol>`}
  <div class="stats">${coverNumbers(lang, chapters).map(([n, name]) => `<div><b>${n}</b>${esc(name)}</div>`).join('')}</div>
  <div class="foot"><span>${esc(site === 'FA' ? SITE_HOST.FA : t.initiative)}</span><span>${esc(t.free)}</span></div>
</div>
<div class="toc"><h1>${esc(t.contents)}</h1><ul>${toc}</ul>
  <div class="guide"><b>${esc(t.guide)}</b><dl>${guideRows(lang, chapters).map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl></div>
  <div class="tracker"><b>${esc(t.trackers[c.type] || t.trackers.MONTHLY)}</b><table><tr>${t.tracker.map((x, i) => `<th${i ? ' class="t"' : ''}>${esc(x)}</th>`).join('')}</tr>${trackerRows(lang, c, chapters).map(r => `<tr><td>${r.no ? `${r.no}. ` : ''}${esc(r.name)}</td><td class="t">${r.count}</td>${'<td class="t"><i></i></td>'.repeat(3)}</tr>`).join('')}</table></div></div>
${body}
</body></html>`;
}

// ─────────────────────────── Rendering ───────────────────────────────────────

const ALLOWED = /^(data:|https:\/\/fonts\.googleapis\.com\/|https:\/\/fonts\.gstatic\.com\/)/;

/** The page (from 1) of every link target in a PDF printed by Chrome. */
export async function targetPages(pdf: Buffer): Promise<Record<string, number>> {
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  const pageNo = new Map(doc.getPages().map((p, i) => [p.ref.toString(), i + 1] as const));
  const out: Record<string, number> = {};
  const add = (name: string, value: unknown) => {
    let v: any = value instanceof PDFRef ? doc.context.lookup(value) : value;
    if (v instanceof PDFDict) v = v.lookup(PDFName.of('D'));
    const page = v instanceof PDFArray ? v.get(0) : null;
    if (page instanceof PDFRef && pageNo.has(page.toString())) out[name] = pageNo.get(page.toString())!;
  };
  const dests = doc.catalog.lookup(PDFName.of('Dests'));
  if (dests instanceof PDFDict) for (const [k, v] of dests.entries()) add(k.decodeText(), v);
  const walk = (node: any) => {
    if (!(node instanceof PDFDict)) return;
    const names = node.lookup(PDFName.of('Names')), kids = node.lookup(PDFName.of('Kids'));
    if (names instanceof PDFArray) for (let i = 0; i + 1 < names.size(); i += 2) { const k = names.lookup(i); if (k instanceof PDFString || k instanceof PDFHexString) add(k.decodeText(), names.get(i + 1)); }
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(kids.lookup(i));
  };
  const tree = doc.catalog.lookup(PDFName.of('Names'));
  if (tree instanceof PDFDict) walk(tree.lookup(PDFName.of('Dests')));
  return out;
}

/** Prints the magazine twice: the first print tells on which page everything lands, the second has those numbers in the contents. */
export async function renderBook(site: CompilationSite, lang: PdfLang, c: Period, stories: Story[], cover: Cover | null = null): Promise<Buffer> {
  const puppeteer = (await import('puppeteer')).default;
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  });
  try {
    const print = async (html: string) => {
      const page = await browser.newPage();
      try {
        await page.setJavaScriptEnabled(false);
        await page.setRequestInterception(true);
        page.on('request', r => (ALLOWED.test(r.url()) || r.url() === 'about:blank' ? r.continue() : r.abort()));
        await page.setContent(html, { waitUntil: 'load', timeout: 180_000 });
        // Web fonts load after the page; Hindi printed before Noto Devanagari arrives would fall back to a system font
        await page.evaluate('document.fonts.ready.then(() => true)').catch(() => {});
        // The outline gives the PDF its bookmarks
        return Buffer.from(await page.pdf({ printBackground: true, preferCSSPageSize: true, outline: true, tagged: true, timeout: 300_000 }));
      } finally {
        await page.close().catch(() => {});
      }
    };
    let pages = await targetPages(await print(bookHtml(site, lang, c, stories, {}, cover)));
    let pdf = await print(bookHtml(site, lang, c, stories, pages, cover));
    const now = await targetPages(pdf);
    // A page number can push a contents line over, which moves everything after it
    if (JSON.stringify(now) !== JSON.stringify(pages)) { pages = now; pdf = await print(bookHtml(site, lang, c, stories, pages, cover)); }
    return pdf;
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

/** A map of the month as a picture in each language. Chrome draws it because the image library cannot join Devanagari letters. */
export async function monthMapPngs(map: MapSide, places: MapPlace[], langs: PdfLang[]): Promise<Partial<Record<PdfLang, Buffer>>> {
  const puppeteer = (await import('puppeteer')).default;
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] });
  try {
    const out: Partial<Record<PdfLang, Buffer>> = {};
    for (const lang of langs) {
      const { svg, width, height } = monthMapSvg(map, places, lang);
      const page = await browser.newPage();
      await page.setJavaScriptEnabled(false);
      await page.setRequestInterception(true);
      page.on('request', r => (ALLOWED.test(r.url()) || r.url() === 'about:blank' ? r.continue() : r.abort()));
      await page.setViewport({ width, height, deviceScaleFactor: 1.6 });
      await page.setContent(`<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Poppins:ital,wght@0,600;0,700;1,600&family=Noto+Sans+Devanagari:wght@600;700&display=block" rel="stylesheet"><style>body{margin:0}svg{display:block}</style></head><body>${svg}</body></html>`, { waitUntil: 'load', timeout: 60_000 });
      await page.evaluate('document.fonts.ready.then(() => true)').catch(() => {});
      out[lang] = Buffer.from(await page.screenshot({ type: 'png' }));
      await page.close();
    }
    return out;
  } finally {
    await browser.close().catch(() => {});
  }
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
