/**
 * "PIB-50 Orbit": the first chapter of every magazine, with the important PIB news of its period in 3 to 4 lines each.
 * The AI writes them from the compilation's own articles that are based on Press Information Bureau releases, never
 * from memory. An admin reads, corrects and chooses; only what is saved is printed.
 */
import { db, DynamicCurrentAffairArticle, mysqlPool } from '../db';
import { autoNewsAgent } from './autoNewsAgent';
import { listTopics, makeFilesAfterCombine } from './compilationReview';
import { DIGEST } from './magazinePlan';
import { STRAY_SCRIPT, boldLeadLabel } from './newsStyle';
import { ReviewError } from './reviewError';

/** `en` and `hi` are plain text with **bold** words. */
export interface PibFact { en: string; hi: string; articleId: string }

const HINDI = /[\u0900-\u097F]/;
/** English letters inside a Hindi word ("सिन्tered"), a mistake of the AI. */
const MIXED = /[\u0900-\u0963][A-Za-z]|[a-z][\u0900-\u0963]/;
const PER_PART = 8;   // articles in one request to the AI
const MAX_ARTICLES = 120;
const MAX_FACTS = 60;
const MAX_LETTERS = 700;
/** How many are ticked for the admin at first. A week with less news has fewer. */
const TARGET = 50;

const plain = (s: unknown) => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** Numbers of two digits or more, the same whichever way they are written. */
const numbers = (s: string) => (s.replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x966)).match(/\d[\d,]*(?:\.\d+)?/g) || []).map(n => n.replace(/,/g, '')).filter(n => n.length > 1);
const isPib = (a: DynamicCurrentAffairArticle) => (a.tags || []).some(t => String(t).trim().toUpperCase() === 'PIB') || /pib\.gov\.in/i.test(a.content || '');

/** Talk about the exam in place of news, or a list of bold words in place of the first sentence. */
const FILLER = /\b(?:exams?|examiners?|aspirants?|candidates) (?:may|can|could|might|should)\b|परीक्षा (?:में|के)[^।]{0,60}पूछ|परीक्षाओं में[^।]{0,60}पूछ|^\*\*[^*]+\*\*:?\s*\*\*[^*]+\*\*,/i;

/** Only **bold** is printed; a single star would show. */
const stars = (s: string) => s.replace(/(^|[^*])\*(?!\*)/g, '$1');

/** "**Label:** text". The label comes on its own because the AI breaks its JSON when a text starts with stars. */
const withLabel = (label: unknown, body: unknown) => {
  const name = plain(label).replace(/\*/g, '').replace(/\s*[:：]+\s*$/, ''), s = stars(plain(body));
  return name && !s.startsWith(`**${name}`) ? `**${name}:** ${s}` : boldLeadLabel(s);
};

async function compilation(id: string) {
  const c = await db.getCompilationWithArticles(id);
  if (!c) throw new ReviewError('Compilation not found.', 404);
  return c;
}

/** The PIB articles to write from: not a daily "Also in News" note, which mixes many small news, not the second article on the same news, and the important ones when there are too many. */
async function sources(id: string) {
  const c = await compilation(id);
  const topics = new Map((await listTopics(id)).topics.map(t => [t.articleId, t] as const));
  const rank = (a: DynamicCurrentAffairArticle) => (topics.get(a.id)?.mode === 'FULL' ? 4 : 0) + ({ HIGH: 2, MEDIUM: 1 }[String(a.importance).toUpperCase()] || 0);
  const list = (c.articles as DynamicCurrentAffairArticle[]).filter(a => isPib(a) && topics.has(a.id) && topics.get(a.id)!.mode !== 'SKIP' && topics.get(a.id)!.subject !== DIGEST);
  return { c, topics, list: [...list].sort((a, b) => rank(b) - rank(a)).slice(0, MAX_ARTICLES) };
}

export async function loadPibFacts(id: string): Promise<PibFact[]> {
  await db.getCompilationReleases(); // makes the tables on a server that does not have them yet
  const [rows]: any = await mysqlPool!.query('SELECT facts FROM current_affair_compilation_facts WHERE compilation_id = ?', [id]);
  try { const v = JSON.parse(rows[0]?.facts || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

/** How many facts each compilation has. */
export async function countPibFacts(): Promise<Map<string, number>> {
  const [rows]: any = await mysqlPool!.query('SELECT compilation_id, fact_count FROM current_affair_compilation_facts');
  return new Map((rows || []).map((r: any) => [String(r.compilation_id), Number(r.fact_count)] as const));
}

export async function openPibFacts(id: string) {
  const { c, topics, list } = await sources(id);
  const facts = await loadPibFacts(id);
  return {
    version: c.updatedAt, target: TARGET, articles: list.length, parts: Math.ceil(list.length / PER_PART),
    facts: facts.map(f => ({ ...f, title: topics.get(f.articleId)?.title || '', url: topics.get(f.articleId)?.url || '' })),
  };
}

/** One entry for each article of a group. Saves nothing. */
export async function suggestPibFacts(id: string, part: number) {
  const { topics, list } = await sources(id);
  const parts = Math.ceil(list.length / PER_PART);
  if (!Number.isInteger(part) || part < 0 || part >= parts) throw new ReviewError('That group of articles does not exist. Close this window and open it again.', 409);
  // Every nth article, so that each group has some of the most important ones
  const group = list.filter((_, i) => i % parts === part);
  const texts = group.map(a => plain(`${a.title}. ${a.content || a.summary || ''}`).slice(0, 3500));
  const found = new Map<number, { en: string; hi: string; score: number }>();
  const ask = async (notes: number[]) => {
    const reply: any = await autoNewsAgent.generateJson(`You write the "PIB" chapter of a current affairs magazine for UPSC and State PCS students, from notes based on Press Information Bureau releases.
For EACH note below write one entry that gives the whole news in 3 to 4 lines, so that a student can revise from it alone:
- 45 to 65 words in 3 or 4 short sentences, as one paragraph. "label" names the subject in 1 to 6 words, e.g. "PM-KUSUM"; "en" is the text without the label.
- First what happened, then the details an exam asks about: ministry or body, scheme and its aim, Act or Article, place, rank, number, date, species, exercise, index, and why it matters. No praise, no speeches, no empty sentences such as "This will boost growth". Never write about the exam itself ("Exams may ask…").
- Start with a full sentence. Inside the sentences, put two or three key names or figures in **bold**, not every number or year.
- Use ONLY what the note says. Never add a number, date or name from memory. Copy numbers exactly as the note writes them.
- "hi" says the same in natural exam Hindi in Devanagari, "label_hi" is the label in Hindi, with the same numbers in the digits 0-9. Write units and currency in Hindi: "₹500 करोड़", "15 प्रतिशत", "500 अरब डॉलर", never "Rs 500 crore" or "$500 billion". Spell names of places and people correctly.
- "score" from 1 to 10: how important it is for the exam. Routine visits, greetings and meetings get 1 to 3.
Return ONLY valid JSON, with every text inside double quotes: {"facts":[{"note":1,"label":"…","en":"…","label_hi":"…","hi":"…","score":8}]}

${notes.map(i => `NOTE ${i + 1}: ${texts[i]}`).join('\n\n')}`, 8000, 40000);
    for (const f of Array.isArray(reply?.facts) ? reply.facts : []) {
      const i = Number(f?.note) - 1;
      const en = withLabel(f?.label, f?.en), hi = withLabel(f?.label_hi, f?.hi);
      if (!notes.includes(i) || found.has(i) || en.length < 120 || HINDI.test(en) || !HINDI.test(hi) || STRAY_SCRIPT.test(en + hi) || MIXED.test(hi) || FILLER.test(en) || FILLER.test(hi) || /\b(?:crore|lakh|million|billion|trillion|percent)\b/i.test(hi) || en.length > MAX_LETTERS || hi.length > MAX_LETTERS) continue;
      // A number that is not in the article is a mistake of the AI
      const known = new Set(numbers(texts[i])), inEn = new Set(numbers(en)), inHi = new Set(numbers(hi));
      if (![...inEn].every(n => known.has(n)) || inEn.size !== inHi.size || ![...inHi].every(n => inEn.has(n))) continue;
      found.set(i, { en, hi, score: Math.min(10, Math.max(1, Number(f?.score) || 1)) });
    }
  };
  // What is still missing after a bad answer, or had a mistake in it, is asked for once more
  for (let round = 0; round < 2 && found.size < group.length; round++) {
    try {
      await ask(group.map((_, i) => i).filter(i => !found.has(i)));
    } catch (e: any) {
      console.error('[PIB facts]', String(e?.message || e).slice(0, 300));
      if (round && !found.size) throw new ReviewError('The AI did not answer. Its quota may be used up for now; try again later.', 503);
    }
  }
  return {
    left: group.length - found.size,
    facts: [...found].map(([i, f]) => { const t = topics.get(group[i].id)!; return { ...f, articleId: group[i].id, title: t.title, url: t.url }; }),
  };
}

/** Saves the chosen facts in their order and makes the PDFs again. An empty list takes the section out of the magazine. */
export async function savePibFacts(id: string, version: string, input: unknown): Promise<void> {
  const c = await compilation(id);
  if (!Array.isArray(input)) throw new ReviewError('There is nothing to save.');
  if (input.length > MAX_FACTS) throw new ReviewError(`Choose at most ${MAX_FACTS} news.`);
  const own = new Set(c.articles.map((a: DynamicCurrentAffairArticle) => a.id));
  const facts: PibFact[] = input.map((f: any, i) => {
    const read = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
    const en = read(f?.en), hi = read(f?.hi);
    if (en.length < 10 || !HINDI.test(hi)) throw new ReviewError(`News ${i + 1} needs its text in both English and Hindi.`);
    if (HINDI.test(en)) throw new ReviewError(`News ${i + 1} has Hindi letters in its English text. Correct it first.`);
    if (en.length > MAX_LETTERS || hi.length > MAX_LETTERS) throw new ReviewError(`News ${i + 1} is too long. Keep it to 3 or 4 lines.`);
    if (STRAY_SCRIPT.test(en + hi)) throw new ReviewError(`News ${i + 1} has letters of another language in it. Correct it first.`);
    return { en, hi, articleId: own.has(f?.articleId) ? String(f.articleId) : '' };
  });
  await db.getCompilationReleases();
  const conn = await mysqlPool!.getConnection();
  try {
    await conn.beginTransaction();
    // A new version, so that PDFs without these facts can no longer be approved by accident
    const [bumped]: any = await conn.query('UPDATE current_affair_compilations SET updatedAt = ? WHERE id = ? AND updatedAt = ?', [new Date().toISOString(), id, version]);
    if (!bumped.affectedRows) throw new ReviewError('This compilation changed after you opened it. Copy any text you typed, then close this window and open it again.', 409);
    await conn.query('INSERT INTO current_affair_compilation_facts (compilation_id, facts, fact_count, updated_at) VALUES (?, ?, ?, NOW(3)) ON DUPLICATE KEY UPDATE facts = VALUES(facts), fact_count = VALUES(fact_count), updated_at = NOW(3)', [id, JSON.stringify(facts), facts.length]);
    await conn.commit();
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally { conn.release(); }
  makeFilesAfterCombine(id);
}
