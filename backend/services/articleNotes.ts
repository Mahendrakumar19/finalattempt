/**
 * Adds the key line and "Know the Term" to saved articles that a magazine prints in full. New articles get them from the
 * daily news agent. Here the AI only drafts them: an admin reads and corrects each one, and saving puts them into the
 * article in both languages. The rest of the article stays exactly as it is.
 */
import { db, DynamicCurrentAffairArticle } from '../db';
import { autoNewsAgent } from './autoNewsAgent';
import { memoryCache } from './cacheService';
import { listTopics } from './compilationReview';
import { DIGEST } from './magazinePlan';
import { STRAY_SCRIPT } from './newsStyle';
import { sectionOf } from './orbitShape';
import { ReviewError } from './reviewError';
import { hasNotes, insertNotes, LIMITS, RevisionNote, writeNotes } from './revisionNotes';
import { HINDI } from './textChecks';

const MAX_AT_ONCE = 5;

/** An article that could have the notes and does not. Places and the daily "Also in News" do not get them. */
export const lacksNotes = (a: DynamicCurrentAffairArticle) =>
  !hasNotes(a.content) && !hasNotes(a.content_hi) && (a.content || '').length > 600 && !['PLACES', 'ALSO'].includes(sectionOf(a));

const hasHindi = (a: { content_hi?: string }) => HINDI.test(a.content_hi || '');

async function articlesOf(id: string): Promise<DynamicCurrentAffairArticle[]> {
  const c = await db.getCompilationWithArticles(id);
  if (!c) throw new ReviewError('Compilation not found.', 404);
  return c.articles;
}

export async function listWithoutNotes(id: string) {
  const articles = new Map((await articlesOf(id)).map(a => [a.id, a] as const));
  return (await listTopics(id)).topics
    .filter(t => t.mode === 'FULL' && t.subject !== DIGEST && t.subject !== 'PLACES' && articles.has(t.articleId) && lacksNotes(articles.get(t.articleId)!))
    .map(t => ({ articleId: t.articleId, title: t.title, date: t.date, url: t.url, hindi: hasHindi(articles.get(t.articleId)!) }));
}

/** Drafts for a few articles. Saves nothing. */
export async function suggestNotes(id: string, input: unknown): Promise<Record<string, RevisionNote>> {
  const wanted = new Set((Array.isArray(input) ? input : []).map(String));
  const list = (await articlesOf(id)).filter(a => wanted.has(a.id));
  if (!list.length || list.length > MAX_AT_ONCE) throw new ReviewError('These articles are no longer part of the compilation. Close this window and open it again.', 409);
  const found: Record<string, RevisionNote> = {};
  // What had a mistake in it is asked for once more
  for (let round = 0; round < 2; round++) {
    const rest = list.filter(a => !found[a.id]);
    if (!rest.length) break;
    try {
      for (const [i, note] of await writeNotes(rest.map(a => ({ title: a.title, content: a.content || '' })), (p, n, ms) => autoNewsAgent.generateJson(p, n, ms))) found[rest[i].id] = note;
    } catch (e: any) {
      console.error('[Revision notes]', String(e?.message || e).slice(0, 300));
      if (round && !Object.keys(found).length) throw new ReviewError('The AI did not answer. Its quota may be used up for now; try again later.', 503);
    }
  }
  return found;
}

export async function saveNotes(id: string, articleId: string, input: any): Promise<void> {
  const a = (await articlesOf(id)).find(x => x.id === articleId);
  if (!a) throw new ReviewError('This article is no longer part of the compilation. Refresh and try again.', 409);
  const read = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const hindi = hasHindi(a);
  const note: RevisionNote = {
    key: read(input?.key), key_hi: read(input?.key_hi),
    terms: (Array.isArray(input?.terms) ? input.terms : []).map((t: any) => ({ term: read(t?.term), meaning: read(t?.meaning), term_hi: read(t?.term_hi), meaning_hi: read(t?.meaning_hi) })),
  };
  if (!note.key && !note.terms.length) throw new ReviewError('Write a key line or at least one term.');
  if (note.terms.length > LIMITS.terms) throw new ReviewError(`Keep it to ${LIMITS.terms} terms.`);
  if (note.terms.some(t => !t.term || !t.meaning)) throw new ReviewError('Every term needs its meaning. Write one on each line, as "Term: meaning".');
  if (hindi && ((note.key && !HINDI.test(note.key_hi)) || note.terms.some(t => !t.term_hi || !HINDI.test(t.meaning_hi)))) throw new ReviewError('The key line and the terms are needed in Hindi too.');
  const all = [note.key, note.key_hi, ...note.terms.flatMap(t => [t.term, t.meaning, t.term_hi, t.meaning_hi])];
  if (STRAY_SCRIPT.test(all.join(' '))) throw new ReviewError('The text has letters of another language in it, such as Chinese. Correct it first.');
  if ([note.key, note.key_hi].some(s => s.length > LIMITS.key) || note.terms.some(t => t.meaning.length > LIMITS.meaning || t.meaning_hi.length > LIMITS.meaning || t.term.length > LIMITS.term || t.term_hi.length > LIMITS.term)) throw new ReviewError('The key line or a meaning is too long.');
  const saved = await db.editArticleText(articleId, now => {
    if (hasNotes(now.content) || hasNotes(now.content_hi)) return null;
    const content = insertNotes(now.content, note, 'en');
    // Without Hindi text the Hindi field is empty or a copy of the English article, and stays so
    return { content, content_hi: now.content_hi === now.content ? content : HINDI.test(now.content_hi) ? insertNotes(now.content_hi, note, 'hi') : now.content_hi };
  });
  if (!saved) throw new ReviewError('This article already has its key line or terms now. Nothing was changed.', 409);
  memoryCache.invalidateTag('current_affairs');
}
