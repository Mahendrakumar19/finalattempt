/**
 * Pure rules behind the Orbit360 feed (no database access), so they can be tested on their own.
 */
import type { DynamicCurrentAffairArticle } from '../db';

export type Exam = 'upsc' | 'bpsc' | 'uppsc' | 'pcs';
export const EXAMS: Exam[] = ['upsc', 'bpsc', 'uppsc', 'pcs'];
const STATE_EXAM: Record<string, Exam> = { BIHAR: 'bpsc', UP: 'uppsc', ARUNACHAL: 'pcs' };
const EXAM_NAME: Record<Exam, RegExp> = { upsc: /upsc/i, bpsc: /bpsc|state pcs/i, uppsc: /uppsc|state pcs/i, pcs: /pcs/i };

export const upper = (v: unknown) => String(v || '').toUpperCase();
export const isStateCategory = (category: unknown) => upper(category) in STATE_EXAM;
export const hasTag = (a: Pick<DynamicCurrentAffairArticle, 'tags'>, name: string) =>
  (a.tags || []).some(t => String(t).toLowerCase() === name.toLowerCase());

export function examParam(v: unknown): Exam | undefined {
  const s = String(Array.isArray(v) ? v[0] : v || '').toLowerCase();
  return (EXAMS as string[]).includes(s) ? (s as Exam) : undefined;
}

/** State stories belong to their own exam (and "other PCS"); everything else to every exam it is tagged for. */
export function articleForExam(a: Pick<DynamicCurrentAffairArticle, 'category' | 'exams'>, exam?: Exam): boolean {
  if (!exam) return true;
  const stateExam = STATE_EXAM[upper(a.category)];
  if (stateExam) return exam === stateExam || exam === 'pcs';
  const names = (a.exams || []).map(String);
  if (names.length === 0) return true;
  return names.some(n => EXAM_NAME[exam].test(n));
}

/** The block a story sits in on the daily feed. */
export function sectionOf(a: Pick<DynamicCurrentAffairArticle, 'category' | 'tags' | 'slug'>): string {
  const c = upper(a.category);
  if (STATE_EXAM[c]) return 'STATE';
  if (c === 'PLACES_IN_NEWS' || hasTag(a, 'places in news')) return 'PLACES';
  if (hasTag(a, 'also in news') || /^also-in-news/i.test(String(a.slug || ''))) return 'ALSO';
  if (c === 'EDITORIAL') return 'EDITORIAL';
  if (c === 'INTERNATIONAL') return 'INTERNATIONAL';
  return 'NATIONAL';
}

const GS_RULES: [RegExp, string][] = [
  [/ethic|integrity|aptitude/i, 'GS4'],
  [/econom|environment|ecolog|biodiversity|climate|science|technolog|space|defen[cs]e|security|agricultur|disaster|infrastructure|energy/i, 'GS3'],
  [/polity|constitution|governance|judiciary|parliament|social justice|welfare|health|education|international|foreign|bilateral/i, 'GS2'],
  [/history|culture|heritage|\bart\b|geograph|society|women|population/i, 'GS1'],
];

/** GS paper from the article's subjects, else from its category. Null when nothing says. */
export function gsPaperOf(a: Pick<DynamicCurrentAffairArticle, 'subjects' | 'category'>): string | null {
  for (const s of a.subjects || []) for (const [re, gs] of GS_RULES) if (re.test(String(s))) return gs;
  if (upper(a.category) === 'INTERNATIONAL') return 'GS2';
  return null;
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Days in a row up to today, or up to yesterday when today has no reading yet. */
export function streakFrom(days: string[], today: string): number {
  const have = new Set(days);
  let day = have.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (have.has(day)) { n++; day = addDays(day, -1); }
  return n;
}
