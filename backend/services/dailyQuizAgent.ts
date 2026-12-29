import { db, lmsDB, istTodayDateString, normalizeDailyQuizDate, DynamicCurrentAffairArticle } from '../db';
import { autoNewsAgent } from './autoNewsAgent';
import { memoryCache } from './cacheService';

/**
 * Builds the automatic Daily Quiz for a given IST date from that day's published
 * current-affairs articles. Idempotent: it never creates a second quiz for a date that
 * already has one (manual or automatic) unless `force` is set, and with `force` it only
 * rewrites its own quiz (id `dq-auto-<date>`), never a manual one.
 */

export type DailyQuizAutoResult =
  | { status: 'exists'; date: string; quizId: string }
  | { status: 'created'; date: string; quizId: string; questionCount: number; sourceDate: string }
  | { status: 'skipped'; date: string; reason: string };

const QUESTION_TARGET = 10;
const MIN_VALID_QUESTIONS = 5;
const SOURCE_LOOKBACK_DAYS = 2;
const RETRY_AFTER_FAILURE_MS = 30 * 60 * 1000;

export function autoDailyQuizId(date: string): string {
  return `dq-auto-${date}`;
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function formatDateLabel(date: string, locale: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function clean(value: unknown, max = 2000): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function articleDigest(art: DynamicCurrentAffairArticle, idx: number): string {
  return [
    `${idx + 1}. ${clean(art.title, 300)} [${art.category}]`,
    `Summary: ${clean(art.summary, 600)}`,
    art.whyInNews ? `Why in news: ${clean(art.whyInNews, 600)}` : '',
    art.keyHighlights ? `Key highlights: ${clean(art.keyHighlights, 900)}` : '',
    art.importantFacts ? `Prelims facts: ${clean(art.importantFacts, 900)}` : '',
    !art.keyHighlights && !art.importantFacts && art.content ? `Content: ${clean(art.content, 1200)}` : ''
  ].filter(Boolean).join('\n');
}

export interface GeneratedQuestion {
  questionText: string;
  questionTextHi?: string;
  optionA: string; optionB: string; optionC: string; optionD: string;
  optionAHi?: string; optionBHi?: string; optionCHi?: string; optionDHi?: string;
  correctAnswer: string;
  explanation: string;
  explanationHi?: string;
}

export function validateQuestions(raw: any): GeneratedQuestion[] {
  const list: any[] = Array.isArray(raw?.questions) ? raw.questions : Array.isArray(raw) ? raw : [];
  const out: GeneratedQuestion[] = [];
  const seen = new Set<string>();
  for (const q of list) {
    const questionText = clean(q?.questionText, 1500);
    const opts = ['A', 'B', 'C', 'D'].map(k => clean(q?.[`option${k}`], 500));
    const correctAnswer = clean(q?.correctAnswer, 5).toUpperCase().replace(/[^A-D]/g, '').slice(0, 1);
    if (!questionText || opts.some(o => !o) || !correctAnswer) continue;
    if (new Set(opts.map(o => o.toLowerCase())).size < 4) continue;
    const key = questionText.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      questionText,
      questionTextHi: clean(q?.questionTextHi, 1500) || undefined,
      optionA: opts[0], optionB: opts[1], optionC: opts[2], optionD: opts[3],
      optionAHi: clean(q?.optionAHi, 500) || undefined,
      optionBHi: clean(q?.optionBHi, 500) || undefined,
      optionCHi: clean(q?.optionCHi, 500) || undefined,
      optionDHi: clean(q?.optionDHi, 500) || undefined,
      correctAnswer,
      explanation: clean(q?.explanation, 1500),
      explanationHi: clean(q?.explanationHi, 1500) || undefined
    });
  }
  return out.slice(0, QUESTION_TARGET);
}

/**
 * Pull question objects out of a model response. Tries a normal JSON parse first; if the
 * response is cut off or has a broken item, parses each complete {...} object on its own
 * so the good questions survive.
 */
export function extractQuestionObjects(text: string): any[] {
  try {
    const parsed = autoNewsAgent.parseJsonObject(text);
    const list = Array.isArray(parsed?.questions) ? parsed.questions : Array.isArray(parsed) ? parsed : null;
    if (list) return list;
  } catch {
    // fall through to per-object salvage
  }
  const found: any[] = [];
  const starts: number[] = [];
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') starts.push(i);
    else if (ch === '}' && starts.length > 0) {
      const start = starts.pop() as number;
      const chunk = text.slice(start, i + 1);
      if (chunk.includes('"questionText"')) {
        try {
          const obj = JSON.parse(chunk);
          if (obj && typeof obj.questionText === 'string') found.push(obj);
        } catch {
          // a broken item: skip it, keep the rest
        }
      }
    }
  }
  return found;
}

class DailyQuizAgent {
  private inFlight = new Map<string, Promise<DailyQuizAutoResult>>();
  private lastFailureAt = new Map<string, number>();

  /** Fire-and-forget variant for request paths: never throws, never blocks. */
  public kick(date: string = istTodayDateString()): void {
    const failedAt = this.lastFailureAt.get(date);
    if (failedAt && Date.now() - failedAt < RETRY_AFTER_FAILURE_MS) return;
    this.ensureDailyQuiz(date).catch(err => console.error('[DailyQuizAgent] kick error:', err?.message || err));
  }

  public ensureDailyQuiz(date: string = istTodayDateString(), opts: { force?: boolean } = {}): Promise<DailyQuizAutoResult> {
    const running = this.inFlight.get(date);
    if (running) return running;
    const job = this.run(date, Boolean(opts.force)).finally(() => this.inFlight.delete(date));
    this.inFlight.set(date, job);
    return job;
  }

  private async run(date: string, force: boolean): Promise<DailyQuizAutoResult> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return { status: 'skipped', date, reason: 'Invalid date, expected YYYY-MM-DD' };
    }
    const quizId = autoDailyQuizId(date);

    const all = await lmsDB.getAllDailyQuizzes();
    const sameDay = all.filter((q: any) => normalizeDailyQuizDate(q.publishDate) === date);
    if (!force && sameDay.length > 0) {
      return { status: 'exists', date, quizId: sameDay[0].id };
    }

    // Source: that day's published edition, else the latest published edition in the previous few days.
    const editions = await db.getDynamicCurrentAffairsEditions(false);
    let sourceDate = '';
    let articles: DynamicCurrentAffairArticle[] = [];
    for (let back = 0; back <= SOURCE_LOOKBACK_DAYS && articles.length === 0; back++) {
      const d = shiftDate(date, -back);
      const eds = (editions || []).filter(ed => normalizeDailyQuizDate(ed.publishDate) === d);
      const arts = eds.flatMap(ed => (ed.articles || []).filter(a => a.publishStatus === 'PUBLISHED'));
      if (arts.length > 0) {
        sourceDate = d;
        articles = arts;
      }
    }
    if (articles.length === 0) {
      this.lastFailureAt.set(date, Date.now());
      return { status: 'skipped', date, reason: `No published current-affairs articles for ${date} or the ${SOURCE_LOOKBACK_DAYS} days before` };
    }

    const picked = [...articles]
      .sort((a, b) => ({ HIGH: 0, MEDIUM: 1, LOW: 2 }[a.importance] ?? 1) - ({ HIGH: 0, MEDIUM: 1, LOW: 2 }[b.importance] ?? 1))
      .slice(0, 8);

    const buildPrompt = (count: number, arts: DynamicCurrentAffairArticle[]) => `You are a senior question setter for BPSC / UPSC prelims at "Final Attempt" coaching.
Write exactly ${count} single-correct multiple-choice questions, bilingual (English + Hindi), based ONLY on the facts in the current-affairs articles below.
Rules:
- Every fact in a question, its options and its explanation must come from the articles. Do not invent numbers, names or dates.
- Spread the questions across the articles. Mix direct factual and statement-based ("Consider the following statements") styles.
- A statement-based question is written in exactly this form, statements numbered 1. 2. 3. and the closing question as its own last sentence after the last statement:
  English: "Consider the following statements regarding <topic>: 1. <statement>. 2. <statement>. Which of the statements given above is/are correct?" (or "How many of the above statements are correct?")
  Hindi: "<विषय> के संबंध में निम्नलिखित कथनों पर विचार कीजिए: 1. <कथन>। 2. <कथन>। उपर्युक्त कथनों में से कौन-सा/से सही है/हैं?"
  Each statement is one complete sentence; the closing question is never part of a statement. Options for two statements are "1 only", "2 only", "Both 1 and 2", "Neither 1 nor 2".
- Exactly four distinct options A-D, exactly one correct. Avoid "All of the above" / "None of the above".
- Explanation: 1-2 short sentences saying why the answer is correct.
- Hindi fields must be natural Hindi translations of the English fields.
- Inside text values never use the double-quote character; use single quotes instead. No line breaks inside values.
Output ONLY valid JSON of this shape, no markdown:
{"questions":[{"questionText":"...","questionTextHi":"...","optionA":"...","optionB":"...","optionC":"...","optionD":"...","optionAHi":"...","optionBHi":"...","optionCHi":"...","optionDHi":"...","correctAnswer":"A","explanation":"...","explanationHi":"..."}]}

Articles (${sourceDate}):
${arts.map(articleDigest).join('\n\n')}`;

    // Smaller requests keep each bilingual response well inside the model's output limit.
    const half = Math.ceil(picked.length / 2);
    const batches: { count: number; arts: DynamicCurrentAffairArticle[] }[] = picked.length >= 2
      ? [
          { count: Math.ceil(QUESTION_TARGET / 2), arts: picked.slice(0, half) },
          { count: Math.floor(QUESTION_TARGET / 2), arts: picked.slice(half) }
        ]
      : [{ count: QUESTION_TARGET, arts: picked }];

    const rawQuestions: any[] = [];
    const errors: string[] = [];
    const runBatch = async (count: number, arts: DynamicCurrentAffairArticle[]) => {
      try {
        const text = await autoNewsAgent.generateGeminiText(buildPrompt(count, arts), 8000, 60000);
        const objs = extractQuestionObjects(text);
        if (objs.length === 0) errors.push('response had no readable questions');
        rawQuestions.push(...objs);
      } catch (err: any) {
        errors.push(err?.message || String(err));
      }
    };
    for (const batch of batches) await runBatch(batch.count, batch.arts);

    let questions: GeneratedQuestion[] = validateQuestions({ questions: rawQuestions });
    // One top-up attempt if too few usable questions came back.
    if (questions.length < QUESTION_TARGET) {
      await runBatch(Math.min(QUESTION_TARGET - questions.length + 1, QUESTION_TARGET), picked);
      questions = validateQuestions({ questions: rawQuestions });
    }
    if (questions.length < MIN_VALID_QUESTIONS && errors.length > 0) {
      this.lastFailureAt.set(date, Date.now());
      return { status: 'skipped', date, reason: `Question generation failed: ${errors.join(' | ').slice(0, 500)}` };
    }
    if (questions.length < MIN_VALID_QUESTIONS) {
      this.lastFailureAt.set(date, Date.now());
      return { status: 'skipped', date, reason: `Only ${questions.length} valid questions were generated (need ${MIN_VALID_QUESTIONS})` };
    }

    // Re-check: an admin may have created a quiz for this date while Gemini was running.
    if (!force) {
      const again = (await lmsDB.getAllDailyQuizzes()).find((q: any) => normalizeDailyQuizDate(q.publishDate) === date);
      if (again) return { status: 'exists', date, quizId: again.id };
    }

    const labelEn = formatDateLabel(date, 'en-IN');
    const labelHi = formatDateLabel(date, 'hi-IN');
    const baseQuiz = {
      id: quizId,
      slug: `daily-current-affairs-quiz-${date}`,
      title: `Daily Current Affairs Quiz — ${labelEn}`,
      title_hi: `दैनिक समसामयिकी क्विज़ — ${labelHi}`,
      description: `${questions.length} prelims-style questions from the current affairs of ${formatDateLabel(sourceDate, 'en-IN')}.`,
      description_hi: `${formatDateLabel(sourceDate, 'hi-IN')} की समसामयिकी पर आधारित ${questions.length} प्रारंभिक परीक्षा स्तर के प्रश्न।`,
      publishDate: date,
      timeLimitMins: questions.length,
      totalQuestions: questions.length,
      difficulty: 'MEDIUM',
      category: 'Current Affairs',
      passingScore: 40,
      source: 'auto'
    };

    // Write it hidden first so students never see a half-written quiz, then publish.
    await lmsDB.saveDailyQuiz({ ...baseQuiz, isPublished: false });
    const existingQs = force ? await lmsDB.getDailyQuizQuestions(quizId) : [];
    const savedIds = new Set<string>();
    for (let i = 0; i < questions.length; i++) {
      const id = `${quizId}-q${String(i + 1).padStart(2, '0')}`;
      savedIds.add(id);
      await lmsDB.saveDailyQuizQuestion(quizId, { ...questions[i], id, marks: 1, negativeMarks: 0.33 });
    }
    // On a forced regenerate, drop only this generator's own leftover questions (never admin-added ones).
    for (const q of existingQs) {
      if (String(q.id).startsWith(`${quizId}-q`) && !savedIds.has(q.id)) {
        await lmsDB.deleteDailyQuizQuestion(quizId, q.id);
      }
    }
    await lmsDB.saveDailyQuiz({ ...baseQuiz, isPublished: true });

    memoryCache.invalidateTag('daily_quizzes');
    this.lastFailureAt.delete(date);
    console.log(`[DailyQuizAgent] Created ${quizId} with ${questions.length} questions from ${sourceDate} current affairs.`);
    return { status: 'created', date, quizId, questionCount: questions.length, sourceDate };
  }
}

export const dailyQuizAgent = new DailyQuizAgent();
