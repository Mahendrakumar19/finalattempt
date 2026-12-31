/**
 * Adds the infographics of a PIB release to saved articles that were written from it. New articles get them from the
 * daily news agent (autoNewsAgent.ts). Here the AI only picks them: an admin looks at each picture, and saving puts it
 * after its section, in both languages. The rest of the article stays exactly as it is.
 */
import { db, DynamicCurrentAffairArticle } from '../db';
import { autoNewsAgent } from './autoNewsAgent';
import { memoryCache } from './cacheService';
import { articleSections, insertPibPictures, PibPicture } from './pibMedia';
import { ReviewError } from './reviewError';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const has = (html?: string) => /\bfa-pib\b/.test(html || '');

/** The releases an article links to. The links of admins carry tracking codes, so only the number is used. */
export function pibLinks(html: string): string[] {
  const links = [...html.matchAll(/pib\.gov\.in\/[^"'<>\s]*?\b(PRID|NoteId)=(\d+)/gi)]
    .map(m => (m[1].toLowerCase() === 'prid' ? `https://pib.gov.in/PressReleaseIframePage.aspx?PRID=${m[2]}&reg=3&lang=1` : `https://pib.gov.in/PressNoteDetails.aspx?NoteId=${m[2]}&ModuleId=3`));
  return [...new Set(links)].slice(0, 3);
}

/** What the AI picked for an article, kept so that opening the window again does not ask it twice. */
const picked = new Map<string, Promise<PibPicture[]>>();
/** Articles whose releases have nothing useful. */
const nothing = new Set<string>();

const known = new WeakMap<object, boolean>();
/** The article is about a PIB release and has none of its pictures, as far as we know yet. */
export function lacksPibPictures(a: DynamicCurrentAffairArticle): boolean {
  let v = known.get(a);
  if (v === undefined) {
    const c = a.content || '';
    v = !/^also-in-news/i.test(String(a.slug || '')) && !has(c) && !has(a.content_hi) && pibLinks(c).length > 0 && articleSections(c).length > 0;
    known.set(a, v);
  }
  return v && !nothing.has(a.id);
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

/** The Hindi text can take a picture: it has sections, or it is a copy of the English one. */
const hindiPlace = (a: { content?: string; content_hi?: string }) => a.content_hi === a.content || articleSections(a.content_hi || '').length > 0;

export async function listWithoutPibPictures(id: string) {
  const list = (await articlesOf(id)).filter(lacksPibPictures);
  const day = new Map((await db.getDynamicCurrentAffairsEditions(false)).flatMap(ed => (ed.articles || []).map(a => [a.id, String(ed.publishDate).slice(0, 10)] as const)));
  return list.map(a => ({
    articleId: a.id, title: text(a.title), date: day.get(a.id) || '', hindi: hindiPlace(a), sections: articleSections(a.content || '').map(s => s.text),
    url: `/current-affairs/daily/${day.get(a.id)}/${String(a.category || 'national').toLowerCase().replace(/\s+/g, '-')}/${a.slug}`,
  }));
}

export async function suggestPibPictures(id: string, articleId: string): Promise<PibPicture[]> {
  const a = await articleOf(id, articleId);
  if (!lacksPibPictures(a)) return [];
  let asked = picked.get(articleId);
  if (!asked) {
    asked = autoNewsAgent.findPibPictures(pibLinks(a.content || ''), text(a.title), articleSections(a.content || '').map(s => s.text), undefined, false);
    picked.set(articleId, asked);
  }
  try {
    // A Hindi graphic has no place in an article without Hindi sections
    const pictures = (await asked).filter(p => !p.hindi || hindiPlace(a));
    if (!pictures.length) nothing.add(articleId);
    return pictures;
  } catch (e: any) {
    picked.delete(articleId);
    const why = String(e?.message || e);
    console.error('[PIB pictures]', why.slice(0, 300));
    if (why.startsWith('PIB ')) throw new ReviewError('The PIB website did not send the page of this release. Try again later.', 502);
    throw new ReviewError('The AI did not answer. Its quota may be used up for now; try again later.', 503);
  }
}

export async function savePibPictures(id: string, articleId: string, input: unknown): Promise<void> {
  const a = await articleOf(id, articleId);
  const offered = await picked.get(articleId)?.catch(() => undefined);
  if (!offered) throw new ReviewError('The server was started again since these pictures were found. Press Look again, then save.', 409);
  const sections = articleSections(a.content || '').length;
  // Only the choice and the section come from the window; the picture itself is the one found here
  const chosen = (Array.isArray(input) ? input : []).flatMap(x => {
    const p = offered.find(o => o.url === x?.url), section = Number(x?.section);
    return p && Number.isInteger(section) && section >= 1 && section <= sections ? [{ ...p, section }] : [];
  });
  if (!chosen.length || chosen.length !== (input as unknown[]).length || new Set(chosen.map(p => p.url)).size !== chosen.length) throw new ReviewError('Choose at least one picture and the section it goes after.');
  const saved = await db.editArticleText(articleId, now => {
    if (has(now.content) || has(now.content_hi)) return null;
    const content = insertPibPictures(now.content, chosen, 'en');
    // Without Hindi text the Hindi field is a copy of the English article, and stays one
    return { content, content_hi: now.content_hi === now.content ? content : insertPibPictures(now.content_hi, chosen, 'hi') };
  });
  if (!saved) throw new ReviewError('This article already has PIB pictures now. Nothing was changed.', 409);
  memoryCache.invalidateTag('current_affairs');
}
