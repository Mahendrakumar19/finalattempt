import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { authenticate, optionalAuth, AuthRequest } from '../middleware/auth';
import { requireStudent, requireAdmin } from '../middleware/role';
import { lmsDB, istTodayDateString, normalizeDailyQuizDate } from '../db';
import { dailyQuizAgent } from '../services/dailyQuizAgent';
import { ContentLocalizer, getTargetLang } from '../services/contentLocalizer';
import { AdapterFactory } from '../services/documentEngine/adapters/AdapterFactory';
import { QnaExtractor } from '../services/documentEngine/extraction/QnaExtractor';
import { EntitlementService } from '../services/entitlementService';
import { prisma } from '../prisma';
import { memoryCache } from '../services/cacheService';
import { QUIZ_PDF_FIELDS, withoutPdfLinks } from '../services/quizPdfs';

const router = Router();

// ─── DETERMINISTIC RANDOMIZATION HELPERS (MULBERRY32 PRNG) ────────────────────

function stringToSeed(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return hash >>> 0;
}

function mulberry32(a: number) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleArraySeeded<T>(array: T[], seedStr: string): T[] {
  const arr = [...array];
  const random = mulberry32(stringToSeed(seedStr));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ─── FALLBACK DATA FOR DAILY QUIZZES ──────────────────────────────────────────

const FALLBACK_DAILY_QUESTIONS = [
  {
    id: 'dq-1',
    questionText: 'With reference to the Bihar Economic Survey 2024-25, which sector recorded the highest growth rate in the state economy?',
    optionA: 'Primary Sector (Agriculture & Allied)',
    optionB: 'Secondary Sector (Manufacturing & Industry)',
    optionC: 'Tertiary Sector (Services & Financial Services)',
    optionD: 'Quaternary Knowledge Sector',
    correctAnswer: 'C',
    explanation: 'The Tertiary (Services) sector in Bihar continues to drive state GDP growth at over 10.3%, supported by trade, repair services, transport, and banking.',
    marks: 1,
    negativeMarks: 0.33
  },
  {
    id: 'dq-2',
    questionText: 'Under Article 213 of the Indian Constitution, the Governor of a State can promulgate Ordinances when:',
    optionA: 'The State Legislative Assembly is dissolved only',
    optionB: 'Both Houses of the State Legislature (or Assembly) are not in session',
    optionC: 'The High Court approves the emergency situation',
    optionD: 'The Chief Minister submits a written emergency decree',
    correctAnswer: 'B',
    explanation: 'The Governor can promulgate an ordinance under Article 213 only when the Legislative Assembly (or both Houses in a bicameral legislature) is not in session.',
    marks: 1,
    negativeMarks: 0.33
  },
  {
    id: 'dq-3',
    questionText: 'The Kunming-Montreal Global Biodiversity Framework (GBF) targets reducing global extinction risks of species by what percentage by 2030?',
    optionA: '20%',
    optionB: '30%',
    optionC: '50%',
    optionD: '75%',
    correctAnswer: 'B',
    explanation: 'Target 3 of the Kunming-Montreal GBF aims to effectively conserve and manage at least 30% of global land, coastal, and inland waters by 2030 (30x30 target).',
    marks: 1,
    negativeMarks: 0.33
  },
  {
    id: 'dq-4',
    questionText: 'Which historical leader established the Bihar Provincial Kisan Sabha (BPKS) in 1929 to spearhead agrarian rights?',
    optionA: 'Dr. Rajendra Prasad',
    optionB: 'Swami Sahajanand Saraswati',
    optionC: 'Jayaprakash Narayan',
    optionD: 'Sri Krishna Sinha',
    correctAnswer: 'B',
    explanation: 'Swami Sahajanand Saraswati founded the Bihar Provincial Kisan Sabha in 1929 at Sonepur to mobilize peasant grievances against zamindari oppression.',
    marks: 1,
    negativeMarks: 0.33
  },
  {
    id: 'dq-5',
    questionText: 'What is the maximum limit of Member of Legislative Council (MLC) strength in a State relative to its Legislative Assembly strength?',
    optionA: 'One-half (1/2)',
    optionB: 'One-third (1/3)',
    optionC: 'One-fourth (1/4)',
    optionD: 'Fixed at 75 members irrespective of assembly size',
    correctAnswer: 'B',
    explanation: 'Under Article 171, the total number of members in the Legislative Council of a State shall not exceed one-third of the total number of members in the Legislative Assembly of that State, provided it is not less than 40.',
    marks: 1,
    negativeMarks: 0.33
  },
  {
    id: 'dq-6',
    questionText: 'The PM-DevINE scheme recently highlighted in Union budget allocations is targeted specifically at the development of:',
    optionA: 'Island Territories (Andaman & Lakshadweep)',
    optionB: 'North-Eastern Region of India',
    optionC: 'Border Villages under Vibrant Villages Programme',
    optionD: 'Coastal Fishing Communities',
    correctAnswer: 'B',
    explanation: 'PM-DevINE (Prime Minister’s Development Initiative for North Eastern Region) is a 100% Central scheme for funding infrastructure and social development projects in the North East.',
    marks: 1,
    negativeMarks: 0.33
  },
  {
    id: 'dq-7',
    questionText: 'Which district in Bihar has the highest forest cover percentage according to the India State of Forest Report (ISFR)?',
    optionA: 'West Champaran',
    optionB: 'Kaimur',
    optionC: 'Jamui',
    optionD: 'Rohtas',
    correctAnswer: 'B',
    explanation: 'Kaimur district has the largest area of forest cover as well as highest forest cover percentage (over 31.5%) in the state of Bihar.',
    marks: 1,
    negativeMarks: 0.33
  },
  {
    id: 'dq-8',
    questionText: 'The phrase "Procedure Established by Law" in Article 21 of the Indian Constitution was originally borrowed from which legal system?',
    optionA: 'US Constitution',
    optionB: 'Japanese Constitution',
    optionC: 'British Common Law',
    optionD: 'Weimar Constitution of Germany',
    correctAnswer: 'B',
    explanation: 'The doctrine of "Procedure Established by Law" was inspired by the Japanese Constitution (Article 31), whereas "Due Process of Law" is derived from the US Constitution.',
    marks: 1,
    negativeMarks: 0.33
  },
  {
    id: 'dq-9',
    questionText: 'Which planet in our solar system exhibits retro-grade rotation (rotates from East to West on its axis)?',
    optionA: 'Mars & Jupiter',
    optionB: 'Venus & Uranus',
    optionC: 'Mercury & Neptune',
    optionD: 'Saturn & Uranus',
    correctAnswer: 'B',
    explanation: 'Venus and Uranus rotate clockwise (from East to West) on their axes, unlike most other planets which rotate counter-clockwise (West to East).',
    marks: 1,
    negativeMarks: 0.33
  },
  {
    id: 'dq-10',
    questionText: 'The Chaur Rebellion (1798–99) against British East India Company land tax policies took place primarily in which region?',
    optionA: 'Santhal Pargana & Chota Nagpur',
    optionB: 'Jungle Mahal region of Midnapore & Bankura',
    optionC: 'Munger & Bhagalpur belt',
    optionD: 'Purnea & Saharsa plains',
    correctAnswer: 'B',
    explanation: 'The Chaur (Bhumij) Uprising erupted in the Jungle Mahal region (Midnapore, Bankura, Manbhum) against high land revenue demands and forfeiture of ancestral lands.',
    marks: 1,
    negativeMarks: 0.33
  }
];

const FALLBACK_DAILY_QUIZZES = [
  {
    id: 'daily-quiz-today',
    slug: 'daily-current-affairs-bihar-gs-practice-set-14',
    title: 'Daily Current Affairs & Bihar GS Practice (Set 14)',
    description: '10 high-yield practice questions covering National & International Current Affairs, Bihar Budget & Economic Survey, and Indian Polity.',
    publishDate: istTodayDateString(),
    timeLimitMins: 10,
    totalQuestions: 10,
    difficulty: 'MEDIUM',
    category: 'Daily Practice',
    attemptsCount: 142,
    passingScore: 40,
    isFree: true
  },
  {
    id: 'daily-quiz-prev-1',
    slug: 'daily-practice-polity-constitutional-landmarks-set-13',
    title: 'Daily Practice: Polity & Constitutional Landmarks (Set 13)',
    description: '10 Questions on Fundamental Rights, DPSP, Executive Powers, and Supreme Court Landmark Rulings.',
    publishDate: istTodayDateString(new Date(Date.now() - 86400000)),
    timeLimitMins: 10,
    totalQuestions: 10,
    difficulty: 'HIGH',
    category: 'Polity Special',
    attemptsCount: 230,
    passingScore: 40,
    isFree: true
  },
  {
    id: 'daily-quiz-prev-2',
    slug: 'daily-practice-bihar-history-freedom-struggle-set-12',
    title: 'Daily Practice: Bihar History & Freedom Struggle (Set 12)',
    description: '10 Questions on Champaran Satyagraha, 1857 Revolt in Bihar, and Quit India Movement leadership.',
    publishDate: istTodayDateString(new Date(Date.now() - 2 * 86400000)),
    timeLimitMins: 10,
    totalQuestions: 10,
    difficulty: 'MEDIUM',
    category: 'Bihar Special',
    attemptsCount: 310,
    passingScore: 40,
    isFree: true
  },
  {
    id: 'daily-quiz-prev-3',
    slug: 'daily-practice-environment-geography-mapping-set-11',
    title: 'Daily Practice: Environment & Geography Mapping (Set 11)',
    description: '10 High-yield questions on Wetlands, Tiger Reserves, River Basins, and Physical Geography.',
    publishDate: istTodayDateString(new Date(Date.now() - 3 * 86400000)),
    timeLimitMins: 10,
    totalQuestions: 10,
    difficulty: 'EASY',
    category: 'Geography & Environment',
    attemptsCount: 185,
    passingScore: 40,
    isFree: true
  }
];

// ─── DAILY QUIZ PUBLIC & ADMIN ENDPOINTS (MUST BE BEFORE Wildcard /:quizId) ──

// A daily quiz is public when it is published and its publish date (IST) is today or earlier.
// Drafts and future-dated (scheduled) quizzes stay visible to admins only.
function isDailyQuizPublic(q: any, today: string = istTodayDateString()): boolean {
  if (!q) return false;
  if (q.isPublished === false || q.isPublished === 0) return false;
  return normalizeDailyQuizDate(q.publishDate) <= today;
}

function isFallbackDailyQuiz(q: any): boolean {
  return Boolean(q) && FALLBACK_DAILY_QUIZZES.some(f => f.id === q.id);
}

function isAdminRequest(req: AuthRequest): boolean {
  return req.user?.role === 'admin';
}

// Resolve a daily quiz for public endpoints: real quizzes must be public (or the caller an admin);
// the built-in sample quizzes are only served while the database has no daily quiz at all.
async function resolvePublicDailyQuiz(req: AuthRequest, idOrSlug: string): Promise<any | null> {
  const quiz = await lmsDB.getDailyQuizById(idOrSlug);
  if (quiz) return (isDailyQuizPublic(quiz) || isAdminRequest(req)) ? quiz : null;
  const all = await lmsDB.getAllDailyQuizzes();
  if (all.length > 0) return null;
  return FALLBACK_DAILY_QUIZZES.find(q => q.id === idOrSlug || q.slug === idOrSlug) || null;
}

// Get Today's Daily Quiz Metadata
router.get('/daily/today', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const targetLang = getTargetLang(req);
    const todayStr = istTodayDateString();
    const cacheKey = `dq:today:${todayStr}:${targetLang}`;
    const cached = memoryCache.get(cacheKey);
    if (cached) return res.json({ success: true, data: cached });

    const all = await lmsDB.getAllDailyQuizzes();
    const visible = all.filter((q: any) => isDailyQuizPublic(q, todayStr));
    // Today's quiz first (a manual one wins over the automatic one), otherwise the latest published one.
    const todays = visible.filter((q: any) => normalizeDailyQuizDate(q.publishDate) === todayStr);
    let todayQuiz: any = todays.find((q: any) => q.source !== 'auto') || todays[0] || visible[0] || null;
    if (todays.length === 0) dailyQuizAgent.kick(todayStr);
    if (!todayQuiz && all.length === 0) todayQuiz = FALLBACK_DAILY_QUIZZES[0];
    if (!todayQuiz) return res.json({ success: true, data: null });

    if (targetLang === 'hi') {
      todayQuiz = await ContentLocalizer.localizeEntity('daily_quiz', todayQuiz, ['title', 'description'], targetLang);
    }
    // Short TTL while today's quiz is missing so a freshly generated one shows up quickly.
    memoryCache.set(cacheKey, todayQuiz, todays.length > 0 ? 300 : 60, 'daily_quizzes');
    res.json({ success: true, data: todayQuiz });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get Previous Daily Quizzes List (published, publish date today or earlier, newest first)
router.get('/daily/list', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const targetLang = getTargetLang(req);
    const todayStr = istTodayDateString();
    const cacheKey = `dq:list:${todayStr}:${targetLang}`;
    const cached = memoryCache.get(cacheKey);
    if (cached) return res.json({ success: true, data: cached });

    const all = await lmsDB.getAllDailyQuizzes();
    let data = all.length > 0 ? all.filter((q: any) => isDailyQuizPublic(q, todayStr)) : FALLBACK_DAILY_QUIZZES;
    if (targetLang === 'hi') {
      data = await ContentLocalizer.localizeEntityList('daily_quiz', data, ['title', 'description'], targetLang);
    }
    memoryCache.set(cacheKey, data, 300, 'daily_quizzes');
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get Public Daily Quiz Metadata by ID or Slug (for SEO, Social Previews, and direct URL resolution)
router.get('/daily/:quizId', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const quizIdOrSlug = req.params.quizId as string;
    const targetLang = getTargetLang(req);
    let quiz = await resolvePublicDailyQuiz(req, quizIdOrSlug);
    if (!quiz) {
      res.status(404).json({ success: false, error: 'Daily Quiz not found.' });
      return;
    }
    if (targetLang === 'hi') {
      quiz = await ContentLocalizer.localizeEntity('daily_quiz', quiz, ['title', 'description'], targetLang);
    }
    res.json({ success: true, data: quiz });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Start Public/Daily Quiz (Get Questions without Answers for security)
router.get('/daily/:quizId/start', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const quizIdOrSlug = req.params.quizId as string;
    const targetLang = getTargetLang(req);
    let quiz = await resolvePublicDailyQuiz(req, quizIdOrSlug);
    if (!quiz) {
      res.status(404).json({ success: false, error: 'Daily Quiz not found.' });
      return;
    }
    if (targetLang === 'hi') {
      quiz = await ContentLocalizer.localizeEntity('daily_quiz', quiz, ['title', 'description'], targetLang);
    }

    const resolvedId = quiz.id || quizIdOrSlug;
    if (quiz.customHtml) {
      res.json({
        success: true,
        data: {
          quiz,
          customHtml: quiz.customHtml,
          questions: []
        }
      });
      return;
    }

    let questions = await lmsDB.getDailyQuizQuestions(resolvedId);
    // Sample questions only for the built-in sample quizzes, never in place of a real quiz's own questions.
    if ((!questions || questions.length === 0) && isFallbackDailyQuiz(quiz)) {
      questions = FALLBACK_DAILY_QUESTIONS;
    }

    const cleanQuestions = questions.map((q: any) => {
      const { correctAnswer, explanation, ...publicFields } = q;
      return publicFields;
    });

    const localizedQuestions = await ContentLocalizer.localizeQuizQuestions(cleanQuestions, targetLang);

    res.json({
      success: true,
      data: {
        quiz,
        questions: localizedQuestions
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Serve standalone HTML directly for a Daily Quiz (for fullscreen / direct open)
router.get('/daily/:quizId/html', async (req: Request, res: Response) => {
  try {
    const quizIdOrSlug = req.params.quizId as string;
    const quiz = await lmsDB.getDailyQuizById(quizIdOrSlug);
    if (!quiz || !quiz.customHtml) {
      res.status(404).send('HTML Quiz not found.');
      return;
    }
    const patchedHtml = String(quiz.customHtml).replace(
      /const\s+LEADERBOARD_URL\s*=\s*["']\s*["']\s*;/,
      'const LEADERBOARD_URL = "/api/public/mock-leaderboard";'
    );
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(patchedHtml);
  } catch (err: any) {
    res.status(500).send(err?.message || 'Failed loading HTML quiz.');
  }
});

// Submit Public/Daily Quiz (Supports Guest & Auth Users)
router.post('/daily/:quizId/submit', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { answers, timeTakenSecs } = req.body;
    const quizIdOrSlug = req.params.quizId as string;

    if (!answers) {
      res.status(400).json({ success: false, error: 'Answers payload is required.' });
      return;
    }

    const quiz = await resolvePublicDailyQuiz(req, quizIdOrSlug);
    if (!quiz) {
      res.status(404).json({ success: false, error: 'Daily Quiz not found.' });
      return;
    }
    const resolvedId = quiz.id || quizIdOrSlug;
    if (quiz.customHtml) {
      res.json({
        success: true,
        data: {
          quiz,
          customHtml: quiz.customHtml,
          questions: []
        }
      });
      return;
    }

    let questions = await lmsDB.getDailyQuizQuestions(resolvedId);
    if ((!questions || questions.length === 0) && isFallbackDailyQuiz(quiz)) questions = FALLBACK_DAILY_QUESTIONS;

    let score = 0;
    let maxScore = 0;
    let correctCount = 0;
    let incorrectCount = 0;
    let unansweredCount = 0;
    const details = [];

    for (const q of questions) {
      const studentAnswer = answers[q.id];
      const correct = studentAnswer === q.correctAnswer;
      const questionMarks = Number(q.marks) || 1.0;
      const negativeVal = Number(q.negativeMarks) || 0.33;

      maxScore = Number(maxScore) + questionMarks;

      if (studentAnswer) {
        if (correct) {
          score = Number(score) + questionMarks;
          correctCount++;
        } else {
          score = Number(score) - negativeVal;
          incorrectCount++;
        }
      } else {
        unansweredCount++;
      }

      details.push({
        questionId: q.id,
        questionText: q.questionText,
        options: {
          A: q.optionA,
          B: q.optionB,
          C: q.optionC,
          D: q.optionD,
          ...(q.optionE ? { E: q.optionE } : {})
        },
        studentAnswer: studentAnswer || null,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
        questionImageUrl: q.questionImageUrl || null,
        questionTextHi: q.questionTextHi || null,
        explanationHi: q.explanationHi || null,
        isCorrect: correct
      });
    }

    if (score < 0) score = 0;
    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
    const passed = percentage >= (quiz.passingScore || 40);

    let attemptId = `att-guest-${Date.now()}`;
    if (req.user && req.user.userId && lmsDB) {
      try {
        const attempt = await lmsDB.submitQuizAttempt(
          req.user.userId,
          resolvedId,
          answers,
          score,
          maxScore,
          passed,
          timeTakenSecs || 0
        );
        if (attempt?.id) attemptId = attempt.id;
      } catch (_) {}
    }

    res.json({
      success: true,
      data: {
        attemptId,
        score,
        maxScore,
        percentage,
        passed,
        correctCount,
        incorrectCount,
        unansweredCount,
        timeTakenSecs: timeTakenSecs || 0,
        details
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin List All Daily Quizzes (drafts and scheduled ones included)
router.get('/admin/daily', authenticate, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const all = await lmsDB.getAllDailyQuizzes();
    res.json({ success: true, today: istTodayDateString(), data: all });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: create today's automatic quiz now (or for body.date). force=true rebuilds the automatic quiz.
router.post('/admin/daily/auto-generate', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const date = typeof req.body?.date === 'string' && req.body.date ? req.body.date : istTodayDateString();
    const result = await dailyQuizAgent.ensureDailyQuiz(date, { force: req.body?.force === true });
    memoryCache.invalidateTag('daily_quizzes');
    res.json({ success: result.status !== 'skipped', data: result, error: result.status === 'skipped' ? result.reason : undefined });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Publish / Unpublish a Daily Quiz
router.post('/admin/daily/:id/publish', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const existing = await lmsDB.getDailyQuizById(req.params.id as string);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Daily Quiz not found.' });
      return;
    }
    const quiz = await lmsDB.saveDailyQuiz({ ...existing, isPublished: req.body?.isPublished !== false });
    memoryCache.invalidateTag('daily_quizzes');
    res.json({ success: true, data: quiz });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Save Daily Quiz Metadata
router.post('/admin/daily', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const quiz = await lmsDB.saveDailyQuiz(req.body);
    memoryCache.invalidateTag('daily_quizzes');
    res.json({ success: true, data: quiz });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Delete Daily Quiz
router.delete('/admin/daily/:id', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const ok = await lmsDB.deleteDailyQuiz(req.params.id as string);
    memoryCache.invalidateTag('daily_quizzes');
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Get Daily Quiz Questions (Includes correctAnswer & explanation for CMS editing)
router.get('/admin/daily/:quizId/questions', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = req.params.quizId as string;
    const questions = await lmsDB.getDailyQuizQuestions(quizId);
    res.json({ success: true, count: questions.length, data: questions });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Save Daily Quiz Question (Single or Array)
router.post('/admin/daily/:quizId/questions', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = req.params.quizId as string;
    memoryCache.invalidateTag('daily_quizzes');
    if (Array.isArray(req.body)) {
      const saved = await lmsDB.saveDailyQuizQuestionsBulk(quizId, req.body);
      return res.json({ success: true, count: saved.length, data: saved });
    }
    const question = await lmsDB.saveDailyQuizQuestion(quizId, req.body);
    res.json({ success: true, data: question });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Bulk Import Daily Quiz Questions
router.post('/admin/daily/:quizId/questions/bulk', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = req.params.quizId as string;
    memoryCache.invalidateTag('daily_quizzes');
    const questions = req.body.questions || req.body;
    if (!Array.isArray(questions)) {
      return res.status(400).json({ success: false, error: 'Expected an array of questions' });
    }
    const saved = await lmsDB.saveDailyQuizQuestionsBulk(quizId, questions);
    res.json({ success: true, count: saved.length, data: saved });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Delete Daily Quiz Question
router.delete('/admin/daily/:quizId/questions/:qId', authenticate, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = req.params.quizId as string;
    const qId = req.params.qId as string;
    const ok = await lmsDB.deleteDailyQuizQuestion(quizId, qId);
    memoryCache.invalidateTag('daily_quizzes');
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── BILINGUAL MOCK TEST PDF IMPORT ENDPOINTS ──────────────────────────────────
import multer from 'multer';
import { BilingualPdfParser } from '../services/bilingualPdfParser';
import { ExcelQuestionBankAdapter } from '../services/excelEngine/ExcelQuestionBankAdapter';
import { StagingService } from '../services/documentEngine/staging/StagingService';

const pdfMemoryStorage = multer.memoryStorage();
const pdfUpload = multer({ storage: pdfMemoryStorage, limits: { fileSize: 50 * 1024 * 1024 } });

// Step 1a: Parse Any Document File (PDF, DOCX, DOC, TXT, CSV, JSON, HTML, Images) Buffer & Extract QnAs
router.post('/admin/parse-bilingual-pdf', authenticate, requireAdmin, pdfUpload.single('file'), async (req: Request & { file?: any }, res: Response) => {
  try {
    if (!req.file || !req.file.buffer) {
      res.status(400).json({ success: false, error: 'Document file is required in request payload.' });
      return;
    }

    const filename = req.file.originalname || 'question_bank.docx';
    const mimeType = req.file.mimetype || 'application/octet-stream';

    // 1. Process document buffer using Universal AdapterFactory
    const doc = await AdapterFactory.process(req.file.buffer, { filename, mimeType });

    // 2. Extract QnAs using Universal QnaExtractor
    const qnas = await QnaExtractor.extractQna(doc);

    // 3. Format questions preview payload for client compatibility
    const questionsPreview = qnas.map(q => {
      const enText = q.question.versions.find(v => v.language === 'en')?.text || q.question.versions[0]?.text || '';
      const hiText = q.question.versions.find(v => v.language === 'hi')?.text || '';

      const optsMap: Record<string, string> = {};
      const optsMapHi: Record<string, string> = {};
      q.options.forEach(opt => {
        const lbl = (opt.label || '').toUpperCase();
        optsMap[lbl] = opt.versions.find(v => v.language === 'en')?.text || opt.versions[0]?.text || '';
        optsMapHi[lbl] = opt.versions.find(v => v.language === 'hi')?.text || '';
      });

      return {
        questionText: enText,
        optionA: optsMap['A'] || '',
        optionB: optsMap['B'] || '',
        optionC: optsMap['C'] || '',
        optionD: optsMap['D'] || '',
        optionE: optsMap['E'] || '',
        correctAnswer: q.answer?.values?.[0] || null,
        explanation: q.explanation?.versions?.find(v => v.language === 'en')?.text || q.explanation?.versions?.[0]?.text || '',
        questionTextHi: hiText,
        optionAHi: optsMapHi['A'] || '',
        optionBHi: optsMapHi['B'] || '',
        optionCHi: optsMapHi['C'] || '',
        optionDHi: optsMapHi['D'] || '',
        optionEHi: optsMapHi['E'] || '',
        explanationHi: q.explanation?.versions?.find(v => v.language === 'hi')?.text || '',
        questionImageUrl: q.question.imageUrl || null,
        marks: 1,
        negativeMarks: 0.33
      };
    });

    res.json({
      success: true,
      report: {
        filename,
        totalDetected: qnas.length,
        mappedQuestionsCount: qnas.length,
        isValid: true,
        errors: [],
        questionsPreview
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: `Document parsing failed: ${err.message}` });
  }
});

// Step 1b: Parse plain text (pasted text) & Run Validation Pass (NO DB WRITE)
router.post('/admin/parse-bilingual-text', authenticate, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { text } = req.body;
    if (!text || typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ success: false, error: 'Text body is required.' });
      return;
    }

    const report = await BilingualPdfParser.parseTextAsync(text);
    res.json({ success: true, report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Step 1c: Dedicated Excel Question Bank Import Endpoint (.xlsx ONLY)
router.post('/admin/parse-excel', authenticate, requireAdmin, pdfUpload.single('file'), async (req: Request & { file?: any }, res: Response) => {
  try {
    if (!req.file || !req.file.buffer) {
      res.status(400).json({ success: false, error: 'Excel file is required in request payload.' });
      return;
    }

    const filename = req.file.originalname || 'Question_Bank.xlsx';
    const ext = filename.toLowerCase().substring(filename.lastIndexOf('.'));
    if (ext !== '.xlsx') {
      res.status(400).json({ success: false, error: 'Invalid file format. Only .xlsx Excel files are supported for Excel Question Bank Import.' });
      return;
    }

    // 1. Parse Excel buffer using ExcelQuestionBankAdapter
    const excelReport = ExcelQuestionBankAdapter.parseBuffer(req.file.buffer, filename);

    if (!excelReport.isValid && excelReport.totalRows === 0) {
      res.status(400).json({
        success: false,
        error: excelReport.errors.join('; ') || 'Excel parsing failed validation.'
      });
      return;
    }

    // 2. Stage QnAs via StagingService
    const importRecord = await StagingService.createImport({
      adminId: 'admin',
      filename,
      sourceType: 'EXCEL',
      mimeType: req.file.mimetype || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileSize: req.file.buffer.length
    });

    const stagedRecords = await StagingService.saveStagedQnas(importRecord.id, excelReport.qnas);

    // 3. Format questions preview payload for client compatibility
    const questionsPreview = excelReport.qnas.map(q => {
      const enText = q.question.versions.find(v => v.language === 'en')?.text || q.question.versions[0]?.text || '';
      const hiText = q.question.versions.find(v => v.language === 'hi')?.text || '';

      const optsMap: Record<string, string> = {};
      const optsMapHi: Record<string, string> = {};
      q.options.forEach(opt => {
        const lbl = (opt.label || '').toUpperCase();
        optsMap[lbl] = opt.versions.find(v => v.language === 'en')?.text || opt.versions[0]?.text || '';
        optsMapHi[lbl] = opt.versions.find(v => v.language === 'hi')?.text || '';
      });

      return {
        questionNumber: q.questionNumber,
        questionText: enText,
        optionA: optsMap['A'] || '',
        optionB: optsMap['B'] || '',
        optionC: optsMap['C'] || '',
        optionD: optsMap['D'] || '',
        optionE: optsMap['E'] || '',
        correctAnswer: q.answer?.values?.[0] || null,
        explanation: q.explanation?.versions?.find(v => v.language === 'en')?.text || q.explanation?.versions?.[0]?.text || '',
        questionTextHi: hiText,
        optionAHi: optsMapHi['A'] || '',
        optionBHi: optsMapHi['B'] || '',
        optionCHi: optsMapHi['C'] || '',
        optionDHi: optsMapHi['D'] || '',
        optionEHi: optsMapHi['E'] || '',
        explanationHi: q.explanation?.versions?.find(v => v.language === 'hi')?.text || '',
        marks: (q as any).marks || 1.0,
        negativeMarks: (q as any).negativeMarks || 0.33,
        sourceRow: (q as any).sourceRow || 0
      };
    });

    res.json({
      success: true,
      importId: importRecord.id,
      report: {
        filename: excelReport.filename,
        sheetName: excelReport.sheetName,
        totalDetected: excelReport.totalRows,
        mappedQuestionsCount: excelReport.qnas.length,
        totalQuestionsEn: excelReport.qnas.length,
        totalQuestionsHi: excelReport.qnas.filter(q => q.question.versions.some(v => v.language === 'hi')).length,
        totalAnswersEn: excelReport.qnas.length,
        totalAnswersHi: excelReport.qnas.length,
        totalExplanationsEn: excelReport.qnas.filter(q => q.explanation.versions.some(v => v.language === 'en')).length,
        totalExplanationsHi: excelReport.qnas.filter(q => q.explanation.versions.some(v => v.language === 'hi')).length,
        validRows: excelReport.validRows,
        warningRows: excelReport.warningRows,
        reviewRows: excelReport.reviewRows,
        errorRows: excelReport.errorRows,
        isValid: excelReport.isValid,
        errors: excelReport.errors,
        rowResults: excelReport.rowResults,
        questionsPreview
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: `Excel processing failed: ${err.message}` });
  }
});

// Step 1d: Download Canonical Excel Question Bank Template (.xlsx)
router.get('/admin/download-excel-template', (req: Request, res: Response) => {
  try {
    const buffer = ExcelQuestionBankAdapter.createTemplateBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="Question_Bank_Import_Template.xlsx"');
    res.send(buffer);
  } catch (err: any) {
    res.status(500).json({ success: false, error: `Template generation failed: ${err.message}` });
  }
});
// Get My Quiz Attempts History
router.get('/attempts/me', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const list = await lmsDB.getAllStudentQuizAttempts(req.user!.userId);
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Step 2: Atomic Import Execution (Creates Quiz + Questions transactional write)
router.post('/admin/import-bilingual-quiz', authenticate, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { quizId, title, courseId, description, questions, replaceExisting } = req.body;

    if (!title || !Array.isArray(questions) || questions.length === 0) {
      res.status(400).json({ success: false, error: 'Quiz title and valid questions array are required.' });
      return;
    }

    const targetQuizId = quizId || `quiz-${Date.now()}`;

    // Duplicate Check & Protection
    const existingQuiz = await lmsDB.getQuizById(targetQuizId);
    if (existingQuiz && !replaceExisting) {
      res.status(409).json({
        success: false,
        code: 'ERR_QUIZ_EXISTS',
        error: 'A quiz paper with this ID already exists. Please confirm replacement before overwriting.'
      });
      return;
    }

    // Atomic DB write
    if (existingQuiz && replaceExisting) {
      await lmsDB.deleteQuiz(targetQuizId);
    }

    // Save Quiz Metadata
    const createdQuiz = await lmsDB.createQuiz({
      id: targetQuizId,
      courseId: courseId || 'bpsc-foundation',
      title,
      description: description || 'Strict Bilingual PDF Import Paper',
      timeLimitMins: Math.ceil(questions.length * 1.2),
      passingScore: 40,
      isPublished: true
    });

    // Save all 1:1 Bilingual Questions Transactionally & Atomically via batching with Structure-Aware Deduplication Gate
    const seenFps = new Set<string>();
    const deduplicatedQuestions = questions.filter((q: any) => {
      const normEn = (q.questionText || '').trim().replace(/\s+/g, ' ').toLowerCase();
      const normHi = (q.questionTextHi || '').trim().replace(/\s+/g, ' ').toLowerCase();
      const normOptsEn = [q.optionA, q.optionB, q.optionC, q.optionD, q.optionE].filter(Boolean).map((s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()).join('|');
      const normOptsHi = [q.optionAHi, q.optionBHi, q.optionCHi, q.optionDHi, q.optionEHi].filter(Boolean).map((s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()).join('|');
      const fpPayload = `${normEn}:${normHi}:${normOptsEn}:${normOptsHi}`;
      const fp = crypto.createHash('sha256').update(fpPayload).digest('hex');
      if (seenFps.has(fp)) return false;
      seenFps.add(fp);
      return true;
    });

    const savedQuestions = await lmsDB.createQuestionsBatch(targetQuizId, deduplicatedQuestions);

    res.json({
      success: true,
      data: {
        quiz: createdQuiz,
        importedQuestionsCount: savedQuestions.length,
        questions: savedQuestions,
        hasHindiAuthoredContent: true
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── COURSE / LMS QUIZZES ENDPOINTS ──────────────────────────────────────────

// Get Student's All Quiz Attempts
router.get('/attempts/me', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const attempts = await lmsDB.getAllStudentQuizAttempts(req.user!.userId);
    res.json({ success: true, data: attempts });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get Quiz Info (Metadata only)
router.get('/:quizId', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = req.params.quizId as string;
    const quiz = await lmsDB.getQuizById(quizId);
    if (!quiz) {
      res.status(404).json({ success: false, error: 'Quiz not found.' });
      return;
    }
    res.json({ success: true, data: withoutPdfLinks(quiz) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// The question paper and solution PDFs of a test, for a student who may open them.
// A test that is also taken online opens its PDFs after it is submitted: the paper would give the questions away.
router.get('/:quizId/pdfs', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = String(req.params.quizId);
    const quiz = await lmsDB.getQuizById(quizId);
    if (!quiz) {
      res.status(404).json({ success: false, error: 'Test not found.' });
      return;
    }
    const pdfs: Record<string, string> = {};
    for (const field of QUIZ_PDF_FIELDS) if (quiz[field]) pdfs[field] = quiz[field];

    if (req.user!.role === 'student') {
      const { db } = await import('../db');
      const flags = ((await db.getSettings())?.featureFlags || {}) as Record<string, any>;
      if (flags.prelimsRequireEnrollment !== false && !quiz.isFree) {
        const access = await EntitlementService.hasQuizAccess(req.user!.userId, quizId);
        if (!access.allowed) {
          res.status(403).json({ success: false, code: 'QUIZ_003', error: 'Please purchase this test series to open its PDFs.' });
          return;
        }
      }
      if (quiz.scheduledReleaseAt && new Date(quiz.scheduledReleaseAt).getTime() > Date.now()) {
        res.status(403).json({ success: false, code: 'QUIZ_SCHEDULED', error: 'The PDF will open when this test is released.' });
        return;
      }
      const isOnline = (await lmsDB.getQuizIdsWithQuestions([quiz.id])).has(quiz.id);
      if (isOnline) {
        const attempts = await lmsDB.getQuizAttempts(req.user!.userId, quiz.id);
        if (!attempts.some((a: any) => a.status === 'SUBMITTED')) {
          res.status(403).json({ success: false, code: 'SUBMIT_FIRST', error: 'The PDF will open after you submit this test.' });
          return;
        }
        // The admin switch that hides answers after a test also hides the solution PDF
        if (flags.cbtAllowSolutionReview === false) {
          delete pdfs.solutionUrl;
          delete pdfs.solutionUrlHi;
        }
      }
    }
    res.json({ success: true, data: pdfs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Start Quiz Session (Establishes/restores attempt, setCode, PRNG seed, and returns randomized questions)
router.get('/:quizId/start', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = req.params.quizId as string;
    let quiz = await lmsDB.getQuizById(quizId);
    if (!quiz) {
      const dailyQuiz = await lmsDB.getDailyQuizById(quizId) || FALLBACK_DAILY_QUIZZES.find(q => q.id === quizId || q.slug === quizId);
      if (dailyQuiz) {
        let questions = await lmsDB.getDailyQuizQuestions(dailyQuiz.id || quizId);
        if (!questions || questions.length === 0) questions = FALLBACK_DAILY_QUESTIONS;
        const cleanQuestions = questions.map((q: any) => {
          const { correctAnswer, explanation, ...publicFields } = q;
          return publicFields;
        });
        const totalMaxMarks = questions.reduce((sum: number, q: any) => sum + (Number(q.marks) || 1.0), 0);
        return res.json({
          success: true,
          data: {
            quiz: {
              ...dailyQuiz,
              totalMaxMarks,
              maxMarks: totalMaxMarks
            },
            session: {
              id: `daily-sess-${Date.now()}`,
              setCode: 'SET-A',
              startedAt: new Date().toISOString(),
              expiresAt: new Date(Date.now() + (dailyQuiz.timeLimitMins || 10) * 60000).toISOString(),
              savedAnswers: {}
            },
            questions: cleanQuestions
          }
        });
      }
      res.status(404).json({ success: false, error: 'Quiz not found.' });
      return;
    }

    // Load CMS System Rules
    let prelimsRequireEnrollment = true;
    let prelimsSingleAttemptOnly = true;
    try {
      const { db } = await import('../db');
      const siteSettings = await db.getSettings();
      const ff = (siteSettings?.featureFlags || {}) as Record<string, any>;
      prelimsRequireEnrollment = ff.prelimsRequireEnrollment !== false;
      prelimsSingleAttemptOnly = ff.prelimsSingleAttemptOnly !== false;
    } catch (_) {}

    // Strict Paywall Entitlement Check for TestSeries & Courses via Canonical EntitlementService
    if (prelimsRequireEnrollment && req.user!.role === 'student' && !quiz.isFree) {
      const accessResult = await EntitlementService.hasQuizAccess(req.user!.userId, quizId);
      if (!accessResult.allowed) {
        res.status(403).json({
          success: false,
          code: 'QUIZ_003',
          error: 'Access Denied: Please purchase this test series or test paper to attempt this CBT test.',
          details: accessResult
        });
        return;
      }
    }

    // Strict Single Attempt Rule: Retaking tests is disabled for students once submitted (if enabled in CMS)
    if (prelimsSingleAttemptOnly && req.user!.role !== 'admin') {
      try {
        const existingAttempt = await prisma.lms_quiz_attempts.findFirst({
          where: {
            userId: req.user!.userId,
            quizId: quizId,
            status: 'SUBMITTED'
          }
        });
        if (existingAttempt) {
          res.status(403).json({
            success: false,
            code: 'ALREADY_SUBMITTED',
            error: 'You have already submitted this test paper. Retaking tests is not allowed to maintain exam ranking integrity.',
            attemptId: existingAttempt.id,
            score: existingAttempt.score,
            maxScore: existingAttempt.maxScore,
            submittedAt: existingAttempt.submittedAt
          });
          return;
        }
      } catch (_) {}
    }

    // Check if test paper is scheduled for a future release date/time
    if (req.user!.role !== 'admin' && quiz.scheduledReleaseAt) {
      const releaseTime = new Date(quiz.scheduledReleaseAt).getTime();
      if (!isNaN(releaseTime) && releaseTime > Date.now()) {
        res.status(403).json({
          success: false,
          code: 'QUIZ_SCHEDULED',
          error: `This test paper is scheduled for release on ${new Date(quiz.scheduledReleaseAt).toLocaleString('en-IN')}. Please return when it unlocks.`,
          scheduledReleaseAt: quiz.scheduledReleaseAt
        });
        return;
      }
    }

    // Resolve duration strictly configured in Admin CMS for this quiz (defaulting to 60 mins if unconfigured)
    const resolvedDuration = Number(quiz.timeLimitMins || quiz.durationMinutes || quiz.durationMins || 60);

    // Create or retrieve persistent session with exact admin configured duration
    const session = await lmsDB.createOrGetQuizSession(req.user!.userId, quizId, resolvedDuration);

    const targetLang = getTargetLang(req);
    const questions = await lmsDB.getQuestionsByQuizId(quizId);

    // Deterministic Question Order Shuffling per Attempt Seed (Question shuffle active)
    const orderedQuestions = shuffleArraySeeded(questions, `${session.seed}-q`);

    // Clean correct answers (Option shuffling DISABLED: A, B, C, D, E retain exact authored order)
    const cleanQuestions = orderedQuestions.map((q: any) => {
      const { correctAnswer, explanation, ...publicFields } = q;

      return {
        ...publicFields,
        optionA: publicFields.optionA || '',
        optionB: publicFields.optionB || '',
        optionC: publicFields.optionC || '',
        optionD: publicFields.optionD || '',
        optionE: publicFields.optionE || '',
        optionAHi: publicFields.optionAHi || null,
        optionBHi: publicFields.optionBHi || null,
        optionCHi: publicFields.optionCHi || null,
        optionDHi: publicFields.optionDHi || null,
        optionEHi: publicFields.optionEHi || null
      };
    });

    const localizedQuestions = await ContentLocalizer.localizeQuizQuestions(cleanQuestions, targetLang);

    // Compute dynamic total marks from sum of question marks (default 1 mark per question)
    const totalMaxMarks = questions.reduce((sum: number, q: any) => sum + (Number(q.marks) || 1.0), 0);

    res.json({
      success: true,
      data: {
        quiz: {
          ...withoutPdfLinks(quiz),
          totalMaxMarks,
          maxMarks: totalMaxMarks
        },
        session: {
          id: session.id,
          setCode: session.setCode,
          startedAt: session.startedAt,
          expiresAt: session.expiresAt,
          savedAnswers: session.answers || {}
        },
        questions: localizedQuestions
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Begin / Activate CBT Quiz Session (Resets timer to NOW on initial START EXAM click)
router.post('/:quizId/begin', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    if (!quizId || typeof quizId !== 'string') {
      res.status(400).json({ success: false, error: 'Invalid Quiz ID parameter.' });
      return;
    }

    const quiz = await lmsDB.getQuizById(quizId);
    if (!quiz) {
      res.status(404).json({ success: false, error: 'Quiz not found.' });
      return;
    }

    const resolvedDuration = Number(quiz.timeLimitMins || quiz.durationMinutes || quiz.durationMins || 60);
    const session = await lmsDB.activateQuizSession(req.user!.userId, quizId, resolvedDuration);

    const expTime = new Date(session.expiresAt).getTime();
    const secsLeft = Math.max(0, Math.floor((expTime - Date.now()) / 1000));

    res.json({
      success: true,
      data: {
        session,
        secsLeft,
        durationMins: resolvedDuration
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get Detailed Attempt Result with Solutions & Explanations
router.get('/:quizId/my-result', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    if (!quizId || typeof quizId !== 'string') {
      res.status(400).json({ success: false, error: 'Invalid Quiz ID parameter.' });
      return;
    }

    const quiz = await lmsDB.getQuizById(quizId);
    if (!quiz) {
      res.status(404).json({ success: false, error: 'Quiz not found.' });
      return;
    }

    const attempt = await prisma.lms_quiz_attempts.findFirst({
      where: {
        userId: req.user!.userId,
        quizId: quizId,
        status: 'SUBMITTED'
      },
      orderBy: { submittedAt: 'desc' }
    }) || await prisma.lms_quiz_attempts.findFirst({
      where: {
        userId: req.user!.userId,
        quizId: quizId
      },
      orderBy: { startedAt: 'desc' }
    });

    if (!attempt) {
      res.status(404).json({ success: false, error: 'No submitted attempt found for this quiz.' });
      return;
    }

    let answers: Record<string, string> = {};
    if (attempt.answers) {
      answers = typeof attempt.answers === 'string' ? JSON.parse(attempt.answers) : (attempt.answers as any);
    }

    const questions = await lmsDB.getQuestionsByQuizId(quizId);
    let score = Number(attempt.score) || 0;
    let maxScore = Number(attempt.maxScore) || 0;
    const details = [];

    for (const q of questions) {
      const studentAnswer = answers[q.id];
      const correct = studentAnswer === q.correctAnswer;
      const questionMarks = Number(q.marks) || 1.0;
      if (!attempt.maxScore) maxScore += questionMarks;

      details.push({
        questionId: q.id,
        questionText: q.questionText,
        questionTextHi: q.questionTextHi,
        options: { A: q.optionA, B: q.optionB, C: q.optionC, D: q.optionD, E: q.optionE },
        optionsHi: { A: q.optionAHi, B: q.optionBHi, C: q.optionCHi, D: q.optionDHi, E: q.optionEHi },
        studentAnswer: studentAnswer || null,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
        explanationHi: q.explanationHi,
        isCorrect: correct
      });
    }

    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
    const passed = attempt.passed ?? (percentage >= (quiz.passingScore || 40));

    res.json({
      success: true,
      data: {
        attemptId: attempt.id,
        score,
        maxScore,
        percentage,
        passed,
        details,
        quiz: withoutPdfLinks(quiz)
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Auto-Save Answer Mid-Test
router.post('/:quizId/save-answer', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  try {
    const { attemptId, questionId, answer } = req.body;
    if (!attemptId || !questionId || !answer) {
      res.status(400).json({ success: false, error: 'attemptId, questionId, and answer are required.' });
      return;
    }

    const ok = await lmsDB.saveQuizAnswer(req.user!.userId, attemptId, questionId, answer);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Submit Quiz Answers & Calculate Marks Server-Side
router.post('/:quizId/submit', authenticate, requireStudent, async (req: AuthRequest, res: Response) => {
  const { answers, timeTakenSecs, attemptId, setCode } = req.body; // Map: { [questionId]: 'A' | 'B' | 'C' | 'D' }
  const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
  if (!quizId || typeof quizId !== 'string') {
    res.status(400).json({ success: false, error: 'Invalid Quiz ID parameter.' });
    return;
  }

  if (!answers) {
    res.status(400).json({ success: false, error: 'Answers payload is required.' });
    return;
  }

  try {
    let quiz = await lmsDB.getQuizById(quizId);
    if (!quiz) {
      const dailyQuiz = await lmsDB.getDailyQuizById(quizId) || FALLBACK_DAILY_QUIZZES.find(q => q.id === quizId || q.slug === quizId);
      if (dailyQuiz) {
        let questions = await lmsDB.getDailyQuizQuestions(dailyQuiz.id || quizId);
        if (!questions || questions.length === 0) questions = FALLBACK_DAILY_QUESTIONS;

        let score = 0;
        let maxScore = 0;
        let correctCount = 0;
        let incorrectCount = 0;
        let unansweredCount = 0;
        const details = [];

        for (const q of questions) {
          const studentAnswer = answers[q.id];
          const correct = studentAnswer === q.correctAnswer;
          const questionMarks = Number(q.marks) || 1.0;
          const negativeVal = Number(q.negativeMarks) || 0.33;

          maxScore += questionMarks;
          if (studentAnswer) {
            if (correct) {
              score += questionMarks;
              correctCount++;
            } else {
              score -= negativeVal;
              incorrectCount++;
            }
          } else {
            unansweredCount++;
          }

          details.push({
            questionId: q.id,
            questionText: q.questionText,
            options: { A: q.optionA, B: q.optionB, C: q.optionC, D: q.optionD, ...(q.optionE ? { E: q.optionE } : {}) },
            studentAnswer: studentAnswer || null,
            correctAnswer: q.correctAnswer,
            explanation: q.explanation,
            isCorrect: correct
          });
        }
        if (score < 0) score = 0;
        const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
        const passed = percentage >= (dailyQuiz.passingScore || 40);

        return res.json({
          success: true,
          data: {
            attemptId: attemptId || `att-${Date.now()}`,
            score,
            maxScore,
            percentage,
            passed,
            correctCount,
            incorrectCount,
            unansweredCount,
            timeTakenSecs: timeTakenSecs || 0,
            details,
            quiz: dailyQuiz
          }
        });
      }
      res.status(404).json({ success: false, error: 'Quiz not found.' });
      return;
    }

    // Strict Single Attempt Rule: Reject duplicate submission for non-admin students
    if (req.user!.role !== 'admin') {
      try {
        const existingAttempt = await prisma.lms_quiz_attempts.findFirst({
          where: {
            userId: req.user!.userId,
            quizId: quizId,
            status: 'SUBMITTED'
          }
        });
        if (existingAttempt) {
          res.status(403).json({
            success: false,
            code: 'ALREADY_SUBMITTED',
            error: 'You have already submitted this test. Retaking or re-submitting tests is not allowed.'
          });
          return;
        }
      } catch (_) {}
    }

    // Entitlement verification on submit
    if (req.user!.role === 'student' && !quiz.isFree) {
      const accessResult = await EntitlementService.hasQuizAccess(req.user!.userId, quizId);
      if (!accessResult.allowed) {
        res.status(403).json({ success: false, error: 'Access Denied: Unenrolled attempt submission rejected.', details: accessResult });
        return;
      }
    }

    const questions = await lmsDB.getQuestionsByQuizId(quizId);
    let score = 0;
    let maxScore = 0;
    const details = [];

    for (const q of questions) {
      const studentAnswer = answers[q.id];
      const correct = studentAnswer === q.correctAnswer;
      const questionMarks = Number(q.marks) || 1.0;
      const negativeVal = Number(q.negativeMarks) || 0.33;

      maxScore = Number(maxScore) + questionMarks;

      if (studentAnswer) {
        if (correct) {
          score = Number(score) + questionMarks;
        } else {
          score = Number(score) - negativeVal;
        }
      }

      details.push({
        questionId: q.id,
        questionText: q.questionText,
        questionTextHi: q.questionTextHi,
        options: { A: q.optionA, B: q.optionB, C: q.optionC, D: q.optionD, E: q.optionE },
        optionsHi: { A: q.optionAHi, B: q.optionBHi, C: q.optionCHi, D: q.optionDHi, E: q.optionEHi },
        studentAnswer,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
        explanationHi: q.explanationHi,
        isCorrect: correct
      });
    }

    // Bound final score to 0
    if (score < 0) score = 0;

    const percentage = maxScore > 0 ? (score / maxScore) * 100 : 0;
    const passed = percentage >= (quiz.passingScore || 40);

    const attempt = await lmsDB.submitQuizAttempt(
      req.user!.userId,
      quizId,
      answers,
      score,
      maxScore,
      passed,
      timeTakenSecs || 0,
      attemptId,
      setCode
    );

    res.json({
      success: true,
      data: {
        attemptId: attempt.id,
        score,
        maxScore,
        percentage,
        passed,
        details
      }
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get Quiz Leaderboard
router.get('/:quizId/leaderboard', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const quizId = Array.isArray(req.params.quizId) ? req.params.quizId[0] : req.params.quizId;
    if (!quizId || typeof quizId !== 'string') {
      res.status(400).json({ success: false, error: 'Invalid Quiz ID parameter.' });
      return;
    }
    const leaderboard = await lmsDB.getLeaderboard(quizId);
    res.json({ success: true, data: leaderboard || [] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
