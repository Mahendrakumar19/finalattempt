/**
 * Makes one quiz for every published current-affairs article, from that article alone, without anyone asking.
 *
 * Each quiz is kept in daily_quizzes with id `tq-<article id>` and source 'topic', so the usual quiz pages of both
 * sites open it, while the daily quiz lists leave it out. The AI writes the questions, then answers them again
 * without seeing the key; a question whose two answers differ is dropped. A quiz is saved only with at least
 * MIN_QUESTIONS good questions, and one that exists is never rewritten, so an admin's corrections stay.
 */
import { db, lmsDB, istTodayDateString, normalizeDailyQuizDate, topicQuizId, DynamicCurrentAffairArticle } from '../db';
import { autoNewsAgent } from './autoNewsAgent';
import { memoryCache } from './cacheService';
import { GeneratedQuestion, clean, extractQuestionObjects, validateQuestions } from './dailyQuizAgent';
import { chapterOf, DIGEST } from './magazinePlan';
import { STRAY_SCRIPT } from './newsStyle';

export const MIN_QUESTIONS = 5;
const ASK_FOR = 7; // a few more than needed, because the check drops some
const FRESH_DAYS = 3;
const FRESH_PER_ROUND = 10, OLDER_PER_ROUND = 3; // the news writer shares the same daily AI quota
const GAP_MS = 5_000;
const PAUSE_MS = 60 * 60 * 1000; // after the AI refuses, usually because the quota is used up
const RETRY_MS = 24 * 60 * 60 * 1000; // an article that did not give enough good questions
const HINDI = /[\u0900-\u097F]/;
/** A question that points at a text the student does not have. */
const POINTS_AT_TEXT = /\b(the|this|given|above) (article|passage|text|excerpt)\b(?! \d)|(^|\s)(इस |दिए गए |उपर्युक्त )?(लेख|गद्यांश|पाठ) (में|के अनुसार)/i;

type Item = { article: DynamicCurrentAffairArticle; date: string };
const text = (html: unknown) => String(html || '').replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Daily round-ups hold many small stories, so they are not one topic. */
export const hasTopic = (a: DynamicCurrentAffairArticle) => chapterOf(a) !== DIGEST;

/** Everything the questions may use. */
export function sourceText(a: DynamicCurrentAffairArticle): string {
  const body = text(a.content) || text((a as any).content_hi);
  const more = [a.whyInNews, a.background, a.keyHighlights, a.importantFacts].map(text).filter(t => t && !body.includes(t.slice(0, 80)));
  return [`Title: ${text(a.title)}`, `Summary: ${text(a.summary)}`, body, ...more].filter(Boolean).join('\n').slice(0, 12_000);
}

function questionPrompt(source: string, count: number, have: string[], background: boolean): string {
  return `You are a senior question setter for UPSC / BPSC / State PCS prelims at an Indian coaching institute.
Write exactly ${count} single-correct multiple-choice questions, bilingual (English + Hindi), on the ONE topic of the article below.
Rules:
- Every question must be about this topic. ${background
    ? 'Use the facts in the article first. If they run out, use only well-known, long-settled syllabus facts directly about the same subject (its Act, Article, ministry, location, year). Never use anything recent that is not in the article.'
    : 'Every fact in a question, its options and its explanation must come from the article.'} Never invent numbers, names or dates.
- The student never sees the article. Each question and explanation must make sense alone: name the subject, and never write "the article", "the text" or "the passage".
- Do not ask the same fact twice, and no question may give away the answer to another one.
- Each question must have one answer that is clearly right and three that are clearly wrong. No opinions, no "most appropriate".
- Mix direct factual questions with statement-based ones. Spread the correct answers over A, B, C and D.
- A statement-based question is written in exactly this form, with the closing question as its own last sentence:
  English: "Consider the following statements regarding <topic>: 1. <statement>. 2. <statement>. Which of the statements given above is/are correct?"
  Hindi: "<विषय> के संबंध में निम्नलिखित कथनों पर विचार कीजिए: 1. <कथन>। 2. <कथन>। उपर्युक्त कथनों में से कौन-सा/से सही है/हैं?"
  Its options are "1 only", "2 only", "Both 1 and 2", "Neither 1 nor 2".
- Exactly four distinct options A-D. No "All of the above" or "None of the above".
- Explanation: 1-2 short sentences saying why the answer is correct.
- Hindi fields must be natural Hindi in Devanagari.
- Inside text values never use the double-quote character; use single quotes instead. No line breaks inside values.
${have.length ? `Do not repeat these questions:\n${have.map(h => `- ${h}`).join('\n')}\n` : ''}Output ONLY valid JSON of this shape, no markdown:
{"questions":[{"questionText":"...","questionTextHi":"...","optionA":"...","optionB":"...","optionC":"...","optionD":"...","optionAHi":"...","optionBHi":"...","optionCHi":"...","optionDHi":"...","correctAnswer":"B","explanation":"...","explanationHi":"..."}]}

Article:
${source}`;
}

function checkPrompt(source: string, questions: GeneratedQuestion[]): string {
  return `Answer these multiple-choice questions carefully. Use the article; for a fact it does not mention, use only what you know for certain.
Write "X" instead of a letter when more than one option is right, no option is right, you are not certain, or the question is not about the subject of the article.
Output ONLY valid JSON, one entry per question: {"answers":[{"n":1,"answer":"A"}]}

Questions:
${questions.map((q, i) => `${i + 1}. ${q.questionText}\nA) ${q.optionA}\nB) ${q.optionB}\nC) ${q.optionC}\nD) ${q.optionD}`).join('\n\n')}

Article:
${source}`;
}

/** Keeps the questions whose key the second reading agrees with. */
export function agreed(questions: GeneratedQuestion[], reply: any): GeneratedQuestion[] {
  const list: any[] = Array.isArray(reply?.answers) ? reply.answers : [];
  const given = new Map(list.map(a => [Number(a?.n), String(a?.answer ?? '').trim().toUpperCase()] as const));
  return questions.filter((q, i) => given.get(i + 1) === q.correctAnswer);
}

type Ask = (prompt: string, tokens: number, ms: number) => Promise<string>;

/** The checked questions of one article; fewer than MIN_QUESTIONS when the article does not give more. */
export async function writeQuestions(article: DynamicCurrentAffairArticle, ask: Ask): Promise<GeneratedQuestion[]> {
  const source = sourceText(article);
  let good: GeneratedQuestion[] = [];
  for (let round = 0; round < 2 && good.length < MIN_QUESTIONS; round++) {
    const written = extractQuestionObjects(await ask(questionPrompt(source, ASK_FOR, good.map(g => g.questionText), round > 0), 10_000, 90_000));
    const have = new Set(good.map(g => g.questionText.toLowerCase()));
    const fresh = validateQuestions({ questions: written }).filter(x => HINDI.test(x.questionTextHi || '') && !POINTS_AT_TEXT.test(`${x.questionText} ${x.questionTextHi}`) && !STRAY_SCRIPT.test(Object.values(x).join(' ')) && !have.has(x.questionText.toLowerCase()));
    if (!fresh.length) continue;
    let reply: any = null;
    const answers = await ask(checkPrompt(source, fresh), 2_000, 60_000);
    try { reply = autoNewsAgent.parseJsonObject(answers); } catch { /* unreadable: nothing counts as checked */ }
    good = [...good, ...agreed(fresh, reply)];
  }
  return good.slice(0, ASK_FOR);
}

class TopicQuizAgent {
  private running = false;
  private asked: string[] = [];
  private failed = new Map<string, number>();
  private pausedUntil = 0;
  private lastError = '';

  /** What the admin screen shows. */
  public state() {
    return { running: this.running, waiting: this.asked.length, pausedUntil: this.pausedUntil > Date.now() ? new Date(this.pausedUntil).toISOString() : null, error: this.lastError || null };
  }

  /** Published topics, newest first. */
  private async items(): Promise<Item[]> {
    const today = istTodayDateString();
    return (await db.getDynamicCurrentAffairsEditions(false))
      .map(ed => ({ date: normalizeDailyQuizDate(ed.publishDate), articles: ed.articles || [] }))
      .filter(ed => /^\d{4}-\d{2}-\d{2}$/.test(ed.date) && ed.date <= today)
      .sort((a, b) => b.date.localeCompare(a.date))
      .flatMap(ed => ed.articles.filter(a => a.publishStatus === 'PUBLISHED' && hasTopic(a)).map(article => ({ article, date: ed.date })));
  }

  /** The admin asked for these now: they go first, and an earlier failure or pause no longer holds them back. */
  public request(articleIds: string[]): void {
    for (const id of articleIds) { this.failed.delete(id); if (!this.asked.includes(id)) this.asked.push(id); }
    this.pausedUntil = 0;
    this.kick(true);
  }

  /** Fire and forget; never throws. */
  public kick(onlyAsked = false): void {
    if (this.running || this.pausedUntil > Date.now()) return;
    this.running = true;
    this.work(onlyAsked)
      .catch(e => {
        const why = clean(e?.message || e, 300);
        console.error('[TopicQuiz]', why);
        this.lastError = /quota|429/i.test(why) ? 'The AI quota is used up for now. It tries again in an hour.' : 'The AI did not answer. It tries again in an hour. Details are in the server log.';
      })
      .finally(() => { this.running = false; if (this.asked.length) setTimeout(() => this.kick(true), 1000); });
  }

  private async work(onlyAsked: boolean): Promise<void> {
    const [items, saved] = await Promise.all([this.items(), lmsDB.getTopicQuizzes()]);
    const have = new Set(saved.map(s => s.articleId));
    const open = new Map(items.filter(i => !have.has(i.article.id)).map(i => [i.article.id, i] as const));
    const since = new Date(Date.parse(`${istTodayDateString()}T12:00:00Z`) - FRESH_DAYS * 86_400_000).toISOString().slice(0, 10);
    const free = [...open.values()].filter(i => Date.now() - (this.failed.get(i.article.id) || 0) > RETRY_MS);
    const planned = onlyAsked ? [] : [...free.filter(i => i.date >= since).slice(0, FRESH_PER_ROUND), ...free.filter(i => i.date < since).slice(0, OLDER_PER_ROUND)];

    for (;;) {
      const id = this.asked.shift();
      const next = id ? open.get(id) : planned.shift();
      if (!next && !id) return;
      if (!next || !open.delete(next.article.id)) continue;
      try {
        const count = await this.make(next);
        if (count < MIN_QUESTIONS) this.failed.set(next.article.id, Date.now());
        this.lastError = '';
      } catch (e: any) {
        // Refused by every key, or the database is away: the rest would fail the same way
        this.asked = [];
        this.pausedUntil = Date.now() + PAUSE_MS;
        throw e;
      }
      await wait(GAP_MS);
    }
  }

  private async make({ article, date }: Item): Promise<number> {
    const questions = await writeQuestions(article, (p, tokens, ms) => autoNewsAgent.generateGeminiText(p, tokens, ms));
    if (questions.length < MIN_QUESTIONS) {
      console.warn(`[TopicQuiz] Only ${questions.length} checked questions for "${article.title}". Trying again tomorrow.`);
      return questions.length;
    }
    const titleHi = text((article as any).title_hi);
    const made = await lmsDB.createTopicQuiz(article.id, {
      title: `Topic Quiz: ${text(article.title)}`.slice(0, 250),
      title_hi: `विषय क्विज़: ${HINDI.test(titleHi) ? titleHi : text(article.title)}`,
      description: `${questions.length} questions on this current affairs topic.`,
      description_hi: `इस समसामयिक विषय पर ${questions.length} प्रश्न।`,
      publishDate: date,
    }, questions);
    if (made) {
      memoryCache.invalidateTag('daily_quizzes');
      console.log(`[TopicQuiz] ${topicQuizId(article.id)}: ${questions.length} questions`);
    }
    return questions.length;
  }
}

export const topicQuizAgent = new TopicQuizAgent();
