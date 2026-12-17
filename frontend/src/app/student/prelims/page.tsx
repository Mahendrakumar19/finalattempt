'use client';

import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Award, Timer, Layers, Clock,
  BookOpen, BarChart2, Play, RefreshCw, FileText, Lock
} from 'lucide-react';
import { testSeriesPath } from '@/utils/testSeriesSlug';
import { useAuth } from '@/hooks/useAuth';
import { useTranslation } from '@/context/LocaleContext';
import StudentPortalShell from '@/components/StudentPortalShell';
import { db, ExamData, TestSeriesItem } from '@/services/db';
import { getMyQuizAttempts, getMyEnrollments, getMyPurchasedTests } from '@/services/auth';
import PrelimsPdfList, { SeriesPdf } from '@/components/lms/PrelimsPdfList';

interface QuizItem {
  id: string;
  title: string;
  courseId?: string;
  testSeriesId?: string;
  seriesId?: string;
  description?: string;
  timeLimitMins?: number;
  passingScore?: number;
  isPublished?: boolean;
  seriesTitle?: string;
  maxMarks?: number;
  totalMaxMarks?: number;
  totalQuestions?: number | string;
  durationMinutes?: number;
  isFree?: boolean;
  sequence_number?: number;
  hasPdf?: boolean;
  /** Only PDFs, no online questions */
  pdfOnly?: boolean;
}

interface EnrollmentItem {
  id?: string;
  courseId?: string;
  canonicalCourseId?: string;
  testSeriesSlug?: string;
  slug?: string;
  series_id?: string;
  title?: string;
}

interface AttemptItem {
  id: string;
  quizId: string;
  quizTitle?: string;
  testSeriesTitle?: string;
  examName?: string;
  score: number;
  maxScore: number;
  passed: boolean;
  timeTakenSecs: number;
  submittedAt: string;
  /** The admin publishes scores later */
  resultsHidden?: boolean;
}

function StudentPrelims() {
  const { user, accessToken } = useAuth();
  const { t, locale } = useTranslation();
  const isHindi = locale === 'hi';
  const searchParams = useSearchParams();
  const tab = searchParams.get('tab') === 'pdf' ? 'pdf' : 'tests';

  const [exams, setExams] = useState<ExamData[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>('ALL');

  const [testSeriesList, setTestSeriesList] = useState<TestSeriesItem[]>([]);
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>(searchParams.get('series') || 'ALL');

  const [quizzes, setQuizzes] = useState<QuizItem[]>([]);
  const [materials, setMaterials] = useState<SeriesPdf[]>([]);
  const [loadingTests, setLoadingTests] = useState(true);

  const [enrolledCourseIds, setEnrolledCourseIds] = useState<Set<string>>(new Set());
  const [purchasedQuizIds, setPurchasedQuizIds] = useState<string[]>([]);

  const [attempts, setAttempts] = useState<AttemptItem[]>([]);
  const [loadingAttempts, setLoadingAttempts] = useState(true);
  const [cmsFlags, setCmsFlags] = useState<Record<string, unknown>>({});

  // Load Prelims Test Series PDF Materials (Question Papers & Explanations)
  useEffect(() => {
    let active = true;
    const loadMaterials = async () => {
      const targetIds = selectedSeriesId !== 'ALL'
        ? [selectedSeriesId]
        : testSeriesList.map((ts) => ts.id).filter(Boolean);
      if (targetIds.length === 0 || !accessToken) {
        if (active) setMaterials([]);
        return;
      }
      const backendBase = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
      try {
        const results = await Promise.all(
          targetIds.map((sid) =>
            fetch(`${backendBase}/api/test-series/${encodeURIComponent(sid)}/materials`, { headers: { Authorization: `Bearer ${accessToken}` } })
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          )
        );
        if (!active) return;
        const merged: SeriesPdf[] = [];
        results.forEach((res) => {
          if (res?.success && Array.isArray(res.data)) {
            merged.push(...res.data);
          }
        });
        setMaterials(merged);
      } catch {
        if (active) setMaterials([]);
      }
    };
    loadMaterials();
    return () => { active = false; };
  }, [selectedSeriesId, testSeriesList, accessToken]);

  // Load active student enrollments & entitlements
  useEffect(() => {
    let isMounted = true;
    const fetchEnrollments = async () => {
      const activeToken = accessToken || (typeof window !== 'undefined' ? localStorage.getItem('access_token') || localStorage.getItem('token') : null);
      if (!activeToken) {
        return;
      }
      try {
        const res = await getMyEnrollments(activeToken);
        const list: EnrollmentItem[] = Array.isArray(res) ? res : (res?.data && Array.isArray(res.data) ? res.data : []);
        if (list.length > 0 && isMounted) {
          const ids = new Set<string>();
          list.forEach((item: EnrollmentItem) => {
            if (item.courseId) ids.add(item.courseId);
            if (item.canonicalCourseId) ids.add(item.canonicalCourseId);
            if (item.testSeriesSlug) ids.add(item.testSeriesSlug);
            if (item.slug) ids.add(item.slug);
            if (item.id) ids.add(item.id);
            if (item.series_id) ids.add(item.series_id);
            if (item.title) ids.add(item.title.toLowerCase().trim());
          });
          setEnrolledCourseIds(ids);
        }
      } catch (err) {
        console.error('Error loading student enrollments:', err);
      }
    };
    fetchEnrollments();
    return () => {
      isMounted = false;
    };
  }, [accessToken]);

  // Load the tests that the student's packages and single purchases open
  useEffect(() => {
    if (!accessToken) return;
    let ignore = false;
    getMyPurchasedTests(accessToken)
      .then(res => { if (!ignore && res.success && res.data) setPurchasedQuizIds(res.data); })
      .catch(err => console.error('Error loading purchased tests:', err));
    return () => { ignore = true; };
  }, [accessToken]);

  const analytics = useMemo(() => {
    const scored = attempts.filter(a => !a.resultsHidden);
    const percents = scored.map(a => (a.maxScore > 0 ? (a.score / a.maxScore) * 100 : 0));
    const totalScore = scored.reduce((sum, a) => sum + a.score, 0);
    const totalMax = scored.reduce((sum, a) => sum + a.maxScore, 0);
    return {
      totalAttempts: attempts.length,
      hasScores: scored.length > 0,
      avgScore: scored.length ? totalScore / scored.length : 0,
      accuracy: totalMax > 0 ? (totalScore / totalMax) * 100 : 0,
      bestScore: Math.max(0, ...percents)
    };
  }, [attempts]);

  // Load Exam Hierarchy & Prelims Test Series (strictly exclude Mains)
  useEffect(() => {
    const loadHierarchy = async () => {
      try {
        const [series, settingsData] = await Promise.all([
          db.getTestSeries(false),
          db.getSettings().catch(() => null)
        ]);
        if (settingsData?.featureFlags) {
          setCmsFlags(settingsData.featureFlags);
        }
        const prelimsSeries = (series || []).filter(s => {
          const cat = (s.category || '').toLowerCase();
          const stage = (s.stageId || '').toLowerCase();
          const title = (s.title || '').toLowerCase();
          const isMains = cat.includes('mains') || stage.includes('mains') || title.includes('mains');
          const isPrelims = cat.includes('prelim') || stage.includes('prelim') || title.includes('prelim');
          // Include if explicitly prelims or default not-mains, but NEVER if it matches mains
          return !isMains && (isPrelims || !cat || cat.includes('test series'));
        });
        setTestSeriesList(prelimsSeries as TestSeriesItem[]);

        const exList = await db.getExamsHierarchy(false);
        if (exList && Array.isArray(exList)) {
          const validPrelimsExams = exList.filter(ex => {
            // For exams with stages, ensure a Prelims stage exists
            if (ex.hasStages && Array.isArray(ex.stages) && ex.stages.length > 0) {
              return ex.stages.some(st => 
                st.slug?.toLowerCase().includes('prelims') || 
                st.name?.toLowerCase().includes('prelims')
              );
            }
            // For stage-less exams, include if it contains Prelims test series
            const hasPrelimsSeries = prelimsSeries.some(s => s.examId === ex.id);
            return hasPrelimsSeries || ex.hasStages === false;
          });
          setExams(validPrelimsExams);
        }
      } catch (err) {
        console.error('Error loading hierarchy:', err);
      }
    };
    loadHierarchy();
  }, []);

  // Load Quizzes in parallel using Promise.all
  useEffect(() => {
    let ignore = false;
    const loadQuizzes = async () => {
      if (testSeriesList.length === 0) {
        setLoadingTests(false);
        return;
      }
      setLoadingTests(true);
      try {
        const seriesToFetch = selectedSeriesId !== 'ALL'
          ? testSeriesList.filter(s => s.id === selectedSeriesId)
          : testSeriesList;

        const results = await Promise.all(
          seriesToFetch.map(s => db.getTestSeriesQuizzes(s.id))
        );

        if (!ignore) {
          const allQuizzes: QuizItem[] = [];
          results.forEach((qList, idx) => {
            const currentSeries = seriesToFetch[idx];
            const seriesTitle = currentSeries?.title || 'Prelims Series';
            const seriesId = currentSeries?.id;
            qList.forEach((q: QuizItem) => {
              const calcMaxMarks = q.maxMarks || q.totalMaxMarks || (q.totalQuestions ? Number(q.totalQuestions) : 100);
              allQuizzes.push({
                ...q,
                courseId: q.courseId || seriesId,
                seriesTitle,
                maxMarks: calcMaxMarks,
                durationMinutes: q.durationMinutes || q.timeLimitMins || 120,
              });
            });
          });

          const uniqueQuizzes = Array.from(new Map(allQuizzes.map(q => [q.id, q])).values());
          setQuizzes(uniqueQuizzes);
        }
      } catch (err) {
        console.error('Error loading quizzes:', err);
      } finally {
        if (!ignore) setLoadingTests(false);
      }
    };
    loadQuizzes();
    return () => { ignore = true; };
  }, [selectedSeriesId, testSeriesList]);

  // Load Attempt History & Compute Real Analytics
  const loadAttempts = useCallback(async () => {
    if (!accessToken) return;
    setLoadingAttempts(true);
    try {
      const res = await getMyQuizAttempts(accessToken);
      if (res.success && res.data) {
        setAttempts(res.data);
      }
    } catch (err) {
      console.error('Error loading attempts:', err);
    } finally {
      setLoadingAttempts(false);
    }
  }, [accessToken]);

  useEffect(() => {
    let isMounted = true;
    if (!accessToken) {
      queueMicrotask(() => {
        if (isMounted) setLoadingAttempts(false);
      });
      return;
    }

    const fetchAttempts = async () => {
      try {
        const res = await getMyQuizAttempts(accessToken);
        if (isMounted && res.success && res.data) {
          setAttempts(res.data);
        }
      } catch (err) {
        console.error('Error loading attempts:', err);
      } finally {
        if (isMounted) {
          setLoadingAttempts(false);
        }
      }
    };

    fetchAttempts();

    return () => {
      isMounted = false;
    };
  }, [accessToken]);

  // Filter series by selected exam
  const filteredSeries = testSeriesList.filter(s => {
    if (selectedExamId === 'ALL') return true;
    return s.examId === selectedExamId;
  });

  // Whether the student may open a test, and where to buy it
  const accessOf = (quiz: QuizItem, idx: number) => {
    // Staff bypass: Admins, faculty, evaluators have full universal access
    const isStaff = user?.role === 'admin' || user?.role === 'faculty' || user?.role === 'evaluator';

    // Check if student has valid enrollment/entitlement for this test series or quiz
    const matchingSeries = testSeriesList.find(ts => 
      ts.id === quiz.courseId || 
      ts.slug === quiz.courseId || 
      quiz.testSeriesId === ts.id ||
      quiz.seriesId === ts.id
    );
    const isEnrolled = Boolean(
      isStaff ||
      enrolledCourseIds.has('all') ||
      (quiz.courseId && enrolledCourseIds.has(quiz.courseId)) ||
      (quiz.testSeriesId && enrolledCourseIds.has(quiz.testSeriesId)) ||
      (matchingSeries?.id && enrolledCourseIds.has(matchingSeries.id)) ||
      (matchingSeries?.slug && enrolledCourseIds.has(matchingSeries.slug)) ||
      (matchingSeries?.title && enrolledCourseIds.has(matchingSeries.title.toLowerCase().trim()))
    );

    const prelimsRequireEnrollment = cmsFlags.prelimsRequireEnrollment !== false;
    const prelimsFreeCount = cmsFlags.prelimsFreeTestsCount !== undefined ? Math.max(0, Number(cmsFlags.prelimsFreeTestsCount)) : 1;
    const seqNum = quiz.sequence_number || (idx + 1);
    const isFreeDemo = Boolean(quiz.isFree || (prelimsFreeCount > 0 && seqNum <= prelimsFreeCount));
    const hasAccess = !prelimsRequireEnrollment || isStaff || isEnrolled || purchasedQuizIds.includes(quiz.id) || isFreeDemo;

    const purchaseUrl = matchingSeries?.slug
      ? testSeriesPath(matchingSeries.slug)
      : (quiz.courseId ? testSeriesPath(quiz.courseId) : '/test-series');

    return { seqNum, isFreeDemo, hasAccess, purchaseUrl };
  };

  // A test without online questions is a PDF only, so it is not in the list of online tests
  const onlineTests = quizzes.filter(q => !q.pdfOnly);
  const testPdfs = quizzes
    .map((q, idx) => ({ q, access: accessOf(q, idx) }))
    .filter(({ q }) => q.hasPdf)
    .map(({ q, access }) => ({
      id: q.id,
      title: q.title,
      hasAccess: access.hasAccess || attempts.some(a => a.quizId === q.id),
      purchaseUrl: access.purchaseUrl
    }));
  const purchaseUrlOf = (seriesId: string) => testSeriesPath(testSeriesList.find(ts => ts.id === seriesId)?.slug || seriesId);

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainingSecs = secs % 60;
    return `${mins}m ${remainingSecs < 10 ? '0' : ''}${remainingSecs}s`;
  };

  return (
    <StudentPortalShell activeNav="prelims">
      <div className="min-h-screen bg-[var(--bg-color)] py-10 px-4 sm:px-6 lg:px-8 font-body space-y-10">
        
        {/* ── 1. HEADER BANNER ───────────────────────────────────────────────────── */}
        <div className="max-w-6xl mx-auto space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--card-border)] pb-8">
            <div className="space-y-1">
              <span className="px-3.5 py-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 rounded-full text-xs font-black uppercase tracking-widest inline-block">
                {t('prelims.subtitle')}
              </span>
              <h1 className="text-3xl sm:text-4xl font-heading font-black text-[var(--text-color)] tracking-tight">
                {t('prelims.title')}
              </h1>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="p-4 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center font-bold">
                  <BarChart2 className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total CBT Attempted</span>
                  <span className="text-base font-black text-[var(--text-color)]">{analytics.totalAttempts} Tests</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-6xl mx-auto space-y-8">
          
          {/* ── 2. REAL PERFORMANCE ANALYTICS SUMMARY CARDS ─────────────────────── */}
          {analytics.totalAttempts > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-5 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">{t('student.testsAttempted')}</span>
                <p className="text-2xl font-black text-[var(--text-color)]">{analytics.totalAttempts}</p>
              </div>

              <div className="p-5 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">{t('prelims.averageScore')}</span>
                <p className="text-2xl font-black text-amber-500">{analytics.hasScores ? <>{analytics.avgScore.toFixed(1)} <span className="text-xs text-slate-400 font-normal">{t('prelims.marks')}</span></> : '—'}</p>
              </div>

              <div className="p-5 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">{t('prelims.accuracy')}</span>
                <p className="text-2xl font-black text-indigo-500">{analytics.hasScores ? `${analytics.accuracy.toFixed(1)}%` : '—'}</p>
              </div>

              <div className="p-5 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">{t('prelims.bestScore')}</span>
                <p className={`text-2xl font-black ${analytics.bestScore >= 50 ? 'text-emerald-500' : 'text-amber-500'}`}>
                  {analytics.hasScores ? `${analytics.bestScore.toFixed(1)}%` : '—'}
                </p>
              </div>
            </div>
          )}

          {/* ── 3. EXAM FILTER TABS ────────────────────────────────────────────── */}
          <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-[var(--card-border)]">
            <span className="text-xs font-bold text-slate-400 uppercase mr-2 shrink-0">Filter Exam:</span>
            <button
              onClick={() => setSelectedExamId('ALL')}
              className={`px-4 py-2 text-xs font-extrabold rounded-xl border transition-all shrink-0 cursor-pointer ${
                selectedExamId === 'ALL'
                  ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-md'
                  : 'bg-[var(--card-bg)] text-slate-400 border-[var(--card-border)] hover:text-[var(--text-color)]'
              }`}
            >
              All Prelims Exams
            </button>
            {exams.map(ex => (
              <button
                key={ex.id}
                onClick={() => setSelectedExamId(ex.id)}
                className={`px-4 py-2 text-xs font-extrabold rounded-xl border transition-all shrink-0 cursor-pointer ${
                  selectedExamId === ex.id
                    ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-md'
                    : 'bg-[var(--card-bg)] text-slate-400 border-[var(--card-border)] hover:text-[var(--text-color)]'
                }`}
              >
                {ex.name}
              </button>
            ))}
          </div>

          {/* ── 4. PRELIMS TEST SERIES CARDS SELECTION ─────────────────────────── */}
          <div className="space-y-3">
            <h2 className="text-sm font-black uppercase text-amber-600 dark:text-amber-400 tracking-wider">
              Available Prelims Test Series ({filteredSeries.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              <button
                onClick={() => setSelectedSeriesId('ALL')}
                className={`p-4 text-left rounded-2xl border transition-all cursor-pointer ${
                  selectedSeriesId === 'ALL'
                    ? 'bg-amber-500/10 border-amber-500/50 text-[var(--text-color)] shadow-xs'
                    : 'bg-[var(--card-bg)] border-[var(--card-border)] text-slate-400 hover:border-amber-500/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-[var(--text-color)]">All Prelims Series</span>
                  <Layers className="w-4 h-4 text-amber-500" />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">Show CBT tests across all series</p>
              </button>

              {filteredSeries.map(ts => (
                <button
                  key={ts.id}
                  onClick={() => setSelectedSeriesId(ts.id)}
                  className={`p-4 text-left rounded-2xl border transition-all cursor-pointer ${
                    selectedSeriesId === ts.id
                      ? 'bg-amber-500/10 border-amber-500/50 text-[var(--text-color)] shadow-xs'
                      : 'bg-[var(--card-bg)] border-[var(--card-border)] text-slate-400 hover:border-amber-500/30'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-[var(--text-color)] truncate">{ts.title}</span>
                    <BookOpen className="w-4 h-4 text-amber-500 shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 truncate">
                    {ts.totalTests || 0} CBT Mock Papers
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* ── ONLINE TESTS | PDFS ────────────────────────────────────────────── */}
          <div role="tablist" className="flex gap-2 border-b border-[var(--card-border)]">
            {([
              ['tests', `${isHindi ? 'ऑनलाइन टेस्ट' : 'Online Tests'} (${onlineTests.length})`],
              ['pdf', `${isHindi ? 'PDF: प्रश्न पत्र और व्याख्या' : 'PDFs: Question Papers & Explanations'} (${materials.length + testPdfs.length})`]
            ] as const).map(([key, label]) => (
              <Link
                key={key}
                role="tab"
                aria-selected={tab === key}
                href={key === 'pdf' ? '/student/prelims?tab=pdf' : '/student/prelims'}
                scroll={false}
                className={`px-4 py-3 text-sm font-extrabold border-b-2 -mb-px transition-colors ${
                  tab === key ? 'border-amber-500 text-amber-600 dark:text-amber-400' : 'border-transparent text-slate-500 hover:text-[var(--text-color)]'
                }`}
              >
                {label}
              </Link>
            ))}
          </div>

          {tab === 'pdf' && (
            <PrelimsPdfList seriesPdfs={materials} testPdfs={testPdfs} purchaseUrlOf={purchaseUrlOf} accessToken={accessToken} />
          )}

          {tab === 'tests' && <>
          {/* ── 5. CBT MOCK TESTS LIST ─────────────────────────────────────────── */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-heading font-black text-[var(--text-color)]">
                Prelims CBT Practice Tests ({onlineTests.length})
              </h2>
              <span className="text-xs font-bold text-slate-400">
                Pattern: Multiple Choice Questions (MCQ)
              </span>
            </div>

            {loadingTests ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-44 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] animate-pulse" />
                ))}
              </div>
            ) : onlineTests.length === 0 ? (
              <div className="p-12 text-center bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl space-y-3">
                <FileText className="w-10 h-10 text-slate-400 mx-auto" />
                <h3 className="text-[var(--text-color)] font-bold text-base">{t('prelims.noTests')}</h3>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {onlineTests.map((quiz, idx) => {
                  const userAttempt = attempts.find(a => a.quizId === quiz.id);

                  const { seqNum, isFreeDemo, hasAccess, purchaseUrl } = accessOf(quiz, idx);

                  return (
                    <div
                      key={quiz.id || idx}
                      className={`p-6 bg-[var(--card-bg)] border ${
                        hasAccess ? 'border-[var(--card-border)] hover:border-amber-500/40' : 'border-amber-500/30 bg-amber-500/[0.02]'
                      } rounded-3xl transition-all shadow-xs space-y-4 flex flex-col justify-between`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded-full border border-amber-500/20 inline-block">
                              Prelims CBT Mock Test #{seqNum} {isFreeDemo ? '• Free Demo' : ''}
                            </span>
                            <h3 className="text-lg font-heading font-black text-[var(--text-color)] leading-snug">
                              {quiz.title}
                            </h3>
                          </div>

                          {userAttempt ? (
                            <span
                              className={`px-3 py-1 rounded-full text-[10px] font-black uppercase border shrink-0 ${
                                userAttempt.passed || userAttempt.resultsHidden
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                  : 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30'
                              }`}
                            >
                              {userAttempt.resultsHidden ? 'SUBMITTED' : userAttempt.passed ? 'PASSED' : 'ATTEMPTED'}
                            </span>
                          ) : !hasAccess ? (
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border bg-amber-500/10 text-amber-600 border-amber-500/30 shrink-0 flex items-center gap-1">
                              <Lock className="w-3 h-3" /> Locked
                            </span>
                          ) : null}
                        </div>

                        {quiz.description && (
                          <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                            {quiz.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-slate-400 pt-1">
                          <span className="flex items-center gap-1"><Timer className="w-3.5 h-3.5 text-amber-500" /> {quiz.timeLimitMins || 60} Mins</span>
                          <span>Pattern: CBT MCQ</span>
                        </div>

                        {/* Display user attempt score if completed */}
                        {userAttempt && (
                          <div className="p-3 bg-amber-500/5 border border-amber-500/20 rounded-2xl space-y-1 text-xs">
                            <div className="flex items-center justify-between font-black text-amber-600 dark:text-amber-400">
                              <span>{userAttempt.resultsHidden ? 'Score will be published later' : `Your Last Score: ${(Number(userAttempt.score) || 0).toFixed(2)} / ${userAttempt.maxScore} Marks`}</span>
                              <span>Time: {formatTime(userAttempt.timeTakenSecs)}</span>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="pt-4 border-t border-[var(--card-border)] flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold text-slate-400">
                          {userAttempt ? 'Completed' : !hasAccess ? 'Purchase Required' : 'Ready for CBT'}
                        </span>

                        {hasAccess || userAttempt ? (
                          <Link
                            href={`/student/course/cbt/quiz/${quiz.id}`}
                            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black rounded-xl transition-all shadow-md cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 fill-slate-950" />
                            {userAttempt ? 'View Submission' : t('prelims.startTest')}
                          </Link>
                        ) : (
                          <Link
                            href={purchaseUrl}
                            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 text-xs font-black rounded-xl transition-all shadow-md cursor-pointer"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            Unlock / Purchase Test Series
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── 6. ATTEMPT HISTORY SECTION ───────────────────────────────────────── */}
          <div className="space-y-4 pt-4">
            <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-3">
              <h2 className="text-lg font-heading font-black text-[var(--text-color)] flex items-center gap-2">
                <Clock className="w-5 h-5 text-amber-500" />
                <span>Prelims CBT Attempt History ({attempts.length})</span>
              </h2>

              <button
                onClick={loadAttempts}
                className="p-2 rounded-xl text-slate-400 hover:text-[var(--text-color)] hover:bg-slate-500/10 cursor-pointer"
                title="Refresh Attempts History"
              >
                <RefreshCw className={`w-4 h-4 ${loadingAttempts ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {loadingAttempts ? (
              <div className="p-8 text-center text-xs text-slate-400 font-bold space-y-2">
                <RefreshCw className="w-6 h-6 animate-spin mx-auto text-amber-500" />
                <p>Loading attempt records…</p>
              </div>
            ) : attempts.length === 0 ? (
              <div className="p-8 text-center space-y-3 bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl">
                <Award className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-500 font-medium">
                  No CBT test attempts submitted yet. Select a mock test above to start your first Prelims attempt.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {attempts.map((att) => (
                  <div
                    key={att.id}
                    className="p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold text-amber-500 uppercase">
                          {att.examName || 'Prelims Stage'}
                        </span>
                        <span className="text-[10px] text-slate-400">•</span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {new Date(att.submittedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <h4 className="font-heading font-extrabold text-sm text-[var(--text-color)]">
                        {att.quizTitle || 'Prelims Mock Test'}
                      </h4>
                    </div>

                    <div className="flex items-center gap-6">
                      <div>
                        <span className="text-[9px] font-bold text-slate-400 uppercase block">Score</span>
                        <span className="font-black text-amber-500 text-sm">{att.resultsHidden ? '—' : `${(Number(att.score) || 0).toFixed(2)} / ${att.maxScore}`}</span>
                      </div>

                      <div>
                        <span className="text-[9px] font-bold text-slate-400 uppercase block">Time Taken</span>
                        <span className="font-bold text-[var(--text-color)]">{formatTime(att.timeTakenSecs)}</span>
                      </div>

                      <span
                        className={`px-3 py-1 rounded-full text-[10px] font-black uppercase border shrink-0 ${
                          att.passed || att.resultsHidden
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                            : 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30'
                        }`}
                      >
                        {att.resultsHidden ? 'SUBMITTED' : att.passed ? 'PASSED' : 'ATTEMPTED'}
                      </span>

                      <Link
                        href={`/student/course/cbt/quiz/${att.quizId}`}
                        className="px-3.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-amber-500 hover:text-slate-950 font-bold rounded-xl text-xs transition-all text-center"
                      >
                        Review
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          </>}
        </div>
      </div>
    </StudentPortalShell>
  );
}

export default function StudentPrelimsPage() {
  return (
    <Suspense fallback={null}>
      <StudentPrelims />
    </Suspense>
  );
}
