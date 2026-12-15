/** The PDFs an admin can attach to a Prelims test. */
export const QUIZ_PDF_FIELDS = ['questionPaperUrl', 'questionPaperUrlHi', 'solutionUrl', 'solutionUrlHi'] as const;

/** A link that can be opened from the site. Anything else (javascript:, data:, plain text) is dropped. */
export function cleanPdfUrl(value: unknown): string | null {
  const url = typeof value === 'string' ? value.trim() : '';
  return /^https?:\/\/\S+$/i.test(url) || /^\/[^/\s]\S*$/.test(url) ? url : null;
}

/**
 * A test as anyone but staff may see it: that it has PDFs, not where they are. The links open the paid
 * paper for anybody holding them, so students get them from GET /api/quizzes/:quizId/pdfs only.
 */
export function withoutPdfLinks(quiz: any): any {
  if (!quiz) return quiz;
  const { questionPaperUrl, questionPaperUrlHi, solutionUrl, solutionUrlHi, ...rest } = quiz;
  return { ...rest, hasPdf: Boolean(questionPaperUrl || questionPaperUrlHi || solutionUrl || solutionUrlHi) };
}
