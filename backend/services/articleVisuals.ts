/**
 * Contextual diagrams for auto-drafted current-affairs notes.
 *
 * The writer model returns a small JSON "visual"; this file validates it and renders plain HTML
 * (styled by the `.fa-fig` rules in frontend/src/app/globals.css). Nothing the model writes is
 * used as markup, and an incomplete visual is dropped rather than shown half-empty.
 */

type Lang = 'en' | 'hi';

export const VISUAL_TYPES = ['flowchart', 'timeline', 'classification', 'comparison', 'stats'] as const;
export type VisualType = (typeof VISUAL_TYPES)[number];

/** Part of the writer prompt that describes when to add a visual and its JSON shape. */
export const VISUAL_PROMPT_RULES = `- visuals: 1–2 diagrams, like the infographics in a good current-affairs magazine. Every note needs at least one. Prefer a "flowchart" (how it works, the procedure, cause → effect → result) or a "comparison" table; use "stats" only as the second visual or when nothing else fits. Use them only for structured material the note itself explains: how a process works step by step, dated milestones, officially named types or components, two things being compared, or 2–4 headline numbers from the news. Never put objectives, benefits, significance, challenges or general statements in a diagram. Choose the type that fits; do not default to classification. Two visuals must be of different types and go after different sections.
  - "flowchart": a process, procedure or cause-and-effect chain (3–6 items, in order).
  - "timeline": how a law, institution or dispute developed (3–7 items, label = year).
  - "classification": officially named types, components or measures grouped under 2–4 headings (2–6 items; put concrete facts in points, not praise).
  - "comparison": two or three things side by side (2–4 columns, 2–7 rows).
  - "stats": 2–4 key numbers from the news (label = the number with its unit, e.g. "26 of 163" or "₹2.1 lakh crore"; text = what it measures, up to 10 words).
  - Keep the text short: label up to 6 words, text/points up to 12 words. Every fact, number and year must also appear in the note. "en" and "hi" must match item by item.`;

export const VISUAL_PROMPT_JSON = `  "visuals": [{
    "type": "flowchart | timeline | classification | comparison | stats",
    "afterSection": 1,
    "en": { "title": "...", "items": [{ "label": "...", "text": "...", "points": ["..."] }], "columns": ["..."], "rows": [["..."]] },
    "hi": { "title": "...", "items": [{ "label": "...", "text": "...", "points": ["..."] }], "columns": ["..."], "rows": [["..."]] }
  }],`

function clean(v: unknown, max: number): string {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  return String(v).replace(/<[^>]*>/g, ' ').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const array = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** HTML for one language of a visual, or '' when the data is missing or too thin to be useful. */
export function renderVisualHtml(visual: any, lang: Lang): string {
  const type = String(visual?.type || '').toLowerCase() as VisualType;
  const data = visual?.[lang];
  const title = clean(data?.title, 90);
  if (!VISUAL_TYPES.includes(type) || !title) return '';

  const figure = (inner: string, side: boolean) =>
    `<figure class="fa-fig${side ? ' fa-fig-side' : ''}"><figcaption>${esc(title)}</figcaption>${inner}</figure>`;

  if (type === 'comparison') {
    const columns = array(data.columns).map(c => clean(c, 60)).slice(0, 4);
    if (columns.length < 2) return '';
    const rows = array(data.rows)
      .map(r => columns.map((_, i) => clean(array(r)[i], 160)))
      .filter(r => r.filter(Boolean).length >= 2)
      .slice(0, 8);
    if (rows.length < 2) return '';
    const head = columns.map(c => `<th>${esc(c)}</th>`).join('');
    const bodyRows = rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('');
    return figure(`<table><thead><tr>${head}</tr></thead><tbody>${bodyRows}</tbody></table>`, false);
  }

  const items = array(data.items)
    .map((it: any) => ({
      label: clean(it?.label, 80),
      text: clean(it?.text, 160),
      points: array(it?.points).map(p => clean(p, 120)).filter(Boolean).slice(0, 5),
    }))
    .filter(it => it.label)
    .slice(0, 7);

  if (type === 'stats') {
    const stats = items.filter(it => /\d/.test(it.label) && it.text).slice(0, 4);
    if (stats.length < 2) return '';
    return figure(`<ul class="fa-stats">${stats.map(it => `<li><b>${esc(it.label)}</b><span>${esc(it.text)}</span></li>`).join('')}</ul>`, false);
  }

  if (type === 'classification') {
    if (items.length < 2) return '';
    const cards = items.map(it => {
      const points = it.points.length ? it.points : it.text ? [it.text] : [];
      return `<li><b>${esc(it.label)}</b>${points.length ? `<ul>${points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}</li>`;
    }).join('');
    return figure(`<ul class="fa-tree">${cards}</ul>`, false);
  }

  if (items.length < 3) return '';
  const steps = items.map(it => `<li><b>${esc(it.label)}</b>${it.text ? `<br>${esc(it.text)}` : ''}</li>`).join('');
  return type === 'timeline'
    ? figure(`<ul class="fa-timeline">${steps}</ul>`, true)
    : figure(`<ol class="fa-flow">${steps}</ol>`, true);
}

/**
 * True when every year shown in the figure is also in the note, so a diagram cannot introduce dates of its own.
 * A key-numbers strip is checked for every number, not only years.
 */
export function yearsAreInNote(figureHtml: string, noteText: string): boolean {
  const text = figureHtml.replace(/<[^>]+>/g, ' ');
  const pattern = figureHtml.includes('fa-stats') ? /\d+(?:[.,]\d+)*/g : /(?<!\d)(?:1[6-9]|20)\d{2}(?!\d)/g;
  const numbers = text.match(pattern) || [];
  const digits = (v: string) => v.replace(/,/g, '');
  const noteDigits = digits(noteText);
  return numbers.every(n => noteDigits.includes(digits(n)));
}

/** Index of the section the visual follows (0-based), clamped to the sections that exist. */
export function visualSectionIndex(visual: any, sectionCount: number): number {
  const n = Math.round(Number(visual?.afterSection));
  return Math.min(Math.max(Number.isFinite(n) ? n : 1, 1), Math.max(sectionCount, 1)) - 1;
}
