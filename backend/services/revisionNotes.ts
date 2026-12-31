/**
 * Two aids for revision inside an article: the key line, one sentence in large type at the top, and "Know the Term", a
 * small glossary at the end of the topic. They are part of the article itself, so the websites and every magazine show
 * them. No database here: the daily news agent and the admin window both use this.
 */
import { STRAY_SCRIPT } from './newsStyle';
import { ENGLISH_UNITS, FILLER, HINDI, MIXED, numbersHold, plain, stars } from './textChecks';

export interface Term { term: string; meaning: string; term_hi: string; meaning_hi: string }
export interface RevisionNote { key: string; key_hi: string; terms: Term[] }

export const TERMS_HEADING = { en: 'Know the Term', hi: 'शब्दावली' };
export const LIMITS = { key: 260, term: 80, meaning: 320, terms: 4 };

export const hasNotes = (html?: string) => /\bfa-(?:key|terms)\b/.test(html || '');

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rich = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

/** Puts the key line at the top, below the cover, and the terms at the end, above the source. Changes nothing else. */
export function insertNotes(html: string, note: RevisionNote, lang: 'en' | 'hi'): string {
  const key = lang === 'hi' ? note.key_hi : note.key;
  const terms = note.terms.map(t => (lang === 'hi' ? [t.term_hi, t.meaning_hi] : [t.term, t.meaning])).filter(([a, b]) => a && b);
  if (terms.length) {
    const box = `<aside class="fa-box fa-terms"><h3>${TERMS_HEADING[lang]}</h3><ul>${terms.map(([a, b]) => `<li><b>${esc(a)}:</b> ${rich(b)}</li>`).join('')}</ul></aside>`;
    const source = /<p\b[^>]*>(?:\s|&nbsp;|<[^>]+>)*(?:sources?|स्रोत)\s*:(?:(?!<\/p>)[\s\S])*<\/p>\s*$/i.exec(html);
    const at = source ? source.index : html.length;
    html = html.slice(0, at) + box + html.slice(at);
  }
  if (key) {
    const at = /^\s*(?:<div class="image-wrap-container"[\s\S]*?<\/div>\s*)?(?:<h1\b[\s\S]*?<\/h1>\s*)?/i.exec(html)![0].length;
    html = `${html.slice(0, at)}<p class="fa-key">${rich(key)}</p>${html.slice(at)}`;
  }
  return html;
}

/** Writes the notes of a few articles in one request. An article whose answer has a mistake in it is left out. */
export async function writeNotes(articles: { title: string; content: string }[], generateJson: (prompt: string, maxTokens: number, timeoutMs: number) => Promise<any>): Promise<Map<number, RevisionNote>> {
  const texts = articles.map(a => plain(`${a.title}. ${a.content}`).slice(0, 5000));
  const reply = await generateJson(`For a current affairs magazine for UPSC and State PCS students, write two revision aids for EACH article below, in English and Hindi.

1. "key": the ONE sentence a student should remember from this news. 14 to 26 words, a full sentence with the most important fact, name or number of the article. Not the title again, not an opinion. Put one or two key words in **bold**.
2. "terms": the 2 or 3 most difficult technical terms of the article, each explained in simple words.
- Choose concepts, mechanisms, legal, economic or scientific terms, such as "Carbon Border Adjustment Mechanism" or "Demographic Dividend". Never a person, place, ministry, scheme, mission, the name of an Act, an everyday word, or the subject the whole article is about.
- "term" is written exactly as in the article. "meaning" is 12 to 30 words that say what it is, correct and general, for someone who reads it for the first time. Do not start with the term itself.
- Use a number, year or section only when the article has it.

"key_hi", "term_hi" and "meaning_hi" say the same in natural exam Hindi in Devanagari, with the same numbers in the digits 0-9. Units and currency in Hindi: "₹500 करोड़", "15 प्रतिशत". "term_hi" is in Devanagari with the English term after it in brackets, such as "चालू खाता घाटा (current account deficit)". Abbreviations may stay in English letters, but never mix English letters into a Hindi word.
Never write about the exam itself.
Return ONLY valid JSON: {"notes":[{"article":1,"key":"…","key_hi":"…","terms":[{"term":"…","meaning":"…","term_hi":"…","meaning_hi":"…"}]}]}

${texts.map((t, i) => `ARTICLE ${i + 1}: ${t}`).join('\n\n')}`, 8000, 40000);
  const out = new Map<number, RevisionNote>();
  const good = (en: string, hi: string, source: string, min: number, max: number) => en.length >= min && en.length <= max && hi.length <= max && !HINDI.test(en) && HINDI.test(hi)
    && !STRAY_SCRIPT.test(en + hi) && !MIXED.test(hi) && !FILLER.test(en) && !FILLER.test(hi) && !ENGLISH_UNITS.test(hi) && numbersHold(en, hi, source);
  for (const n of Array.isArray(reply?.notes) ? reply.notes : []) {
    const i = Number(n?.article) - 1;
    if (!texts[i] || out.has(i)) continue;
    const key = stars(plain(n.key)), key_hi = stars(plain(n.key_hi));
    const terms = (Array.isArray(n.terms) ? n.terms : []).map((t: any): Term => ({ term: plain(t?.term).replace(/[*:]/g, ''), meaning: stars(plain(t?.meaning)), term_hi: plain(t?.term_hi).replace(/[*:]/g, ''), meaning_hi: stars(plain(t?.meaning_hi)) }))
      .filter((t: Term) => t.term.length > 2 && t.term.length <= LIMITS.term && HINDI.test(t.term_hi) && t.term_hi.length <= LIMITS.term && !MIXED.test(t.term_hi) && texts[i].toLowerCase().includes(t.term.toLowerCase()) && good(t.meaning, t.meaning_hi, texts[i], 25, LIMITS.meaning)).slice(0, 3);
    if (good(key, key_hi, texts[i], 40, LIMITS.key) && terms.length) out.set(i, { key, key_hi, terms });
  }
  return out;
}
