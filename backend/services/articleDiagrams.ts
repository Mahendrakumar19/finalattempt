/**
 * Adds flowcharts, tables and timelines to saved articles that a magazine prints in full and that have none. New
 * articles get them from the daily news agent. Here the AI only drafts them: an admin sees each diagram as it will
 * look, corrects it, and saving puts it into the article in both languages. The rest of the article stays as it is.
 */
import { db, DynamicCurrentAffairArticle } from '../db';
import { renderVisualHtml } from './articleVisuals';
import { autoNewsAgent } from './autoNewsAgent';
import { memoryCache } from './cacheService';
import { listTopics } from './compilationReview';
import { Diagram, diagramSections, draftDiagrams, DraftDiagram, draftDone, draftScore, hasDiagram, insertDiagrams, MAX_DIAGRAMS, readDiagram } from './diagramWriter';
import { DIGEST } from './magazinePlan';
import { STRAY_SCRIPT } from './newsStyle';
import { sectionOf } from './orbitShape';
import { ReviewError } from './reviewError';
import { HINDI } from './textChecks';

const MAX_AT_ONCE = 3;
/** Requests at most for one set of articles. The last asks only for those still without any draft. */
const ROUNDS = 3;

/** An article that could have a diagram and does not. Places have their map, and "Also in News" is only short items. */
export const lacksDiagram = (a: DynamicCurrentAffairArticle) =>
  !hasDiagram(a.content) && !hasDiagram(a.content_hi) && (a.content || '').length > 600 && !['PLACES', 'ALSO'].includes(sectionOf(a));

const hasHindi = (a: { content_hi?: string }) => HINDI.test(a.content_hi || '');

async function articlesOf(id: string): Promise<DynamicCurrentAffairArticle[]> {
  const c = await db.getCompilationWithArticles(id);
  if (!c) throw new ReviewError('Compilation not found.', 404);
  return c.articles;
}

export async function listWithoutDiagrams(id: string) {
  const articles = new Map((await articlesOf(id)).map(a => [a.id, a] as const));
  return (await listTopics(id)).topics
    .filter(t => t.mode === 'FULL' && t.subject !== DIGEST && t.subject !== 'PLACES' && articles.has(t.articleId) && lacksDiagram(articles.get(t.articleId)!))
    .map(t => { const a = articles.get(t.articleId)!; return { articleId: t.articleId, title: t.title, date: t.date, url: t.url, hindi: hasHindi(a), sections: diagramSections(a.content) }; })
    .filter(a => a.sections.length);
}

/** Drafts for a few articles, and for those without any, why not. Saves nothing. */
export async function suggestDiagrams(id: string, input: unknown): Promise<{ drafts: Record<string, DraftDiagram[]>; reasons: Record<string, string> }> {
  const wanted = new Set((Array.isArray(input) ? input : []).map(String));
  const list = (await articlesOf(id)).filter(a => wanted.has(a.id));
  if (!list.length || list.length > MAX_AT_ONCE) throw new ReviewError('These articles are no longer part of the compilation. Close this window and open it again.', 409);
  const best: Record<string, DraftDiagram[]> = {}, why: Record<string, string[]> = {};
  let failed = '';
  // An article without a clean flowchart, table or timeline is asked for again; the best drafts of all rounds are kept
  for (let round = 0; round < ROUNDS; round++) {
    const rest = list.filter(a => !draftDone(best[a.id] || []) && (round < ROUNDS - 1 || !(best[a.id] || []).length));
    if (!rest.length) break;
    try {
      const made = await draftDiagrams(rest.map(a => ({ title: a.title, content: a.content || '', hindi: hasHindi(a) })), (p, n, ms) => autoNewsAgent.generateJson(p, n, ms));
      for (const [i, r] of made) {
        const a = rest[i];
        if (draftScore(r.diagrams) > draftScore(best[a.id] || [])) best[a.id] = r.diagrams;
        (why[a.id] ||= []).push(...r.reasons);
      }
    } catch (e: any) {
      failed = String(e?.message || e);
      console.error('[Diagrams] The AI request failed:', failed.slice(0, 300));
    }
  }
  const drafts: Record<string, DraftDiagram[]> = {}, reasons: Record<string, string> = {};
  for (const a of list) {
    if (best[a.id]?.length) { drafts[a.id] = best[a.id]; continue; }
    const seen = [...new Set(why[a.id] || [])];
    reasons[a.id] = seen.length ? seen.slice(0, 3).join(' ') : failed ? 'The AI did not answer. Its quota may be used up for now; try again later.' : 'The AI gave nothing that could be drawn.';
    console.warn(`[Diagrams] No draft for "${a.title.slice(0, 80)}": ${reasons[a.id]}`);
  }
  if (!Object.keys(drafts).length && failed && !Object.keys(why).length) throw new ReviewError('The AI did not answer. Its quota may be used up for now; try again later.', 503);
  return { drafts, reasons };
}

export async function saveDiagrams(id: string, articleId: string, input: unknown): Promise<void> {
  const a = (await articlesOf(id)).find(x => x.id === articleId);
  if (!a) throw new ReviewError('This article is no longer part of the compilation. Refresh and try again.', 409);
  const hindi = hasHindi(a), raw = Array.isArray(input) ? input : [];
  if (!raw.length || raw.length > MAX_DIAGRAMS) throw new ReviewError(`Choose 1 or ${MAX_DIAGRAMS} diagrams.`);
  const diagrams = raw.map(x => readDiagram(x, hindi));
  if (diagrams.some(d => !d)) throw new ReviewError(`A diagram is not complete. It needs a title and enough lines${hindi ? ', and the same number of lines in both languages' : ''}.`);
  const good = diagrams as Diagram[];
  const shown = good.flatMap(d => [renderVisualHtml(d, 'en'), ...(hindi ? [renderVisualHtml(d, 'hi')] : [])]);
  if (shown.some(h => STRAY_SCRIPT.test(h))) throw new ReviewError('A diagram has letters of another language in it, such as Chinese. Correct it first.');
  if (hindi && good.some(d => !HINDI.test(d.hi.title))) throw new ReviewError('The diagrams are needed in Hindi too.');
  const saved = await db.editArticleText(articleId, now => {
    if (hasDiagram(now.content) || hasDiagram(now.content_hi)) return null;
    const content = insertDiagrams(now.content, good, 'en');
    // Without Hindi text the Hindi field is empty or a copy of the English article, and stays so
    return { content, content_hi: now.content_hi === now.content ? content : HINDI.test(now.content_hi) ? insertDiagrams(now.content_hi, good, 'hi') : now.content_hi };
  });
  if (!saved) throw new ReviewError('This article already has a diagram now. Nothing was changed.', 409);
  memoryCache.invalidateTag('current_affairs');
}
