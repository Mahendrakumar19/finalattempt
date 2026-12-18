'use client';

import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Play, FileText, Lock, CheckCircle2, BarChart2 } from 'lucide-react';
import { testSeriesPath } from '@/utils/testSeriesSlug';
import { useAuth } from '@/hooks/useAuth';
import { useTranslation } from '@/context/LocaleContext';
import StudentPortalShell from '@/components/StudentPortalShell';
import { db, TestSeriesItem } from '@/services/db';
import { getMyQuizAttempts, getMyEnrollments, getMyPurchasedTests } from '@/services/auth';
import { SeriesPdf } from '@/components/lms/PrelimsPdfList';
import QuizPdfLinks from '@/components/lms/QuizPdfLinks';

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
  // A link may name the series by id or by slug
  const requestedSeries = searchParams.get('series') || '';

  const [testSeriesList, setTestSeriesList] = useState<TestSeriesItem[]>([]);
  const [chosenSeriesId, setChosenSeriesId] = useState<string>('');

  const [quizzes, setQuizzes] = useState<QuizItem[]>([]);
  const [materials, setMaterials] = useState<SeriesPdf[]>([]);
  const [loadingTests, setLoadingTests] = useState(true);

  const [enrolledCourseIds, setEnrolledCourseIds] = useState<Set<string>>(new Set());
  const [purchasedQuizIds, setPurchasedQuizIds] = useState<string[]>([]);

  const [attempts, setAttempts] = useState<AttemptItem[]>([]);
  const [cmsFlags, setCmsFlags] = useState<Record<string, unknown>>({});

  const isStaff = user?.role === 'admin' || user?.role === 'faculty' || user?.role === 'evaluator';
  const ownsSeries = useCallback((ts: TestSeriesItem) => Boolean(
    enrolledCourseIds.has('all') ||
    enrolledCourseIds.has(ts.id) ||
    (ts.slug && enrolledCourseIds.has(ts.slug)) ||
    (ts.title && enrolledCourseIds.has(ts.title.toLowerCase().trim()))
  ), [enrolledCourseIds]);

  // The series on screen: the one picked, else the one the link names, else the first one the student owns
  const selectedSeriesId = useMemo(() => {
    if (chosenSeriesId) return chosenSeriesId;
    const named = testSeriesList.find(ts => ts.id === requestedSeries || ts.slug === requestedSeries);
    return (named || testSeriesList.find(ownsSeries) || testSeriesList[0])?.id || '';
  }, [chosenSeriesId, requestedSeries, testSeriesList, ownsSeries]);
  const selectedSeries = testSeriesList.find(ts => ts.id === selectedSeriesId);

  // Load Prelims Test Series PDF Materials (Question Papers & Explanations)
  useEffect(() => {
    let active = true;
    const loadMaterials = async () => {
      const targetIds = selectedSeriesId ? [selectedSeriesId] : [];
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
  }, [selectedSeriesId, accessToken]);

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
      if (!selectedSeriesId) {
        setQuizzes([]);
        setLoadingTests(testSeriesList.length > 0);
        return;
      }
      setLoadingTests(true);
      try {
        const seriesToFetch = testSeriesList.filter(s => s.id === selectedSeriesId);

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

  useEffect(() => {
    let isMounted = true;
    if (!accessToken) {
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
      }
    };

    fetchAttempts();

    return () => {
      isMounted = false;
    };
  }, [accessToken]);


  // Whether the student may open a test, and where to buy it
  const accessOf = (quiz: QuizItem, idx: number) => {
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

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainingSecs = secs % 60;
    return `${mins}m ${remainingSecs < 10 ? '0' : ''}${remainingSecs}s`;
  };

  const seriesOwned = Boolean(isStaff || (selectedSeries && ownsSeries(selectedSeries)));
  const purchaseUrl = selectedSeries ? testSeriesPath(selectedSeries.slug || selectedSeries.id) : '/test-series';
  const otherPdfs = materials.filter(m => m.seriesId === selectedSeriesId);
  const button = 'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition-colors whitespace-nowrap';

  return (
    <StudentPortalShell activeNav="prelims">
      <div className="min-h-screen bg-[var(--bg-color)] py-8 px-4 sm:px-6 lg:px-8 font-body">
        <div className="max-w-5xl mx-auto space-y-6">

          {/* Title, with a one-line summary of the student's attempts */}
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-heading font-black text-[var(--text-color)] tracking-tight">
              {t('prelims.title')}
            </h1>
            {analytics.totalAttempts > 0 && (
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
                <span className="inline-flex items-center gap-1.5"><BarChart2 className="w-4 h-4 text-amber-500" />{isHindi ? 'दिए गए टेस्ट' : 'Tests taken'}: <b className="text-[var(--text-color)]">{analytics.totalAttempts}</b></span>
                {analytics.hasScores && <>
                  <span>{isHindi ? 'औसत' : 'Average'}: <b className="text-[var(--text-color)]">{analytics.accuracy.toFixed(0)}%</b></span>
                  <span>{isHindi ? 'सबसे अच्छा' : 'Best'}: <b className="text-[var(--text-color)]">{analytics.bestScore.toFixed(0)}%</b></span>
                </>}
              </p>
            )}
          </div>

          {/* Which series: shown only when there is more than one */}
          {testSeriesList.length > 1 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-500">{isHindi ? 'टेस्ट सीरीज़ चुनें' : 'Choose your test series'}</p>
              <div className="flex flex-wrap gap-2">
                {testSeriesList.map(ts => {
                  const active = ts.id === selectedSeriesId;
                  return (
                    <button
                      key={ts.id}
                      type="button"
                      onClick={() => setChosenSeriesId(ts.id)}
                      aria-pressed={active}
                      className={`max-w-full px-4 py-2 rounded-xl border text-sm font-bold text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500 border-amber-500 text-slate-950'
                          : 'bg-[var(--card-bg)] border-[var(--card-border)] text-[var(--text-color)] hover:border-amber-500/50'
                      }`}
                    >
                      <span className="break-words">{ts.title}</span>
                      {(isStaff || ownsSeries(ts)) && !active && <CheckCircle2 className="inline w-3.5 h-3.5 ml-1.5 -mt-0.5 text-emerald-500" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* A series the student has not bought: one clear way to buy it */}
          {selectedSeries && !seriesOwned && !loadingTests && (
            <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-[var(--text-color)]">
                {isHindi
                  ? 'आपने यह सीरीज़ नहीं खरीदी है। अभी केवल फ्री टेस्ट खुले हैं।'
                  : 'You have not bought this series yet. Only the free tests are open.'}
              </p>
              <Link href={purchaseUrl} className={`${button} bg-amber-500 hover:bg-amber-600 text-slate-950`}>
                <Lock className="w-3.5 h-3.5" /> {isHindi ? 'सीरीज़ खरीदें' : 'Buy this series'}
              </Link>
            </div>
          )}

          {/* One row per test: everything about it in one place */}
          {loadingTests ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => <div key={i} className="h-20 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] animate-pulse" />)}
            </div>
          ) : quizzes.length === 0 && otherPdfs.length === 0 ? (
            <div className="p-12 text-center bg-[var(--card-bg)] border border-[var(--card-border)] rounded-2xl space-y-3">
              <FileText className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="text-[var(--text-color)] font-bold text-sm">{t('prelims.noTests')}</p>
            </div>
          ) : (
            <ol className="space-y-3">
              {quizzes.map((quiz, idx) => {
                const attempt = attempts.find(a => a.quizId === quiz.id);
                const { seqNum, isFreeDemo, hasAccess } = accessOf(quiz, idx);
                const open = hasAccess || Boolean(attempt);
                // An online test's PDFs open after it is submitted, so the button is shown only then
                const showPdf = quiz.hasPdf && open && (quiz.pdfOnly || Boolean(attempt));
                const details = [
                  quiz.pdfOnly ? (isHindi ? 'केवल PDF' : 'PDF only') : `${quiz.timeLimitMins || 60} ${isHindi ? 'मिनट' : 'min'}`,
                  isFreeDemo && !seriesOwned ? (isHindi ? 'फ्री' : 'Free') : '',
                ].filter(Boolean).join(' • ');

                let status: React.ReactNode;
                if (attempt) {
                  status = attempt.resultsHidden
                    ? <span className="text-emerald-600 dark:text-emerald-400">{isHindi ? 'सबमिट हो गया • रिज़ल्ट बाद में' : 'Submitted • result coming soon'}</span>
                    : <span className="text-emerald-600 dark:text-emerald-400">{isHindi ? 'स्कोर' : 'Score'}: <b>{(Number(attempt.score) || 0).toFixed(2)} / {attempt.maxScore}</b> • {formatTime(attempt.timeTakenSecs)}</span>;
                } else if (!open) {
                  status = <span className="inline-flex items-center gap-1 text-slate-500"><Lock className="w-3 h-3" />{isHindi ? 'बंद है' : 'Locked'}</span>;
                }

                return (
                  <li
                    key={quiz.id || idx}
                    className={`p-4 sm:p-5 rounded-2xl border bg-[var(--card-bg)] flex flex-col md:flex-row md:items-center gap-3 md:gap-5 ${
                      open ? 'border-[var(--card-border)]' : 'border-[var(--card-border)] opacity-75'
                    }`}
                  >
                    <span className="hidden sm:flex w-10 h-10 shrink-0 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 items-center justify-center text-sm font-black">
                      {seqNum}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="text-sm sm:text-base font-bold text-[var(--text-color)] break-words">
                        <span className="sm:hidden text-amber-600 dark:text-amber-400">{seqNum}. </span>{quiz.title}
                      </h3>
                      <p className="text-xs text-slate-500">{details}</p>
                      {status && <p className="text-xs font-semibold">{status}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 md:justify-end md:shrink-0">
                      {!quiz.pdfOnly && open && (
                        <Link
                          href={`/student/course/cbt/quiz/${quiz.id}`}
                          className={attempt
                            ? `${button} border border-[var(--card-border)] text-[var(--text-color)] hover:border-amber-500/50`
                            : `${button} bg-amber-500 hover:bg-amber-600 text-slate-950`}
                        >
                          {attempt ? (isHindi ? 'रिज़ल्ट देखें' : 'View result') : <><Play className="w-3.5 h-3.5 fill-slate-950" />{t('prelims.startTest')}</>}
                        </Link>
                      )}
                      {showPdf && <QuizPdfLinks quizId={quiz.id} accessToken={accessToken} />}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {/* PDFs of the series that belong to no single test */}
          {!loadingTests && otherPdfs.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-[var(--text-color)]">{isHindi ? 'इस सीरीज़ की अन्य PDF' : 'Other PDFs of this series'}</h2>
              <ul className="space-y-2">
                {otherPdfs.map(pdf => (
                  <li key={pdf.id} className="p-4 rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <FileText className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--text-color)] break-words">{pdf.title}</p>
                        <p className="text-xs text-slate-500">
                          {pdf.kind === 'explanation' ? (isHindi ? 'व्याख्या' : 'Explanation') : (isHindi ? 'प्रश्न पत्र' : 'Question paper')} • {pdf.language === 'hi' ? 'हिंदी' : 'English'}
                        </p>
                      </div>
                    </div>
                    {pdf.url ? (
                      <a href={pdf.url} target="_blank" rel="noopener noreferrer" className={`${button} bg-amber-500 hover:bg-amber-600 text-slate-950`}>
                        {isHindi ? 'PDF देखें' : 'View PDF'}
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500"><Lock className="w-3 h-3" />{isHindi ? 'बंद है' : 'Locked'}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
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
