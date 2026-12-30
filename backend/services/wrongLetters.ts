/**
 * Published articles in which the AI put letters of another script inside a word ("मौصमी").
 * New articles are corrected before they are saved (autoNewsAgent.fixStrayLetters). For saved ones the AI suggests
 * the right words, an admin checks them, and only those pieces of text change.
 */
import { ArticleText, db } from '../db';
import { autoNewsAgent } from './autoNewsAgent';
import { memoryCache } from './cacheService';
import { BRACKETED_SCRIPT, STRAY_SCRIPT } from './newsStyle';
import { ReviewError } from './reviewError';

const FIELDS = ['content', 'content_hi', 'title_hi', 'summary', 'summary_hi'] as const;
type Field = (typeof FIELDS)[number];
interface Piece { articleId: string; title: string; date: string; url: string; field: Field; text: string; line: string }

const PER_ROUND = 30;
/** Wrong words of saved articles that the AI does not get right by itself; checked by hand. */
const KNOWN: [string, string][] = [
  ['जिਨ੍ਹਾਂ में', 'जिनमें'],
  ['Vibh বিভीषिका स्मृति दिवस', 'Vibhajan Vibhishika Smriti Diwas'],
];
const decode = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
const encode = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const wrong = (s: string) => STRAY_SCRIPT.test(s) && STRAY_SCRIPT.test(s.replace(BRACKETED_SCRIPT, ''));

/** The text between two tags, wherever it has a wrong letter. */
const pieces = (html: string) => html.split(/<\/?(?:p|li|ul|ol|h[1-6]|td|th|tr|div|aside|figure|text|br)\b[^>]*>/i).filter(wrong)
  .flatMap(line => line.split(/<[^>]+>/).filter(wrong).map(t => ({ text: decode(t).trim(), line: decode(line.replace(/<[^>]+>/g, '')).trim() })));

export async function listWrongLetters(): Promise<Piece[]> {
  return (await db.getDynamicCurrentAffairsEditions(false)).flatMap(ed => (ed.articles || []).flatMap(a => FIELDS.flatMap(field => {
    const date = String(ed.publishDate).slice(0, 10);
    return [...new Map(pieces(String(a[field] || '')).map(p => [p.text, p.line]))].map(([text, line]) => ({
      articleId: a.id, title: a.title, date, field, text, line,
      url: `/current-affairs/daily/${date}/${String(a.category || 'national').toLowerCase().replace(/\s+/g, '-')}/${a.slug}`,
    }));
  })));
}

export async function suggestWrongLetters() {
  const all = await listWrongLetters(), now = all.slice(0, PER_ROUND);
  const texts: Record<string, string> = Object.fromEntries(now.map((p, i) => [`t${i}`, KNOWN.reduce((t, [bad, good]) => t.split(bad).join(good), p.text)]));
  await autoNewsAgent.fixStrayLetters(texts, new Map(now.map(p => [p.text, p.line])));
  // A text the AI could not correct comes back as it was, for the admin to correct
  return { pieces: now.map((p, i) => ({ ...p, fixed: texts[`t${i}`] })), left: all.length - now.length };
}

/** Puts the corrected text in place of the wrong one, between the same tags. */
export function replacePiece(html: string, text: string, fixed: string): string {
  return html.split(/(<[^>]+>)/).map(t => {
    if (t.startsWith('<') || !wrong(t) || decode(t).trim() !== text) return t;
    return t.match(/^\s*/)![0] + encode(fixed) + t.match(/\s*$/)![0];
  }).join('');
}

export async function saveWrongLetters(input: unknown): Promise<number> {
  const fixes = (Array.isArray(input) ? input : []).map((f: any) => ({
    articleId: String(f?.articleId || ''), field: String(f?.field || '') as Field, text: String(f?.text || ''), fixed: String(f?.fixed || '').replace(/\u3002/g, '।').replace(/\s+/g, ' ').trim(),
  }));
  if (!fixes.length) throw new ReviewError('Choose at least one correction.');
  const known = new Set((await listWrongLetters()).map(p => JSON.stringify([p.articleId, p.field, p.text])));
  if (fixes.some(f => !known.has(JSON.stringify([f.articleId, f.field, f.text])))) throw new ReviewError('An article has changed since this list was made. Close it and open it again.', 409);
  if (fixes.some(f => !f.fixed || wrong(f.fixed))) throw new ReviewError('A correction still has letters of another language in it.');
  if (fixes.some(f => f.fixed.length > f.text.length * 1.5 + 60)) throw new ReviewError('A correction is much longer than the text it replaces.');

  let saved = 0;
  try {
    for (const id of new Set(fixes.map(f => f.articleId))) {
      const own = fixes.filter(f => f.articleId === id);
      const done = await db.editArticleText(id, now => {
        const next: ArticleText = { ...now };
        for (const f of own) {
          // Only the article body is HTML
          next[f.field] = f.field.startsWith('content') ? replacePiece(next[f.field], f.text, f.fixed) : next[f.field].split(f.text).join(f.fixed);
          next.keyHighlights = next.keyHighlights.split(f.text).join(f.fixed);
        }
        return next;
      });
      if (done) saved += own.length;
    }
  } finally {
    if (saved) memoryCache.invalidateTag('current_affairs');
  }
  return saved;
}
