/**
 * Turn markdown-ish text (### headings, - bullets, **bold**) into the HTML layout the
 * manually written articles use. Content that is already HTML is returned unchanged.
 */
export function toHouseHtml(text: string): string {
  if (!text || /<(p|ul|ol|h[1-6]|div|blockquote|br)\b/i.test(text)) return text;
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (v: string) => esc(v).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const blocks: { heading: string; lines: string[] }[] = [];
  let cur: { heading: string; lines: string[] } = { heading: '', lines: [] };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const h = line.match(/^#{1,6}\s*(.+)$/);
    if (h) {
      if (cur.heading || cur.lines.length) blocks.push(cur);
      cur = { heading: h[1].trim(), lines: [] };
    } else {
      cur.lines.push(line.replace(/^([-*•]|\d+[.)])\s+/, ''));
    }
  }
  if (cur.heading || cur.lines.length) blocks.push(cur);
  const list = (lines: string[]) => `<ul>${lines.map(l => `<li>${inline(l)}</li>`).join('')}</ul>`;
  return blocks
    .filter(b => b.lines.length)
    .map((b, i) => {
      if (i === 0 && /why in news|चर्चा में क्यों/i.test(b.heading)) {
        return `<blockquote><b><font color="#3b82f6">${esc(b.heading)}</font></b><br>${list(b.lines)}</blockquote>`;
      }
      return `${b.heading ? `<h2><font color="#3b82f6">${esc(b.heading)}</font></h2>` : ''}${list(b.lines)}`;
    })
    .join('');
}
