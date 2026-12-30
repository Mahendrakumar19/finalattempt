/**
 * Bold subheads ("**Coverage:** …") for the points of saved articles that have none.
 * The writer has put them in new articles since 19 December 2026. For older ones the AI suggests a subhead for each
 * point, an admin reads them, and saving adds only the subheads: the words of the points stay as they are.
 */
import * as cheerio from 'cheerio';
import { db, DynamicCurrentAffairArticle } from '../db';
import { autoNewsAgent } from './autoNewsAgent';
import { memoryCache } from './cacheService';
import { listTopics } from './compilationReview';
import { STRAY_SCRIPT } from './newsStyle';
import { ReviewError } from './reviewError';

const LANGS = ['en', 'hi'] as const;
type Lang = (typeof LANGS)[number];
const FIELD = { en: 'content', hi: 'content_hi' } as const;
const HINDI = /[\u0900-\u097F]/;
const WHY = /why\s+in\s+(the\s+)?news|चर्चा में क्यों|ख़?बरों में क्यों/i;
/** "Coverage: …", bold or not. A time such as 10:30 is not a subhead. */
const LABEL = /^[^:।.?!]{2,70}:(?=\s|$)/;
const MAX_LABEL = 60;

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

interface Point { heading: string; text: string; labelled: boolean; at: number }

/** The main points of an article with their places in the HTML. "Why in News?", side boxes, figures and sub-points have no subheads. */
export function pointsOf(html: string): Point[] {
  const $ = cheerio.load(html, { sourceCodeLocationInfo: true } as any); // the installed types do not know this option
  const out: Point[] = [];
  let heading = '';
  $('h1,h2,h3,h4,h5,h6,b,strong,li').each((_, el: any) => {
    const node = $(el), text = clean(node.text());
    if (node.closest('aside,figure,table').length) return;
    if (el.name !== 'li') {
      // Older articles have "Why in News?" as a bold line instead of a heading
      if (/^h\d$/.test(el.name) || (WHY.test(text) && text.length < 40)) heading = text;
      return;
    }
    if (!text || node.parents('li').length || WHY.test(heading)) return;
    // Inside <li><p>…, the subhead goes into the paragraph
    let place = el;
    for (;;) {
      const first = (place.children || []).find((c: any) => c.type === 'tag' || (c.type === 'text' && c.data.trim()));
      if (first?.type !== 'tag' || !['p', 'div', 'span', 'font'].includes(first.name) || !first.sourceCodeLocation?.startTag) break;
      place = first;
    }
    const own = clean(node.clone().children('ul,ol').remove().end().text());
    const at = place.sourceCodeLocation?.startTag?.endOffset;
    if (own && at !== undefined) out.push({ heading, text: own, labelled: LABEL.test(own), at });
  });
  return out;
}

const known = new WeakMap<object, boolean>();
/** At least half of the points have no subhead. A definition or two without one is house style. */
export function lacksLabels(a: DynamicCurrentAffairArticle): boolean {
  let v = known.get(a);
  if (v === undefined) {
    const points = pointsOf(a.content || '');
    v = points.length >= 3 && points.filter(p => !p.labelled).length * 2 >= points.length;
    known.set(a, v);
  }
  return v;
}

const open = (html: string, lang: Lang) => (lang === 'hi' && !HINDI.test(html) ? [] : pointsOf(html).filter(p => !p.labelled));

/** The HTML with a subhead before each of the given points, or null when one of the points is not there any more. */
export function addLabels(html: string, labels: { text: string; label: string }[]): string | null {
  const left = [...labels];
  let out = '', from = 0;
  for (const p of pointsOf(html).filter(x => !x.labelled)) {
    const i = left.findIndex(l => l.text === p.text);
    if (i < 0) continue;
    const [{ label }] = left.splice(i, 1);
    if (!label) continue;
    out += `${html.slice(from, p.at)}<b>${escapeHtml(label)}:</b> `;
    from = p.at;
  }
  return left.length ? null : out + html.slice(from);
}

async function articleOf(id: string, articleId: string) {
  const c = await db.getCompilationWithArticles(id);
  if (!c) throw new ReviewError('Compilation not found.', 404);
  const a = c.articles.find((x: DynamicCurrentAffairArticle) => x.id === articleId);
  if (!a) throw new ReviewError('This article is no longer part of the compilation. Refresh and try again.', 409);
  return a;
}

/** Articles to do, those printed in full first: their points are what the magazine shows. */
export async function listMissingLabels(id: string) {
  const c = await db.getCompilationWithArticles(id);
  if (!c) throw new ReviewError('Compilation not found.', 404);
  const missing = new Set(c.articles.filter(lacksLabels).map((a: DynamicCurrentAffairArticle) => a.id));
  return (await listTopics(id)).topics.filter(t => missing.has(t.articleId))
    .map(t => ({ articleId: t.articleId, title: t.title, date: t.date, url: t.url, full: t.mode === 'FULL' }))
    .sort((a, b) => Number(b.full) - Number(a.full));
}

const tidy = (v: unknown) => clean(String(v ?? '').replace(/\*/g, '')).replace(/[\s:：।.]+$/, '');
const usable = (label: string, lang: Lang) => label.length >= 2 && label.length <= MAX_LABEL && !STRAY_SCRIPT.test(label) && !/[:<>]/.test(label) && (lang === 'en' || HINDI.test(label));

export async function suggestLabels(id: string, articleId: string) {
  const a: any = await articleOf(id, articleId);
  const lists = { en: open(a.content || '', 'en'), hi: open(a.content_hi || '', 'hi') };
  const labels = { en: lists.en.map(() => ''), hi: lists.hi.map(() => '') };
  const missing = () => LANGS.flatMap(lang => lists[lang].map((p, i) => ({ lang, i, p })).filter(x => !labels[lang][x.i]));

  // A second request asks only for those the first reply left out
  for (let round = 0; round < 2 && missing().length; round++) {
    const ask = missing();
    const numbered = ask.map((x, n) => `${n + 1}. [${x.lang === 'en' ? 'English' : 'Hindi'} | section: ${x.p.heading || '-'}] ${x.p.text}`).join('\n');
    let reply: any;
    try {
      reply = await autoNewsAgent.generateJson(`You edit current-affairs notes for UPSC and State PCS aspirants. Each point below needs a bold subhead in front of it, as in "Tariff Asymmetry: India's average duty is higher than …".
Write one subhead for each numbered point:
- 1 to 4 plain words, as a teacher would write them on the board ("Balance of Power", not "Centre State Power Balance"), that name the aspect the point is about (e.g. Legal Basis, Objective, Women's Representation, Federal Concern, Export Growth), so that a student can revise from the subheads alone.
- Specific to that point. Never the same subhead twice in one language, never the section name again, never vague words such as "Key Point", "Information" or "Overview".
- Do not simply repeat the first words of the point. Use only what the point says.
- In Title Case for an English point; in natural exam Hindi in Devanagari for a Hindi point (e.g. कानूनी आधार, उद्देश्य). No colon, no full stop, no asterisks.
- An English and a Hindi point that say the same get the same subhead in their own language.
Return ONLY JSON with one entry for each of the ${ask.length} points: {"labels":[{"n":1,"label":"…"}]}

Article: ${clean(String(a.title))}

${numbered}`, 5000, 60000);
    } catch (e: any) {
      console.error('[Subheads]', String(e?.message || e).slice(0, 300));
      if (round) break;
      throw new ReviewError('The AI did not answer. Its quota may be used up for now; try again later.', 503);
    }
    for (const r of Array.isArray(reply?.labels) ? reply.labels : []) {
      const x = ask[Number(r?.n) - 1], label = tidy(r?.label);
      if (x && usable(label, x.lang)) labels[x.lang][x.i] = label;
    }
  }
  const joined = (lang: Lang) => lists[lang].map((p, i) => ({ heading: p.heading, text: p.text, label: labels[lang][i] }));
  return { en: joined('en'), hi: joined('hi') };
}

export async function saveLabels(id: string, articleId: string, input: any): Promise<void> {
  await articleOf(id, articleId);
  const read = (lang: Lang) => (Array.isArray(input?.[lang]) ? input[lang] : []).slice(0, 200).map((x: any) => ({ text: String(x?.text || ''), label: tidy(x?.label) }));
  const lists: Record<Lang, { text: string; label: string }[]> = { en: read('en'), hi: read('hi') };
  if (!LANGS.some(lang => lists[lang].some(l => l.label))) throw new ReviewError('Write at least one subhead.');
  for (const lang of LANGS) {
    const bad = lists[lang].find(l => l.label && !usable(l.label, lang));
    if (bad) throw new ReviewError(`The subhead "${bad.label.slice(0, 70)}" cannot be used. Keep it under ${MAX_LABEL} letters, without a colon${lang === 'hi' ? ', in Hindi' : ''}.`);
  }
  const done = await db.editArticleText(articleId, now => {
    const next = Object.fromEntries(LANGS.map(lang => [FIELD[lang], addLabels(now[FIELD[lang]], lists[lang])])) as { content: string | null; content_hi: string | null };
    if (next.content === null || next.content_hi === null) return null;
    // Without Hindi text the Hindi field is a copy of the English article, and stays one
    return { content: next.content, content_hi: now.content_hi === now.content ? next.content : next.content_hi };
  });
  if (!done) throw new ReviewError('This article has changed since the subheads were written. Use Write again.', 409);
  memoryCache.invalidateTag('current_affairs');
}
