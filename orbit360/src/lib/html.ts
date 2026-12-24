// Article bodies come from the Final Attempt editorial tools. They are trusted, but scripts,
// inline handlers and javascript: links are still removed before the HTML reaches the page.
export function cleanHtml(html: unknown): string {
  return String(html ?? '')
    .replace(/<\s*(script|style|iframe|object|embed|form)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|iframe|object|embed|link|meta)[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

const hasTags = (s: string) => /<[a-z][\s\S]*>/i.test(s);

/** A text field that may be HTML or plain lines: plain lines become a list. */
export function fieldHtml(value: unknown): string {
  const s = String(value ?? '').trim();
  if (!s) return '';
  if (hasTags(s)) return cleanHtml(s);
  const esc = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const lines = s.split(/\n+/).map(l => l.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean);
  return lines.length > 1 ? `<ul>${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : `<p>${esc(lines[0] || s)}</p>`;
}

export const plain = (html: unknown) => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
