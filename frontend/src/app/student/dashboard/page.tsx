'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  BookOpen, FileText,
  Award, Play,
  ChevronRight,
  Lock,
  Sun, Moon, Download, Receipt,
  Package, PenLine, CalendarClock
} from 'lucide-react';

import { testSeriesPath } from '@/utils/testSeriesSlug';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/context/ThemeContext';
import { useTranslation } from '@/context/LocaleContext';
import { getMyEnrollments, getCourseQuizzes, getMyPackages, getMyQuizAttempts, getMyMainsSubmissions, PurchasedPackage } from '@/services/auth';
import MyPackages from '@/components/lms/MyPackages';
import MyInstallments from '@/components/lms/MyInstallments';
import StudentIdCard from '@/components/lms/StudentIdCard';
import DashboardPracticeCard from '@/components/practice/DashboardPracticeCard';
import MentorshipChat from '@/components/lms/MentorshipChat';
import PerformanceAnalytics from '@/components/lms/PerformanceAnalytics';
import StudentPortalShell from '@/components/StudentPortalShell';
import { generateTaxInvoicePdf } from '@/utils/invoiceGenerator';
import { generateCourseCertificatePdf } from '@/utils/certificateGenerator';
import { db } from '@/services/db';

const getDashBackendUrl = () => {
  if (process.env.NEXT_PUBLIC_BACKEND_URL) return process.env.NEXT_PUBLIC_BACKEND_URL;
  if (typeof window !== 'undefined') return `http://${window.location.hostname || 'localhost'}:5000`;
  return 'http://127.0.0.1:5000';
};

type DashTab = 'Dashboard' | 'My Courses' | 'Performance' | 'Tests' | 'Notes' | 'Mentor Connect' | 'Certificates';

interface Enrollment {
  courseId: string;
  title: string;
  category: string;
  thumbnailUrl?: string;
  duration?: string;
  enrolledAt: string;
  amountPaid?: number;
  paymentOrderId?: string;
  paymentId?: string;
  testSeriesSlug?: string;
  completedLessons?: number;
  totalLessons?: number;
  completionPercentage?: number;
}

interface QuizEntry {
  id: string;
  title: string;
  description?: string;
  instructions?: string;
  timeLimitMins?: number;
  [key: string]: unknown;
}

interface CourseQuizItem {
  quiz: QuizEntry;
  courseTitle: string;
  courseId: string;
  slug?: string;
}

function StudentDashboardContent() {
  const { user, accessToken, isLoading, requireAuth } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { t } = useTranslation();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<DashTab>('Dashboard');
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [loadingEnrollments, setLoadingEnrollments] = useState(true);
  const [packages, setPackages] = useState<PurchasedPackage[]>([]);
  const [allQuizzes, setAllQuizzes] = useState<CourseQuizItem[]>([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(false);

  // Sync searchParams ?tab=... to activeTab
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam) {
      const decodedTab = tabParam.replace(/\+/g, ' ');
      const validTabs: DashTab[] = ['Dashboard', 'My Courses', 'Performance', 'Tests', 'Notes', 'Mentor Connect', 'Certificates'];
      if (validTabs.includes(decodedTab as DashTab)) {
        queueMicrotask(() => setActiveTab(decodedTab as DashTab));
      }
    } else {
      queueMicrotask(() => setActiveTab('Dashboard'));
    }
  }, [searchParams]);

  // Authentication guard
  useEffect(() => {
    requireAuth('/auth/login/student');
  }, [requireAuth, isLoading]);

  // Saved payment receipts (fixed receipt number + exact amount, issued by the server after payment)
  const [receipts, setReceipts] = useState<Array<{ receiptNumber: string; orderId: string; itemId: string; amountPaise: number; paidAt: string }>>([]);
  useEffect(() => {
    if (!accessToken) return;
    let ignore = false;
    fetch(`${getDashBackendUrl()}/api/receipts/my`, { headers: { Authorization: `Bearer ${accessToken}` }, credentials: 'include' })
      .then(r => r.json())
      .then(json => { if (!ignore && json?.success && Array.isArray(json.data)) setReceipts(json.data); })
      .catch(() => {});
    return () => { ignore = true; };
  }, [accessToken]);

  const downloadSavedReceipt = async (receiptNumber: string) => {
    const r = await fetch(`${getDashBackendUrl()}/api/receipts/${encodeURIComponent(receiptNumber)}.pdf`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      credentials: 'include',
    });
    if (!r.ok) throw new Error('Receipt download failed');
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = `${receiptNumber}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  // Real numbers for the stat boxes (null = not loaded / not available)
  const [attemptCount, setAttemptCount] = useState<number | null>(null);
  const [mainsCopies, setMainsCopies] = useState<{ total: number; evaluated: number } | null>(null);
  // Exam countdown set by the admin (System Rules); hidden when not set or the date has passed
  const [examCountdown, setExamCountdown] = useState<{ label: string; date: string } | null>(null);
  const [countdownDays, setCountdownDays] = useState<number | null>(null);
  useEffect(() => {
    if (!accessToken) return;
    let ignore = false;
    getMyQuizAttempts(accessToken)
      .then(res => { if (!ignore && res.success && Array.isArray(res.data)) setAttemptCount(res.data.length); })
      .catch(() => {});
    getMyMainsSubmissions(accessToken)
      .then(res => {
        if (ignore || !res.success || !Array.isArray(res.data)) return;
        setMainsCopies({ total: res.data.length, evaluated: res.data.filter((x: { status?: string }) => x?.status === 'Evaluated').length });
      })
      .catch(() => {});
    db.getSettings()
      .then(st => {
        const c = (st?.featureFlags as Record<string, unknown> | undefined)?.examCountdown as { label?: string; date?: string } | undefined;
        if (ignore || !c?.label || !c?.date) return;
        const ms = new Date(`${c.date}T00:00:00+05:30`).getTime() - Date.now();
        if (ms > 0) {
          setExamCountdown({ label: c.label, date: c.date });
          setCountdownDays(Math.ceil(ms / 86400000));
        }
      })
      .catch(() => {});
    return () => { ignore = true; };
  }, [accessToken]);

  // Fetch the test series packages the student owns
  useEffect(() => {
    if (!accessToken) return;
    let ignore = false;
    getMyPackages(accessToken)
      .then(res => { if (!ignore && res.success && res.data) setPackages(res.data); })
      .catch(err => console.error('Error loading packages:', err));
    return () => { ignore = true; };
  }, [accessToken]);

  // Fetch enrollments and test series quizzes from backend / DB
  useEffect(() => {
    if (!accessToken) return;

    const load = async () => {
      setLoadingEnrollments(true);
      setLoadingQuizzes(true);

      let fetchedCourseQuizzes: CourseQuizItem[] = [];
      const res = await getMyEnrollments(accessToken);
      setLoadingEnrollments(false);

      if (res.success && res.data) {
        const rawList = res.data as Enrollment[];
        // Deduplicate enrollments by canonical courseId or normalized title
        const dedupeMap = new Map<string, Enrollment>();
        rawList.forEach((e: Enrollment) => {
          const titleKey = (e.title || '').trim().toLowerCase();
          const idKey = (e.courseId || '').trim().toLowerCase();
          const key = titleKey || idKey;
          if (!dedupeMap.has(key)) {
            dedupeMap.set(key, e);
          } else {
            const existing = dedupeMap.get(key)!;
            if ((e.completionPercentage || 0) > (existing.completionPercentage || 0)) {
              dedupeMap.set(key, { ...existing, ...e });
            }
          }
        });
        const uniqueList = Array.from(dedupeMap.values());

        setEnrollments(uniqueList);
        const quizResults = await Promise.all(
          uniqueList.map(async (e: Enrollment) => {
            const qRes = await getCourseQuizzes(e.courseId, accessToken);
            if (qRes.success && qRes.data && qRes.data.length > 0) {
              return (qRes.data as QuizEntry[]).map((quiz: QuizEntry) => ({ quiz, courseTitle: e.title, courseId: e.courseId }));
            }
            return [];
          })
        );
        fetchedCourseQuizzes = quizResults.flat();
      }

      // Also fetch active Test Series Mocks from db
      try {
        const testSeriesList = await db.getTestSeries(true);
        if (testSeriesList && testSeriesList.length > 0) {
          const tsQuizResults = await Promise.all(
            testSeriesList.map(async (ts) => {
              const qList = await db.getTestSeriesQuizzes(ts.id);
              if (qList && qList.length > 0) {
                return (qList as QuizEntry[]).map((quiz: QuizEntry) => ({
                  quiz,
                  courseTitle: ts.title,
                  courseId: ts.id,
                  slug: ts.slug
                }));
              }
              return [];
            })
          );
          fetchedCourseQuizzes = [...fetchedCourseQuizzes, ...tsQuizResults.flat()];
        }
      } catch (err) {
        console.error('Error fetching test series for student dashboard:', err);
      }

      setAllQuizzes(fetchedCourseQuizzes);
      setLoadingQuizzes(false);
    };
    load();
  }, [accessToken]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0A0B0E] flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="w-10 h-10 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-gray-400 text-xs font-bold uppercase tracking-wider">{t('student.verifyingSession')}</p>
        </div>
      </div>
    );
  }

  const isTestSeriesItem = (e: Enrollment) => {
    // If it has lessons or is an LMS course ID, it is definitely a lecture course!
    if ((Number(e.totalLessons) || 0) > 0) return false;
    if (e.courseId?.startsWith('c-') || e.courseId?.startsWith('course-')) return false;
    if (e.testSeriesSlug) return true;
    if (e.courseId?.startsWith('ts-') || e.courseId?.startsWith('bpsc-test-series') || e.courseId?.startsWith('bpsc-prelims-pyq') || e.courseId?.includes('test-series')) return true;
    const cat = (e.category || '').toLowerCase();
    const title = (e.title || '').toLowerCase();
    return cat.includes('test series') || title.includes('test series') || title.includes('testing test');
  };

  const lectureCourses = enrollments.filter(e => !isTestSeriesItem(e));
  const activeCourse = lectureCourses[0] || null;

  const stats = [
    { label: t('student.coursesEnrolled'), value: lectureCourses.length, icon: BookOpen },
    { label: 'Test Series Packages', value: packages.length, icon: Package },
    { label: t('student.testsAttempted'), value: attemptCount ?? '—', icon: FileText },
    { label: 'Mains Copies Checked', value: mainsCopies ? `${mainsCopies.evaluated}/${mainsCopies.total}` : '—', icon: PenLine },
  ];


  const activeNavKey = activeTab === 'My Courses' ? 'courses' : activeTab === 'Mentor Connect' ? 'mentor' : activeTab === 'Performance' ? 'performance' : activeTab === 'Certificates' ? 'certificates' : 'dashboard';

  return (
    <StudentPortalShell activeNav={activeNavKey}>
      <div className="flex-1 overflow-y-auto">
        
        {/* Top Bar Header (Gemini UI Redesign) */}
        <header className="sticky top-0 z-20 bg-white dark:bg-[#080C14] backdrop-blur-xl border-b border-gray-200 dark:border-white/10 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-gray-950 dark:text-white font-extrabold text-lg sm:text-xl tracking-tight flex items-center gap-1.5">
              <span>{activeTab === 'Dashboard' ? `${new Date().getHours() < 12 ? 'Good Morning' : new Date().getHours() < 17 ? 'Good Afternoon' : 'Good Evening'}, ${user?.fullName ? user.fullName.split(' ')[0] : 'Aspirant'}` : activeTab}</span>
              {activeTab === 'Dashboard' && <span className="inline-block">👋</span>}
            </h1>
            {activeTab === 'Dashboard' && (
              <p className="text-gray-600 dark:text-gray-300 text-xs mt-0.5 font-semibold flex flex-wrap items-center gap-2">
                <span>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
                {user?.rollNumber && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/30 font-black tracking-wide">
                    Roll No: {user.rollNumber}
                  </span>
                )}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Exam countdown (only when the admin has set a future exam date) */}
            {activeTab === 'Dashboard' && examCountdown && countdownDays !== null && (
              <div className="hidden sm:flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#F28C00]/10 border border-[#F28C00]/30 text-xs font-semibold text-gray-800 dark:text-gray-200">
                <CalendarClock className="w-4 h-4 text-[#F28C00]" />
                <span>{examCountdown.label}: <strong className="text-[#C46F00] dark:text-[#F28C00] font-extrabold">{countdownDays} {countdownDays === 1 ? 'day' : 'days'} left</strong></span>
              </div>
            )}

            {/* Light / Dark Mode Toggle */}
            <button 
              onClick={toggleTheme}
              className="p-2.5 rounded-2xl bg-gray-50 hover:bg-gray-100 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] border border-gray-200 dark:border-white/10 text-gray-900 dark:text-white shadow-xs transition-all cursor-pointer"
              aria-label="Toggle Theme"
              title="Toggle Light/Dark Theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-gray-800" />}
            </button>
          </div>
        </header>

        <div className="p-4 sm:p-6 max-w-7xl">

          {/* ── Dashboard Tab ── */}
          {activeTab === 'Dashboard' && (
            <div className="space-y-6">

              {/* Continue learning — only for a real lecture course, with its real progress */}
              {activeCourse && (
                <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0C1220] via-[#111a2e] to-[#0F172A] border border-white/10 p-5 sm:p-7 text-white shadow-xl">
                  <div className="absolute -top-10 right-10 w-16 h-[140%] bg-[#F28C00] rotate-[25deg] opacity-90 pointer-events-none" />
                  <div className="absolute -top-10 right-0 w-6 h-[140%] bg-[#8B1A2B] rotate-[25deg] pointer-events-none" />
                  <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5 md:pr-28">
                    <div className="flex items-start gap-4 min-w-0">
                      <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#F28C00] flex items-center justify-center shrink-0 shadow-lg shadow-[#F28C00]/30">
                        <Play className="w-5 h-5 fill-[#0C1220] text-[#0C1220] ml-0.5" />
                      </div>
                      <div className="space-y-1.5 min-w-0">
                        <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[#F28C00] font-black text-[10px] tracking-wider uppercase">
                          Continue Learning
                        </span>
                        <h2 className="text-white font-extrabold text-base sm:text-lg lg:text-xl leading-snug line-clamp-2">{activeCourse.title}</h2>
                        <div className="flex items-center gap-3 pt-1">
                          <div className="w-32 sm:w-48 h-2 rounded-full bg-white/15 overflow-hidden">
                            <div className="h-full bg-[#F28C00] rounded-full transition-all duration-500" style={{ width: `${Math.min(100, Math.max(0, activeCourse.completionPercentage || 0))}%` }} />
                          </div>
                          <span className="text-white font-black text-xs">{activeCourse.completionPercentage || 0}% complete</span>
                        </div>
                      </div>
                    </div>
                    <Link
                      href={`/student/course/${activeCourse.courseId}`}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-[#F28C00] hover:bg-[#ff9d1a] text-[#0C1220] font-extrabold text-xs shadow-lg shadow-[#F28C00]/30 transition-all shrink-0 self-start md:self-center"
                    >
                      <span>{(activeCourse.completionPercentage || 0) > 0 ? 'Resume' : 'Start'}</span>
                      <ChevronRight className="w-4 h-4 stroke-[3]" />
                    </Link>
                  </div>
                </div>
              )}

              {/* Stats — real numbers only */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {stats.map(s => (
                  <div key={s.label} className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0F172A] border border-gray-200 dark:border-white/10 flex flex-col justify-between">
                    <div className="w-9 h-9 rounded-xl bg-[#F28C00]/10 border border-[#F28C00]/25 flex items-center justify-center mb-3">
                      <s.icon className="w-5 h-5 text-[#C46F00] dark:text-[#F28C00]" />
                    </div>
                    <p className="text-2xl sm:text-3xl font-black text-gray-950 dark:text-white">{s.value}</p>
                    <p className="text-gray-600 dark:text-gray-300 text-xs mt-1 font-bold leading-snug break-words">{s.label}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                {/* Main column: my courses + my test series */}
                <div className="lg:col-span-2 space-y-6 min-w-0">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-gray-950 dark:text-white font-extrabold text-base sm:text-lg">{t('student.myEnrolledCourses')}</h2>
                      {lectureCourses.length > 0 && (
                        <button onClick={() => setActiveTab('My Courses')} className="text-[#C46F00] dark:text-[#F28C00] text-xs hover:underline font-bold cursor-pointer">View all →</button>
                      )}
                    </div>

                    {loadingEnrollments ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {[1, 2].map(i => (
                          <div key={i} className="h-24 rounded-2xl bg-white dark:bg-[#0F172A] border border-gray-200 dark:border-white/10 animate-pulse" />
                        ))}
                      </div>
                    ) : lectureCourses.length === 0 ? (
                      <div className="p-8 rounded-2xl bg-white dark:bg-[#0F172A] border border-gray-200 dark:border-white/10 text-center">
                        <BookOpen className="w-10 h-10 text-gray-400 mx-auto mb-3" />
                        <h3 className="text-gray-900 dark:text-white font-bold text-sm mb-1">{t('student.noCoursesYet')}</h3>
                        <p className="text-gray-600 dark:text-gray-300 text-xs mb-4 font-medium">{t('student.noCoursesDesc')}</p>
                        <Link href="/courses" className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#F28C00] text-[#0C1220] text-xs font-extrabold rounded-xl hover:bg-[#ff9d1a] transition-colors">
                          <BookOpen className="w-3.5 h-3.5" />
                          {t('student.exploreCourses')}
                        </Link>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {lectureCourses.map(e => (
                          <Link
                            key={e.courseId}
                            href={`/student/course/${e.courseId}`}
                            className="group p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#0F172A] border border-gray-200 dark:border-white/10 hover:border-[#F28C00] transition-all"
                          >
                            <div className="flex items-start gap-3">
                              <div className="w-11 h-11 rounded-xl bg-[#0C1220] dark:bg-white/10 flex items-center justify-center shrink-0">
                                <BookOpen className="w-5 h-5 text-[#F28C00]" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <h3 className="text-gray-950 dark:text-white text-sm font-bold truncate group-hover:text-[#C46F00] dark:group-hover:text-[#F28C00] transition-colors">{e.title}</h3>
                                <p className="text-gray-600 dark:text-gray-300 text-xs mt-0.5 font-medium">{e.category}{e.duration ? ` · ${e.duration}` : ''}</p>
                                <div className="mt-2.5">
                                  <div className="flex justify-between text-xs text-gray-700 dark:text-gray-300 font-semibold mb-1">
                                    <span>Progress</span>
                                    <span className="font-bold text-[#C46F00] dark:text-[#F28C00]">{e.completionPercentage || 0}%</span>
                                  </div>
                                  <div className="h-2 bg-gray-200 dark:bg-white/10 rounded-full overflow-hidden">
                                    <div className="h-2 bg-[#F28C00] rounded-full transition-all" style={{ width: `${Math.min(100, Math.max(0, e.completionPercentage || 0))}%` }} />
                                  </div>
                                </div>
                              </div>
                              <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-[#F28C00] transition-colors shrink-0 mt-1" />
                            </div>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>

                  <MyPackages packages={packages} />
                </div>

                {/* Side column: ID card + installments */}
                <aside className="space-y-6 min-w-0">
                  <StudentIdCard accessToken={accessToken} compact />
                  <DashboardPracticeCard accessToken={accessToken} />
                  {accessToken && <MyInstallments accessToken={accessToken} user={user} />}
                </aside>
              </div>
            </div>
          )}

          {/* ── My Courses Tab ── */}
          {activeTab === 'My Courses' && (
            <div className="space-y-8">
              <MyPackages packages={packages} />
              {(() => {
                const lectureCourses = enrollments.filter(e => !isTestSeriesItem(e));
                // A series that is listed above as a package is not repeated here
                const displayCourses = lectureCourses.length > 0 ? lectureCourses : enrollments.filter(e => !packages.some(p => p.seriesId === e.courseId));

                if (loadingEnrollments) {
                  return (
                    <div className="space-y-3">
                      {[1, 2, 3].map(i => (
                        <div key={i} className="h-24 rounded-2xl bg-white/[0.04] border border-white/[0.06] animate-pulse" />
                      ))}
                    </div>
                  );
                }

                if (displayCourses.length === 0 && packages.length > 0) return null;

                if (displayCourses.length === 0) {
                  return (
                    <div className="p-8 sm:p-12 rounded-2xl bg-white dark:bg-[#15171E] border border-gray-200 dark:border-white/10 text-center shadow-xs">
                      <Lock className="w-12 h-12 text-gray-400 dark:text-gray-500 mx-auto mb-4" />
                      <h3 className="text-gray-950 dark:text-white font-extrabold text-base mb-2">{t('student.noEnrolledCourses')}</h3>
                      <p className="text-gray-600 dark:text-gray-300 text-sm mb-6 font-medium">{t('student.noEnrolledDesc')}</p>
                      <Link href="/courses" className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-sm font-bold rounded-xl hover:from-blue-500 hover:to-indigo-500 transition-all shadow-md">
                        <BookOpen className="w-4 h-4" />
                        {t('student.browseBPSCPrograms')}
                      </Link>
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {displayCourses.map(e => (
                      <Link
                        key={e.courseId}
                        href={e.testSeriesSlug ? `/student/prelims?series=${e.testSeriesSlug}` : `/student/course/${e.courseId}`}
                        className="group p-5 rounded-2xl bg-white dark:bg-[#15171E] border border-gray-200 dark:border-white/10 hover:border-blue-500 shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
                      >
                        <div className="flex items-start gap-4">
                          <div className="w-14 h-14 rounded-2xl overflow-hidden shrink-0 shadow-md bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white">
                            {e.thumbnailUrl ? (
                              <img
                                src={e.thumbnailUrl}
                                alt={e.title}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <span className="font-extrabold text-base tracking-wider">
                                {e.title?.slice(0, 2).toUpperCase() || 'FA'}
                              </span>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <h3 className="text-gray-950 dark:text-white font-bold text-sm mb-1 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors line-clamp-1">{e.title}</h3>
                            <p className="text-gray-600 dark:text-gray-300 text-xs mb-3 font-medium">{e.category} · Enrolled {new Date(e.enrolledAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</p>
                            <div>
                              <div className="flex justify-between text-xs text-gray-700 dark:text-gray-300 font-semibold mb-1">
                                <span>Progress</span>
                                <span className="font-bold text-blue-600 dark:text-blue-400">{Math.min(100, Math.max(0, e.completionPercentage || 0))}%</span>
                              </div>
                              <div className="h-2 bg-gray-200 dark:bg-neutral-800 rounded-full overflow-hidden">
                                <div
                                  className="h-2 bg-gradient-to-r from-blue-600 to-indigo-600 rounded-full transition-all"
                                  style={{ width: `${Math.min(100, Math.max(0, e.completionPercentage || 0))}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="mt-4 flex items-center gap-2">
                          <div className="flex-1 px-3 py-2 rounded-xl bg-blue-600/10 border border-blue-500/20 text-center group-hover:bg-blue-600 transition-colors">
                            <p className="text-blue-600 dark:text-blue-400 group-hover:text-white text-xs font-bold transition-colors">Continue Study →</p>
                          </div>
                          <button
                            type="button"
                            onClick={async (ev) => {
                              ev.preventDefault();
                              ev.stopPropagation();
                              // Prefer the server receipt: its number never changes and the amount is exact
                              const saved = receipts.find(r => (e.paymentOrderId && r.orderId === e.paymentOrderId)) || receipts.find(r => r.itemId === e.courseId);
                              if (saved) {
                                try { await downloadSavedReceipt(saved.receiptNumber); return; } catch { /* fall back below */ }
                              }
                              if (!(Number(e.amountPaid) > 0)) {
                                alert('Is enrollment ki receipt abhi uplabdh nahi hai. Kripya support se sampark karein.');
                                return;
                              }
                              generateTaxInvoicePdf({
                                invoiceNumber: `INV-${e.courseId.slice(0, 4).toUpperCase()}-${new Date(e.enrolledAt).getTime().toString().slice(-6)}`,
                                orderId: e.paymentOrderId || `ORD-${Date.now().toString().slice(-8)}`,
                                paymentId: e.paymentId || 'pay_online_verified',
                                date: new Date(e.enrolledAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
                                studentName: user?.fullName || 'Aspirant',
                                studentEmail: user?.email,
                                studentMobile: user?.mobile,
                                courseTitle: e.title,
                                category: e.category,
                                amountPaid: Number(e.amountPaid), // stored in rupees by both payment flows
                              });
                            }}
                            className="p-2 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-white/10 dark:hover:bg-white/15 text-gray-800 dark:text-white border border-gray-300 dark:border-white/15 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                            title="Download Official GST Tax Invoice & Fee Receipt"
                          >
                            <Receipt className="w-3.5 h-3.5 text-amber-500" />
                            <span className="text-xs">Invoice</span>
                          </button>
                        </div>
                      </Link>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {/* ── Official QR Verified Certificates Tab ── */}
          {activeTab === 'Certificates' && (
            <div className="space-y-6">
              <div className="bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent dark:from-amber-950/40 dark:via-[#141519] dark:to-[#141519] border border-amber-500/30 dark:border-amber-500/20 rounded-3xl p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs font-black uppercase tracking-wider border border-amber-500/20 mb-2">
                    <Award className="w-3.5 h-3.5" />
                    Verified Credentials Hub
                  </div>
                  <h2 className="text-gray-950 dark:text-white font-black text-xl">Your Course Completion Certificates</h2>
                  <p className="text-gray-700 dark:text-gray-300 text-xs mt-1 font-medium">
                    Download authentic QR-verifiable certificates signed by the Academic Board upon completing programs.
                  </p>
                </div>
              </div>

              {enrollments.length === 0 ? (
                <div className="p-12 rounded-3xl bg-white dark:bg-[#15171E] border border-gray-200 dark:border-white/10 text-center space-y-3 shadow-xs">
                  <Award className="w-12 h-12 text-gray-400 dark:text-gray-500 mx-auto" />
                  <p className="font-bold text-gray-900 dark:text-white">No Enrolled Courses Found</p>
                  <p className="text-xs text-gray-600 dark:text-gray-300 max-w-sm mx-auto font-medium">
                    Enroll in a program and complete the syllabus to earn your verifiable certificate.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {enrollments.map((enr) => {
                    const isCompleted = (enr.completionPercentage || 0) >= 100;
                    const certId = `FA-${enr.courseId.slice(0, 4).toUpperCase()}-${(user?.id || 'USR').slice(-4).toUpperCase()}-${new Date(enr.enrolledAt).getFullYear()}`;

                    return (
                      <div
                        key={enr.courseId}
                        className="bg-white dark:bg-[#0D111A] border-2 border-amber-500/20 dark:border-amber-500/30 rounded-3xl p-6 space-y-4 hover:border-amber-500/50 transition-all shadow-sm relative overflow-hidden flex flex-col justify-between"
                      >
                        {/* Decorative Gold Seal Watermark */}
                        <div className="absolute -right-4 -bottom-4 w-28 h-28 opacity-5 dark:opacity-10 pointer-events-none">
                          <Award className="w-full h-full text-amber-500" />
                        </div>
                        <div className="space-y-2 relative z-10">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-amber-600 dark:text-amber-400 uppercase tracking-wider">
                              {enr.category || 'ACADEMIC PROGRAM'}
                            </span>
                            {isCompleted ? (
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-xs font-black">
                                ✓ COMPLETED
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 text-xs font-black">
                                {enr.completionPercentage || 0}% PROGRESS
                              </span>
                            )}
                          </div>

                          <h3 className="text-gray-950 dark:text-white font-bold text-base leading-snug">{enr.title}</h3>
                          <p className="text-gray-600 dark:text-gray-300 text-xs font-medium">
                            Enrolled on: {new Date(enr.enrolledAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                          </p>
                        </div>

                        <div className="pt-3 border-t border-gray-200 dark:border-white/10 flex items-center justify-between">
                          <span className="text-xs font-mono text-gray-600 dark:text-gray-400 font-bold">ID: {certId}</span>
                          <button
                            type="button"
                            onClick={() => {
                              generateCourseCertificatePdf({
                                certificateId: certId,
                                studentName: user?.fullName || 'Aspirant',
                                courseTitle: enr.title,
                                category: enr.category,
                                completionDate: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }),
                                duration: enr.duration,
                              });
                            }}
                            className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-black text-xs rounded-xl shadow-md transition-all cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download Certificate (PDF)</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── Performance Tab ── */}
          {activeTab === 'Performance' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-gray-950 dark:text-white font-extrabold text-lg">{t('student.performanceAnalytics')}</h2>
                  <p className="text-gray-600 dark:text-gray-300 text-xs mt-0.5 font-medium">{t('student.performanceDesc')}</p>
                </div>
              </div>
              <PerformanceAnalytics accessToken={accessToken || ''} />
            </div>
          )}

          {/* ── Mentor Connect Tab ── */}
          {activeTab === 'Mentor Connect' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-gray-950 dark:text-white font-extrabold text-lg">{t('student.mentorshipPortal')}</h2>
                  <p className="text-gray-600 dark:text-gray-300 text-xs mt-0.5 font-medium">{t('student.mentorshipDesc')}</p>
                </div>
              </div>
              <MentorshipChat courseId={enrollments[0]?.courseId || 'bpsc-foundation'} />
            </div>
          )}

          {/* ── Tests Tab ── */}
          {activeTab === 'Tests' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-gray-950 dark:text-white font-extrabold text-lg">{t('student.testSeries')}</h2>
                  <p className="text-gray-600 dark:text-gray-300 text-xs mt-0.5 font-medium">{t('student.noTestsDesc')}</p>
                </div>
              </div>

              {loadingQuizzes ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className="h-36 rounded-2xl bg-white dark:bg-[#15171E] border border-gray-200 dark:border-white/10 animate-pulse" />
                  ))}
                </div>
              ) : allQuizzes.length === 0 ? (
                <div className="p-10 rounded-2xl bg-white dark:bg-[#15171E] border border-gray-200 dark:border-white/10 text-center space-y-3 shadow-xs">
                  <div className="w-14 h-14 bg-amber-500/10 border border-amber-500/20 rounded-2xl flex items-center justify-center mx-auto">
                    <FileText className="w-7 h-7 text-amber-500" />
                  </div>
                  <h3 className="text-gray-950 dark:text-white font-bold text-sm">
                    {enrollments.length === 0 ? t('student.noCourseEnrolled') : t('student.noTestsAvailable')}
                  </h3>
                  <p className="text-gray-600 dark:text-gray-300 text-xs leading-relaxed max-w-xs mx-auto font-medium">
                    {enrollments.length === 0
                      ? t('student.noCourseTestDesc')
                      : t('student.noTestsDesc')}
                  </p>
                  {enrollments.length === 0 && (
                    <Link href="/courses" className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-blue-600 text-white text-xs font-bold rounded-xl hover:bg-blue-500 transition-all shadow-sm">
                      <BookOpen className="w-3.5 h-3.5" />
                      {t('student.browseCourses')}
                    </Link>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {allQuizzes.map(({ quiz, courseTitle, courseId, slug }) => (
                    <div
                      key={quiz.id}
                      className="group p-5 rounded-2xl bg-white dark:bg-[#15171E] border border-gray-200 dark:border-white/10 hover:border-blue-500 hover:shadow-md transition-all space-y-3"
                    >
                      {/* Header */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-gray-950 dark:text-white font-bold text-sm leading-tight truncate">{quiz.title}</h3>
                            <p className="text-blue-600 dark:text-blue-400 text-xs font-bold mt-0.5 truncate">{courseTitle}</p>
                          </div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase">
                          {t('student.active')}
                        </span>
                      </div>

                      {/* Description */}
                      {quiz.description || quiz.instructions ? (
                        <p className="text-gray-700 dark:text-gray-200 text-xs leading-relaxed line-clamp-2 font-medium">{quiz.description || quiz.instructions}</p>
                      ) : null}

                      {/* Meta */}
                      <div className="flex items-center gap-4 text-xs text-gray-600 dark:text-gray-300 font-semibold">
                        {quiz.timeLimitMins && (
                          <span className="flex items-center gap-1">
                            <span className="w-3.5 h-3.5 inline-block">⏱</span>
                            {quiz.timeLimitMins} mins
                          </span>
                        )}
                      </div>

                      {/* CTA */}
                      <Link
                        href={slug ? `${testSeriesPath(slug)}/attempt?quiz=${quiz.id}` : `/student/course/${courseId}/quiz/${quiz.id}`}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition-all shadow-sm"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {t('student.startTest')}
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </StudentPortalShell>
  );
}

export default function StudentDashboard() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-[#0A0B0E] flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <StudentDashboardContent />
    </Suspense>
  );
}
