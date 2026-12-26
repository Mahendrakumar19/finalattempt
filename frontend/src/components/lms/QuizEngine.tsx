'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ShieldAlert, Award, FileText, Users, Maximize2, AlertOctagon, CheckSquare, Square, Sun, Moon, Grid, X, Sparkles, ArrowRight, CheckCircle2, Trophy, Target, Timer, Play, Lock } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTranslation } from '@/context/LocaleContext';
import { startQuiz, saveQuizProgress, submitQuizAnswers, getQuizLeaderboard, getMyQuizResult, beginQuizSession } from '@/services/auth';
import Image from 'next/image';
import { sanitizeAndRepairQuestion, renderFormattedQuestionText } from '@/utils/questionFormatter';
import FormattedExplanation from '@/components/FormattedExplanation';
import { ProctoringMonitor } from '@/components/lms/ProctoringMonitor';
import { db, SiteSettings } from '@/services/db';

interface QuizInfo {
  id?: string;
  title?: string;
  timeLimitMins?: number;
  durationMinutes?: number;
  durationMins?: number;
  maxMarks?: number;
  medium?: string;
  language?: string;
  languageMode?: string;
  language_mode?: string;
  enableProctoring?: boolean;
  requireFullscreen?: boolean;
  hasPdf?: boolean;
  detectTabSwitch?: boolean;
}

interface QuizSession {
  id?: string;
  savedAnswers?: Record<string, string>;
  isActivated?: boolean;
  secsLeft?: number;
}

interface QuizQuestion {
  id: string;
  questionText?: string;
  questionTextHi?: string;
  imageUrl?: string;
  questionImageUrl?: string;
  optionA?: string;
  optionAHi?: string;
  optionB?: string;
  optionBHi?: string;
  optionC?: string;
  optionCHi?: string;
  optionD?: string;
  optionDHi?: string;
  marks?: number | string;
  negativeMarks?: number | string;
  explanation?: string;
  explanationHi?: string;
}

interface QuizDetail {
  questionId: string;
  questionText?: string;
  questionTextHi?: string;
  imageUrl?: string;
  questionImageUrl?: string;
  explanation?: string;
  explanationHi?: string;
  isCorrect?: boolean;
  studentAnswer?: string;
  correctAnswer?: string;
  options?: Record<string, string>;
  optionsHi?: Record<string, string>;
}

export interface ResultTheme { dark: boolean; bg: string; surface: string; text: string; textSec: string; border: string; accent: string }

export interface QuizResults {
  /** Practice tests only: right and wrong per topic, and the exam of the test. */
  topics?: { id: string; en: string; hi: string; total: number; correct: number; wrong: number }[];
  exam?: string | null;
  score?: number | string;
  maxScore?: number | string;
  percentage?: number | string;
  passed?: boolean;
  correctCount?: number;
  incorrectCount?: number;
  unansweredCount?: number;
  timeTakenSecs?: number;
  details?: QuizDetail[];
  /** The admin publishes scores later */
  resultsHidden?: boolean;
  /** The admin publishes answers and explanations later */
  solutionsHidden?: boolean;
  quiz?: QuizInfo;
}

interface LeaderboardEntry {
  isMe?: boolean;
  userName?: string;
  fullName?: string;
  score?: number | string;
  maxScore?: number | string;
  totalParticipants?: number | string;
  timeTakenSecs?: number;
  avatarUrl?: string;
}

/** 0 is a real setting: no negative marking. */
const negativeMarksOf = (q?: { negativeMarks?: number | string } | null) => Number(q?.negativeMarks ?? 0.33);

/** Review marks and visited questions live in the browser, so a refresh keeps them. Answers are on the server. */
const progressKey = (attemptId: string) => `cbt_progress_${attemptId}`;

/** The calls the player makes. Practice tests pass their own (same shapes, other endpoints). */
export interface QuizEngineApi {
  start: typeof startQuiz;
  begin: typeof beginQuizSession;
  save: typeof saveQuizProgress;
  submit: typeof submitQuizAnswers;
  myResult: typeof getMyQuizResult;
  leaderboard?: typeof getQuizLeaderboard;
}

const DEFAULT_API: QuizEngineApi = {
  start: startQuiz,
  begin: beginQuizSession,
  save: saveQuizProgress,
  submit: submitQuizAnswers,
  myResult: getMyQuizResult,
  leaderboard: getQuizLeaderboard,
};

interface QuizEngineProps {
  quizId: string;
  /** Other endpoints with the same answers; without `leaderboard` the leaderboard buttons are hidden. */
  api?: QuizEngineApi;
  /** Where "Back to Tests" goes after the result. */
  backHref?: string;
  backLabel?: string;
  /** Shown on the result screen between the scorecard and the solutions (e.g. the practice topic breakdown). */
  resultExtra?: (results: QuizResults, theme: ResultTheme) => ReactNode;
}

export default function QuizEngine({ quizId, api = DEFAULT_API, backHref = '/student/prelims', backLabel = 'Back to Tests', resultExtra }: QuizEngineProps) {
  const hasLeaderboard = Boolean(api.leaderboard);
  const { accessToken } = useAuth();
  const { locale } = useTranslation();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  const [quizInfo, setQuizInfo] = useState<QuizInfo | null>(null);
  const [session, setSession] = useState<QuizSession | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [markedForReview, setMarkedForReview] = useState<Record<string, boolean>>({});
  const [visitedQuestions, setVisitedQuestions] = useState<Record<string, boolean>>({});
  const [activeLang, setActiveLang] = useState<'en' | 'hi'>(() => (locale === 'hi' ? 'hi' : 'en'));
  const [showMobilePalette, setShowMobilePalette] = useState(false);
  
  // Fullscreen exam flow states
  const [instructionsRead, setInstructionsRead] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [fullscreenExitCount, setFullscreenExitCount] = useState(0);
  const [isConfirmSubmitOpen, setIsConfirmSubmitOpen] = useState(false);
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // CBT intro-screen independent dark/light toggle
  // (independent of the site's global theme — avoids dark: variant conflicts)
  const [cbtDark, setCbtDark] = useState(false);

  // Timer states & wall-clock anchors
  const [timeLeft, setTimeLeft] = useState(0);
  const [timeTaken, setTimeTaken] = useState(0);
  const [quizState, setQuizState] = useState<'intro' | 'active' | 'result' | 'leaderboard'>('intro');

  const endTimeRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const hasAutoSubmittedRef = useRef<boolean>(false);
  // Answers are saved one after the other, so a cleared answer never arrives before the one it clears
  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve());

  // Result states
  const [results, setResults] = useState<QuizResults | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings | null>(null);

  // Synchronize language from locale context on load
  useEffect(() => {
    if (locale === 'hi') {
      queueMicrotask(() => setActiveLang('hi'));
    }
  }, [locale]);

  // Load Quiz Metadata & Questions & Persistent Session & Site Settings (Timer DOES NOT auto-start here)
  useEffect(() => {
    let effectiveToken = accessToken;
    if (!effectiveToken && typeof window !== 'undefined') {
      effectiveToken = localStorage.getItem('access_token') || localStorage.getItem('token');
    }
    if (!effectiveToken) return;
    const init = async () => {
      try {
        const [res, loadedSettings] = await Promise.all([
          api.start(quizId, effectiveToken!),
          db.getSettings().catch(() => null)
        ]);

        if (loadedSettings) {
          setSiteSettings(loadedSettings);
        }

        if (res.success && res.data) {
          const quizObj = res.data.quiz;
          setQuizInfo(quizObj);
          setSession(res.data.session);
          setQuestions(res.data.questions);

          // Enforce single-language test mode lock based on quiz medium and question content
          const qList = res.data.questions || [];
          const langMode = (quizObj?.languageMode || quizObj?.medium || quizObj?.language || quizObj?.language_mode || '').toLowerCase();

          let hasEngContent = false;
          let hasHiContent = false;
          const devanagariRegex = /[\u0900-\u097F]/;
          const latinRegex = /[a-zA-Z]/;

          for (const q of qList) {
            const txt = (q.questionText || '') + (q.optionA || '');
            const txtHi = (q.questionTextHi || '') + (q.optionAHi || '');

            if (devanagariRegex.test(txt) || devanagariRegex.test(txtHi)) {
              hasHiContent = true;
            }
            if ((latinRegex.test(txt) && !devanagariRegex.test(txt)) || (latinRegex.test(txtHi) && !devanagariRegex.test(txtHi))) {
              hasEngContent = true;
            }
          }

          if (langMode.includes('hindi') || langMode === 'hi' || (hasHiContent && !hasEngContent)) {
            setActiveLang('hi');
          } else if (langMode.includes('english') || langMode === 'en' || (hasEngContent && !hasHiContent)) {
            setActiveLang('en');
          } else {
            if (locale === 'hi') setActiveLang('hi');
            else setActiveLang('en');
          }
          
          if (res.data.session?.savedAnswers) {
            setSelectedAnswers(res.data.session.savedAnswers);
          }

          const quizDuration = Number(quizObj?.timeLimitMins || quizObj?.durationMinutes || quizObj?.durationMins || 60);
          setTimeLeft(res.data.session?.secsLeft ?? quizDuration * 60);
        } else {
          setError(res.error || 'Failed to load quiz details.');
        }
      } catch {
        setError('Connection error. Please try again.');
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [quizId, accessToken, locale, api]);

  // Derived CBT Engine Feature Controls (configurable by SuperAdmin in Admin CMS)
  const ff = (siteSettings?.featureFlags || {}) as Record<string, unknown>;
  const isCameraProctoringEnabled = Boolean(quizInfo?.enableProctoring ?? ff.cbtCameraProctoring);
  const isFullscreenEnforced = Boolean(quizInfo?.requireFullscreen ?? ff.cbtFullscreenEnforcement);
  const isTabSwitchWarningEnabled = Boolean(quizInfo?.detectTabSwitch ?? ff.cbtTabSwitchWarning);
  const isInstantResultsEnabled = !results?.resultsHidden;
  const isSolutionReviewEnabled = isInstantResultsEnabled && !results?.solutionsHidden;
  const isBilingualEnabled = ff.cbtBilingualToggle !== false;

  // Listen to browser Fullscreen Change events (document.fullscreenElement)
  useEffect(() => {
    // If strict fullscreen is disabled, do not pause or block test on fullscreen change
    if (!isFullscreenEnforced) return;

    const handleFullscreenChange = () => {
      const isFs = !!document.fullscreenElement;
      if (!isFs && quizState === 'active') {
        setIsPaused(true);
        setFullscreenExitCount(prev => prev + 1);
      } else if (isFs && quizState === 'active') {
        setIsPaused(false);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [quizState, isFullscreenEnforced]);

  const executeFinalSubmit = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setSubmitError('');
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
    } catch {}

    try {
      const res = await api.submit(
        quizId,
        { answers: selectedAnswers, timeTakenSecs: timeTaken, attemptId: session?.id },
        accessToken
      );
      // Already submitted in another tab: show that result
      const saved = res.success ? res : res.code === 'ALREADY_SUBMITTED' ? await api.myResult(quizId, accessToken) : res;
      if (saved.success && saved.data) {
        setResults(saved.data);
        setQuizState('result');
        setIsConfirmSubmitOpen(false);
        if (session?.id) localStorage.removeItem(progressKey(session.id));
      } else {
        // Stay on the test with the answers, so that nothing is lost and the student can try again
        setSubmitError(saved.error || 'Submission failed.');
        setIsConfirmSubmitOpen(true);
      }
    } catch {
      setSubmitError('Failed to submit answers.');
      setIsConfirmSubmitOpen(true);
    } finally {
      setLoading(false);
    }
  }, [accessToken, quizId, selectedAnswers, timeTaken, session, api]);

  const timeLimitMins = quizInfo?.timeLimitMins;
  const timeLimitMinsRef = useRef(timeLimitMins);
  useEffect(() => {
    timeLimitMinsRef.current = timeLimitMins;
  }, [timeLimitMins]);

  // High-Precision CBT Wall-Clock Exam Timer (Zero drift, survives tab switching & CPU throttle)
  useEffect(() => {
    if (quizState !== 'active') return;

    if (!endTimeRef.current) {
      const initialSecs = Number(timeLimitMinsRef.current || 60) * 60;
      const now = Date.now();
      endTimeRef.current = now + (initialSecs * 1000);
      if (!startTimeRef.current) startTimeRef.current = now;
    }

    const tick = () => {
      if (!endTimeRef.current) return;
      const now = Date.now();
      const remaining = Math.max(0, Math.ceil((endTimeRef.current - now) / 1000));
      
      setTimeLeft(remaining);

      if (startTimeRef.current) {
        setTimeTaken(Math.max(0, Math.floor((now - startTimeRef.current) / 1000)));
      }

      if (remaining <= 0) {
        if (!hasAutoSubmittedRef.current) {
          hasAutoSubmittedRef.current = true;
          executeFinalSubmit();
        }
      }
    };

    tick();
    const interval = setInterval(tick, 500);

    return () => clearInterval(interval);
  }, [quizState, executeFinalSubmit]);

  // Enter Fullscreen and Begin CBT Session
  const enterFullscreenAndStart = async () => {
    setFullscreenError(null);
    hasAutoSubmittedRef.current = false;
    if (!accessToken) return;

    const res = await api.begin(quizId, accessToken);
    if (!res.success || !res.data) {
      if (res.code === 'ALREADY_SUBMITTED') setError(res.error || 'Already submitted');
      else setFullscreenError(res.error || 'The test could not be started. Please try again.');
      return;
    }
    const { session: attempt, secsLeft, durationMins } = res.data;
    const now = Date.now();
    endTimeRef.current = now + secsLeft * 1000;
    startTimeRef.current = endTimeRef.current - durationMins * 60 * 1000;
    setSession(attempt);
    setSelectedAnswers(attempt.savedAnswers || {});
    setTimeLeft(secsLeft);
    try {
      const progress = JSON.parse(localStorage.getItem(progressKey(attempt.id)) || '{}');
      setMarkedForReview(progress.marked || {});
      setVisitedQuestions(progress.visited || {});
      if (progress.index > 0 && progress.index < questions.length) setCurrentIndex(progress.index);
    } catch {}

    try {
      if (isFullscreenEnforced && typeof document.documentElement.requestFullscreen === 'function' && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {} finally {
      setQuizState('active');
      setIsPaused(false);
      if (questions[0]?.id) {
        setVisitedQuestions(prev => ({ ...prev, [questions[0].id]: true }));
      }
    }
  };

  // Track visited questions whenever user navigates to a question
  useEffect(() => {
    if (quizState === 'active' && questions[currentIndex]?.id) {
      const qId = questions[currentIndex].id;
      if (!visitedQuestions[qId]) {
        queueMicrotask(() => {
          setVisitedQuestions(prev => (prev[qId] ? prev : { ...prev, [qId]: true }));
        });
      }
    }
  }, [currentIndex, quizState, questions, visitedQuestions]);

  // Keep review marks, visited questions and the current question for a refresh
  useEffect(() => {
    if (quizState !== 'active' || !session?.id) return;
    try {
      localStorage.setItem(progressKey(session.id), JSON.stringify({ marked: markedForReview, visited: visitedQuestions, index: currentIndex }));
    } catch {}
  }, [quizState, session, markedForReview, visitedQuestions, currentIndex]);

  // Re-enter Fullscreen from warning overlay
  const reEnterFullscreen = async () => {
    try {
      if (document.documentElement && typeof document.documentElement.requestFullscreen === 'function' && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {
      // Browser blocked gesture or iOS unsupported
    } finally {
      setIsPaused(false);
    }
  };

  const saveAnswer = (questionId: string, option: string | null) => {
    const attemptId = session?.id;
    if (!accessToken || !attemptId) return;
    saveQueueRef.current = saveQueueRef.current
      .then(() => api.save(quizId, attemptId, questionId, option, accessToken))
      .catch(e => console.error('Answer auto-save error:', e));
  };

  const handleSelectOption = (option: string) => {
    const q = questions[currentIndex];
    if (!q || selectedAnswers[q.id] === option) return;
    setSelectedAnswers(prev => ({ ...prev, [q.id]: option }));
    saveAnswer(q.id, option);
  };

  const clearResponse = () => {
    const q = questions[currentIndex];
    if (!q || !selectedAnswers[q.id]) return;
    setSelectedAnswers(prev => {
      const next = { ...prev };
      delete next[q.id];
      return next;
    });
    saveAnswer(q.id, null);
  };

  const handleNext = () => {
    if (currentIndex < questions.length - 1) {
      setCurrentIndex(currentIndex + 1);
    }
  };

  const toggleMarkForReview = () => {
    const q = questions[currentIndex];
    if (!q) return;
    const marking = !markedForReview[q.id];
    setMarkedForReview(prev => ({ ...prev, [q.id]: marking }));
    if (marking) handleNext();
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }
  };

  const loadLeaderboard = async () => {
    if (!accessToken || !api.leaderboard) return;
    setLoading(true);
    try {
      const res = await api.leaderboard(quizId, accessToken);
      if (res.success && res.data) {
        setLeaderboard(res.data);
        setError('');
        setQuizState('leaderboard');
      } else if (res.code === 'RESULTS_HIDDEN') {
        setResults({ resultsHidden: true });
        setError('');
        setQuizState('result');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadMyResult = async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const res = await api.myResult(quizId, accessToken);
      if (res.success && res.data) {
        setResults(res.data);
        if (res.data.quiz) {
          setQuizInfo(res.data.quiz);
        }
        setError('');
        setQuizState('result');
      } else {
        loadLeaderboard();
      }
    } catch (err) {
      console.error('Error loading attempt result:', err);
      loadLeaderboard();
    } finally {
      setLoading(false);
    }
  };

  const formatTime = (totalSecs: number) => {
    const safeSecs = Math.max(0, Math.floor(Number(totalSecs) || 0));
    const hours = Math.floor(safeSecs / 3600);
    const mins = Math.floor((safeSecs % 3600) / 60);
    const secs = safeSecs % 60;

    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);

    if (hours > 0) {
      return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
    }
    return `${pad(mins)}:${pad(secs)}`;
  };

  if (loading && quizState === 'intro') {
    return (
      <div className="min-h-screen cbt-exam-wrapper flex flex-col items-center justify-center p-12">
        <div className="w-10 h-10 border-2 border-current border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-xs font-bold uppercase tracking-widest">Initializing CBT Examination Environment...</p>
      </div>
    );
  }

  if (error) {
    const isAlreadySubmitted = error.toLowerCase().includes('already submitted') || error.toLowerCase().includes('retaking');
    return (
      <div className="min-h-screen cbt-exam-wrapper flex items-center justify-center p-6 bg-slate-950 text-white">
        <div className="p-8 border border-slate-800 bg-slate-900 rounded-3xl max-w-md w-full text-center space-y-5 shadow-2xl">
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto ${isAlreadySubmitted ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400' : 'bg-amber-500/10 border border-amber-500/20 text-amber-400'}`}>
            {isAlreadySubmitted ? <CheckCircle2 className="w-7 h-7" /> : <ShieldAlert className="w-7 h-7" />}
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">
              {isAlreadySubmitted ? 'Test Completed (Attempt Submitted)' : 'Exam System Warning'}
            </h2>
            <p className="text-sm text-slate-400 mt-2 leading-relaxed">{error}</p>
          </div>
          <div className="pt-2 space-y-2.5">
            {isAlreadySubmitted ? (
              <>
                <button
                  onClick={loadMyResult}
                  className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>View Explanation & Results</span>
                </button>
                {hasLeaderboard && <button
                  onClick={loadLeaderboard}
                  className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs uppercase tracking-wider rounded-xl border border-slate-700 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Award className="w-4 h-4 shrink-0" />
                  <span>View Leaderboard & Leader Ranks</span>
                </button>}
              </>
            ) : error.toLowerCase().includes('purchase') || error.toLowerCase().includes('denied') ? (
              <button
                onClick={() => router.push('/test-series')}
                className="w-full py-3.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-bold text-sm rounded-xl shadow-lg transition-all"
              >
                Unlock Test / Purchase Test Series
              </button>
            ) : null}
            <button
              onClick={() => router.back()}
              className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs rounded-xl transition-all"
            >
              Return to Previous Page
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentQ = sanitizeAndRepairQuestion(questions[currentIndex], activeLang);

  const getDisplayQuestionText = (q: QuizQuestion | null | undefined) => {
    if (activeLang === 'hi' && q?.questionTextHi) return q.questionTextHi;
    return q?.questionText || '';
  };

  const getDisplayOptionText = (q: QuizQuestion | null | undefined, optKey: string) => {
    if (activeLang === 'hi') {
      const hiKey = `${optKey}Hi` as keyof QuizQuestion;
      if (q?.[hiKey]) return String(q[hiKey]);
    }
    const key = optKey as keyof QuizQuestion;
    return q?.[key] ? String(q[key]) : '';
  };

  const attemptedCount = Object.keys(selectedAnswers).length;
  const unattemptedCount = questions.length - attemptedCount;
  const markedCount = Object.values(markedForReview).filter(Boolean).length;

  return (
    <div className="min-h-screen cbt-exam-wrapper w-full flex flex-col font-sans select-none">
      
      {/* ── 1. EXAM INSTRUCTIONS & CAUTION SCREEN ── */}
      {quizState === 'intro' && (
        <div
          className="flex-1 flex flex-col justify-between p-6 sm:p-10 w-full min-h-screen transition-colors duration-200"
          style={{
            backgroundColor: cbtDark ? '#0A0A0A' : '#FFFFFF',
            color: cbtDark ? '#FFFFFF' : '#000000',
          }}
        >
          <div className="space-y-6 max-w-6xl mx-auto w-full">
            {/* Header Row */}
            <div
              className="pb-4 flex justify-between items-end"
              style={{ borderBottom: `1px solid ${cbtDark ? '#262626' : '#E5E5E5'}` }}
            >
              <div>
                <h1 className="text-2xl font-black uppercase tracking-wider" style={{ color: cbtDark ? '#FFFFFF' : '#000000' }}>
                  EXAM INSTRUCTIONS & CAUTION
                </h1>
                <p className="text-xs font-bold mt-1" style={{ color: cbtDark ? '#A3A3A3' : '#525252' }}>
                  {quizInfo?.title}
                </p>
              </div>

              {/* Right side: STRICT CBT badge + Dark/Light toggle */}
              <div className="flex items-center gap-3">
                <span className="text-xs font-black uppercase border border-amber-500/40 bg-amber-500/10 text-amber-600 px-3.5 py-1.5 rounded-full">
                  Strict CBT Mode
                </span>
                <button
                  type="button"
                  onClick={() => setCbtDark((d) => !d)}
                  title={cbtDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                  className="p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-center gap-1.5 text-xs font-bold"
                  style={{
                    backgroundColor: cbtDark ? '#171717' : '#F5F5F5',
                    borderColor: cbtDark ? '#404040' : '#D4D4D4',
                    color: cbtDark ? '#FACC15' : '#171717',
                  }}
                >
                  {cbtDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
                  <span>{cbtDark ? 'Light Mode' : 'Dark Mode'}</span>
                </button>
              </div>
            </div>

            {/* Test Stats Header */}
            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-5 rounded-2xl text-center text-xs font-bold"
              style={{
                backgroundColor: cbtDark ? '#141414' : '#F8FAFC',
                border: `1px solid ${cbtDark ? '#262626' : '#E2E8F0'}`,
              }}
            >
              <div>
                <p className="text-[10px] uppercase font-bold" style={{ color: cbtDark ? '#A3A3A3' : '#64748B' }}>Total Questions</p>
                <p className="text-lg font-black mt-0.5" style={{ color: cbtDark ? '#FFFFFF' : '#0F172A' }}>{questions.length}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase font-bold" style={{ color: cbtDark ? '#A3A3A3' : '#64748B' }}>Time Allowed</p>
                <p className="text-lg font-black mt-0.5" style={{ color: cbtDark ? '#FFFFFF' : '#0F172A' }}>{quizInfo?.timeLimitMins || 60} Mins</p>
              </div>
              <div>
                <p className="text-[10px] uppercase font-bold" style={{ color: cbtDark ? '#A3A3A3' : '#64748B' }}>Total Marks</p>
                <p className="text-lg font-black mt-0.5 text-amber-500" style={{ color: cbtDark ? '#F59E0B' : '#D97706' }}>
                  {quizInfo?.maxMarks || questions.reduce((sum, q) => sum + (Number(q.marks) || 1.0), 0)} Marks
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase font-bold" style={{ color: cbtDark ? '#A3A3A3' : '#64748B' }}>Marking Scheme</p>
                <p className="text-lg font-black mt-0.5" style={{ color: cbtDark ? '#FFFFFF' : '#0F172A' }}>
                  +{Number(questions[0]?.marks) || 1} / -{negativeMarksOf(questions[0])}
                </p>
              </div>
            </div>

            {/* Caution & Rules Banner */}
            <div
              className="p-5 rounded-2xl space-y-2"
              style={{
                backgroundColor: cbtDark ? 'rgba(245, 158, 11, 0.10)' : '#FFFBEB',
                border: `1px solid ${cbtDark ? 'rgba(245, 158, 11, 0.40)' : '#FDE68A'}`,
              }}
            >
              <div className="flex items-center gap-2 font-black text-sm uppercase tracking-wider text-amber-600 dark:text-amber-400">
                <AlertOctagon className="w-5 h-5 shrink-0" />
                <span>EXAMINATION GUIDELINES & RULES</span>
              </div>
              <ul
                className="text-xs space-y-2 list-disc list-inside font-semibold leading-relaxed"
                style={{ color: cbtDark ? '#F3F4F6' : '#1E293B' }}
              >
                {session?.isActivated ? (
                  <li>You have already started this test and <strong>the timer is running</strong>. Your saved answers will be there when you continue.</li>
                ) : (
                  <li>The timer will <strong>NOT</strong> start until you click &quot;{isFullscreenEnforced ? 'START EXAM (FULLSCREEN)' : 'START EXAMINATION NOW'}&quot; below.</li>
                )}
                <li>All selected answers are continuously auto-saved to the server during the attempt.</li>
                <li>The test will automatically submit when the allotted timer expires.</li>
                {isFullscreenEnforced && (
                  <li>Fullscreen browser mode is mandatory for this examination. Exiting fullscreen will pause the exam.</li>
                )}
                {isCameraProctoringEnabled && (
                  <li><strong>AI Webcam Proctoring:</strong> The camera must remain on throughout the exam. If your face or person is not detected, a security warning flag will be issued.</li>
                )}
                {(isCameraProctoringEnabled || isTabSwitchWarningEnabled) && (
                  <li><strong>Integrity Monitoring:</strong> If flagged 3 times (including tab switches or unauthorized actions), the test will close and submit automatically.</li>
                )}
              </ul>
            </div>

            {fullscreenError && (
              <div className="p-4 border border-red-500/40 bg-red-500/10 text-red-600 rounded-2xl text-xs font-bold flex items-center justify-between">
                <span>{fullscreenError}</span>
                <button
                  onClick={enterFullscreenAndStart}
                  className="px-4 py-1.5 bg-red-500 text-white font-black rounded-lg text-[10px] uppercase cursor-pointer"
                >
                  TRY AGAIN
                </button>
              </div>
            )}

            {/* General Instructions Text */}
            <div
              className="space-y-3 text-xs leading-relaxed font-semibold"
              style={{ color: cbtDark ? '#E2E8F0' : '#334155' }}
            >
              <h3 className="font-black text-sm uppercase" style={{ color: cbtDark ? '#FFFFFF' : '#0F172A' }}>General Instructions:</h3>
              <p>1. Ensure a stable internet connection. In case of disruption, your saved answers remain safe on the server.</p>
              <p>2. You can navigate between questions using the Next, Previous, or Question Palette buttons.</p>
              <p>3. You can toggle between English and Hindi languages at any time during the test.</p>
              <p>4. You can Mark Questions for Review to revisit them before final submission.</p>
            </div>
          </div>

          {/* Student Confirmation & Launch Footer */}
          <div
            className="pt-6 mt-6 space-y-4 max-w-6xl mx-auto w-full"
            style={{ borderTop: `1px solid ${cbtDark ? '#262626' : '#E2E8F0'}` }}
          >
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <button
                type="button"
                onClick={() => setInstructionsRead(!instructionsRead)}
                className="shrink-0 text-amber-500 cursor-pointer"
              >
                {instructionsRead ? <CheckSquare className="w-5 h-5" /> : <Square className="w-5 h-5 text-neutral-400" />}
              </button>
              <span className="text-xs font-bold" style={{ color: cbtDark ? '#FFFFFF' : '#0F172A' }}>
                I have read and fully understood all the examination instructions and rules above.
              </span>
            </label>

            <button
              disabled={!instructionsRead}
              onClick={enterFullscreenAndStart}
              className="w-full py-4 bg-amber-500 hover:bg-amber-600 text-black font-black text-sm uppercase tracking-widest rounded-2xl disabled:opacity-30 disabled:pointer-events-none transition-all flex items-center justify-center gap-2 cursor-pointer shadow-lg"
            >
              {isFullscreenEnforced ? <Maximize2 className="w-4 h-4" /> : <Play className="w-4 h-4 fill-black" />}
              <span>{session?.isActivated ? 'CONTINUE TEST' : isFullscreenEnforced ? 'START EXAM (FULLSCREEN)' : 'START EXAMINATION NOW'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ── 2. FULLSCREEN WARNING OVERLAY (When student exits fullscreen and enforcement is enabled) ── */}
      {isFullscreenEnforced && isPaused && quizState === 'active' && (
        <div className="fixed inset-0 z-50 bg-black/90 text-white flex items-center justify-center p-6 backdrop-blur-md">
          <div className="max-w-md w-full border-2 border-white p-8 rounded-3xl text-center space-y-6">
            <AlertOctagon className="w-12 h-12 text-white mx-auto animate-bounce" />
            <div>
              <h2 className="text-xl font-black uppercase tracking-wider">EXAMINATION PAUSED</h2>
              <p className="text-xs text-white/80 mt-2 leading-relaxed">
                You have exited browser fullscreen mode. For security and examination integrity, you must return to fullscreen to resume answering.
              </p>
              {fullscreenExitCount > 0 && (
                <p className="text-[10px] uppercase font-bold text-white/60 mt-2">
                  Fullscreen Warning Count: {fullscreenExitCount}
                </p>
              )}
            </div>
            <button
              onClick={reEnterFullscreen}
              className="w-full py-3.5 bg-white text-black font-black text-xs uppercase tracking-wider rounded-2xl transition-all hover:bg-white/90 cursor-pointer"
            >
              RETURN TO EXAM (FULLSCREEN)
            </button>
          </div>
        </div>
      )}

      {/* ── 3. ACTUAL CBT SCREEN (FULL VIEWPORT - TESTBOOK STANDARD STYLE) ── */}
      {quizState === 'active' && (
        <div
          className="flex-1 flex flex-col h-dvh max-h-dvh w-screen overflow-hidden select-none font-sans transition-colors duration-200"
          style={{
            backgroundColor: cbtDark ? '#0B0B0B' : '#FFFFFF',
            color: cbtDark ? '#FFFFFF' : '#000000',
          }}
        >
          
          {/* ── Top Bar: Logo, Title, Section Timer & Utility Buttons ── */}
          <div
            className="px-3 sm:px-6 py-2 sm:py-2.5 border-b flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 shrink-0 shadow-xs"
            style={{
              backgroundColor: cbtDark ? '#141414' : '#FFFFFF',
              borderColor: cbtDark ? '#262626' : '#E5E7EB',
            }}
          >
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <Image
                src={cbtDark ? "/lightlogofull.png" : "/darklogofull.png"}
                alt="Final Attempt"
                width={160}
                height={32}
                className="h-6 sm:h-8 w-auto object-contain shrink-0"
                priority
              />
              <span className="hidden sm:inline-block bg-sky-600 text-white font-black text-[9px] uppercase px-1.5 py-0.5 rounded tracking-wider shrink-0">
                TestSeries
              </span>
              <div className="h-4 w-px hidden sm:block shrink-0" style={{ backgroundColor: cbtDark ? '#404040' : '#E5E7EB' }} />
              <h2 className="font-bold text-xs sm:text-sm truncate max-w-[130px] xs:max-w-[200px] sm:max-w-none" style={{ color: cbtDark ? '#E5E5E5' : '#111827' }}>
                {quizInfo?.title}
              </h2>
            </div>

            {/* Timer & Controls */}
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <div
                className="flex items-center gap-1.5 sm:gap-2 border px-2.5 py-1 rounded"
                style={{
                  backgroundColor: cbtDark ? '#1C1C1C' : '#FFFFFF',
                  borderColor: cbtDark ? '#404040' : '#E5E7EB',
                }}
              >
                <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Time Left:</span>
                <span className={`font-mono text-sm sm:text-base font-black ${timeLeft <= 300 && timeLeft > 0 ? 'text-red-500 animate-pulse' : 'text-sky-600'}`}>
                  {formatTime(timeLeft)}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCbtDark((d) => !d)}
                  title={cbtDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                  className="px-2.5 py-1 border font-bold text-xs rounded transition-all cursor-pointer flex items-center gap-1"
                  style={{
                    backgroundColor: cbtDark ? '#1F1F1F' : '#FFFFFF',
                    borderColor: cbtDark ? '#404040' : '#E5E7EB',
                    color: cbtDark ? '#FACC15' : '#111827',
                  }}
                >
                  {cbtDark ? <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" /> : <Moon className="w-3.5 h-3.5 text-slate-700 shrink-0" />}
                  <span className="hidden sm:inline">{cbtDark ? 'Light' : 'Dark'}</span>
                </button>

                {/* Always-Visible Mobile Submit Test Button (Outside Palette) */}
                <button
                  type="button"
                  onClick={() => setIsConfirmSubmitOpen(true)}
                  className="md:hidden px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase tracking-wider rounded transition-all cursor-pointer flex items-center gap-1 shadow-sm"
                  title="Submit Examination"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Submit</span>
                </button>

                {/* Mobile Question Palette Drawer Trigger */}
                <button
                  type="button"
                  onClick={() => setShowMobilePalette((p) => !p)}
                  className="md:hidden px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded transition-all cursor-pointer flex items-center gap-1 shadow-xs"
                  title="Toggle Question Palette"
                >
                  <Grid className="w-3.5 h-3.5" />
                  <span>{showMobilePalette ? 'Hide Qs' : 'Palette'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* ── Secondary Bar: Sections Bar & Language Switcher ── */}
          <div
            className="px-3 sm:px-6 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs font-bold shrink-0"
            style={{
              backgroundColor: cbtDark ? '#161616' : '#FFFFFF',
              borderColor: cbtDark ? '#262626' : '#E5E7EB',
            }}
          >
            <div className="flex items-center gap-2 overflow-x-auto min-w-0">
              <span className="uppercase text-[10px] sm:text-[11px] font-black shrink-0" style={{ color: cbtDark ? '#A3A3A3' : '#6B7280' }}>SECTIONS:</span>
              <button className="px-2.5 py-1 bg-sky-600 text-white rounded font-bold text-[11px] sm:text-xs shrink-0 shadow-xs truncate">
                General Studies / Main Section
              </button>
            </div>

            {/* View Language Switcher */}
            {(() => {
              const langMode = (quizInfo?.languageMode || quizInfo?.medium || quizInfo?.language || quizInfo?.language_mode || '').toLowerCase();

              let hasEngContent = false;
              let hasHiContent = false;
              const devanagariRegex = /[\u0900-\u097F]/;
              const latinRegex = /[a-zA-Z]/;

              for (const q of questions) {
                const txt = (q.questionText || '') + (q.optionA || '');
                const txtHi = (q.questionTextHi || '') + (q.optionAHi || '');

                if (devanagariRegex.test(txt) || devanagariRegex.test(txtHi)) {
                  hasHiContent = true;
                }
                if ((latinRegex.test(txt) && !devanagariRegex.test(txt)) || (latinRegex.test(txtHi) && !devanagariRegex.test(txtHi))) {
                  hasEngContent = true;
                }
              }

              const isHindiOnly = langMode.includes('hindi') || langMode === 'hi' || (hasHiContent && !hasEngContent);
              const isEnglishOnly = langMode.includes('english') || langMode === 'en' || (hasEngContent && !hasHiContent);

              if (!isBilingualEnabled || isHindiOnly) {
                return (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] sm:text-xs" style={{ color: cbtDark ? '#A3A3A3' : '#6B7280' }}>Language:</span>
                    <span className="px-2.5 py-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold text-xs rounded border border-amber-500/30">
                      {activeLang === 'hi' || isHindiOnly ? 'Hindi (हिन्दी)' : 'English'}
                    </span>
                  </div>
                );
              }

              if (isEnglishOnly) {
                return (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] sm:text-xs" style={{ color: cbtDark ? '#A3A3A3' : '#6B7280' }}>Language:</span>
                    <span className="px-2.5 py-1 bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-xs rounded border border-slate-300 dark:border-slate-700">
                      English
                    </span>
                  </div>
                );
              }

              return (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] sm:text-xs" style={{ color: cbtDark ? '#A3A3A3' : '#6B7280' }}>View in:</span>
                  <select
                    value={activeLang}
                    onChange={(e) => setActiveLang(e.target.value as 'en' | 'hi')}
                    className="text-xs font-bold px-2 py-0.5 sm:px-2.5 sm:py-1 rounded cursor-pointer border outline-none"
                    style={{
                      backgroundColor: cbtDark ? '#1C1C1C' : '#FFFFFF',
                      borderColor: cbtDark ? '#404040' : '#E5E7EB',
                      color: cbtDark ? '#FFFFFF' : '#111827',
                    }}
                  >
                    <option value="en">English</option>
                    <option value="hi">Hindi (हिन्दी)</option>
                  </select>
                </div>
              );
            })()}
          </div>

          {/* ── Main Viewport Split (Question & Options vs Testbook Sidebar Palette) ── */}
          <div className="flex-1 flex flex-col md:flex-row overflow-hidden relative">
            
            {/* Left Main Question Box */}
            <div
              className="flex-1 p-4 sm:p-6 md:p-8 space-y-5 sm:space-y-6 overflow-y-auto"
              style={{ backgroundColor: cbtDark ? '#0B0B0B' : '#FFFFFF' }}
            >
              <div
                className="flex items-center justify-between border-b pb-3 gap-2"
                style={{ borderColor: cbtDark ? '#262626' : '#E5E7EB' }}
              >
                <span className="font-black text-xs sm:text-sm tracking-wide" style={{ color: cbtDark ? '#E2E8F0' : '#111827' }}>
                  Question No. {currentIndex + 1}
                </span>
                <div className="flex items-center gap-2 text-[11px] sm:text-xs font-bold">
                  <span
                    className={`px-2.5 py-1 rounded-md font-bold border transition-colors shadow-2xs ${activeLang === 'hi' ? 'cbt-devanagari-text' : ''}`}
                    style={{
                      backgroundColor: cbtDark ? 'rgba(16, 185, 129, 0.15)' : '#ECFDF5',
                      borderColor: cbtDark ? 'rgba(16, 185, 129, 0.4)' : '#A7F3D0',
                      color: cbtDark ? '#34D399' : '#047857',
                    }}
                  >
                    Marks: +{Number(currentQ?.marks) || 1}
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-md font-bold border transition-colors shadow-2xs ${activeLang === 'hi' ? 'cbt-devanagari-text' : ''}`}
                    style={{
                      backgroundColor: cbtDark ? 'rgba(244, 63, 94, 0.15)' : '#FFF1F2',
                      borderColor: cbtDark ? 'rgba(244, 63, 94, 0.4)' : '#FECDD3',
                      color: cbtDark ? '#FB7185' : '#BE123C',
                    }}
                  >
                    Negative: -{negativeMarksOf(currentQ)}
                  </span>
                </div>
              </div>

              {/* Question Text - 18px Desktop / 16px Mobile, font-semibold (600), line-height ~1.6, max readable width */}
              <div
                className={`text-base md:text-[18px] font-semibold leading-[1.6] max-w-4xl whitespace-pre-wrap break-words ${cbtDark ? 'cbt-dark' : 'cbt-light'} ${activeLang === 'hi' ? 'cbt-devanagari-text' : ''}`}
                style={{ color: cbtDark ? '#FFFFFF' : '#111827' }}
              >
                {(() => {
                  const rawTxt = getDisplayQuestionText(currentQ);
                  const { isHtml, formatted } = renderFormattedQuestionText(rawTxt);
                  if (isHtml) {
                    return <div dangerouslySetInnerHTML={{ __html: formatted }} />;
                  }
                  return rawTxt;
                })()}
              </div>

              {/* Question Visual / Diagram (if attached via imageUrl or questionImageUrl) */}
              {Boolean(currentQ?.questionImageUrl || currentQ?.imageUrl) && (
                <div className="my-3 p-2 bg-slate-100 dark:bg-slate-900/60 rounded-2xl border border-slate-200 dark:border-white/10 flex justify-center max-w-xl">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={currentQ?.questionImageUrl || currentQ?.imageUrl}
                    alt="Question Diagram"
                    className="max-h-72 max-w-full object-contain rounded-xl shadow-xs"
                  />
                </div>
              )}

              {/* Options - ~64-72px high desktop cards, high readability & click targets */}
              <div className="space-y-3.5 pt-2 max-w-4xl">
                {['A', 'B', 'C', 'D', 'E'].map((opt) => {
                  const optKey = `option${opt}`;
                  const optionText = getDisplayOptionText(currentQ, optKey);
                  if (!optionText) return null;
                  const isSelected = currentQ?.id ? selectedAnswers[currentQ.id] === opt : false;

                  return (
                    <label
                      key={opt}
                      onClick={() => handleSelectOption(opt)}
                      className="flex items-center gap-4 p-4 sm:p-5 min-h-[64px] sm:min-h-[72px] border-2 rounded-2xl text-sm sm:text-base font-medium transition-all cursor-pointer select-none shadow-xs"
                      style={{
                        backgroundColor: isSelected
                          ? (cbtDark ? 'rgba(14, 165, 233, 0.18)' : '#F0F9FF')
                          : (cbtDark ? '#141414' : '#FFFFFF'),
                        borderColor: isSelected
                          ? '#0EA5E9'
                          : (cbtDark ? '#262626' : '#E5E7EB'),
                        color: cbtDark ? '#FFFFFF' : '#111827',
                      }}
                    >
                      <input
                        type="radio"
                        name={`question-${currentQ?.id}`}
                        checked={isSelected}
                        onChange={() => {}}
                        className="mt-0.5 accent-sky-600 w-5 h-5 shrink-0 cursor-pointer"
                      />
                      <span className={`flex-1 leading-relaxed ${activeLang === 'hi' ? 'cbt-devanagari-text' : ''}`}>{optionText}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Desktop Question Palette Sidebar (Hidden on Mobile) */}
            <div
              className="hidden md:flex w-80 p-5 border-l flex-col justify-between space-y-4 shrink-0 overflow-y-auto"
              style={{
                backgroundColor: cbtDark ? '#121824' : '#FFFFFF',
                borderColor: cbtDark ? '#262626' : '#E5E7EB',
              }}
            >
              <div className="space-y-5">
                
                {/* SECTION */}
                <div
                  className="space-y-1 border-b pb-3"
                  style={{ borderColor: cbtDark ? '#262626' : '#E5E7EB' }}
                >
                  <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: cbtDark ? '#94A3B8' : '#6B7280' }}>
                    SECTION
                  </p>
                  <p className="text-xs font-black truncate" style={{ color: cbtDark ? '#FFFFFF' : '#111827' }}>
                    General Studies
                  </p>
                </div>

                {/* QUESTION STATUS */}
                <div
                  className="space-y-2 border-b pb-3"
                  style={{ borderColor: cbtDark ? '#262626' : '#E5E7EB' }}
                >
                  <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: cbtDark ? '#94A3B8' : '#6B7280' }}>
                    QUESTION STATUS
                  </p>
                  
                  <div className="space-y-2 text-xs font-bold" style={{ color: cbtDark ? '#F1F5F9' : '#111827' }}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full bg-emerald-500 shrink-0" />
                        <span>Answered</span>
                      </div>
                      <span className="font-black px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300">
                        {attemptedCount}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full bg-red-500 shrink-0" />
                        <span>Not Answered</span>
                      </div>
                      <span className="font-black px-2 py-0.5 rounded bg-red-100 dark:bg-red-950/80 text-red-700 dark:text-red-300">
                        {questions.filter(q => visitedQuestions[q.id] && !selectedAnswers[q.id]).length}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full bg-purple-600 shrink-0" />
                        <span>Marked</span>
                      </div>
                      <span className="font-black px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300">
                        {markedCount}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full border-2 border-slate-400 shrink-0" />
                        <span>Not Visited</span>
                      </div>
                      <span className="font-black px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700">
                        {questions.filter(q => !visitedQuestions[q.id]).length}
                      </span>
                    </div>
                  </div>
                </div>

                {/* QUESTION PALETTE */}
                <div className="space-y-2">
                  <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: cbtDark ? '#94A3B8' : '#6B7280' }}>
                    QUESTION PALETTE
                  </p>
                  <div
                    className="grid grid-cols-5 gap-2 max-h-72 overflow-y-auto pr-1 pt-1"
                    style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                  >
                    {questions.map((q, idx) => {
                      const isAns = !!selectedAnswers[q.id];
                      const isMkd = !!markedForReview[q.id];
                      const isVst = !!visitedQuestions[q.id];
                      const isCur = idx === currentIndex;

                      let style = "border-2 rounded-lg font-black";
                      let inlineStyle: React.CSSProperties = {
                        backgroundColor: cbtDark ? '#1C1C1C' : '#FFFFFF',
                        borderColor: cbtDark ? '#404040' : '#E5E7EB',
                        color: cbtDark ? '#FFFFFF' : '#111827',
                      };

                      if (isAns && isMkd) {
                        style = "bg-purple-600 text-white font-black rounded-full border-2 border-emerald-400 shadow-xs";
                        inlineStyle = {};
                      } else if (isAns) {
                        style = "bg-emerald-500 text-white font-black rounded-lg border-2 border-emerald-600 shadow-xs";
                        inlineStyle = {};
                      } else if (isMkd) {
                        style = "bg-purple-600 text-white font-black rounded-full border-2 border-purple-700 shadow-xs";
                        inlineStyle = {};
                      } else if (isVst && !isAns) {
                        style = "bg-red-500 text-white font-black rounded-lg border-2 border-red-600 shadow-xs";
                        inlineStyle = {};
                      }

                      if (isCur) style += " ring-2 ring-sky-500 ring-offset-2 scale-105";

                      return (
                        <button
                          key={q.id}
                          onClick={() => setCurrentIndex(idx)}
                          className={`h-9 w-full text-xs flex items-center justify-center transition-all cursor-pointer ${style}`}
                          style={inlineStyle}
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Submit Test Button */}
              <div className="pt-3 border-t" style={{ borderColor: cbtDark ? '#262626' : '#E5E7EB' }}>
                <button
                  onClick={() => setIsConfirmSubmitOpen(true)}
                  className="w-full py-3 bg-sky-600 hover:bg-sky-700 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow cursor-pointer transition-all"
                >
                  Submit Test
                </button>
              </div>
            </div>

            {/* Mobile Question Palette Slide-up Drawer Modal */}
            {showMobilePalette && (
              <div className="md:hidden absolute inset-0 z-40 bg-slate-950/80 backdrop-blur-xs flex flex-col justify-end p-3 animate-in fade-in slide-in-from-bottom-5 duration-200">
                <div
                  className="rounded-3xl p-5 border space-y-4 max-h-[85vh] overflow-y-auto shadow-2xl"
                  style={{
                    backgroundColor: cbtDark ? '#141E2E' : '#FFFFFF',
                    borderColor: cbtDark ? '#334155' : '#E5E7EB',
                    color: cbtDark ? '#FFFFFF' : '#111827'
                  }}
                >
                  <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: cbtDark ? '#334155' : '#E5E7EB' }}>
                    <div>
                      <h3 className="font-black text-sm uppercase">Question Palette</h3>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">Select any question number to jump</p>
                    </div>
                    <button
                      onClick={() => setShowMobilePalette(false)}
                      className="p-1.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Legend Grid */}
                  <div className="grid grid-cols-2 gap-2 text-[11px] font-bold">
                    <div className="flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-tl-lg rounded-tr-lg bg-emerald-500 text-white flex items-center justify-center text-[10px] font-black">{attemptedCount}</span>
                      <span>Answered</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-bl-lg rounded-br-lg bg-red-500 text-white flex items-center justify-center text-[10px] font-black">
                        {questions.filter(q => visitedQuestions[q.id] && !selectedAnswers[q.id]).length}
                      </span>
                      <span>Not Answered</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-purple-600 text-white flex items-center justify-center text-[10px] font-black">{markedCount}</span>
                      <span>Marked</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-5 h-5 border flex items-center justify-center text-[10px]" style={{ backgroundColor: cbtDark ? '#1C1C1C' : '#FFFFFF', borderColor: cbtDark ? '#404040' : '#E5E7EB' }}>
                        {questions.filter(q => !visitedQuestions[q.id]).length}
                      </span>
                      <span>Not Visited</span>
                    </div>
                  </div>

                  {/* Question Grid */}
                  <div className="grid grid-cols-5 gap-2.5 max-h-60 overflow-y-auto pt-2">
                    {questions.map((q, idx) => {
                      const isAns = !!selectedAnswers[q.id];
                      const isMkd = !!markedForReview[q.id];
                      const isVst = !!visitedQuestions[q.id];
                      const isCur = idx === currentIndex;

                      let style = "border rounded font-black";
                      let inlineStyle: React.CSSProperties = {
                        backgroundColor: cbtDark ? '#1C1C1C' : '#FFFFFF',
                        borderColor: cbtDark ? '#404040' : '#E5E7EB',
                        color: cbtDark ? '#FFFFFF' : '#111827',
                      };

                      if (isAns && isMkd) {
                        style = "bg-purple-600 text-white font-black rounded-full border-2 border-emerald-400";
                        inlineStyle = {};
                      } else if (isAns) {
                        style = "bg-emerald-500 text-white font-black rounded-tl-xl rounded-tr-xl border-emerald-600";
                        inlineStyle = {};
                      } else if (isMkd) {
                        style = "bg-purple-600 text-white font-black rounded-full border-purple-700";
                        inlineStyle = {};
                      } else if (isVst && !isAns) {
                        style = "bg-red-500 text-white font-black rounded-bl-xl rounded-br-xl border-red-600";
                        inlineStyle = {};
                      }

                      if (isCur) style += " ring-2 ring-sky-500 ring-offset-1 scale-105";

                      return (
                        <button
                          key={q.id}
                          onClick={() => {
                            setCurrentIndex(idx);
                            setShowMobilePalette(false);
                          }}
                          className={`h-9 w-full text-xs flex items-center justify-center transition-all cursor-pointer ${style}`}
                          style={inlineStyle}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-2">
                    <button
                      onClick={() => {
                        setShowMobilePalette(false);
                        setIsConfirmSubmitOpen(true);
                      }}
                      className="w-full py-3 bg-sky-500 hover:bg-sky-600 text-white font-black text-xs uppercase tracking-wider rounded-xl shadow cursor-pointer"
                    >
                      Submit Test Now
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ── Testbook Responsive Bottom Action Bar (Elevated z-30 to prevent overlap) ── */}
          <div
            className="px-3 sm:px-6 py-2.5 sm:py-3 border-t flex flex-col sm:flex-row items-center justify-between gap-2 shrink-0 z-30 relative shadow-xs"
            style={{
              backgroundColor: cbtDark ? '#141414' : '#FFFFFF',
              borderColor: cbtDark ? '#262626' : '#E5E7EB',
            }}
          >
            {/* Action Row 1 / Left Controls (pl-14 on mobile to stay clear of floating badges) */}
            <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto pl-12 sm:pl-0">
              <button
                onClick={toggleMarkForReview}
                className="flex-1 sm:flex-none px-3 sm:px-4 py-2.5 font-bold text-xs rounded-xl border-2 transition-all cursor-pointer text-center hover:bg-slate-50 dark:hover:bg-slate-800"
                style={{
                  backgroundColor: cbtDark ? '#1E293B' : '#FFFFFF',
                  borderColor: cbtDark ? '#334155' : '#D1D5DB',
                  color: cbtDark ? '#F1F5F9' : '#111827',
                }}
              >
                {currentQ?.id && markedForReview[currentQ.id] ? 'Unmark Review' : 'Mark for Review & Next'}
              </button>
              <button
                onClick={clearResponse}
                className="flex-1 sm:flex-none px-3 sm:px-4 py-2.5 font-bold text-xs rounded-xl border-2 transition-all cursor-pointer text-center hover:bg-slate-50 dark:hover:bg-slate-800"
                style={{
                  backgroundColor: cbtDark ? '#1E293B' : '#FFFFFF',
                  borderColor: cbtDark ? '#334155' : '#D1D5DB',
                  color: cbtDark ? '#F1F5F9' : '#111827',
                }}
              >
                Clear Response
              </button>
            </div>

            {/* Action Row 2 / Right Controls */}
            <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
              <button
                onClick={handlePrev}
                disabled={currentIndex === 0}
                className="flex-1 sm:flex-none px-4 py-2.5 font-bold text-xs rounded-xl border-2 transition-all disabled:opacity-40 cursor-pointer text-center hover:bg-slate-50 dark:hover:bg-slate-800"
                style={{
                  backgroundColor: cbtDark ? '#1E293B' : '#FFFFFF',
                  borderColor: cbtDark ? '#334155' : '#D1D5DB',
                  color: cbtDark ? '#F1F5F9' : '#111827',
                }}
              >
                Previous
              </button>
              <button
                onClick={handleNext}
                className="flex-1 sm:flex-none px-5 sm:px-6 py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-black text-xs rounded-xl shadow cursor-pointer uppercase text-center"
              >
                Save & Next
              </button>

              {/* Mobile Always-Visible Submit Test Button */}
              <button
                onClick={() => setIsConfirmSubmitOpen(true)}
                className="md:hidden flex-1 sm:flex-none px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow cursor-pointer uppercase text-center flex items-center justify-center gap-1 shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Submit Test</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 4. SUBMIT CONFIRMATION DIALOG ── */}
      {isConfirmSubmitOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full border-2 border-white p-8 rounded-3xl space-y-6 text-center">
            <h2 className="text-xl font-black uppercase tracking-wider">SUBMIT EXAMINATION?</h2>
            
            <div className="grid grid-cols-3 gap-2 p-4 border border-white text-xs font-bold rounded-2xl">
              <div>
                <p className="text-[10px] uppercase opacity-70">Answered</p>
                <p className="text-base font-black mt-0.5">{attemptedCount}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase opacity-70">Unattempted</p>
                <p className="text-base font-black mt-0.5">{unattemptedCount}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase opacity-70">Marked</p>
                <p className="text-base font-black mt-0.5">{markedCount}</p>
              </div>
            </div>

            <p className="text-xs opacity-80 leading-relaxed">
              Are you sure you want to finalize and submit your examination? Once submitted, you cannot change your answers.
            </p>

            {submitError && (
              <p role="alert" className="p-3 rounded-xl border border-red-400 bg-red-500/20 text-xs font-bold">
                Your test is not submitted yet: {submitError} Your answers are still here. Please try again.
              </p>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => setIsConfirmSubmitOpen(false)}
                className="flex-1 py-3 border border-white text-white font-bold text-xs rounded-xl cursor-pointer"
              >
                GO BACK
              </button>
              <button
                onClick={executeFinalSubmit}
                disabled={loading}
                className="flex-1 py-3 bg-white text-black font-black text-xs rounded-xl cursor-pointer uppercase disabled:opacity-60"
              >
                {loading ? 'SUBMITTING…' : submitError ? 'TRY AGAIN' : 'CONFIRM & SUBMIT'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 5. RESULTS SUMMARY SCREEN ── */}
      {quizState === 'result' && (() => {
        const correctCount = results?.correctCount ?? 0;
        const incorrectCount = results?.incorrectCount ?? 0;
        const unattemptedCount = results?.unansweredCount ?? 0;
        const answeredCount = correctCount + incorrectCount;
        const accuracy = answeredCount > 0 ? (correctCount / answeredCount) * 100 : 0;
        const secsTaken = results?.timeTakenSecs ?? timeTaken;
        const scorePercent = (Number(results?.percentage) || 0);
        const passed = !!results?.passed;

        const bg       = cbtDark ? '#0B0B0B' : '#FFFFFF';
        const surface  = cbtDark ? '#111111' : '#F8F8F8';
        const surface2 = cbtDark ? '#181818' : '#F0F0F0';
        const text     = cbtDark ? '#FFFFFF'  : '#000000';
        const textSec  = cbtDark ? '#D4D4D4'  : '#333333';
        const border   = cbtDark ? '#2A2A2A'  : '#D9D9D9';
        const accent   = '#F59E0B';
        const successBg = cbtDark ? 'rgba(21,128,61,0.15)'  : '#F0FDF4';
        const successBorder = cbtDark ? '#15803D' : '#86EFAC';
        const successText   = cbtDark ? '#4ADE80'  : '#15803D';
        const errorBg  = cbtDark ? 'rgba(185,28,28,0.15)' : '#FEF2F2';
        const errorBorder = cbtDark ? '#B91C1C' : '#FECACA';
        const errorText   = cbtDark ? '#F87171' : '#B91C1C';

        return (
          <div
            className="min-h-dvh w-full flex flex-col"
            style={{ backgroundColor: bg, color: text }}
          >
            {/* ── RESULT HEADER BAR ── */}
            <div
              className="w-full px-5 py-3 flex items-center justify-between shrink-0"
              style={{ borderBottom: `1px solid ${border}`, backgroundColor: surface }}
            >
              <div className="flex items-center gap-3">
                <FileText className="w-4 h-4 shrink-0" style={{ color: accent }} />
                <span className="text-xs font-black uppercase tracking-widest" style={{ color: textSec }}>
                  Examination Result
                </span>
              </div>
              {/* Language switcher */}
              {isBilingualEnabled && (
                <div
                  className="flex items-center text-[11px] font-bold rounded-lg overflow-hidden"
                  style={{ border: `1px solid ${border}` }}
                >
                  <button
                    onClick={() => setActiveLang('en')}
                    className="px-3 py-1.5 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: activeLang === 'en' ? accent : 'transparent',
                      color: activeLang === 'en' ? '#000' : textSec,
                    }}
                  >EN</button>
                  <button
                    onClick={() => setActiveLang('hi')}
                    className="px-3 py-1.5 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: activeLang === 'hi' ? accent : 'transparent',
                      color: activeLang === 'hi' ? '#000' : textSec,
                    }}
                  >हिन्दी</button>
                </div>
              )}
            </div>

            {/* ── SCROLLABLE BODY ── */}
            <div className="flex-1 overflow-y-auto">
              <div className="max-w-[1150px] mx-auto px-4 sm:px-8 py-8 space-y-8">

                {/* ── SCORECARD HERO ── */}
                <div
                  className="rounded-2xl p-6 sm:p-8 space-y-5"
                  style={{ backgroundColor: surface, border: `1px solid ${border}` }}
                >
                  {/* Exam meta */}
                  <div className="space-y-1">
                    <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: textSec }}>
                      Examination Result
                    </p>
                    <h1 className="text-lg sm:text-xl font-black" style={{ color: text }}>
                      {quizInfo?.title || 'CBT Mock Examination'}
                    </h1>
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-semibold" style={{ color: textSec }}>
                      {secsTaken > 0 && <span>Time Taken: <strong style={{ color: text }} className="font-mono">{formatTime(secsTaken)}</strong></span>}
                    </div>
                  </div>

                  {/* Pass / Fail status badge & Purchase Offer Banner */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    {isInstantResultsEnabled && <div
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-black uppercase tracking-wider"
                      style={{
                        backgroundColor: passed ? successBg : errorBg,
                        border: `1.5px solid ${passed ? successBorder : errorBorder}`,
                        color: passed ? successText : errorText,
                      }}
                    >
                      {passed ? '✓ QUALIFIED' : '✕ NOT CLEARED'}
                    </div>}

                    <button
                      type="button"
                      onClick={() => setShowPurchaseModal(true)}
                      className="px-5 py-2.5 bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600 hover:from-amber-600 hover:to-amber-500 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl shadow-md flex items-center gap-2 cursor-pointer transition-all transform hover:scale-[1.02]"
                    >
                      <Sparkles className="w-4 h-4 fill-current text-slate-950" />
                      <span>Unlock 40+ Mock Test Series (₹449)</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Score progress bar or pending evaluation note */}
                  {!isInstantResultsEnabled ? (
                    <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 font-bold text-xs sm:text-sm">
                      📝 Test submitted successfully! The organizer has scheduled official score and merit rank publication after the exam window closes.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-end justify-between">
                        <div>
                          <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: textSec }}>YOUR SCORE</p>
                          <p className="text-3xl sm:text-4xl font-black mt-0.5" style={{ color: text }}>
                            {(Number(results?.score) || 0).toFixed(2)}
                            <span className="text-base font-bold ml-1" style={{ color: textSec }}>/ {results?.maxScore}</span>
                          </p>
                        </div>
                        <p className="text-2xl font-black font-mono" style={{ color: scorePercent >= 50 ? successText : errorText }}>
                          {scorePercent.toFixed(1)}%
                        </p>
                      </div>
                      <div className="h-2 w-full rounded-full overflow-hidden" style={{ backgroundColor: surface2 }}>
                        <div
                          className="h-2 rounded-full transition-all"
                          style={{
                            width: `${Math.min(scorePercent, 100)}%`,
                            backgroundColor: scorePercent >= 60 ? '#15803D' : scorePercent >= 40 ? accent : '#B91C1C',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Stats grid */}
                  {isInstantResultsEnabled && <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
                    {[
                      { label: 'Correct',      value: correctCount,      color: successText },
                      { label: 'Incorrect',    value: incorrectCount,    color: errorText },
                      { label: 'Unattempted',  value: unattemptedCount,  color: textSec },
                      { label: 'Accuracy',     value: `${accuracy.toFixed(1)}%`, color: text },
                      { label: 'Time Taken',   value: formatTime(secsTaken), color: text, mono: true },
                    ].map(s => (
                      <div
                        key={s.label}
                        className="text-center py-3 px-2 rounded-xl"
                        style={{ backgroundColor: surface2, border: `1px solid ${border}` }}
                      >
                        <p className="text-[9px] font-black uppercase tracking-widest mb-1" style={{ color: textSec }}>{s.label}</p>
                        <p className={`text-lg font-black ${s.mono ? 'font-mono' : ''}`} style={{ color: s.color }}>
                          {s.value}
                        </p>
                      </div>
                    ))}
                  </div>}
                </div>

                {resultExtra && results && resultExtra(results, { dark: cbtDark, bg, surface, text, textSec, border, accent })}

                {/* ── DETAILED SOLUTIONS (Controlled by SuperAdmin CMS) ── */}
                {isSolutionReviewEnabled ? (
                  <div className="space-y-3">
                    <h2 className="text-xs font-black uppercase tracking-widest" style={{ color: textSec }}>
                      Detailed Solutions
                    </h2>

                  {results?.details?.map((det: QuizDetail, i: number) => {
                    const isCorrect    = det.isCorrect;
                    const isSkipped    = !det.studentAnswer;
                    const statusColor  = isCorrect ? successText : isSkipped ? textSec : errorText;
                    const statusBg     = isCorrect ? successBg   : isSkipped ? surface2 : errorBg;
                    const statusBorder = isCorrect ? successBorder : isSkipped ? border : errorBorder;
                    const statusLabel  = isCorrect ? 'CORRECT' : isSkipped ? 'UNATTEMPTED' : 'INCORRECT';
                    const qText = activeLang === 'hi' && det.questionTextHi ? det.questionTextHi : det.questionText;
                    const explanation = activeLang === 'hi' && det.explanationHi ? det.explanationHi : det.explanation;

                    return (
                      <div
                        key={det.questionId}
                        className="rounded-xl overflow-hidden"
                        style={{ border: `1px solid ${border}` }}
                      >
                        {/* Question header row */}
                        <div
                          className="flex items-center justify-between px-5 py-3"
                          style={{ backgroundColor: surface2, borderBottom: `1px solid ${border}` }}
                        >
                          <span className="text-xs font-black uppercase" style={{ color: textSec }}>
                            Q{i + 1}
                          </span>
                          <span
                            className="text-[10px] font-black uppercase px-3 py-1 rounded-full"
                            style={{ backgroundColor: statusBg, border: `1px solid ${statusBorder}`, color: statusColor }}
                          >
                            {statusLabel}
                          </span>
                        </div>

                        {/* Question body */}
                        <div className="px-5 py-4 space-y-5" style={{ backgroundColor: bg }}>
                          {/* Question text — formatted & HTML aware */}
                          {(() => {
                            const { isHtml, formatted } = renderFormattedQuestionText(qText || '');
                            if (isHtml) {
                              return (
                                <div
                                  className={`leading-relaxed space-y-2 text-sm sm:text-base font-medium overflow-x-auto ${cbtDark ? 'cbt-dark' : 'cbt-light'}`}
                                  style={{ color: text, lineHeight: '1.7', wordBreak: 'break-word' }}
                                  dangerouslySetInnerHTML={{ __html: formatted }}
                                />
                              );
                            }
                            return (
                              <p
                                className="leading-relaxed text-sm sm:text-base font-medium"
                                style={{ color: text, lineHeight: '1.7', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
                              >
                                {qText}
                              </p>
                            );
                          })()}

                          {/* Question Attached Diagram (if present) */}
                          {Boolean(det.questionImageUrl || det.imageUrl) && (
                            <div className="my-2 p-2 bg-slate-100 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-white/10 flex justify-center max-w-md">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={det.questionImageUrl || det.imageUrl}
                                alt="Question Diagram"
                                className="max-h-56 max-w-full object-contain rounded-lg"
                              />
                            </div>
                          )}

                          {/* Options grid with HTML awareness if options present */}
                          {det.options && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                              {Object.entries(det.options)
                                .filter(([, optVal]) => Boolean(optVal))
                                .map(([optKey]) => {
                                  const optValEn = (det.options as Record<string, string>)?.[optKey] || '';
                                  const optValHi = (det.optionsHi as Record<string, string>)?.[optKey] || '';
                                  const rawOptText = activeLang === 'hi' && optValHi ? optValHi : optValEn;

                                  const isCorrectOpt = det.correctAnswer === optKey;
                                  const isUserSelect = det.studentAnswer === optKey;

                                  let cardStyle = 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400';
                                  if (isCorrectOpt) {
                                    cardStyle = 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-bold';
                                  } else if (isUserSelect && !isCorrectOpt) {
                                    cardStyle = 'bg-red-500/15 border-red-500 text-red-700 dark:text-red-300 font-bold';
                                  }

                                  const { isHtml: isOptHtml, formatted: formattedOpt } = renderFormattedQuestionText(rawOptText);

                                  return (
                                    <div
                                      key={optKey}
                                      className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs sm:text-sm transition-all ${cardStyle}`}
                                    >
                                      <div className="flex items-center gap-2.5">
                                        <span className={`w-6 h-6 rounded-lg flex items-center justify-center font-black text-[10px] shrink-0 ${
                                          isCorrectOpt ? 'bg-emerald-500 text-slate-950' : isUserSelect ? 'bg-red-500 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                        }`}>
                                          {optKey}
                                        </span>
                                        {isOptHtml ? (
                                          <span dangerouslySetInnerHTML={{ __html: formattedOpt }} />
                                        ) : (
                                          <span>{rawOptText}</span>
                                        )}
                                      </div>

                                      {isCorrectOpt && <span className="text-emerald-500 font-black text-sm shrink-0">✓</span>}
                                      {isUserSelect && !isCorrectOpt && <span className="text-red-500 font-black text-sm shrink-0">✕</span>}
                                    </div>
                                  );
                                })}
                            </div>
                          )}

                          {/* Answer summary comparison */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {/* Your answer */}
                            <div
                              className="px-4 py-3 rounded-xl space-y-1"
                              style={{
                                backgroundColor: isSkipped ? surface2 : isCorrect ? successBg : errorBg,
                                border: `1.5px solid ${isSkipped ? border : isCorrect ? successBorder : errorBorder}`,
                              }}
                            >
                              <p className="text-[9px] font-black uppercase tracking-widest" style={{ color: textSec }}>Your Answer</p>
                              <p className="text-lg font-black" style={{ color: isSkipped ? textSec : isCorrect ? successText : errorText }}>
                                {det.studentAnswer
                                  ? `${det.studentAnswer} ${isCorrect ? '✓' : '✕'}`
                                  : 'Not Attempted'}
                              </p>
                            </div>

                            {/* Correct answer */}
                            <div
                              className="px-4 py-3 rounded-xl space-y-1"
                              style={{ backgroundColor: successBg, border: `1.5px solid ${successBorder}` }}
                            >
                              <p className="text-[9px] font-black uppercase tracking-widest" style={{ color: textSec }}>Correct Answer</p>
                              <p className="text-lg font-black" style={{ color: successText }}>
                                {det.correctAnswer} ✓
                              </p>
                            </div>
                          </div>

                          {/* Explanation */}
                          {explanation && (
                            <div
                              className="rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs border"
                              style={{ backgroundColor: surface, borderColor: border }}
                            >
                              <div className="flex items-center gap-2 pb-2 border-b" style={{ borderColor: border }}>
                                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                                <p className="text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400">
                                  Explanation & Analysis
                                </p>
                              </div>
                              <FormattedExplanation content={explanation} isDark={cbtDark} />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div
                  className="p-8 rounded-3xl text-center space-y-3"
                  style={{ backgroundColor: surface, border: `1px solid ${border}` }}
                >
                  <Lock className="w-10 h-10 text-amber-500 mx-auto" />
                  <h3 className="font-heading font-black text-base" style={{ color: text }}>Detailed Solutions &amp; Answer Keys Reserved</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                    Detailed question-by-question explanations, correct answer keys, and model answers will be released once all test submissions close.
                  </p>
                </div>
              )}

                {/* ── BOTTOM ACTIONS ── */}
                <div
                  className="flex flex-col sm:flex-row gap-3 pt-4 pb-8"
                >
                  {isInstantResultsEnabled && hasLeaderboard && <button
                    onClick={loadLeaderboard}
                    className="flex-1 py-3.5 rounded-xl font-black text-xs uppercase tracking-widest cursor-pointer transition-colors"
                    style={{ border: `2px solid ${accent}`, color: accent, backgroundColor: 'transparent' }}
                  >
                    View Leaderboard
                  </button>}
                  <button
                    onClick={() => router.push(backHref)}
                    className="flex-1 py-3.5 rounded-xl font-black text-xs uppercase tracking-widest cursor-pointer transition-colors"
                    style={{ border: `2px solid ${border}`, color: textSec, backgroundColor: 'transparent' }}
                  >
                    {backLabel}
                  </button>
                  <button
                    onClick={() => router.push('/student/dashboard')}
                    className="flex-1 py-3.5 rounded-xl font-black text-xs uppercase tracking-widest cursor-pointer"
                    style={{ backgroundColor: text, color: bg }}
                  >
                    Exit to Dashboard
                  </button>
                </div>

              </div>
            </div>
          </div>
        );
      })()}

      {/* ── 6. LEADERBOARD SCREEN ── */}
      {quizState === 'leaderboard' && (() => {
        const bg      = cbtDark ? '#0B0B0B' : '#FFFFFF';
        const surface = cbtDark ? '#111111' : '#F8F8F8';
        const surface2= cbtDark ? '#181818' : '#F0F0F0';
        const text    = cbtDark ? '#FFFFFF'  : '#000000';
        const textSec = cbtDark ? '#D4D4D4'  : '#444444';
        const border  = cbtDark ? '#2A2A2A'  : '#E5E5E5';
        const accent  = '#F59E0B';
        const successText = cbtDark ? '#4ADE80' : '#15803D';
        const errorText   = cbtDark ? '#F87171' : '#B91C1C';

        // Identify current user
        const myEntry = leaderboard.find((item: LeaderboardEntry) => item.isMe);
        const myRank  = myEntry ? leaderboard.findIndex((item: LeaderboardEntry) => item.isMe) + 1 : null;
        const totalParticipants = leaderboard[0]?.totalParticipants ? Number(leaderboard[0].totalParticipants) : leaderboard.length;

        const medalColors: Record<number, { bg: string; text: string; label: string }> = {
          1: { bg: '#F59E0B', text: '#000', label: '🥇' },
          2: { bg: '#9CA3AF', text: '#000', label: '🥈' },
          3: { bg: '#CD7C2F', text: '#fff', label: '🥉' },
        };

        const getInitials = (name?: string) =>
          (name || 'User').split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase();

        const fmtTime = (secs: number) => {
          const m = Math.floor(secs / 60);
          const s = secs % 60;
          return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
        };

        // Build display rows: top 3 + current user (if not in top 3)
        const top3 = leaderboard.slice(0, 3);
        const showMyRow = myRank !== null && myRank > 3;
        const displayRows = top3;

        return (
          <div className="min-h-dvh w-full flex flex-col" style={{ backgroundColor: bg, color: text }}>

            {/* Header bar */}
            <div
              className="w-full px-5 py-3 flex items-center justify-between shrink-0"
              style={{ borderBottom: `1px solid ${border}`, backgroundColor: surface }}
            >
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4" style={{ color: accent }} />
                <span className="text-xs font-black uppercase tracking-widest" style={{ color: textSec }}>Official Quiz Leaderboard</span>
              </div>
              <button
                onClick={() => (results ? setQuizState('result') : loadMyResult())}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-black uppercase cursor-pointer"
                style={{ backgroundColor: text, color: bg }}
              >
                ← Back to Review
              </button>
            </div>

            {/* Scrollable body */}
            <div className="flex-1 overflow-y-auto">
              <div className="max-w-[1150px] mx-auto px-4 sm:px-8 py-8 space-y-6">

                {/* Hero */}
                <div className="text-center space-y-2 py-4">
                  <div className="text-4xl">🏆</div>
                  <h1 className="text-xl font-black uppercase tracking-wider" style={{ color: text }}>Official Quiz Leaderboard</h1>
                  <p className="text-sm" style={{ color: textSec }}>See how you performed among all test takers.</p>
                </div>

                {/* Stats cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    {
                      icon: Users, iconColor: 'text-indigo-500', label: 'Total Participants',
                      value: totalParticipants.toLocaleString('en-IN'),
                      sub: 'Students'
                    },
                    {
                      icon: Trophy, iconColor: 'text-amber-500', label: 'Your Rank',
                      value: myRank ? myRank.toLocaleString('en-IN') : '—',
                      sub: myRank ? `Out of ${totalParticipants.toLocaleString('en-IN')}` : 'Not ranked'
                    },
                    {
                      icon: Target, iconColor: 'text-emerald-500', label: 'Your Score',
                      value: myEntry ? `${(Number(myEntry.score) || 0).toFixed(2)} / ${myEntry.maxScore || results?.maxScore || '—'}` : (results ? `${(Number(results.score) || 0).toFixed(2)} / ${results.maxScore}` : '—'),
                      sub: myEntry ? `${myEntry.maxScore ? ((Number(myEntry.score) / Number(myEntry.maxScore)) * 100).toFixed(1) : (Number(results?.percentage) || 0).toFixed(1)}%` : `${(Number(results?.percentage) || 0).toFixed(1)}%`
                    },
                    {
                      icon: Timer, iconColor: 'text-blue-500', label: 'Time Taken',
                      value: fmtTime(Number(myEntry?.timeTakenSecs) || 0),
                      sub: 'MM:SS'
                    },
                  ].map(card => {
                    const Icon = card.icon;
                    return (
                      <div key={card.label} className="flex items-start gap-3 p-4 rounded-xl" style={{ backgroundColor: surface, border: `1px solid ${border}` }}>
                        <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                          <Icon className={`w-4 h-4 ${card.iconColor}`} />
                        </div>
                        <div>
                          <p className="text-[9px] font-black uppercase tracking-widest" style={{ color: textSec }}>{card.label}</p>
                          <p className="text-lg font-black mt-0.5" style={{ color: text }}>{card.value}</p>
                          <p className="text-[10px] font-semibold" style={{ color: textSec }}>{card.sub}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Leaderboard table */}
                <div className="rounded-xl overflow-hidden" style={{ border: `1px solid ${border}` }}>
                  {/* Table header */}
                  <div
                    className="grid text-[10px] font-black uppercase tracking-widest px-4 py-3"
                    style={{ backgroundColor: surface2, borderBottom: `1px solid ${border}`, color: textSec, gridTemplateColumns: '80px 1fr 140px 110px 110px' }}
                  >
                    <span>Rank</span>
                    <span>Student</span>
                    <span className="text-center">Score</span>
                    <span className="text-center">Marks %</span>
                    <span className="text-right">Time Taken</span>
                  </div>

                  {/* Top 3 rows */}
                  {displayRows.map((item: LeaderboardEntry, index: number) => {
                    const rank = index + 1;
                    const medal = medalColors[rank];
                    const maxSc = Number(item.maxScore) || Number(results?.maxScore) || 1;
                    const sc    = Number(item.score) || 0;
                    const acc   = maxSc > 0 ? (sc / maxSc) * 100 : 0;
                    const isMe  = item.isMe;
                    return (
                      <div
                        key={index}
                        className="grid items-center px-4 py-3.5"
                        style={{
                          gridTemplateColumns: '80px 1fr 140px 110px 110px',
                          borderBottom: `1px solid ${border}`,
                          backgroundColor: isMe ? (cbtDark ? 'rgba(245,158,11,0.08)' : '#FFFBEB') : bg,
                        }}
                      >
                        {/* Rank + medal */}
                        <div className="flex items-center gap-2">
                          {medal ? (
                            <span
                              className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-black"
                              style={{ backgroundColor: medal.bg, color: medal.text }}
                            >{rank}</span>
                          ) : (
                            <span className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-black" style={{ backgroundColor: surface2, color: textSec }}>{rank}</span>
                          )}
                        </div>
                        {/* Avatar + Name */}
                        <div className="flex items-center gap-3">
                          <div
                            className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-black shrink-0"
                            style={{ backgroundColor: isMe ? accent : surface2, color: isMe ? '#000' : textSec }}
                          >
                            {getInitials(item.fullName)}
                          </div>
                          <div>
                            <p className="text-sm font-bold" style={{ color: isMe ? accent : text }}>
                              {isMe ? 'You' : item.fullName}
                            </p>
                          </div>
                        </div>
                        {/* Score */}
                        <div className="text-center">
                          <p className="text-sm font-black" style={{ color: rank === 1 ? successText : text }}>{sc.toFixed(2)} / {maxSc}</p>
                          <p className="text-[10px]" style={{ color: textSec }}>{acc.toFixed(1)}%</p>
                        </div>
                        {/* Accuracy */}
                        <div className="text-center">
                          <p className="text-sm font-semibold" style={{ color: textSec }}>{acc.toFixed(1)}%</p>
                        </div>
                        {/* Time */}
                        <div className="text-right">
                          <p className="text-sm font-mono font-semibold" style={{ color: textSec }}>{fmtTime(Number(item.timeTakenSecs) || 0)}</p>
                        </div>
                      </div>
                    );
                  })}

                  {/* Separator + current user row if not in top 3 */}
                  {showMyRow && myEntry && (() => {
                    const maxSc = Number(myEntry.maxScore) || Number(results?.maxScore) || 1;
                    const sc    = Number(myEntry.score) || 0;
                    const acc   = maxSc > 0 ? (sc / maxSc) * 100 : 0;
                    return (
                      <>
                        <div className="flex items-center gap-2 px-4 py-2" style={{ borderTop: `1px dashed ${border}`, backgroundColor: surface2 }}>
                          <span className="text-[10px]" style={{ color: textSec }}>· · ·</span>
                        </div>
                        <div
                          className="grid items-center px-4 py-3.5"
                          style={{
                            gridTemplateColumns: '80px 1fr 140px 110px 110px',
                            backgroundColor: cbtDark ? 'rgba(245,158,11,0.08)' : '#FFFBEB',
                          }}
                        >
                          <div>
                            <span className="text-sm font-black" style={{ color: accent }}>{myRank}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-black shrink-0" style={{ backgroundColor: accent, color: '#000' }}>
                              {getInitials(myEntry.fullName)}
                            </div>
                            <div>
                              <p className="text-sm font-bold" style={{ color: accent }}>You</p>
                            </div>
                          </div>
                          <div className="text-center">
                            <p className="text-sm font-black" style={{ color: errorText }}>{sc.toFixed(2)} / {maxSc}</p>
                            <p className="text-[10px]" style={{ color: textSec }}>{acc.toFixed(1)}%</p>
                          </div>
                          <div className="text-center">
                            <p className="text-sm font-semibold" style={{ color: textSec }}>{acc.toFixed(1)}%</p>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-mono font-semibold" style={{ color: textSec }}>{fmtTime(Number(myEntry.timeTakenSecs) || 0)}</p>
                          </div>
                        </div>
                      </>
                    );
                  })()}

                  {/* Footer note */}
                  <div
                    className="flex items-center gap-2 px-4 py-3 text-[10px] font-semibold"
                    style={{ borderTop: `1px solid ${border}`, color: textSec, backgroundColor: surface }}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    Showing your position. Top 3 ranks and your rank are displayed.
                  </div>
                </div>

                {/* Info banner */}
                <div
                  className="flex items-start gap-2 px-4 py-3 rounded-xl text-xs font-medium"
                  style={{ backgroundColor: cbtDark ? 'rgba(245,158,11,0.06)' : '#FFFBEB', border: `1px solid ${cbtDark ? 'rgba(245,158,11,0.2)' : '#FDE68A'}`, color: textSec }}
                >
                  <span className="text-amber-500 shrink-0 mt-0.5">ℹ</span>
                  Leaderboard updates may take a few minutes. Scores are calculated as per the official marking scheme.
                </div>

                {/* Action button */}
                <div className="pb-8">
                  <button
                    onClick={() => router.push('/student/dashboard')}
                    className="w-full sm:w-auto px-8 py-3.5 rounded-xl font-black text-xs uppercase tracking-widest cursor-pointer"
                    style={{ backgroundColor: text, color: bg }}
                  >
                    Exit to Dashboard
                  </button>
                </div>

              </div>
            </div>
          </div>
        );
      })()}

      {/* ── 6. DEMO TEST COMPLETION PURCHASE MODAL ── */}
      {showPurchaseModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-[var(--card-bg)] border-2 border-amber-500/50 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl relative space-y-6 text-[var(--text-color)] overflow-hidden">
            
            {/* Top Banner Accent */}
            <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-amber-500 via-amber-400 to-amber-600" />

            {/* Close Button */}
            <button
              type="button"
              onClick={() => setShowPurchaseModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-100 rounded-full hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Header Badge & Title */}
            <div className="text-center space-y-2 pt-2">
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-500 text-xs font-black uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" /> Demo Test Completed
              </span>
              <h2 className="text-2xl sm:text-3xl font-heading font-black tracking-tight leading-tight">
                Unlock Full BPSC Test Series
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 max-w-sm mx-auto leading-relaxed">
                Take your BPSC Prelims prep to the next level with 40+ Full Mocks, Sectional Tests, Rank Radar & Detailed Solutions!
              </p>
            </div>

            {/* Feature Bullets */}
            <div className="space-y-3 bg-slate-900/60 dark:bg-slate-900/80 p-4 rounded-2xl border border-slate-800 text-xs font-bold">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>40 Micro Topic-Wise & Full-Length Mock Tests (3,200+ Questions)</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>Instant All India Rank & Performance Radar</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>Downloadable PDF Solutions & Extra Revision Notes</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>1 Year Validity (Online CBT & Patna Center Offline Access)</span>
              </div>
            </div>

            {/* Pricing Section */}
            <div className="flex items-center justify-between p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl">
              <div>
                <span className="text-[10px] font-black uppercase text-amber-500 tracking-wider">Special Discount Fee</span>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-black text-amber-500">₹ 449</span>
                  <span className="text-sm line-through text-slate-400">₹ 1,120</span>
                </div>
              </div>
              <span className="px-3 py-1 bg-amber-500 text-slate-950 font-black text-[10px] uppercase tracking-wider rounded-lg shadow-sm">
                60% OFF
              </span>
            </div>

            {/* Actions */}
            <div className="space-y-2.5">
              <Link
                href="/test-series"
                onClick={() => setShowPurchaseModal(false)}
                className="w-full py-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm uppercase tracking-wider rounded-2xl shadow-xl flex items-center justify-center gap-2 transition-all transform hover:scale-[1.01]"
              >
                <span>Purchase Full Test Series (₹449)</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <button
                type="button"
                onClick={() => setShowPurchaseModal(false)}
                className="w-full py-2 text-xs text-slate-400 hover:text-slate-200 font-bold transition-colors cursor-pointer"
              >
                Review My Demo Test Answers
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 5. AI WEBCAM PROCTORING (Active ONLY when enabled in Admin CMS) ── */}
      {isCameraProctoringEnabled && quizState === 'active' && (
        <ProctoringMonitor
          isActive={quizState === 'active'}
          maxViolations={3}
          isDark={cbtDark}
          onViolationAdded={(violation, totalCount) => {
            console.warn(`[Proctoring] Flag #${totalCount}: ${violation.title}`, violation);
          }}
          onAutoSubmitTriggered={(reason) => {
            console.warn(`[Proctoring Auto-Submit Triggered]:`, reason);
            executeFinalSubmit();
          }}
        />
      )}
    </div>
  );
}
