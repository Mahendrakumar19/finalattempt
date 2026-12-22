// Sources that are used only as background reading for a note and are never named on the site:
// no tag, no entry in `sources`, no link in the "Source:" line at the end of a note.
const HIDDEN = /drishti/i;

export const isHiddenSource = (value: unknown): boolean => HIDDEN.test(String(value ?? ''));

/** Removes hidden sources from the "Source:" line of a note's HTML (the whole line goes if nothing is left). */
export function stripHiddenSourceLinks(html: unknown): string {
  if (typeof html !== 'string' || !HIDDEN.test(html)) return typeof html === 'string' ? html : (html as any);
  return html.replace(/<p class="fa-source">([\s\S]*?)<\/p>/g, (whole, inner: string) => {
    const label = inner.match(/^\s*(?:<i>)?\s*([^:<]+):/)?.[1]?.trim();
    const links = inner.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) || [];
    const kept = links.filter(a => !HIDDEN.test(a));
    if (kept.length === links.length && !HIDDEN.test(inner)) return whole;
    if (!kept.length || !label) return '';
    return `<p class="fa-source"><i>${label}: ${kept.join(', ')}</i></p>`;
  });
}

function cleanList(value: any): any {
  if (Array.isArray(value)) return value.filter(v => !isHiddenSource(typeof v === 'object' && v ? (v.name || v.url || '') : v));
  if (typeof value === 'string' && value.trim().startsWith('[')) {
    try { return JSON.stringify(cleanList(JSON.parse(value))); } catch { return value; }
  }
  return value;
}

/** A current-affairs article as the site may show it. */
export function hideCoachingSources<T extends Record<string, any>>(article: T): T {
  if (!article) return article;
  const out: Record<string, any> = { ...article };
  if ('tags' in out) out.tags = cleanList(out.tags);
  if ('sources' in out) out.sources = cleanList(out.sources);
  if (typeof out.source === 'string' && isHiddenSource(out.source)) out.source = '';
  if ('content' in out) out.content = stripHiddenSourceLinks(out.content);
  if ('content_hi' in out) out.content_hi = stripHiddenSourceLinks(out.content_hi);
  return out as T;
}

/**
 * Removes a hidden source named in running text, e.g. "Ghatnachakra Monthly / Drishti IAS Magazine"
 * becomes "Ghatnachakra Monthly". Used for saved page content (strategy blocks).
 */
export function removeHiddenMentions(text: unknown): any {
  if (typeof text !== 'string' || !HIDDEN.test(text)) return text;
  const name = String.raw`Drishti(?:\s+IAS)?(?:\s+(?:Magazine|Current\s+Affairs|State\s+PCS))?`;
  return text
    .replace(new RegExp(String.raw`\s*(?:\/|,|&|\band\b|\bor\b)\s*${name}`, 'gi'), '')
    .replace(new RegExp(String.raw`${name}\s*(?:\/|,|&|\band\b|\bor\b)\s*`, 'gi'), '')
    .replace(new RegExp(`\\s*\\(?${name}\\)?`, 'gi'), '');
}
