// Shared by the builder, the result screen, the progress page and PYQ Samagra.

import { createPracticeTest } from '@/services/auth';

export const BUILDER_CHOICE_KEY = 'practice_builder_choice';

/** A weak-topics or review test of 25 questions; the server shortens it when fewer are due. */
export async function createSmartTest(mode: 'WEAK' | 'REVIEW', exam: string | null, accessToken?: string) {
  return createPracticeTest({ mode, exam, questions: 25, minutes: 30 }, accessToken);
}

/** Opens the builder with an exam and topics (and, if given, one paper year) already chosen. */
export function prefillBuilder(exam: string | null, nodeIds: string[], year?: number | null) {
  try {
    const raw = sessionStorage.getItem(BUILDER_CHOICE_KEY);
    const prev = raw ? JSON.parse(raw) : {};
    sessionStorage.setItem(BUILDER_CHOICE_KEY, JSON.stringify({ ...prev, exam, nodeIds, ...(year !== undefined ? { yearFrom: year, yearTo: year } : {}) }));
  } catch { /* private mode: the builder opens empty */ }
}

export const MASTERY_STYLE: Record<string, string> = {
  NEW: 'bg-slate-500/10 text-slate-500',
  STARTED: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
  WEAK: 'bg-red-500/10 text-red-600 dark:text-red-400',
  FAIR: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  STRONG: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
};

export const MASTERY_LABEL = {
  en: { NEW: 'Not started', STARTED: 'Just started', WEAK: 'Weak', FAIR: 'Improving', STRONG: 'Strong' },
  hi: { NEW: 'शुरू नहीं', STARTED: 'अभी शुरू', WEAK: 'कमज़ोर', FAIR: 'सुधार जारी', STRONG: 'मज़बूत' },
} as const;
