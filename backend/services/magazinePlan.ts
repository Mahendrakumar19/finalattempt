/**
 * What goes where in a compilation magazine: the chapter of each article, and whether it is printed in full,
 * in "News in Shorts", or left out because another article covers the same news. No database access here.
 * These are suggestions; an admin's own choice for an article always wins (see compilationReview.ts).
 */
import type { DynamicCurrentAffairArticle } from '../db';
import { hasTag, isStateCategory, sectionOf, upper } from './orbitShape';

export const CHAPTERS = ['POLITY', 'IR', 'ECONOMY', 'SECURITY', 'ENVIRONMENT', 'SOCIAL', 'SCIENCE', 'CULTURE', 'ETHICS', 'SCHEMES', 'STATE', 'PLACES', 'PERSONALITIES'] as const;
export type Chapter = typeof CHAPTERS[number];
export const MODES = ['FULL', 'SHORT', 'SKIP'] as const;
export type Mode = typeof MODES[number];
/** A daily "Also in News" note: it holds several items and always goes to the last chapter. */
export const DIGEST = 'DIGEST';

type Article = Pick<DynamicCurrentAffairArticle, 'id' | 'slug' | 'title' | 'summary' | 'category' | 'tags' | 'subjects' | 'importance' | 'content' | 'publishedDate'>;
export type Topic = { articleId: string; subject: Chapter | typeof DIGEST; mode: Mode; duplicateOf: string | null };

const RULES: [Chapter, RegExp][] = [
  ['ETHICS', /\b(ethics|ethical|integrity|probity)\b/i],
  ['SECURITY', /\b(security|defen[cs]e|military|army|navy|naval|air force|iaf|drdo|missile|warship|submarine|terror\w*|insurgen\w*|naxal\w*|maoist\w*|cyber\w*|border management|paramilitary|narcotics)\b/i],
  ['SCIENCE', /\b(science|technology|space|isro|satellite|gaganyaan|nasa|artificial intelligence|ai|quantum|semiconductors?|biotech\w*|nuclear|physics|chemistry|genom\w*|robot\w*|rare earth)\b/i],
  ['ENVIRONMENT', /\b(environment\w*|ecolog\w*|biodivers\w*|climate|wildlife|conservation|disaster\w*|geography|pollution|emissions?|tigers?|elephants?|species|ramsar|wetlands?|forests?|glaci\w*|earthquake|cyclone|rivers?|lake|birds?|whales?|animals?|insects?|water resources|sanctuary|national park)\b/i],
  ['SOCIAL', /\b(health\w*|education|social|women|child(ren)?|welfare|tribal|poverty|nutrition|hunger|disease|vaccin\w*|disabilit\w*|minorit\w*|caste|drug de-addiction|gender)\b/i],
  ['CULTURE', /\b(art and culture|culture|cultural|heritage|history|archaeolog\w*|festivals?|unesco|temple|monument|sports?|literature|gi tags?|excavation\w*)\b/i],
  ['ECONOMY', /\b(econom\w*|infrastructure|agricultur\w*|trade|tax\w*|gst|bank\w*|rbi|energy|industr\w*|msmes?|ipr|financ\w*|invest\w*|exports?|imports?|inflation|budget|gdp|mines|mining|stocks?|discoms?|fdi|insurance|crops?|farmers?|railways?|ports?|power|coal|solar)\b/i],
  ['POLITY', /\b(polity|governance|federal\w*|judicia\w*|constitution\w*|elections?|electoral|bills?|act|supreme court|high court|parliament\w*|lok sabha|rajya sabha|inter-state|governor|panchayat\w*|pesa|cag|rights|commission|e-governance)\b/i],
];

/** The subject names an editor can set by hand. Automatic imports put two broad ones on every article, which say nothing. */
const NAMED: Record<string, Chapter> = {
  polity: 'POLITY', governance: 'POLITY', economy: 'ECONOMY', agriculture: 'ECONOMY', geography: 'ENVIRONMENT', environment: 'ENVIRONMENT',
  history: 'CULTURE', culture: 'CULTURE', 'science & technology': 'SCIENCE', 'international relations': 'IR', ethics: 'ETHICS',
};

export function chapterOf(a: Article): Topic['subject'] {
  const section = sectionOf(a);
  if (section === 'ALSO') return DIGEST;
  if (section === 'PLACES' || /^places? in news\b/i.test(a.title)) return 'PLACES';
  if (['personalities', 'personality', 'personality in news', 'personalities in news'].some(t => hasTag(a, t)) || /^personalit(y|ies) in news\b/i.test(a.title)) return 'PERSONALITIES';
  if (isStateCategory(a.category)) return 'STATE';
  if (section === 'INTERNATIONAL') return 'IR';
  if (/\b(yojana|scheme|abhiyaan|abhiyan)\b/i.test(a.title)) return 'SCHEMES';
  const named = (a.subjects || []).map(s => NAMED[String(s).toLowerCase()]).filter(Boolean);
  if (named.length === 1) return named[0];

  // The title says most, then the tags; the text only settles an article the other two say nothing about
  const tags = (a.tags || []).map(String);
  const count = (text: string, re: RegExp) => (text.match(new RegExp(re.source, 'gi')) || []).length;
  const best = (score: (re: RegExp) => number) => RULES.map(([c, re]) => [c, score(re)] as const).sort((x, y) => y[1] - x[1])[0];
  let [chapter, points] = best(re => count(a.title, re) * 2 + tags.filter(t => re.test(t)).length * 1.5);
  if (!points) [chapter, points] = best(re => count(`${a.summary || ''} ${String(a.content || '').replace(/<[^>]+>/g, ' ').slice(0, 1200)}`, re));
  if (!points && tags.some(t => /international|bilateral|foreign/i.test(t))) return 'IR';
  return points ? chapter : 'POLITY';
}

// ─────────────────────────── Same news twice ─────────────────────────────────

const STOP = new Set('a an and are as at be by for from has have in into is its of on or over the to under via with amid after before new india indias indian government govt news place places union national strategic significance implication implications implementation framework launch launches launched 2024 2025 2026 2027 2028'.split(' '));
export const titleWords = (title: string) => [...new Set(title.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{M}\p{N}]+/u)
  .filter(w => w.length > 1 && !STOP.has(w)).map(w => (/^[a-z]{5,}s$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w)))];

/** Share of the shorter title found in the longer one, rare words counting for more. */
function likeness(a: string[], b: string[], weight: (w: string) => number): number {
  const has = new Set(b);
  const shared = a.filter(w => has.has(w));
  if (shared.length < 2) return 0;
  const sum = (ws: string[]) => ws.reduce((n, w) => n + weight(w), 0);
  return sum(shared) / Math.min(sum(a), sum(b));
}

const SAME = 0.6; // checked on a real month: lower joins different deals and bills
const DAY = 86_400_000;
const words = (a: Article) => String(a.content || '').replace(/<[^>]+>/g, ' ').split(/\s+/).length;
const IMPORTANCE: Record<string, number> = { HIGH: 2, MEDIUM: 1 };

/** Articles printed in full in a monthly magazine, by chapter. Weekly takes half of this, yearly two and a half times. */
const QUOTA: Partial<Record<Chapter, number>> = { POLITY: 6, IR: 6, ECONOMY: 7, SECURITY: 3, ENVIRONMENT: 4, SOCIAL: 4, SCIENCE: 4, CULTURE: 2, ETHICS: 2, SCHEMES: 2, STATE: 3 };
const SCALE: Record<string, number> = { WEEKLY: 0.5, MONTHLY: 1, YEARLY: 2.5 };

/** A chapter and a place for every article, in the order given. */
export function suggestTopics(type: string, articles: Article[]): Topic[] {
  const topics = new Map<string, Topic>();
  const items = articles.map(a => ({ a, subject: chapterOf(a), title: titleWords(a.title), at: Date.parse(String(a.publishedDate).slice(0, 10)) || 0, size: words(a), covered: 0 }));
  type Item = typeof items[number];

  const uses = new Map<string, Item[]>();
  for (const it of items) if (it.subject !== DIGEST) for (const w of it.title) uses.set(w, [...(uses.get(w) || []), it]);
  const weight = (w: string) => Math.log(1 + items.length / (uses.get(w)?.length || 1));

  // The better article of each group stays: important first, then the longer one
  const rank = (x: Item) => (IMPORTANCE[upper(x.a.importance)] || 0) * 1000 + Math.min(x.size, 900);
  const kept = new Set<Item>();
  for (const it of [...items].sort((x, y) => rank(y) - rank(x))) {
    let same: Item | null = null;
    if (it.subject !== DIGEST) {
      const near = new Set(it.title.flatMap(w => (uses.get(w)!.length <= 60 ? uses.get(w)! : [])));
      let top = 0;
      for (const other of near) {
        if (!kept.has(other)) continue;
        const places = it.subject === 'PLACES' || other.subject === 'PLACES';
        const score = places
          ? (it.subject === other.subject && it.title.join(' ') === other.title.join(' ') ? 1 : 0)
          : Math.abs(it.at - other.at) <= 10 * DAY ? likeness(it.title, other.title, weight) : 0;
        if (score >= SAME && score > top) { top = score; same = other; }
      }
    }
    if (same) same.covered++; else kept.add(it);
    topics.set(it.a.id, { articleId: it.a.id, subject: it.subject, mode: same ? 'SKIP' : 'SHORT', duplicateOf: same?.a.id || null });
  }

  for (const chapter of CHAPTERS) {
    const list = [...kept].filter(x => x.subject === chapter);
    // News covered on several days ranks above news covered once
    list.sort((x, y) => (rank(y) + y.covered * 600) - (rank(x) + x.covered * 600));
    const room = chapter === 'PLACES' || chapter === 'PERSONALITIES' ? list.length : Math.max(1, Math.round((QUOTA[chapter] || 2) * (SCALE[type] || 1)));
    for (const x of list.slice(0, room)) topics.get(x.a.id)!.mode = 'FULL';
  }
  return articles.map(a => topics.get(a.id)!);
}

/** Two headlines of one language about the same thing. For the small items of a daily "Also in News" note. */
export function sameHeadline(a: string[], b: string[]): boolean {
  const has = new Set(b);
  const shared = a.filter(w => has.has(w)).length;
  return shared >= 2 && shared / Math.min(a.length, b.length) >= 0.7;
}
