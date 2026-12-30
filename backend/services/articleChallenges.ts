/**
 * Adds the "Concerns and Challenges" section to saved articles that give a way forward without one.
 * New articles get it from the writer (autoNewsAgent.ts). Here the AI only drafts it: an admin reads and corrects
 * each one, and saving puts it just before the way forward. The rest of the article stays exactly as it is.
 */
import { db, DynamicCurrentAffairArticle } from '../db';
import { autoNewsAgent, inline } from './autoNewsAgent';
import { memoryCache } from './cacheService';
import { ReviewError } from './reviewError';
import { CHALLENGES_HEADING, STRAY_SCRIPT, missingChallengesAt } from './newsStyle';

const HINDI = /[\u0900-\u097F]/;
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

type Heading = { at: number; html: string; text: string };

/** Headings of the article itself; a side box has headings of its own. */
function headings(html: string): Heading[] {
  const boxes = [...html.matchAll(/<aside[\s\S]*?<\/aside>/gi)].map(m => [m.index!, m.index! + m[0].length]);
  return [...html.matchAll(/<h([1-6])\b[^>]*>[\s\S]*?<\/h\1>/gi)]
    .map(m => ({ at: m.index!, html: m[0], text: text(m[0]) }))
    .filter(h => h.text && !boxes.some(([a, b]) => h.at >= a && h.at < b));
}

const missingAt = (list: Heading[]) => missingChallengesAt(list.map(h => h.text));

const known = new WeakMap<object, boolean>();
/** The article has a way forward and says nothing about challenges. */
export function lacksChallenges(a: DynamicCurrentAffairArticle): boolean {
  let v = known.get(a);
  if (v === undefined) { v = missingAt(headings(a.content || '')) >= 0; known.set(a, v); }
  return v;
}

/** The Hindi heading the section goes before, or null when the Hindi text has no matching place. */
function hindiPlace(content: string, contentHi: string): Heading | null {
  if (!HINDI.test(contentHi)) return null;
  const en = headings(content), hi = headings(contentHi);
  if (hi.length && missingAt(hi) >= 0) return hi[missingAt(hi)];
  // A Way Forward heading worded in another way: the same position, when both texts have the same headings
  return hi.length === en.length && missingAt(en) >= 0 && !hi.some(h => /चुनौत|चिंता/.test(h.text)) ? hi[missingAt(en)] : null;
}

/** Puts the section before a heading, in the same heading style. */
function insertBefore(html: string, h: Heading, title: string, points: string[]): string {
  let at = h.at;
  // A narrow figure of the way forward stands before its heading and has to stay with it
  const figure = html.slice(0, at).match(/<figure\b[^>]*fa-fig-side[^>]*>(?:(?!<figure\b)[\s\S])*<\/figure>\s*$/);
  if (figure) at = figure.index!;
  const open = h.html.match(/^(?:<[^>]+>|\s)+/)![0], close = h.html.match(/(?:<\/[^>]+>|\s)+$/)![0];
  return `${html.slice(0, at)}${open.trim()}${title}${close.trim()}<ul>${points.map(p => `<li>${inline(p)}</li>`).join('')}</ul>${html.slice(at)}`;
}

/** The article text with the section in it, or null when it does not need one any more. */
export function withSection(now: { content: string; content_hi: string }, en: string[], hi: string[]): { content: string; content_hi: string } | null {
  const list = headings(now.content), at = missingAt(list);
  if (at < 0) return null;
  const place = hindiPlace(now.content, now.content_hi);
  return {
    content: insertBefore(now.content, list[at], CHALLENGES_HEADING.en, en),
    content_hi: place && hi.length ? insertBefore(now.content_hi, place, CHALLENGES_HEADING.hi, hi)
      // Without Hindi text the Hindi field is a copy of the English article, and stays one
      : now.content_hi === now.content ? insertBefore(now.content, list[at], CHALLENGES_HEADING.en, en) : now.content_hi,
  };
}

async function articlesOf(id: string) {
  const c = await db.getCompilationWithArticles(id);
  if (!c) throw new ReviewError('Compilation not found.', 404);
  return c.articles;
}

async function articleOf(id: string, articleId: string) {
  const a = (await articlesOf(id)).find(x => x.id === articleId);
  if (!a) throw new ReviewError('This article is no longer part of the compilation. Refresh and try again.', 409);
  return a;
}

export async function listMissingChallenges(id: string) {
  const missing = (await articlesOf(id)).filter(lacksChallenges);
  const day = new Map((await db.getDynamicCurrentAffairsEditions(false)).flatMap(ed => (ed.articles || []).map(a => [a.id, String(ed.publishDate).slice(0, 10)] as const)));
  return missing.map(a => ({
    articleId: a.id, title: text(a.title), date: day.get(a.id) || '', hindi: Boolean(hindiPlace(a.content || '', a.content_hi || '')),
    url: `/current-affairs/daily/${day.get(a.id)}/${String(a.category || 'national').toLowerCase().replace(/\s+/g, '-')}/${a.slug}`,
  }));
}

export async function suggestChallenges(id: string, articleId: string): Promise<{ en: string[]; hi: string[] }> {
  const a = await articleOf(id, articleId);
  const lines = (list: { text: string; sub: string[] }[]) => list.map(p => [p.text, ...p.sub].join(' '));
  let points;
  try {
    points = await autoNewsAgent.challengePoints(`${text(a.title)}\n${text(a.content || '').slice(0, 9000)}`);
  } catch (e: any) {
    console.error('[Challenges]', String(e?.message || e).slice(0, 300));
    throw new ReviewError('The AI did not answer. Its quota may be used up for now; try again later.', 503);
  }
  return { en: lines(points.en), hi: lines(points.hi).filter(p => HINDI.test(p)) };
}

export async function saveChallenges(id: string, articleId: string, enInput: unknown, hiInput: unknown): Promise<void> {
  const a = await articleOf(id, articleId);
  const read = (v: unknown) => (Array.isArray(v) ? v : []).map(x => String(x).replace(/\s+/g, ' ').trim()).filter(Boolean);
  const en = read(enInput), hi = read(hiInput);
  if (en.length < 2 || en.length > 8) throw new ReviewError('Write 2 to 8 points in English, one on each line.');
  if (hindiPlace(a.content || '', a.content_hi || '') && (hi.length < 2 || hi.length > 8 || !hi.every(p => HINDI.test(p)))) throw new ReviewError('Write 2 to 8 points in Hindi, one on each line.');
  if ([...en, ...hi].some(p => STRAY_SCRIPT.test(p))) throw new ReviewError('A point has letters of another language in it, such as Chinese. Correct it first.');
  if ([...en, ...hi].some(p => p.length > 700)) throw new ReviewError('A point is too long. Keep each one to a few sentences.');
  if (!(await db.editArticleText(articleId, now => withSection(now, en, hi)))) throw new ReviewError('This article already has a challenges section now. Nothing was changed.', 409);
  memoryCache.invalidateTag('current_affairs');
}
