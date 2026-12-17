/** Marks for a wrong answer when the admin has not set any. */
export const DEFAULT_NEGATIVE_MARKS = 0.33;

/** How long after the time limit the student's own page may still send its submit. */
export const QUIZ_SUBMIT_GRACE_MS = 60_000;

/** A penalty as saved by the admin. 0 is a real choice (no negative marking), only a missing value gets the default. */
export function negativeMarksOf(value: unknown): number {
  if (value === null || value === undefined || value === '') return DEFAULT_NEGATIVE_MARKS;
  const marks = Number(value);
  return Number.isFinite(marks) ? Math.abs(marks) : DEFAULT_NEGATIVE_MARKS;
}

export interface QuizScore {
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  details: any[];
}

/** Only answers to this test's own questions, one option letter each. */
export function cleanAnswers(questions: any[], answers: any): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const q of questions) {
    const answer = answers?.[q.id];
    if (typeof answer === 'string' && /^[A-E]$/.test(answer)) clean[q.id] = answer;
  }
  return clean;
}

export function scoreQuiz(questions: any[], answers: Record<string, string>, passingScore: unknown): QuizScore {
  let score = 0;
  let maxScore = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  const details = questions.map((q: any) => {
    const studentAnswer = answers[q.id] || null;
    const isCorrect = studentAnswer !== null && studentAnswer === q.correctAnswer;
    const marks = Number(q.marks) || 1;
    maxScore += marks;
    if (isCorrect) {
      score += marks;
      correctCount++;
    } else if (studentAnswer) {
      score -= negativeMarksOf(q.negativeMarks);
      incorrectCount++;
    }
    return {
      questionId: q.id,
      questionText: q.questionText,
      questionTextHi: q.questionTextHi,
      questionImageUrl: q.questionImageUrl || null,
      options: { A: q.optionA, B: q.optionB, C: q.optionC, D: q.optionD, ...(q.optionE ? { E: q.optionE } : {}) },
      optionsHi: { A: q.optionAHi, B: q.optionBHi, C: q.optionCHi, D: q.optionDHi, E: q.optionEHi },
      studentAnswer,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
      explanationHi: q.explanationHi,
      isCorrect
    };
  });
  score = Math.max(0, score);
  const percentage = maxScore > 0 ? (score / maxScore) * 100 : 0;
  return {
    score,
    maxScore,
    percentage,
    passed: percentage >= (Number(passingScore) || 40),
    correctCount,
    incorrectCount,
    unansweredCount: questions.length - correctCount - incorrectCount,
    details
  };
}
