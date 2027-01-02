/**
 * Writes the diagrams (flowchart, table, timeline, groups) of articles that have none, and puts them into the article.
 * No database here: the daily news agent and the admin window both use this. The figures themselves are made in
 * articleVisuals.ts, so a diagram added here looks like every other one.
 */
import { renderVisualHtml, VISUAL_TYPES, VisualType } from './articleVisuals';
import { STRAY_SCRIPT } from './newsStyle';
import { articleSections } from './pibMedia';
import { FILLER, HINDI, MIXED, numbersHold, plain } from './textChecks';

export interface DiagramText { title: string; items: { label: string; text: string; points: string[] }[]; columns: string[]; rows: string[][] }
/** `section` is the section of the article the diagram stands after, from 1. */
export interface Diagram { type: VisualType; section: number; en: DiagramText; hi: DiagramText }

export const MAX_DIAGRAMS = 2;
type Lang = 'en' | 'hi';
type GenerateJson = (prompt: string, maxTokens: number, timeoutMs: number) => Promise<any>;

/** A strip of key numbers alone does not count: such an article still reads as plain text. */
export const hasDiagram = (html?: string) => /\bfa-(?:flow|timeline|tree)\b|<table\b/i.test(html || '');
/** The headings a diagram can stand under. */
export const diagramSections = (html?: string) => articleSections(html || '').map(s => s.text);

const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const words = (v: unknown, max: number) => plain(typeof v === 'string' || typeof v === 'number' ? v : '').replace(/\*\*/g, '').slice(0, max);

/** The AI sometimes gives a cell as {"name":"…"} and a row as {"cells":[…]} or {"column":"cell",…}. */
const cellOf = (c: any) => (c && typeof c === 'object' ? Object.values(c)[0] : c);
const rowOf = (r: any): any[] => (Array.isArray(r) ? r : r && typeof r === 'object' ? (Array.isArray(r.cells) ? r.cells : Object.values(r)) : []);

function readText(t: any): DiagramText {
  return {
    title: words(t?.title, 90),
    items: list(t?.items).slice(0, 7).map(i => ({ label: words(i?.label, 80), text: words(i?.text, 160), points: list(i?.points).map(p => words(p, 120)).filter(Boolean).slice(0, 5) })).filter(i => i.label),
    columns: list(t?.columns).map(c => words(cellOf(c), 60)).slice(0, 4),
    rows: list(t?.rows).slice(0, 8).map(r => rowOf(r).slice(0, 4).map(c => words(cellOf(c), 160))),
  };
}

/** A diagram in clean form, or null when its kind is unknown or it is too thin to draw. Hindi is checked only when it is needed. */
export function readDiagram(input: any, hindi: boolean): Diagram | null {
  const type = String(input?.type || '').toLowerCase() as VisualType;
  if (!VISUAL_TYPES.includes(type)) return null;
  const d: Diagram = { type, section: Math.max(1, Math.round(Number(input?.section)) || 1), en: readText(input?.en), hi: readText(input?.hi) };
  if (!renderVisualHtml(d, 'en')) return null;
  if (!hindi) return d;
  const same = type === 'comparison' ? d.en.rows.length === d.hi.rows.length && d.en.columns.length === d.hi.columns.length : d.en.items.length === d.hi.items.length;
  return same && renderVisualHtml(d, 'hi') ? d : null;
}

const year = (s: string) => Number(/(?<!\d)(?:1[5-9]|20)\d{2}(?!\d)/.exec(s)?.[0] || 0);

/** Why a diagram is badly made, or '': every column has a name and every cell is filled; a timeline has only dates, in their order. */
function badlyMade(d: Diagram, hindi: boolean): string {
  if (d.type === 'comparison') {
    if (d.en.rows.length < 3) return 'The table has fewer than 3 rows.';
    return (hindi ? [d.en, d.hi] : [d.en]).every(t => t.columns.every(Boolean) && t.rows.every(r => r.length === t.columns.length && r.every(Boolean))) ? '' : 'A column name or a cell of the table is empty.';
  }
  if (d.type === 'classification') return d.en.items.every(i => i.points.length || i.text) ? '' : 'A group has no points under it.';
  if (d.type !== 'timeline') return d.en.items.every(i => i.text) ? '' : 'A step has no text.';
  const years = d.en.items.map(i => year(i.label));
  if (!d.en.items.every(i => /\d/.test(i.label) && i.text)) return 'A line of the timeline has no date or no text.';
  return years.every((y, i) => !i || !y || y >= years[i - 1]) ? '' : 'The dates of the timeline are not in order.';
}

const MAIN: VisualType[] = ['flowchart', 'comparison', 'timeline'];
/** The word around a match, to show the admin where the mistake is. */
const around = (s: string, re: RegExp) => { const m = re.exec(s); return m ? s.slice(Math.max(0, m.index - 12), m.index + 12).trim() : ''; };

/**
 * Why a diagram cannot be used as it is, or ''. `fatal` means it is too broken to show. Otherwise it is a slip in
 * the text (a letter of another script, a number that does not hold), which the admin can correct in a moment.
 */
function judge(raw: any, source: string, hindi: boolean): { d?: Diagram; why: string; fatal: boolean } {
  const type = String(raw?.type || '').toLowerCase();
  const kind = VISUAL_TYPES.includes(type as VisualType) ? type : 'diagram';
  const d = readDiagram(raw, hindi);
  if (!d) {
    const probe = readDiagram(raw, false);
    return { why: !VISUAL_TYPES.includes(type as VisualType) ? `The AI gave an unknown kind of diagram ("${type.slice(0, 20)}").` : !probe ? `The ${kind} was too short to draw.` : `The English and Hindi ${kind} do not have the same number of lines.`, fatal: true };
  }
  const made = badlyMade(d, hindi);
  if (made) return { why: made, fatal: true };
  const en = plain(renderVisualHtml(d, 'en')), hi = hindi ? plain(renderVisualHtml(d, 'hi')) : '';
  const why = HINDI.test(en) ? `The English ${kind} has Hindi letters in it: “${around(en, HINDI)}”.`
    : hindi && !HINDI.test(hi) ? `The Hindi ${kind} is not in Hindi.`
      : STRAY_SCRIPT.test(en + hi) ? `A letter of another script (such as Urdu or Russian) is in the ${kind}: “${around(en + ' ' + hi, STRAY_SCRIPT)}”.`
        : hindi && MIXED.test(hi) ? `An English letter is joined to a Hindi word in the ${kind}: “${around(hi, MIXED)}”.`
          : FILLER.test(en) || FILLER.test(hi) ? `The ${kind} talks about the exam, not the news.`
            : !numbersHold(en, hindi ? hi : en, source) ? `A number in the ${kind} is not in the article, or differs between English and Hindi.` : '';
  return { d, why, fatal: false };
}

/** Puts the diagrams after their sections and changes nothing else. */
export function insertDiagrams(html: string, diagrams: Diagram[], lang: Lang): string {
  const sections = articleSections(html);
  if (!sections.length) return html;
  const at = diagrams.flatMap(d => {
    // Under the points, not beside them, so it takes the whole width
    const figure = renderVisualHtml(d, lang).replace(' fa-fig-side', '');
    return figure ? [{ end: sections[Math.min(d.section, sections.length) - 1].end, figure }] : [];
  });
  // From the last place to the first, so that the places before stay right
  for (const { end, figure } of at.reverse().sort((a, b) => b.end - a.end)) html = html.slice(0, end) + figure + html.slice(end);
  return html;
}

/** One request for the diagrams of a few articles: the AI's reply, with the text each diagram is checked against. */
async function askDiagrams(articles: { title: string; content: string }[], generateJson: GenerateJson) {
  const texts = articles.map(a => plain(`${a.title}. ${a.content}`).slice(0, 6000));
  const heads = articles.map(a => diagramSections(a.content));
  const reply = await generateJson(`You design the diagrams of a current affairs magazine for UPSC and State PCS students. For EACH article below make 1 or 2 diagrams, in English and Hindi, that let a student revise the article at a glance.

Make TWO diagrams for each article whenever it allows: a flowchart, and a comparison table or a timeline.
- The flowchart comes from a chain the article really describes. Usual ones: application → check → approval → payment; input → process → output; problem → its effect → the response → the result; introduced → committee → passed → in force. Most articles have such a chain of 3 to 6 links.
- The table has provisions, bodies, schemes, countries or aspects in the rows, and what the article says of each in the columns. A timeline takes its place when the article gives at least three dates of one development.
- Leave the flowchart out when there is no such chain. Use "classification" or "stats" as the second diagram only then.
The kinds:
1. "flowchart": a procedure (bill, court, election, scheme, treaty), how a technology works, or cause → effect → result. 3 to 6 "items". "label" is the step or event (2 to 6 words), "text" says what happens in it (up to 12 words).
   Before you give a flowchart, read it as "this happens, and THEN or THEREFORE that happens". If you could change the order of the boxes without harm, it is a list: make a table of it.
   Good: "Rupee falls" → "RBI sells dollars" → "Dollar supply rises" → "Rupee steadies". Good: "Passed in Parliament by special majority" → "Ratified by half of the states" → "President's assent".
   Bad: "Unified Dashboard" → "Voice Support" → "Single Login" (features). Bad: "Launched in 2019" → "Run by the Ministry" → "Covers fishers" (facts).
2. "comparison": a table. 2 to 4 "columns", each with a name, and 3 to 7 "rows" with a cell for every column. Cells up to 12 words and concrete: names, numbers, powers, conditions. Columns fit the topic, such as "Provision | What it says", "Body | Set up | Role", "Sector | Before | Now".
3. "timeline": how a law, institution, mission or dispute developed. 3 to 7 "items", oldest first. "label" is a year or date, never "Recent" or "Current".
4. "classification": types, parts or components under 2 to 4 heads. "label" is the head, "points" are 2 to 4 short facts under it.
5. "stats": 2 to 4 headline numbers. "label" is the number with its unit, "text" says what it measures.
Two diagrams of one article must be of different kinds and show different things.

Rules:
- Use ONLY facts, names, years and numbers that stand in the article. Add nothing of your own.
- "title" is 3 to 9 words and says what the diagram shows. Not the title of the article again.
- "section" is the number of the heading in the article that the diagram belongs under.
- "hi" says the same as "en", item by item and row by row, with the same number of items and rows, in natural exam Hindi in Devanagari with the digits 0-9. Abbreviations may stay in English letters, but never mix English letters into a Hindi word, and never use a letter of Urdu, Arabic, Russian or any other script.
- Every number in a diagram stands in the article, and the Hindi has the same numbers as the English.
- Never write about the exam itself.
Return ONLY valid JSON. A table has "columns" and "rows" of plain strings; every other kind has "items" (with "points" only for a classification):
{"articles":[{"article":1,"diagrams":[
 {"type":"flowchart","section":1,"en":{"title":"…","items":[{"label":"…","text":"…"}]},"hi":{"title":"…","items":[{"label":"…","text":"…"}]}},
 {"type":"comparison","section":2,"en":{"title":"…","columns":["…","…"],"rows":[["…","…"],["…","…"]]},"hi":{"title":"…","columns":["…","…"],"rows":[["…","…"],["…","…"]]}}
]}]}

${texts.map((t, i) => `ARTICLE ${i + 1}: ${t}\nHEADINGS OF ARTICLE ${i + 1}: ${heads[i].map((h, n) => `${n + 1}. ${h}`).join(' | ') || '1. (none)'}`).join('\n\n')}`, 12000, 60000);

  return { texts, heads, reply };
}

/** The articles of the reply, each once, as [index, its raw diagrams]. */
const repliedArticles = (reply: any, count: number) => {
  const seen = new Map<number, any[]>();
  for (const a of list(reply?.articles)) {
    const i = Number(a?.article) - 1;
    if (i >= 0 && i < count && !seen.has(i)) seen.set(i, list(a?.diagrams));
  }
  return seen;
};
const place = (d: Diagram, heads: string[]) => ({ ...d, section: Math.min(d.section, Math.max(heads.length, 1)) });

/**
 * Draws up one or two diagrams for each of a few articles in one request, for the daily news agent: nobody checks
 * them, so one with a mistake in it is left out. `strict` accepts an article only with a flowchart, table or timeline.
 */
export async function writeDiagrams(articles: { title: string; content: string }[], generateJson: GenerateJson, strict = false): Promise<Map<number, Diagram[]>> {
  const { texts, heads, reply } = await askDiagrams(articles, generateJson);
  const out = new Map<number, Diagram[]>();
  for (const [i, raws] of repliedArticles(reply, texts.length)) {
    const good: Diagram[] = [];
    for (const raw of raws) {
      const { d, why } = judge(raw, texts[i], true);
      if (!d || why || good.length >= MAX_DIAGRAMS || good.some(x => x.type === d.type)) continue;
      good.push(place(d, heads[i]));
    }
    if (strict ? good.some(d => MAIN.includes(d.type)) : good.length) out.set(i, good);
  }
  return out;
}

/** A draft for the admin. `problem` is a slip in its text that the admin should correct before saving. */
export type DraftDiagram = Diagram & { problem?: string };
export interface DraftResult { diagrams: DraftDiagram[]; reasons: string[] }

/** How good a set of drafts is: a flowchart, table or timeline first, then drafts without slips, then more of them. */
export const draftScore = (ds: DraftDiagram[]) => (ds.some(d => MAIN.includes(d.type) && !d.problem) ? 100 : 0) + (ds.some(d => MAIN.includes(d.type)) ? 10 : 0) + ds.filter(d => !d.problem).length * 2 + ds.length;
/** Good enough not to ask the AI again. */
export const draftDone = (ds: DraftDiagram[]) => ds.some(d => MAIN.includes(d.type) && !d.problem);

/**
 * Drafts for the admin window, who reads and corrects each one. A diagram with a slip in its text is kept with a
 * note of the slip, since correcting a letter is quicker than drawing it again; only one too broken to show is left
 * out. `reasons` says why each left-out or noted diagram was not clean, so that a failure can be explained.
 */
export async function draftDiagrams(articles: { title: string; content: string; hindi: boolean }[], generateJson: GenerateJson): Promise<Map<number, DraftResult>> {
  const { texts, heads, reply } = await askDiagrams(articles, generateJson);
  const replied = repliedArticles(reply, texts.length);
  const out = new Map<number, DraftResult>();
  texts.forEach((_, i) => {
    const raws = replied.get(i);
    const result: DraftResult = { diagrams: [], reasons: raws ? (raws.length ? [] : ['The AI gave no diagram for this article.']) : ['The AI left this article out of its reply.'] };
    const judged = (raws || []).map(raw => judge(raw, texts[i], articles[i].hindi));
    // Clean ones first, so that a slip is kept only where nothing clean of its kind came
    for (const { d, why, fatal } of [...judged.filter(j => !j.why), ...judged.filter(j => j.why)]) {
      if (why) result.reasons.push(why);
      if (!d || fatal || result.diagrams.length >= MAX_DIAGRAMS || result.diagrams.some(x => x.type === d.type)) continue;
      result.diagrams.push(why ? { ...place(d, heads[i]), problem: why } : place(d, heads[i]));
    }
    out.set(i, result);
  });
  return out;
}
