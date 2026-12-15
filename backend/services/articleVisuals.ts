/**
 * Contextual diagrams for auto-drafted current-affairs notes.
 *
 * The writer model returns a small JSON "visual"; this file validates it and renders plain HTML
 * (styled by the `.fa-fig` rules in frontend/src/app/globals.css). Nothing the model writes is
 * used as markup, and an incomplete visual is dropped rather than shown half-empty.
 */

type Lang = 'en' | 'hi';

export const VISUAL_TYPES = ['flowchart', 'timeline', 'classification', 'comparison'] as const;
export type VisualType = (typeof VISUAL_TYPES)[number];

/** Part of the writer prompt that describes when to add a visual and its JSON shape. */
export const VISUAL_PROMPT_RULES = `- visual: add ONE diagram only when it makes the topic easier to understand, otherwise null. Never repeat the bullet points in boxes.
  - "flowchart": a process, procedure or cause-and-effect chain (3–6 items, in order).
  - "timeline": how a law, institution or dispute developed (3–7 items, label = year).
  - "classification": types, components or pillars (2–6 items, each with 1–4 short points).
  - "comparison": two or three things side by side (2–4 columns, 2–7 rows).
  - Keep the text short: label up to 6 words, text/points up to 12 words. Use only facts that are in the note. "en" and "hi" must match item by item.`;

export const VISUAL_PROMPT_JSON = `  "visual": null OR {
    "type": "flowchart | timeline | classification | comparison",
    "afterSection": 1,
    "en": { "title": "...", "items": [{ "label": "...", "text": "...", "points": ["..."] }], "columns": ["..."], "rows": [["..."]] },
    "hi": { "title": "...", "items": [{ "label": "...", "text": "...", "points": ["..."] }], "columns": ["..."], "rows": [["..."]] }
  },`;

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

/** Index of the section the visual follows (0-based), clamped to the sections that exist. */
export function visualSectionIndex(visual: any, sectionCount: number): number {
  const n = Math.round(Number(visual?.afterSection));
  return Math.min(Math.max(Number.isFinite(n) ? n : 1, 1), Math.max(sectionCount, 1)) - 1;
}
