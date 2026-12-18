// Short URL slugs. backend/services/slug.ts and frontend/src/utils/slug.ts must stay identical.

/** Up to this length a slug keeps every word of its title. */
export const MAX_SLUG_LENGTH = 60;
/** A longer title may use this much once its filler words are gone, rather than lose its ending. */
const MAX_TRIMMED_LENGTH = 70;

/** Words that join the parts of a headline. A slug that has to be cut is cut before one of these. */
const JOINING_WORDS = new Set([
  'and', 'for', 'to', 'in', 'on', 'at', 'with', 'by', 'from', 'into', 'over', 'amid', 'among', 'under', 'through', 'as', 'after', 'during', 'between', 'who', 'where',
]);
const FILLER_WORDS = new Set([
  ...['and', 'for', 'to', 'in', 'on', 'at', 'with', 'by', 'from', 'into', 'as'],
  'a', 'an', 'the', 'of', 'is', 'are', 'was', 'were', 'be', 'its', 'their', 'that', 'this',
]);

/** Old article slugs repeated the date and category that are already in the URL: "2026-09-11-national-…" */
const OLD_PREFIX = /^\d{4}-\d{2}-\d{2}-(?:(?:national|international|bihar|up|arunachal|editorial|places-in-news|places_in_news)-)?/;

/**
 * Makes a slug short but still readable: nothing said twice, and never cut in the middle of a phrase.
 * A slug that is already short is returned unchanged, so running this twice gives the same result.
 */
export function shortenSlug(slug: string): string {
  const full = ((slug || '').replace(OLD_PREFIX, '') || slug || '')
    .replace(/(\p{L})-s(?=-|$)/gu, '$1s'); // "india-s-gdp" was "India's GDP"
  if (full.length <= MAX_SLUG_LENGTH) return full;

  // Split into phrases at the joining words, then leave out filler words and repeats
  const phrases: string[][] = [[]];
  const seen = new Set<string>();
  for (const word of full.split('-').filter(Boolean)) {
    if (JOINING_WORDS.has(word)) phrases.push([]);
    if (FILLER_WORDS.has(word)) continue;
    if (!/^\d+$/.test(word)) {
      if (seen.has(word)) continue;
      seen.add(word);
    }
    phrases[phrases.length - 1].push(word);
  }

  const kept: string[] = [];
  for (const phrase of phrases) {
    if ([...kept, ...phrase].join('-').length > MAX_TRIMMED_LENGTH) {
      // A first phrase that is too long by itself has no better place to be cut
      if (kept.join('-').length < 25) {
        for (const word of phrase) {
          if ([...kept, word].join('-').length > MAX_TRIMMED_LENGTH) break;
          kept.push(word);
        }
      }
      break;
    }
    kept.push(...phrase);
  }
  return kept.join('-') || full.slice(0, MAX_SLUG_LENGTH).replace(/-+$/, '');
}

/** Short slug from a title. \p{M} keeps Hindi vowel signs: without it "नीति" and "नेता" both become "नत". */
export function slugFromText(text: string): string {
  return shortenSlug(
    (text || '')
      .trim()
      .toLowerCase()
      .replace(/(\d),(?=\d)/g, '$1') // 13,427 is one number
      .replace(/(\d)\+(?=\d)/g, '$1-plus-') // 2+2 dialogue
      .replace(/(\d)\.(?=\d)/g, '$1-') // Semicon 2.0
      .replace(/&/g, ' and ')
      .replace(/%/g, ' percent ')
      .replace(/[/|:;–—−]/g, ' ')
      .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
  );
}

/**
 * The slug a test series is linked with: each word once, and no "test-series" because the URL already says it.
 * "bpsc-prelims-bpsc-prelims-pyq-test-series-2026" becomes "bpsc-prelims-pyq-2026".
 * The saved slug stays as it is, since enrolments and purchases may refer to it.
 */
export function shortSeriesSlug(slug: string): string {
  const seen = new Set<string>();
  const words = (slug || '').split('-').filter(word => {
    if (!word) return false;
    if (/^\d+$/.test(word)) return true;
    if (seen.has(word)) return false;
    seen.add(word);
    return true;
  });
  const at = words.findIndex((word, i) => word === 'test' && words[i + 1] === 'series');
  if (at >= 0 && words.length >= 4) words.splice(at, 2);
  return words.map(word => (word === 'eng' ? 'english' : word)).join('-') || slug;
}

/** Words that are paths of their own under a downloads section, so no file may use them as its slug */
const RESERVED_ITEM_SLUGS = new Set(['folder']);

/**
 * Gives each uploaded file of a downloads page a slug of its own, unique on that page.
 * A slug already saved is kept, so a link that was shared keeps working when the title is edited.
 */
export function withItemSlugs<T extends { slug?: string; title?: string; id?: string }>(items: T[]): T[] {
  const list = Array.isArray(items) ? items : [];
  const usable = (slug?: string) => Boolean(slug) && /^[\p{L}\p{M}\p{N}-]+$/u.test(slug!) && !RESERVED_ITEM_SLUGS.has(slug!);
  const taken = new Set<string>();
  const slugs = new Map<number, string>();
  const order = [...list.keys()].sort((a, b) => Number(!usable(list[a].slug)) - Number(!usable(list[b].slug)) || a - b);
  for (const i of order) {
    const item = list[i];
    const base = usable(item.slug) ? item.slug! : slugFromText(item.title || '') || slugFromText(String(item.id || '')) || 'file';
    let slug = RESERVED_ITEM_SLUGS.has(base) ? `${base}-2` : base;
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
    taken.add(slug);
    slugs.set(i, slug);
  }
  return list.map((item, i) => ({ ...item, slug: slugs.get(i) }));
}
