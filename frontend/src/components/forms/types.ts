export type QuestionType = 'SHORT' | 'LONG' | 'CHOICE' | 'MULTI' | 'DROPDOWN' | 'RATING' | 'NUMBER' | 'DATE' | 'NAME' | 'MOBILE' | 'EMAIL' | 'HEADING';
export interface FormOption { id: string; text: string; text_hi: string }
export interface FormQuestion {
  id: string; type: QuestionType; label: string; label_hi: string; help: string; help_hi: string; required: boolean;
  options: FormOption[]; other: boolean; leadExam?: boolean; showIf: { q: string; options: string[] } | null;
}
/** What a student's page needs of a form. */
export interface FormContent {
  title: string; title_hi: string; intro: string; intro_hi: string; thanks: string; thanks_hi: string; makeLeads: boolean; questions: FormQuestion[];
}
export type FormAnswer = string | string[];
export type FormAnswers = Record<string, FormAnswer>;
export const OTHER = 'other:';
export const hasOptions = (t: QuestionType) => t === 'CHOICE' || t === 'MULTI' || t === 'DROPDOWN';

/** The questions a student sees with the answers given so far. The backend applies the same rule. */
export function visibleQuestions(questions: FormQuestion[], answers: FormAnswers): FormQuestion[] {
  const seen: FormQuestion[] = [];
  for (const x of questions) {
    const from = x.showIf && seen.some(s => s.id === x.showIf!.q) ? answers[x.showIf.q] : undefined;
    if (!x.showIf || (Array.isArray(from) && from.some(o => x.showIf!.options.includes(o)))) seen.push(x);
  }
  return seen;
}
