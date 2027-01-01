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

/** Every column has a name and every cell is filled; a timeline has only dates, in their order. */
function wellMade(d: Diagram): boolean {
  if (d.type === 'comparison') return d.en.rows.length >= 3 && [d.en, d.hi].every(t => t.columns.every(Boolean) && t.rows.every(r => r.length === t.columns.length && r.every(Boolean)));
  if (d.type === 'classification') return d.en.items.every(i => i.points.length || i.text);
  if (d.type !== 'timeline') return d.en.items.every(i => i.text);
  const years = d.en.items.map(i => year(i.label));
  return d.en.items.every(i => /\d/.test(i.label) && i.text) && years.every((y, i) => !i || !y || y >= years[i - 1]);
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

/**
 * Draws up one or two diagrams for each of a few articles in one request. One with a mistake in it is left out.
 * `strict` accepts an article only with a flowchart, table or timeline; the caller asks again without it for the rest.
 */
export async function writeDiagrams(articles: { title: string; content: string }[], generateJson: GenerateJson, strict = false): Promise<Map<number, Diagram[]>> {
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
- "hi" says the same as "en", item by item and row by row, in natural exam Hindi in Devanagari with the digits 0-9. Abbreviations may stay in English letters, but never mix English letters into a Hindi word.
- Never write about the exam itself.
Return ONLY valid JSON. A table has "columns" and "rows" of plain strings; every other kind has "items" (with "points" only for a classification):
{"articles":[{"article":1,"diagrams":[
 {"type":"flowchart","section":1,"en":{"title":"…","items":[{"label":"…","text":"…"}]},"hi":{"title":"…","items":[{"label":"…","text":"…"}]}},
 {"type":"comparison","section":2,"en":{"title":"…","columns":["…","…"],"rows":[["…","…"],["…","…"]]},"hi":{"title":"…","columns":["…","…"],"rows":[["…","…"],["…","…"]]}}
]}]}

${texts.map((t, i) => `ARTICLE ${i + 1}: ${t}\nHEADINGS OF ARTICLE ${i + 1}: ${heads[i].map((h, n) => `${n + 1}. ${h}`).join(' | ') || '1. (none)'}`).join('\n\n')}`, 12000, 60000);

  const out = new Map<number, Diagram[]>();
  for (const a of list(reply?.articles)) {
    const i = Number(a?.article) - 1;
    if (!texts[i] || out.has(i)) continue;
    const good: Diagram[] = [];
    for (const raw of list(a.diagrams)) {
      const d = readDiagram(raw, true);
      if (!d || !wellMade(d) || good.length >= MAX_DIAGRAMS || good.some(x => x.type === d.type)) continue;
      const en = plain(renderVisualHtml(d, 'en')), hi = plain(renderVisualHtml(d, 'hi'));
      if (HINDI.test(en) || !HINDI.test(hi) || STRAY_SCRIPT.test(en + hi) || MIXED.test(hi) || FILLER.test(en) || FILLER.test(hi) || !numbersHold(en, hi, texts[i])) continue;
      good.push({ ...d, section: Math.min(d.section, Math.max(heads[i].length, 1)) });
    }
    if (strict ? good.some(d => ['flowchart', 'comparison', 'timeline'].includes(d.type)) : good.length) out.set(i, good);
  }
  return out;
}
