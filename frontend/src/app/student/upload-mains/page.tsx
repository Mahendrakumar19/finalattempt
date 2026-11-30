'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Upload, FileText, CheckCircle, Clock, AlertCircle, Eye,
  Download, RefreshCw, BookOpen
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTranslation } from '@/context/LocaleContext';
import StudentPortalShell from '@/components/StudentPortalShell';
import { db, type TestSeriesItem } from '@/services/db';
import { getMainsTests, submitMainsCopy, getMyMainsSubmissions, checkEnrollment } from '@/services/auth';

interface MainsTestItem {
  id: string;
  title: string;
  titleHi?: string;
  description?: string;
  descriptionHi?: string;
  dueDate?: string;
  maxMarks?: number;
  questionPaperUrl?: string;
  questionPaperUrlHi?: string;
  answerBookletUrl?: string;
  answerBookletUrlHi?: string;
  modelAnswerUrl?: string;
  modelAnswerUrlHi?: string;
  discussionVideoUrl?: string;
  discussionVideoUrlHi?: string;
  syllabus?: string;
  syllabusHi?: string;
  syllabusPdfUrl?: string;
  syllabusPdfUrlHi?: string;
  medium?: string;
  testSeriesId?: string;
  courseId?: string;
  isFree?: boolean | number;
}

interface RubricsBreakdown {
  introduction?: number;
  contentAndFacts?: number;
  structuringDiagrams?: number;
  conclusion?: number;
}

interface StudentSubmission {
  id: string;
  assignmentId: string;
  testTitle?: string;
  testSeriesTitle?: string;
  submissionUrl?: string;
  submittedAt: string;
  grade?: number;
  maxMarks?: number;
  feedback?: string;
  status?: string;
  evaluatedCopyUrl?: string;
  rubricsBreakdown?: RubricsBreakdown | string | null;
}

export default function UploadMainsCopyPage() {
  const { user, accessToken, isLoading, requireAuth } = useAuth();
  const { t } = useTranslation();

  const [testSeriesList, setTestSeriesList] = useState<TestSeriesItem[]>([]);
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>('');
  
  const [mainsTests, setMainsTests] = useState<MainsTestItem[]>([]);
  const [selectedTestId, setSelectedTestId] = useState<string>('');
  const [candidateMedium, setCandidateMedium] = useState<'English' | 'Hindi'>('English');

  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string>('');
  const [uploadedUrl, setUploadedUrl] = useState<string>('');
  const [submissionText, setSubmissionText] = useState<string>('');
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [submittingCopy, setSubmittingCopy] = useState(false);
  const [validationError, setValidationError] = useState<string>('');
  const [isSeriesEnrolled, setIsSeriesEnrolled] = useState<boolean>(true);
  const [checkingEnrollment, setCheckingEnrollment] = useState<boolean>(false);

  const [mySubmissions, setMySubmissions] = useState<StudentSubmission[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(true);
  const [cmsFlags, setCmsFlags] = useState<Record<string, unknown>>({});

  // Auth guard
  useEffect(() => {
    requireAuth('/auth/login/student');
  }, [requireAuth]);

  // Fetch Test Series (Mains only - strictly exclude Prelims) & CMS Rules
  useEffect(() => {
    const loadSeries = async () => {
      try {
        const [series, settingsData] = await Promise.all([
          db.getTestSeries(false),
          db.getSettings().catch(() => null)
        ]);
        if (settingsData?.featureFlags) {
          setCmsFlags(settingsData.featureFlags);
        }
        if (series && Array.isArray(series)) {
          const mainsOnly = series.filter(s => {
            const cat = (s.category || '').toLowerCase();
            const stage = (s.stageId || '').toLowerCase();
            const title = (s.title || '').toLowerCase();
            const isMains = cat.includes('mains') || stage.includes('mains') || title.includes('mains');
            const isPrelims = cat.includes('prelim') || stage.includes('prelim') || title.includes('prelim');
            return isMains && !isPrelims;
          });
          setTestSeriesList(mainsOnly);
        }
      } catch (err) {
        console.error('Failed to load test series:', err);
      }
    };
    loadSeries();
  }, []);

  // Fetch Mains Tests when Series selected (or fetch all available if no specific series chosen)
  useEffect(() => {
    let isCancelled = false;

    const fallbackDefaultTests: MainsTestItem[] = [
      {
        id: 'general-mains-practice',
        title: 'General Mains Answer Writing / Open Practice (GS & Optional)',
        maxMarks: 100,
        description: 'Open submission for daily answer writing, sectional practice copies, or previous year questions.'
      },
      {
        id: 'bpsc-mains-gs1-test-01',
        title: '71st BPSC Mains GS Paper I - Full Length Mock Test 01',
        maxMarks: 300,
        description: 'Modern History, Bihar Culture, Current Events, Statistical Analysis.'
      },
      {
        id: 'bpsc-mains-gs2-test-02',
        title: '71st BPSC Mains GS Paper II - Full Length Mock Test 02',
        maxMarks: 300,
        description: 'Indian Polity, Bihar Economy, Science & Technology.'
      },
      {
        id: 'apssb-combined-mains-test-01',
        title: 'APSSB Combined Recruitment Mains Descriptive Paper 01',
        maxMarks: 100,
        description: 'General English Essay, Comprehension & Precise Writing.'
      }
    ];

    const loadTests = async () => {
      try {
        let testList: MainsTestItem[] = [];
        const res = await getMainsTests(selectedSeriesId || undefined);
        if (res.success && Array.isArray(res.data) && res.data.length > 0) {
          testList = res.data;
        }

        // Only use fallback default tests for Open General Practice when no specific series is selected
        if (testList.length === 0 && !selectedSeriesId) {
          testList = fallbackDefaultTests;
        }

        if (!isCancelled) {
          setMainsTests(testList);
          setSelectedTestId(prev => {
            if (prev && testList.some(item => item.id === prev)) {
              return prev;
            }
            return testList.length > 0 ? testList[0].id : '';
          });
        }
      } catch (err) {
        console.error('Failed to load mains tests:', err);
        if (!isCancelled) {
          setMainsTests(fallbackDefaultTests);
          setSelectedTestId(prev => (prev ? prev : fallbackDefaultTests[0].id));
        }
      }
    };
    loadTests();

    // Verify enrollment for selected series or test
    const selectedTestObj = selectedTestId ? mainsTests.find(t => t.id === selectedTestId) : undefined;
    const effectiveSeriesId = selectedSeriesId || selectedTestObj?.testSeriesId || selectedTestObj?.courseId;
    const isTestFree = Boolean(selectedTestObj?.isFree);
    const mainsReqEnr = cmsFlags.mainsRequireEnrollment !== false;
    const mainsFreeCnt = cmsFlags.mainsFreeTestsCount !== undefined ? Number(cmsFlags.mainsFreeTestsCount) : 0;
    const selectedIdx = selectedTestId ? mainsTests.findIndex(t => t.id === selectedTestId) : -1;
    const inFreeQuota = mainsFreeCnt > 0 && selectedIdx >= 0 && selectedIdx < mainsFreeCnt;
    
    // If user is Admin or Faculty, or if it's a free test or general practice with no series required, or paywall disabled
    const isStaff = user?.role === 'admin' || user?.role === 'faculty' || user?.role === 'evaluator';
    if (isStaff || isTestFree || inFreeQuota || !effectiveSeriesId || !mainsReqEnr) {
      queueMicrotask(() => {
        if (!isCancelled) {
          setIsSeriesEnrolled(true);
          setCheckingEnrollment(false);
        }
      });
      return;
    }

    // When an effective test series is required, check enrollment
    const activeToken = accessToken || (typeof window !== 'undefined' ? localStorage.getItem('access_token') || localStorage.getItem('token') : null);
    if (effectiveSeriesId && activeToken) {
      queueMicrotask(() => {
        if (!isCancelled) setCheckingEnrollment(true);
      });
      checkEnrollment(effectiveSeriesId, activeToken)
        .then(res => {
          if (!isCancelled) {
            setIsSeriesEnrolled(!!res.data?.enrolled);
          }
        })
        .catch(() => {
          if (!isCancelled) setIsSeriesEnrolled(false);
        })
        .finally(() => {
          if (!isCancelled) setCheckingEnrollment(false);
        });
    } else {
      queueMicrotask(() => {
        if (!isCancelled) setIsSeriesEnrolled(false);
      });
    }

    return () => {
      isCancelled = true;
    };
  }, [selectedSeriesId, selectedTestId, mainsTests, accessToken, user, cmsFlags.mainsFreeTestsCount, cmsFlags.mainsRequireEnrollment]);

  // Fetch Student Submissions
  const loadSubmissions = useCallback(async () => {
    const activeToken = accessToken || (typeof window !== 'undefined' ? localStorage.getItem('access_token') || localStorage.getItem('token') : null);
    if (!activeToken) {
      setLoadingSubmissions(false);
      return;
    }
    setLoadingSubmissions(true);
    try {
      const res = await getMyMainsSubmissions(activeToken);
      if (res.success && res.data) {
        setMySubmissions(res.data);
      }
    } catch (err) {
      console.error('Failed to load submissions:', err);
    } finally {
      setLoadingSubmissions(false);
    }
  }, [accessToken]);

  useEffect(() => {
    let isMounted = true;
    const fetchSubmissions = async () => {
      const activeToken = accessToken || (typeof window !== 'undefined' ? localStorage.getItem('access_token') || localStorage.getItem('token') : null);
      if (!activeToken) {
        setLoadingSubmissions(false);
        return;
      }
      try {
        const res = await getMyMainsSubmissions(activeToken);
        if (isMounted && res.success && res.data) {
          setMySubmissions(res.data);
        }
      } catch (err) {
        console.error('Failed to load submissions:', err);
      } finally {
        if (isMounted) {
          setLoadingSubmissions(false);
        }
      }
    };

    fetchSubmissions();

    return () => {
      isMounted = false;
    };
  }, [accessToken]);

  // PDF File Selection & Local Preview
  const handlePdfFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setValidationError('');

    if (!file) return;

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setValidationError('Invalid file format. Only PDF files are allowed.');
      return;
    }

    const maxMb = cmsFlags.mainsMaxFileSizeMb !== undefined ? Number(cmsFlags.mainsMaxFileSizeMb) : 50;
    if (file.size > maxMb * 1024 * 1024) {
      setValidationError(`File size exceeds maximum limit of ${maxMb} MB.`);
      return;
    }

    setPdfFile(file);
    const localUrl = URL.createObjectURL(file);
    setPdfPreviewUrl(localUrl);

    // Auto upload to Media/Upload server
    setUploadingPdf(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const backendBase = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';
      const res = await fetch(`${backendBase}/api/upload`, {
        method: 'POST',
        body: formData
      });

      const data = await res.json();
      if (data.success && data.url) {
        setUploadedUrl(data.url);
      } else {
        setValidationError(data.error || 'Failed to upload PDF file.');
      }
    } catch (err) {
      console.error('PDF upload error:', err);
      setValidationError('Network error while uploading PDF file.');
    } finally {
      setUploadingPdf(false);
    }
  };

  // Submit Answer Copy
  const handleSubmitCopy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTestId) {
      setValidationError('Please select a Mains test.');
      return;
    }

    if (!uploadedUrl) {
      setValidationError('Please select and upload a valid PDF answer copy file.');
      return;
    }

    const activeToken = accessToken || (typeof window !== 'undefined' ? localStorage.getItem('access_token') || localStorage.getItem('token') : null);
    if (!activeToken) {
      setValidationError('Your session expired. Please login again to submit.');
      return;
    }

    const enforceSingleSub = cmsFlags.mainsSingleSubmissionPerTest !== false;
    if (enforceSingleSub && mySubmissions.some(s => s.assignmentId === selectedTestId)) {
      setValidationError('You have already submitted an answer copy for this test. Only 1 submission per test is allowed.');
      return;
    }

    setSubmittingCopy(true);
    setValidationError('');

    try {
      const res = await submitMainsCopy(
        selectedTestId,
        { 
          submissionUrl: uploadedUrl, 
          submissionText: submissionText ? `[Medium: ${candidateMedium}]\n${submissionText}` : `[Medium: ${candidateMedium}]`,
          medium: candidateMedium 
        },
        activeToken
      );

      if (res.success) {
        alert('Your Mains Answer Copy has been submitted successfully for evaluation!');
        setPdfFile(null);
        setPdfPreviewUrl('');
        setUploadedUrl('');
        setSubmissionText('');
        loadSubmissions();
      } else {
        setValidationError(res.error || 'Failed to submit answer copy.');
      }
    } catch (err) {
      console.error('Submission error:', err);
      setValidationError('Network error while submitting answer copy.');
    } finally {
      setSubmittingCopy(false);
    }
  };

  const selectedTest = mainsTests.find(t => t.id === selectedTestId);
  const enforceSingleSub = cmsFlags.mainsSingleSubmissionPerTest !== false;
  const mainsRequireEnrollment = cmsFlags.mainsRequireEnrollment !== false;
  const mainsFreeCount = cmsFlags.mainsFreeTestsCount !== undefined ? Number(cmsFlags.mainsFreeTestsCount) : 0;
  const existingSubmissionForTest = enforceSingleSub && selectedTestId ? mySubmissions.find(s => s.assignmentId === selectedTestId) : undefined;
  const effectiveSeries = selectedSeriesId || selectedTest?.testSeriesId || selectedTest?.courseId;
  const selectedTestIdx = selectedTestId ? mainsTests.findIndex(t => t.id === selectedTestId) : -1;
  const isWithinFreeQuota = mainsFreeCount > 0 && selectedTestIdx >= 0 && selectedTestIdx < mainsFreeCount;
  const canSubmitForTest = !mainsRequireEnrollment || isSeriesEnrolled || Boolean(selectedTest?.isFree) || isWithinFreeQuota || !effectiveSeries;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <StudentPortalShell activeNav="upload-mains">
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-10 px-4 sm:px-6 lg:px-8 font-body space-y-10 transition-colors duration-200">
        {/* Header Banner */}
        <div className="max-w-6xl mx-auto space-y-4 border-b border-[var(--card-border)] pb-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="px-3.5 py-1 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 rounded-full text-xs font-black uppercase tracking-widest inline-block">
                {t('uploadMains.subtitle')}
              </span>
              <h1 className="text-3xl sm:text-4xl font-heading font-black text-[var(--text-color)] tracking-tight">
                {t('uploadMains.title')}
              </h1>
            </div>

            <Link
              href="/student/mains"
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--card-bg)] hover:bg-slate-100 dark:hover:bg-slate-800 border border-[var(--card-border)] text-[var(--text-color)] text-xs font-bold rounded-2xl transition-all self-start sm:self-auto"
            >
              <BookOpen className="w-4 h-4 text-indigo-500" />
              Go to Mains Tests Page
            </Link>
          </div>
        </div>

        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* LEFT FORM COLUMN: Upload Form */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl p-6 sm:p-8 space-y-6 shadow-sm">
              <div className="border-b border-[var(--card-border)] pb-4">
                <h2 className="text-xl font-heading font-black text-[var(--text-color)] flex items-center gap-2">
                  <Upload className="w-5 h-5 text-indigo-500" />
                  Submit Answer Copy for Evaluation
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Select your test series and test, attach your scanned answer PDF, and hit submit.
                </p>
              </div>

              <form onSubmit={handleSubmitCopy} className="space-y-6">
                
                {/* STEP 1: Select Test Series (Optional for general open evaluation) */}
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase text-slate-400 tracking-wider block">
                    1. {t('uploadMains.selectSeries')} (Optional for General Practice)
                  </label>
                  <select
                    value={selectedSeriesId}
                    onChange={e => setSelectedSeriesId(e.target.value)}
                    className="w-full px-4 py-3 bg-[var(--bg-color)] border border-[var(--card-border)] rounded-2xl text-xs font-bold text-[var(--text-color)] outline-none focus:border-indigo-500 transition-colors"
                  >
                    <option value="">-- All Available Mains Tests / Open Practice --</option>
                    {testSeriesList.map(ts => (
                      <option key={ts.id} value={ts.id}>
                        {ts.title}
                      </option>
                    ))}
                  </select>
                </div>

                {/* STEP 2: Select Specific Mains Test */}
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase text-slate-400 tracking-wider block">
                    2. {t('uploadMains.selectTest')} *
                  </label>
                  {mainsTests.length === 0 ? (
                    <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-600 dark:text-amber-400 font-medium">
                      No active Mains tests published yet.
                    </div>
                  ) : (
                    <select
                      value={selectedTestId}
                      onChange={e => setSelectedTestId(e.target.value)}
                      className="w-full px-4 py-3 bg-[var(--bg-color)] border border-[var(--card-border)] rounded-2xl text-xs font-bold text-[var(--text-color)] outline-none focus:border-indigo-500 transition-colors"
                      required
                    >
                      {mainsTests.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.title} {t.maxMarks ? `(Max Marks: ${t.maxMarks})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Selected Test Details Preview Box (Vision IAS Architecture) */}
                {selectedTest && (
                  <div className="p-4 rounded-2xl bg-indigo-500/5 border border-indigo-500/20 space-y-3 text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 font-bold text-indigo-600 dark:text-indigo-400">
                      <div>
                        <span>{selectedTest.title}</span>
                        {selectedTest.titleHi && (
                          <span className="block text-[11px] text-amber-500 font-semibold">{selectedTest.titleHi}</span>
                        )}
                      </div>
                      <span className="shrink-0 bg-indigo-500/10 px-2 py-0.5 rounded-lg border border-indigo-500/20 text-[10px] uppercase font-black">
                        Max Marks: {selectedTest.maxMarks || 100}
                      </span>
                    </div>

                    {selectedTest.description && (
                      <p className="text-slate-500 leading-relaxed text-[11px]">{selectedTest.description}</p>
                    )}
                    {selectedTest.syllabus && (
                      <p className="text-slate-500 text-[11px]"><span className="font-bold text-slate-400">Syllabus:</span> {selectedTest.syllabus}</p>
                    )}

                    {/* Quick Access to Bilingual PDFs for this Test */}
                    <div className="space-y-1.5 pt-2 border-t border-indigo-500/10">
                      <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block">
                        Download Reference Test Materials:
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Question Paper Links */}
                        {selectedTest.questionPaperUrl && (
                          <a
                            href={selectedTest.questionPaperUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-500 hover:underline px-2.5 py-1 bg-blue-500/10 rounded-lg border border-blue-500/20"
                          >
                            <Download className="w-3.5 h-3.5" /> QP (English)
                          </a>
                        )}
                        {selectedTest.questionPaperUrlHi && (
                          <a
                            href={selectedTest.questionPaperUrlHi}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-400 hover:underline px-2.5 py-1 bg-blue-500/10 rounded-lg border border-blue-500/20"
                          >
                            <Download className="w-3.5 h-3.5" /> प्रश्न पत्र (हिंदी)
                          </a>
                        )}

                        {/* Answer Booklet Links */}
                        {selectedTest.answerBookletUrl && (
                          <a
                            href={selectedTest.answerBookletUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-500 hover:underline px-2.5 py-1 bg-amber-500/10 rounded-lg border border-amber-500/20"
                          >
                            <Download className="w-3.5 h-3.5" /> Answer Booklet
                          </a>
                        )}
                        {selectedTest.answerBookletUrlHi && (
                          <a
                            href={selectedTest.answerBookletUrlHi}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-400 hover:underline px-2.5 py-1 bg-amber-500/10 rounded-lg border border-amber-500/20"
                          >
                            <Download className="w-3.5 h-3.5" /> उत्तर पुस्तिका (हिंदी)
                          </a>
                        )}

                        {/* Model Answer Links */}
                        {selectedTest.modelAnswerUrl && (
                          <a
                            href={selectedTest.modelAnswerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-500 hover:underline px-2.5 py-1 bg-emerald-500/10 rounded-lg border border-emerald-500/20"
                          >
                            <Download className="w-3.5 h-3.5" /> Model Answer (EN)
                          </a>
                        )}
                        {selectedTest.modelAnswerUrlHi && (
                          <a
                            href={selectedTest.modelAnswerUrlHi}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 hover:underline px-2.5 py-1 bg-emerald-500/10 rounded-lg border border-emerald-500/20"
                          >
                            <Download className="w-3.5 h-3.5" /> मॉडल उत्तर (HI)
                          </a>
                        )}

                        {/* Syllabus PDF Links */}
                        {selectedTest.syllabusPdfUrl && (
                          <a
                            href={selectedTest.syllabusPdfUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-400 hover:underline px-2.5 py-1 bg-purple-500/10 rounded-lg border border-purple-500/20"
                          >
                            <Download className="w-3.5 h-3.5" /> Syllabus (EN)
                          </a>
                        )}
                        {selectedTest.syllabusPdfUrlHi && (
                          <a
                            href={selectedTest.syllabusPdfUrlHi}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-300 hover:underline px-2.5 py-1 bg-purple-500/10 rounded-lg border border-purple-500/20"
                          >
                            <Download className="w-3.5 h-3.5" /> सिलेबस (HI)
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Candidate Medium Selection */}
                <div className="space-y-1.5">
                  <label className="text-xs font-black uppercase text-slate-400 tracking-wider block">
                    Select Your Answer Writing Medium *
                  </label>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setCandidateMedium('English')}
                      className={`flex-1 py-2.5 px-4 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                        candidateMedium === 'English'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                          : 'bg-[var(--card-bg)] text-slate-600 dark:text-slate-300 border-[var(--card-border)] hover:border-blue-500'
                      }`}
                    >
                      🇬🇧 English Medium
                    </button>
                    <button
                      type="button"
                      onClick={() => setCandidateMedium('Hindi')}
                      className={`flex-1 py-2.5 px-4 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                        candidateMedium === 'Hindi'
                          ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                          : 'bg-[var(--card-bg)] text-slate-600 dark:text-slate-300 border-[var(--card-border)] hover:border-amber-500'
                      }`}
                    >
                      🇮🇳 हिंदी माध्यम (Hindi Medium)
                    </button>
                  </div>
                </div>

                {/* STEP 3: PDF File Picker */}
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase text-slate-400 tracking-wider block">
                    3. {t('uploadMains.uploadPDF')} * ({t('uploadMains.maxSize')})
                  </label>
                  <div className="border-2 border-dashed border-[var(--card-border)] hover:border-indigo-500/50 rounded-2xl p-6 text-center space-y-3 transition-colors bg-[var(--bg-color)]">
                    <div className="w-12 h-12 bg-indigo-500/10 text-indigo-500 rounded-2xl flex items-center justify-center mx-auto">
                      <FileText className="w-6 h-6" />
                    </div>
                    <div>
                      <label className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-2 transition-all shadow-md">
                        <Upload className="w-4 h-4" />
                        {uploadingPdf ? 'Uploading PDF…' : pdfFile ? 'Replace PDF File' : 'Browse PDF File'}
                        <input
                          type="file"
                          accept="application/pdf"
                          onChange={handlePdfFileChange}
                          className="hidden"
                        />
                      </label>
                    </div>
                    {pdfFile ? (
                      <p className="text-xs font-bold text-emerald-500 truncate">
                        Selected: {pdfFile.name} ({(pdfFile.size / (1024 * 1024)).toFixed(2)} MB)
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400">Only PDF format accepted. Ensure clear page scans.</p>
                    )}
                  </div>
                </div>

                {/* PDF Preview Frame */}
                {pdfPreviewUrl && (
                  <div className="space-y-2 pt-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                      PDF Document Preview
                    </span>
                    <div className="border border-[var(--card-border)] rounded-2xl overflow-hidden h-64 bg-slate-900">
                      <iframe
                        src={pdfPreviewUrl}
                        className="w-full h-full"
                        title="PDF Preview"
                      />
                    </div>
                  </div>
                )}

                {/* Submission Notes */}
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase text-slate-400 tracking-wider block">
                    4. Optional Remarks / Student Notes
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Add any note for the evaluator (e.g. attempted 8 out of 10 questions, optional subject paper)..."
                    value={submissionText}
                    onChange={e => setSubmissionText(e.target.value)}
                    className="w-full px-4 py-3 bg-[var(--bg-color)] border border-[var(--card-border)] rounded-2xl text-xs text-[var(--text-color)] outline-none focus:border-indigo-500 transition-colors"
                  />
                </div>

                {/* Already Submitted Notice (1 Copy Max Per Test) */}
                {existingSubmissionForTest && (
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 space-y-2 text-xs">
                    <div className="flex items-center gap-2 font-bold">
                      <CheckCircle className="w-4 h-4 shrink-0 text-emerald-500" />
                      <span>Copy Already Submitted (1 Submission Max Per Test)</span>
                    </div>
                    <p className="text-[11px] leading-relaxed">
                      You have already submitted your answer copy for this test ({existingSubmissionForTest.status || 'Submitted'}). Only 1 copy per test is allowed.
                    </p>
                    {existingSubmissionForTest.submissionUrl && (
                      <a
                        href={existingSubmissionForTest.submissionUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black rounded-xl text-[11px] transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" /> View Submitted Copy
                      </a>
                    )}
                  </div>
                )}

                {/* Non-Enrolled Notice Banner */}
                {effectiveSeries && !canSubmitForTest && !checkingEnrollment && !existingSubmissionForTest && (
                  <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 space-y-2 text-xs">
                    <div className="flex items-center gap-2 font-bold">
                      <AlertCircle className="w-4 h-4 shrink-0 text-amber-500" />
                      <span>Test Series Enrollment Required</span>
                    </div>
                    <p className="text-[11px] leading-relaxed">
                      You are not enrolled in this Test Series program. You must be assigned or purchase this test series before you can submit answer copies.
                    </p>
                    <Link
                      href={`/test-series/${effectiveSeries}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-[11px] transition-colors"
                    >
                      View Plans &amp; Enroll Now ↗
                    </Link>
                  </div>
                )}

                {validationError && (
                  <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-500 text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{validationError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingCopy || uploadingPdf || !uploadedUrl || !canSubmitForTest || Boolean(existingSubmissionForTest)}
                  className={`w-full py-4 text-white text-sm font-heading font-black rounded-2xl shadow-xl flex items-center justify-center gap-2 transition-all ${
                    uploadingPdf || submittingCopy || !uploadedUrl || !canSubmitForTest || Boolean(existingSubmissionForTest)
                      ? 'bg-slate-700 cursor-not-allowed opacity-60'
                      : 'bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 cursor-pointer'
                  }`}
                >
                  <CheckCircle className="w-5 h-5" />
                  {submittingCopy
                    ? t('uploadMains.submitting')
                    : existingSubmissionForTest
                    ? 'Already Submitted (1 Copy Max)'
                    : !canSubmitForTest
                    ? 'Enrollment Required to Submit'
                    : t('uploadMains.submit')}
                </button>
              </form>
            </div>
          </div>

          {/* RIGHT COLUMN: Submission History & Evaluated Copies */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl p-6 space-y-4 shadow-sm">
              <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-3">
                <h3 className="font-heading font-black text-lg text-[var(--text-color)] flex items-center gap-2">
                  <Clock className="w-5 h-5 text-indigo-500" />
                  My Mains Submissions
                </h3>
                <button
                  onClick={loadSubmissions}
                  className="p-2 rounded-xl text-slate-400 hover:text-[var(--text-color)] hover:bg-slate-500/10"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingSubmissions ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {loadingSubmissions ? (
                <div className="p-8 text-center text-xs text-slate-400 font-bold space-y-2">
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto text-indigo-500" />
                  <p>Loading submission status…</p>
                </div>
              ) : mySubmissions.length === 0 ? (
                <div className="p-8 text-center space-y-3 bg-[var(--bg-color)] border border-[var(--card-border)] rounded-2xl">
                  <FileText className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-500 font-medium">
                    No answer copies submitted yet. Select a test on the left to submit your first Mains copy.
                  </p>
                </div>
              ) : (
                <div className="space-y-4 max-h-[600px] overflow-y-auto pr-1">
                  {mySubmissions.map((sub) => {
                    const isEvaluated = sub.status === 'Evaluated';
                    return (
                      <div
                        key={sub.id}
                        className="p-4 rounded-2xl bg-[var(--bg-color)] border border-[var(--card-border)] space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold text-indigo-500 uppercase block">
                              {sub.testSeriesTitle || 'Mains Series'}
                            </span>
                            <h4 className="font-heading font-extrabold text-sm text-[var(--text-color)]">
                              {sub.testTitle}
                            </h4>
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              Submitted: {new Date(sub.submittedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                            </p>
                          </div>

                          <span
                            className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase border shrink-0 ${
                              isEvaluated
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                : sub.status === 'Under Evaluation'
                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                : 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30'
                            }`}
                          >
                            {sub.status || 'Submitted'}
                          </span>
                        </div>

                        {/* Submitted PDF Link */}
                        {sub.submissionUrl && (
                          <a
                            href={sub.submissionUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-500 hover:underline"
                          >
                            <Eye className="w-3.5 h-3.5" /> View Submitted Copy (PDF)
                          </a>
                        )}

                        {/* Evaluation Results if Evaluated */}
                        {isEvaluated && (() => {
                          let rubrics: RubricsBreakdown | null = null;
                          if (sub.rubricsBreakdown) {
                            try {
                              rubrics = typeof sub.rubricsBreakdown === 'string'
                                ? (JSON.parse(sub.rubricsBreakdown) as RubricsBreakdown)
                                : (sub.rubricsBreakdown as RubricsBreakdown);
                            } catch {
                              rubrics = null;
                            }
                          }
                          const hasRubrics = rubrics && (
                            rubrics.introduction !== undefined ||
                            rubrics.contentAndFacts !== undefined ||
                            rubrics.structuringDiagrams !== undefined ||
                            rubrics.conclusion !== undefined
                          );

                          return (
                            <div className="pt-3 border-t border-[var(--card-border)] space-y-2 bg-emerald-500/5 p-3 rounded-xl border border-emerald-500/20">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-black text-emerald-600 dark:text-emerald-400">
                                  Score: {sub.grade} / {sub.maxMarks || 100} Marks
                                </span>
                                {sub.evaluatedCopyUrl && (
                                  <a
                                    href={sub.evaluatedCopyUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400 hover:underline"
                                  >
                                    <Download className="w-3.5 h-3.5" /> Evaluated Copy PDF
                                  </a>
                                )}
                              </div>

                              {/* Rubrics Score Breakdown for Student */}
                              {hasRubrics && rubrics && (
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 py-1.5 border-y border-emerald-500/20 text-[10px]">
                                  {rubrics.introduction !== undefined && (
                                    <div className="p-1.5 bg-emerald-500/10 rounded-lg">
                                      <span className="text-slate-500 dark:text-slate-400 block font-bold">Intro</span>
                                      <span className="font-black text-emerald-700 dark:text-emerald-300">{rubrics.introduction}</span>
                                    </div>
                                  )}
                                  {rubrics.contentAndFacts !== undefined && (
                                    <div className="p-1.5 bg-emerald-500/10 rounded-lg">
                                      <span className="text-slate-500 dark:text-slate-400 block font-bold">Content/Facts</span>
                                      <span className="font-black text-emerald-700 dark:text-emerald-300">{rubrics.contentAndFacts}</span>
                                    </div>
                                  )}
                                  {rubrics.structuringDiagrams !== undefined && (
                                    <div className="p-1.5 bg-emerald-500/10 rounded-lg">
                                      <span className="text-slate-500 dark:text-slate-400 block font-bold">Structure/Maps</span>
                                      <span className="font-black text-emerald-700 dark:text-emerald-300">{rubrics.structuringDiagrams}</span>
                                    </div>
                                  )}
                                  {rubrics.conclusion !== undefined && (
                                    <div className="p-1.5 bg-emerald-500/10 rounded-lg">
                                      <span className="text-slate-500 dark:text-slate-400 block font-bold">Way Forward</span>
                                      <span className="font-black text-emerald-700 dark:text-emerald-300">{rubrics.conclusion}</span>
                                    </div>
                                  )}
                                </div>
                              )}

                              {sub.feedback && (
                                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed font-medium">
                                  <span className="font-bold text-slate-500">Evaluator Feedback:</span> {sub.feedback}
                                </p>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </StudentPortalShell>
  );
}
