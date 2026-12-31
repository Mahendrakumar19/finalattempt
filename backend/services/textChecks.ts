/** Checks on short texts the AI writes for the magazine, in English and Hindi. */

export const HINDI = /[\u0900-\u097F]/;
/** English letters inside a Hindi word ("सिन्tered"), a mistake of the AI. */
export const MIXED = /[\u0900-\u0963][A-Za-z]|[a-z][\u0900-\u0963]/;
/** Talk about the exam in place of news, or a list of bold words in place of the first sentence. */
export const FILLER = /\b(?:exams?|examiners?|aspirants?|candidates) (?:may|can|could|might|should)\b|परीक्षा (?:में|के)[^।]{0,60}पूछ|परीक्षाओं में[^।]{0,60}पूछ|^\*\*[^*]+\*\*:?\s*\*\*[^*]+\*\*,/i;
export const ENGLISH_UNITS = /\b(?:crore|lakh|million|billion|trillion|percent)\b/i;

export const plain = (s: unknown) => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Numbers of two digits or more, the same whichever way they are written. */
export const numbers = (s: string) => (s.replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x966)).match(/\d[\d,]*(?:\.\d+)?/g) || []).map(n => n.replace(/,/g, '')).filter(n => n.length > 1);

/** Only **bold** is printed; a single star would show. */
export const stars = (s: string) => s.replace(/(^|[^*])\*(?!\*)/g, '$1');

/** Every number of the English text is in the source, and the Hindi text has the same ones. */
export function numbersHold(en: string, hi: string, source: string): boolean {
  const known = new Set(numbers(source)), inEn = new Set(numbers(en)), inHi = new Set(numbers(hi));
  return [...inEn].every(n => known.has(n)) && inEn.size === inHi.size && [...inHi].every(n => inEn.has(n));
}
