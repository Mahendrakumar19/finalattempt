'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Upload, FileText, CheckCircle, Clock, AlertCircle, Eye,
  Download, RefreshCw, BookOpen, PenLine, Lock, Send
} from 'lucide-react';
import { testSeriesPath } from '@/utils/testSeriesSlug';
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
  const [successMsg, setSuccessMsg] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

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

    const loadTests = async () => {
      try {
        let testList: MainsTestItem[] = [];
        const res = await getMainsTests(selectedSeriesId || undefined);
        if (res.success && Array.isArray(res.data) && res.data.length > 0) {
          testList = res.data;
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
          setMainsTests([]);
          setSelectedTestId('');
        }
      }
    };
    loadTests();

    return () => {
      isCancelled = true;
    };
  }, [selectedSeriesId]);

  // Verify enrollment for the selected series or test.
  // Kept apart from the tests loader above: that one sets mainsTests, and having both in one
  // effect that also depended on mainsTests re-ran it endlessly (the page kept shaking).
  const selectedTestObj = selectedTestId ? mainsTests.find(t => t.id === selectedTestId) : undefined;
  const selTestSeriesId = selectedTestObj?.testSeriesId || selectedTestObj?.courseId || '';
  const selTestIsFree = Boolean(selectedTestObj?.isFree);
  const userRole = user?.role;
  useEffect(() => {
    let isCancelled = false;
    const effectiveSeriesId = selectedSeriesId || selTestSeriesId;
    const isTestFree = selTestIsFree;
    // Strict rule (matches backend): only admin-marked Free tests are open; everything else needs enrollment
    const isStaff = userRole === 'admin' || userRole === 'faculty';
    if (isStaff || isTestFree) {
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
  }, [selectedSeriesId, selTestSeriesId, selTestIsFree, accessToken, userRole]);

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
  const handlePdfFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // picking the same file again still fires
    if (file) handlePdfFile(file);
  };

  // Used by the file picker and by drag-and-drop
  const handlePdfFile = async (file: File) => {
    setValidationError('');
    setSuccessMsg('');
    setUploadedUrl('');
    setShowPreview(false);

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
      const activeToken = accessToken || localStorage.getItem('access_token') || localStorage.getItem('token');
      const res = await fetch(`${backendBase}/api/upload`, {
        method: 'POST',
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : undefined,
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
        setSuccessMsg('Aapki copy jama ho gayi. Evaluation ke baad marks aur checked copy "Meri copies" mein dikhenge.');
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
  const existingSubmissionForTest = enforceSingleSub && selectedTestId ? mySubmissions.find(s => s.assignmentId === selectedTestId) : undefined;
  const effectiveSeries = selectedSeriesId || selectedTest?.testSeriesId || selectedTest?.courseId;
  const isStaffUser = user?.role === 'admin' || user?.role === 'faculty';
  const isOpenSeries = !effectiveSeries || ['general-mains-practice', 'general', 'open'].includes(String(effectiveSeries));
  const canSubmitForTest = isStaffUser || Boolean(selectedTest?.isFree) || (!isOpenSeries && isSeriesEnrolled);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[var(--bg-color)] flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-[#F28C00] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const evaluatedSubs = mySubmissions.filter(s => s.status === 'Evaluated' && typeof s.grade === 'number');
  const avgPct = evaluatedSubs.length
    ? Math.round(evaluatedSubs.reduce((a, s) => a + (Number(s.grade) / (Number(s.maxMarks) || 100)) * 100, 0) / evaluatedSubs.length)
    : null;
  const maxMb = cmsFlags.mainsMaxFileSizeMb !== undefined ? Number(cmsFlags.mainsMaxFileSizeMb) : 50;
  const submitBlocked = uploadingPdf || submittingCopy || !uploadedUrl || !canSubmitForTest || Boolean(existingSubmissionForTest);
  const step1Done = Boolean(selectedTestId);
  const step3Done = Boolean(uploadedUrl);

  const materials: Array<{ url?: string; label: string; tone: string }> = selectedTest ? [
    { url: selectedTest.questionPaperUrl, label: 'Question Paper (EN)', tone: 'navy' },
    { url: selectedTest.questionPaperUrlHi, label: 'प्रश्न पत्र (HI)', tone: 'navy' },
    { url: selectedTest.answerBookletUrl, label: 'Answer Booklet (EN)', tone: 'orange' },
    { url: selectedTest.answerBookletUrlHi, label: 'उत्तर पुस्तिका (HI)', tone: 'orange' },
    { url: selectedTest.modelAnswerUrl, label: 'Model Answer (EN)', tone: 'green' },
    { url: selectedTest.modelAnswerUrlHi, label: 'मॉडल उत्तर (HI)', tone: 'green' },
    { url: selectedTest.syllabusPdfUrl, label: 'Syllabus (EN)', tone: 'maroon' },
    { url: selectedTest.syllabusPdfUrlHi, label: 'सिलेबस (HI)', tone: 'maroon' },
  ].filter(m => m.url) : [];
  const toneClass: Record<string, string> = {
    navy: 'bg-[#0C1220]/5 dark:bg-white/5 text-[#0C1220] dark:text-slate-200 border-[#0C1220]/15 dark:border-white/10',
    orange: 'bg-[#F28C00]/10 text-[#C46F00] dark:text-[#F7B44C] border-[#F28C00]/25',
    green: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25',
    maroon: 'bg-[#8B1A2B]/10 text-[#8B1A2B] dark:text-rose-300 border-[#8B1A2B]/25',
  };

  const stepBadge = (n: number, done: boolean) => (
    <span className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm font-black shrink-0 transition-colors ${
      done ? 'bg-emerald-500 text-white' : 'bg-[#0C1220] dark:bg-[#F28C00] text-white dark:text-[#0C1220]'
    }`}>
      {done ? <CheckCircle className="w-4 h-4" /> : n}
    </span>
  );

  const statusStyle = (status?: string) =>
    status === 'Evaluated'
      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
      : status === 'Under Evaluation'
      ? 'bg-[#F28C00]/10 text-[#C46F00] dark:text-[#F7B44C] border-[#F28C00]/30'
      : 'bg-[#0C1220]/5 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-[var(--card-border)]';

  const selectClass = 'w-full px-4 py-3 bg-[var(--bg-color)] border border-[var(--card-border)] rounded-2xl text-sm font-semibold text-[var(--text-color)] outline-none focus:border-[#F28C00] focus:ring-2 focus:ring-[#F28C00]/20 transition';

  return (
    <StudentPortalShell activeNav="upload-mains">
      <div className="min-h-screen bg-[var(--bg-color)] py-8 px-4 sm:px-6 lg:px-8 font-body space-y-8">
        {/* ── Hero ── */}
        <div className="max-w-6xl mx-auto">
          <div className="relative overflow-hidden rounded-[28px] bg-[#0C1220] text-white p-6 sm:p-8">
            <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#F28C00] to-[#8B1A2B]" />
            <div className="absolute -right-16 -bottom-20 w-72 h-72 rounded-full bg-[#F28C00]/10 blur-2xl pointer-events-none" />
            <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F28C00]/15 text-[#F7B44C] text-[11px] font-black uppercase tracking-widest">
                  <PenLine className="w-3.5 h-3.5" /> {t('uploadMains.subtitle')}
                </span>
                <h1 className="text-3xl sm:text-4xl font-heading font-black tracking-tight">{t('uploadMains.title')}</h1>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Test chuniye, apni likhi hui copy ka PDF daaliye aur submit kijiye. Checked copy aur marks yahin dikhenge.
                </p>
                <Link href="/student/mains" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F7B44C] hover:text-white transition-colors pt-1">
                  <BookOpen className="w-4 h-4" /> Mains tests dekhein &rarr;
                </Link>
              </div>
              <div className="grid grid-cols-3 gap-3 shrink-0">
                {[
                  { label: 'Submitted', value: String(mySubmissions.length) },
                  { label: 'Checked', value: String(evaluatedSubs.length) },
                  { label: 'Avg score', value: avgPct === null ? '—' : `${avgPct}%` },
                ].map(s => (
                  <div key={s.label} className="min-w-[92px] rounded-2xl bg-white/5 border border-white/10 px-4 py-3 text-center">
                    <span className="block text-2xl font-heading font-black text-white">{s.value}</span>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-0.5">{s.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* ── Left: submit form ── */}
          <form onSubmit={handleSubmitCopy} className="lg:col-span-7 space-y-5">
            {successMsg && (
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-sm font-bold flex items-start gap-2">
                <CheckCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* STEP 1 — choose test */}
            <section className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-3">
                {stepBadge(1, step1Done)}
                <div>
                  <h2 className="font-heading font-black text-base text-[var(--text-color)]">Test chuniye</h2>
                  <p className="text-[11px] text-slate-500">Series chunna zaroori nahi; test zaroori hai.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">{t('uploadMains.selectSeries')}</span>
                  <select
                    value={selectedSeriesId}
                    onChange={e => { setSelectedSeriesId(e.target.value); setSuccessMsg(''); }}
                    className={selectClass}
                  >
                    <option value="">Sabhi Mains tests</option>
                    {testSeriesList.map(ts => (
                      <option key={ts.id} value={ts.id}>{ts.title}</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1.5 block">
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">{t('uploadMains.selectTest')} *</span>
                  {mainsTests.length === 0 ? (
                    <div className="px-4 py-3 rounded-2xl bg-[#F28C00]/10 border border-[#F28C00]/25 text-xs text-[#C46F00] dark:text-[#F7B44C] font-semibold">
                      Abhi koi Mains test publish nahi hua hai.
                    </div>
                  ) : (
                    <select
                      value={selectedTestId}
                      onChange={e => { setSelectedTestId(e.target.value); setSuccessMsg(''); }}
                      required
                      className={selectClass}
                    >
                      {mainsTests.map(mt => (
                        <option key={mt.id} value={mt.id}>{mt.title}</option>
                      ))}
                    </select>
                  )}
                </label>
              </div>

              {selectedTest && (
                <div className="rounded-2xl bg-[var(--bg-color)] border border-[var(--card-border)] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-heading font-black text-sm text-[var(--text-color)] leading-snug">{selectedTest.title}</p>
                      {selectedTest.titleHi && <p className="text-xs font-semibold text-[#C46F00] dark:text-[#F7B44C] mt-0.5">{selectedTest.titleHi}</p>}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="px-2.5 py-1 rounded-lg bg-[#0C1220] dark:bg-white/10 text-white text-[10px] font-black uppercase tracking-wide">
                        {selectedTest.maxMarks || 100} marks
                      </span>
                      {Boolean(selectedTest.isFree) && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-black uppercase">Free</span>
                      )}
                    </div>
                  </div>
                  {selectedTest.description && <p className="text-xs text-slate-500 leading-relaxed">{selectedTest.description}</p>}
                  {selectedTest.syllabus && (
                    <p className="text-xs text-slate-500"><span className="font-bold text-slate-600 dark:text-slate-300">Syllabus:</span> {selectedTest.syllabus}</p>
                  )}
                  {materials.length > 0 && (
                    <div className="pt-3 border-t border-[var(--card-border)] space-y-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">Test material</span>
                      <div className="grid grid-cols-2 gap-2">
                        {materials.map(m => (
                          <a
                            key={m.label}
                            href={m.url}
                            target="_blank"
                            rel="noreferrer"
                            className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold hover:-translate-y-0.5 transition-transform ${toneClass[m.tone]}`}
                          >
                            <Download className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{m.label}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* STEP 2 — medium */}
            <section className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-3">
                {stepBadge(2, true)}
                <div>
                  <h2 className="font-heading font-black text-base text-[var(--text-color)]">Aapne kis medium mein likha?</h2>
                  <p className="text-[11px] text-slate-500">Copy usi bhasha ke evaluator ko jayegi.</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[var(--bg-color)] border border-[var(--card-border)]">
                {([['English', 'English Medium'], ['Hindi', 'हिंदी माध्यम']] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setCandidateMedium(val)}
                    aria-pressed={candidateMedium === val}
                    className={`py-2.5 rounded-xl text-sm font-black transition-all cursor-pointer ${
                      candidateMedium === val
                        ? 'bg-[#0C1220] dark:bg-[#F28C00] text-white dark:text-[#0C1220] shadow-sm'
                        : 'text-slate-500 hover:text-[var(--text-color)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </section>

            {/* STEP 3 — upload */}
            <section className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-3">
                {stepBadge(3, step3Done)}
                <div>
                  <h2 className="font-heading font-black text-base text-[var(--text-color)]">{t('uploadMains.uploadPDF')}</h2>
                  <p className="text-[11px] text-slate-500">Sirf PDF, zyada se zyada {maxMb} MB. Saare page saaf aur seedhe scan karein.</p>
                </div>
              </div>

              {!pdfFile ? (
                <label
                  onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={e => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) handlePdfFile(f); }}
                  className={`block cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
                    dragOver ? 'border-[#F28C00] bg-[#F28C00]/5' : 'border-[var(--card-border)] hover:border-[#F28C00]/60 bg-[var(--bg-color)]'
                  }`}
                >
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F28C00]/10 text-[#F28C00] flex items-center justify-center">
                    <Upload className="w-6 h-6" />
                  </div>
                  <p className="mt-3 text-sm font-black text-[var(--text-color)]">PDF yahan chhodiye ya click karke chuniye</p>
                  <p className="text-xs text-slate-500 mt-1">Phone se: scanner app se saare page ek PDF mein banakar daalein</p>
                  <input type="file" accept="application/pdf" onChange={handlePdfFileChange} className="sr-only" />
                </label>
              ) : (
                <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--bg-color)] p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-[#8B1A2B]/10 text-[#8B1A2B] dark:text-rose-300 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[var(--text-color)] truncate">{pdfFile.name}</p>
                      <p className="text-[11px] text-slate-500">{(pdfFile.size / (1024 * 1024)).toFixed(2)} MB</p>
                    </div>
                    {uploadingPdf ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C46F00] dark:text-[#F7B44C] shrink-0">
                        <RefreshCw className="w-4 h-4 animate-spin" /> Upload ho raha hai
                      </span>
                    ) : uploadedUrl ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle className="w-4 h-4" /> Upload ho gaya
                      </span>
                    ) : null}
                  </div>
                  {uploadingPdf && (
                    <div className="h-1.5 rounded-full bg-[var(--card-border)] overflow-hidden">
                      <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#F28C00] to-[#8B1A2B] animate-pulse" />
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--card-border)] hover:border-[#F28C00] text-xs font-bold text-[var(--text-color)] cursor-pointer">
                      <RefreshCw className="w-3.5 h-3.5" /> Doosri file
                      <input type="file" accept="application/pdf" onChange={handlePdfFileChange} className="sr-only" />
                    </label>
                    {pdfPreviewUrl && (
                      <button
                        type="button"
                        onClick={() => setShowPreview(v => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--card-border)] hover:border-[#F28C00] text-xs font-bold text-[var(--text-color)] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> {showPreview ? 'Preview band karein' : 'Preview dekhein'}
                      </button>
                    )}
                  </div>
                  {showPreview && pdfPreviewUrl && (
                    <div className="rounded-xl overflow-hidden border border-[var(--card-border)] h-80 bg-slate-900">
                      <iframe src={pdfPreviewUrl} className="w-full h-full" title="PDF Preview" />
                    </div>
                  )}
                </div>
              )}

              <label className="block space-y-1.5">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Evaluator ke liye note (optional)</span>
                <textarea
                  rows={2}
                  placeholder="Jaise: 10 mein se 8 sawaal kiye, optional paper…"
                  value={submissionText}
                  onChange={e => setSubmissionText(e.target.value)}
                  className="w-full px-4 py-3 bg-[var(--bg-color)] border border-[var(--card-border)] rounded-2xl text-sm text-[var(--text-color)] outline-none focus:border-[#F28C00] focus:ring-2 focus:ring-[#F28C00]/20 transition resize-none"
                />
              </label>
            </section>

            {existingSubmissionForTest && (
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs space-y-2">
                <p className="flex items-center gap-2 font-black text-sm"><CheckCircle className="w-4 h-4" /> Is test ki copy jama ho chuki hai</p>
                <p>Status: <b>{existingSubmissionForTest.status || 'Submitted'}</b>. Ek test ke liye ek hi copy jama hoti hai.</p>
                {existingSubmissionForTest.submissionUrl && (
                  <a href={existingSubmissionForTest.submissionUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black">
                    <Eye className="w-3.5 h-3.5" /> Jama ki hui copy dekhein
                  </a>
                )}
              </div>
            )}

            {effectiveSeries && !canSubmitForTest && !checkingEnrollment && !existingSubmissionForTest && (
              <div className="p-4 rounded-2xl bg-[#F28C00]/10 border border-[#F28C00]/30 text-[#9A5700] dark:text-[#F7B44C] text-xs space-y-2">
                <p className="flex items-center gap-2 font-black text-sm"><Lock className="w-4 h-4" /> Is test ke liye enrollment chahiye</p>
                <p>Aap is test series mein enrolled nahi hain. Series kharidne ya admin se access milne ke baad copy jama kar sakte hain.</p>
                <Link href={testSeriesPath(effectiveSeries)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F28C00] hover:bg-[#C46F00] text-[#0C1220] font-black">
                  Plans dekhein &amp; enroll karein &rarr;
                </Link>
              </div>
            )}

            {validationError && (
              <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-sm font-bold flex items-start gap-2">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{validationError}</span>
              </div>
            )}

            <div className="sticky bottom-3 z-10">
              <button
                type="submit"
                disabled={submitBlocked}
                className={`w-full py-4 rounded-2xl text-sm font-heading font-black flex items-center justify-center gap-2 shadow-lg transition-all ${
                  submitBlocked
                    ? 'bg-slate-300 dark:bg-slate-800 text-slate-500 cursor-not-allowed'
                    : 'bg-[#F28C00] hover:bg-[#C46F00] text-[#0C1220] cursor-pointer hover:-translate-y-0.5'
                }`}
              >
                {submittingCopy ? <RefreshCw className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                {submittingCopy
                  ? t('uploadMains.submitting')
                  : existingSubmissionForTest
                  ? 'Copy jama ho chuki hai'
                  : checkingEnrollment
                  ? 'Access check ho raha hai…'
                  : !canSubmitForTest
                  ? 'Enrollment ke baad submit kar sakte hain'
                  : !uploadedUrl
                  ? 'Pehle PDF upload karein'
                  : t('uploadMains.submit')}
              </button>
            </div>
          </form>

          {/* ── Right: my submissions ── */}
          <aside className="lg:col-span-5 lg:sticky lg:top-6">
            <div className="bg-[var(--card-bg)] border border-[var(--card-border)] rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-heading font-black text-base text-[var(--text-color)] flex items-center gap-2">
                  <Clock className="w-5 h-5 text-[#F28C00]" /> Meri copies
                </h3>
                <button
                  type="button"
                  onClick={loadSubmissions}
                  aria-label="Refresh"
                  className="p-2 rounded-xl text-slate-400 hover:text-[var(--text-color)] hover:bg-slate-500/10 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingSubmissions ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {loadingSubmissions ? (
                <div className="space-y-3">
                  {[0, 1].map(i => <div key={i} className="h-24 rounded-2xl bg-[var(--bg-color)] animate-pulse" />)}
                </div>
              ) : mySubmissions.length === 0 ? (
                <div className="p-8 text-center rounded-2xl bg-[var(--bg-color)] border border-dashed border-[var(--card-border)] space-y-2">
                  <FileText className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-sm font-bold text-[var(--text-color)]">Abhi koi copy jama nahi hui</p>
                  <p className="text-xs text-slate-500">Pehli copy jama karte hi uska status yahan dikhega.</p>
                </div>
              ) : (
                <div className="space-y-3 max-h-[640px] overflow-y-auto pr-1">
                  {mySubmissions.map(sub => {
                    const isEvaluated = sub.status === 'Evaluated';
                    const max = Number(sub.maxMarks) || 100;
                    const pct = isEvaluated && typeof sub.grade === 'number' ? Math.max(0, Math.min(100, (Number(sub.grade) / max) * 100)) : null;
                    let rubrics: RubricsBreakdown | null = null;
                    if (isEvaluated && sub.rubricsBreakdown) {
                      try {
                        rubrics = typeof sub.rubricsBreakdown === 'string' ? JSON.parse(sub.rubricsBreakdown) as RubricsBreakdown : sub.rubricsBreakdown as RubricsBreakdown;
                      } catch { rubrics = null; }
                    }
                    const rubricItems = rubrics ? ([
                      ['Intro', rubrics.introduction],
                      ['Content', rubrics.contentAndFacts],
                      ['Structure', rubrics.structuringDiagrams],
                      ['Conclusion', rubrics.conclusion],
                    ] as Array<[string, number | undefined]>).filter(([, v]) => v !== undefined) : [];
                    return (
                      <div key={sub.id} className="rounded-2xl bg-[var(--bg-color)] border border-[var(--card-border)] p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[10px] font-black uppercase tracking-wide text-[#C46F00] dark:text-[#F7B44C] block truncate">
                              {sub.testSeriesTitle || 'Mains'}
                            </span>
                            <h4 className="font-heading font-extrabold text-sm text-[var(--text-color)] leading-snug">{sub.testTitle || 'Mains test'}</h4>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {new Date(sub.submittedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                            </p>
                          </div>
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase border shrink-0 ${statusStyle(sub.status)}`}>
                            {sub.status || 'Submitted'}
                          </span>
                        </div>

                        {pct !== null && (
                          <div className="space-y-1.5">
                            <div className="flex items-baseline justify-between">
                              <span className="text-lg font-heading font-black text-[var(--text-color)]">
                                {sub.grade}<span className="text-xs text-slate-500 font-bold"> / {max}</span>
                              </span>
                              <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">{Math.round(pct)}%</span>
                            </div>
                            <div className="h-2 rounded-full bg-[var(--card-border)] overflow-hidden">
                              <div className="h-full rounded-full bg-gradient-to-r from-[#F28C00] to-emerald-500" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        )}

                        {rubricItems.length > 0 && (
                          <div className="grid grid-cols-4 gap-1.5">
                            {rubricItems.map(([k, v]) => (
                              <div key={k} className="rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] px-2 py-1.5 text-center">
                                <span className="block text-[9px] font-bold uppercase text-slate-400">{k}</span>
                                <span className="block text-xs font-black text-[var(--text-color)]">{v}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {isEvaluated && sub.feedback && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] p-3">
                            <span className="font-black text-[var(--text-color)]">Feedback: </span>{sub.feedback}
                          </p>
                        )}

                        <div className="flex flex-wrap gap-2">
                          {sub.submissionUrl && (
                            <a href={sub.submissionUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--card-border)] hover:border-[#F28C00] text-xs font-bold text-[var(--text-color)]">
                              <Eye className="w-3.5 h-3.5" /> Meri copy
                            </a>
                          )}
                          {isEvaluated && sub.evaluatedCopyUrl && (
                            <a href={sub.evaluatedCopyUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black">
                              <Download className="w-3.5 h-3.5" /> Checked copy
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </StudentPortalShell>
  );
}
