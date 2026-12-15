import { db } from '@/services/db';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'] as const;

export interface TeaserQuestion {
  id: string;
  question: string;
  options: Array<{ key: string; text: string }>;
}
export interface TeaserQuiz {
  quizId: string;
  questions: TeaserQuestion[];
}
export type TeaserAnswers = Record<string, { correct: string; explanation: string }>;

type QuizMeta = { id?: string; customHtml?: string | null } | null | undefined;

/** The first few questions of today's quiz, or of the latest one that has any. The quiz list itself carries no questions. */
export async function loadTeaserQuiz(today: QuizMeta, previous: QuizMeta[], limit = 5): Promise<TeaserQuiz | null> {
  const candidates = [today, ...previous].filter(q => q?.id && !q.customHtml).map(q => String(q?.id));
  for (const quizId of Array.from(new Set(candidates)).slice(0, 3)) {
    const started = await db.startDailyQuiz<{ questions?: Array<Record<string, string>> }>(quizId).catch(() => null);
    const questions = (started?.questions || [])
      .map(q => ({
        id: q.id,
        question: q.questionText || '',
        options: OPTION_KEYS.filter(key => q[`option${key}`]).map(key => ({ key, text: q[`option${key}`] })),
      }))
      .filter(q => q.id && q.question && q.options.length >= 2)
      .slice(0, limit);
    if (questions.length > 0) return { quizId, questions };
  }
  return null;
}

/** Answer key for the teaser. Sent without a login, so trying one question never counts as a quiz attempt. */
export async function loadTeaserAnswers(quizId: string, lang: 'en' | 'hi'): Promise<TeaserAnswers | null> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/quizzes/daily/${encodeURIComponent(quizId)}/submit`, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', 'x-locale': lang },
      body: JSON.stringify({ answers: {}, timeTakenSecs: 0 }),
    });
    const json = await res.json();
    const details: Array<{ questionId: string; correctAnswer?: string; explanation?: string; explanationHi?: string }> = json?.data?.details || [];
    if (details.length === 0) return null;
    return Object.fromEntries(details.map(d => [d.questionId, {
      correct: d.correctAnswer || '',
      explanation: (lang === 'hi' && d.explanationHi) || d.explanation || '',
    }]));
  } catch {
    return null;
  }
}
