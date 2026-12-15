'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { Search, ArrowRight, Clock, Calendar, ChevronDown, GraduationCap, FileText } from 'lucide-react';
import { db, Course } from '@/services/db';
import { useTranslation } from '@/context/LocaleContext';

import { useSearchParams } from 'next/navigation';

type CategoryType = 'All' | 'Prelims' | 'Mains' | 'Interview';
type ExamType = 'All' | 'BPSC' | 'Arunachal PCS';
type FormatType = 'All' | 'Live' | 'Recorded';

function CoursesContent() {
  const { t, locale } = useTranslation();
  const searchParams = useSearchParams();
  const initialCat = (searchParams.get('category') as CategoryType) || 'All';
  const initialExam = (searchParams.get('exam') as ExamType) || 'All';
  const initialFormat = (searchParams.get('format') as FormatType) || 'All';

  const [selectedExam, setSelectedExam] = useState<ExamType>(initialExam);
  const [selectedCategory, setSelectedCategory] = useState<CategoryType>(initialCat);
  const [selectedFormat, setSelectedFormat] = useState<FormatType>(initialFormat);
  const [searchQuery, setSearchQuery] = useState('');
  const [coursesList, setCoursesList] = useState<Course[]>([]);

  useEffect(() => {
    const loadCourses = async () => {
      try {
        const c = await db.getCourses();
        if (c) {
          setCoursesList(c);
        }
      } catch (err) {
        console.error('Failed loading courses:', err);
      }
    };
    loadCourses();
  }, []);

  const exams: ExamType[] = ['All', 'BPSC', 'Arunachal PCS'];
  const categories: CategoryType[] = ['All', 'Prelims', 'Mains', 'Interview'];
  const formats: { id: FormatType; label: string }[] = [
    { id: 'All', label: 'All Formats' },
    { id: 'Live', label: '🔴 Live Batches' },
    { id: 'Recorded', label: '📼 Recorded Courses' }
  ];

  const filteredCourses = coursesList.filter(course => {
    const matchesExam = selectedExam === 'All' || 
      (course.exam && course.exam.toLowerCase().includes(selectedExam.toLowerCase())) ||
      (course.title && course.title.toLowerCase().includes(selectedExam.toLowerCase())) ||
      (selectedExam === 'BPSC' && (!course.exam || course.title.includes('BPSC')));

    const matchesCategory = selectedCategory === 'All' || course.category === selectedCategory;

    const isLiveCourse = course.courseFormat === 'live' ||
      course.title?.toLowerCase().includes('live') ||
      course.description?.toLowerCase().includes('live') ||
      course.schedule?.toLowerCase().includes('live');

    const matchesFormat = selectedFormat === 'All' ||
      (selectedFormat === 'Live' && isLiveCourse) ||
      (selectedFormat === 'Recorded' && (course.courseFormat === 'recorded' || course.description?.toLowerCase().includes('recorded') || course.schedule?.toLowerCase().includes('recorded')));

    const matchesSearch = (course.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (course.description || '').toLowerCase().includes(searchQuery.toLowerCase());
    return matchesExam && matchesCategory && matchesFormat && matchesSearch;
  });

  return (
    <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-16 space-y-10 font-body">
      {/* Page Header */}
      <div className="space-y-4">
        <h1 className="text-3xl sm:text-4xl font-heading font-extrabold text-brand-primary tracking-tight">
          {t('courses.subtitle')}
        </h1>
        <p className="text-slate-500 text-xs sm:text-sm max-w-xl">
          {t('courses.personalizedDesc')}
        </p>
      </div>

        {/* Filters and Search Bar */}
        <div className="flex flex-col lg:flex-row gap-4 items-center justify-between bg-[var(--card-bg)] p-5 rounded-2xl border border-[var(--card-border)] shadow-xs">
          {/* Search */}
          <div className="relative w-full lg:w-72">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder={t('common.search')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 text-xs bg-[var(--card-bg)] border border-[var(--card-border)] rounded-xl outline-none text-[var(--text-color)] focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-3 w-full lg:w-auto items-center">
            {/* Exam Dropdown */}
            <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-900/60 px-3.5 py-2 rounded-2xl border border-[var(--card-border)] w-full sm:w-auto shadow-xs">
              <label htmlFor="exam-select" className="text-[10px] font-extrabold uppercase text-slate-500 dark:text-slate-400 shrink-0">
                Exam:
              </label>
              <div className="relative flex-1 sm:flex-none">
                <select
                  id="exam-select"
                  value={selectedExam}
                  onChange={(e) => setSelectedExam(e.target.value as ExamType)}
                  className="w-full sm:w-40 appearance-none bg-transparent pr-7 pl-1 text-xs font-extrabold text-[var(--text-color)] outline-none cursor-pointer"
                >
                  {exams.map((ex) => (
                    <option key={ex} value={ex} className="bg-[var(--card-bg)] text-[var(--text-color)] font-extrabold py-1">
                      {ex === 'All' ? 'All State Exams' : ex}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Stage Category Dropdown */}
            <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-900/60 px-3.5 py-2 rounded-2xl border border-[var(--card-border)] w-full sm:w-auto shadow-xs">
              <label htmlFor="stage-select" className="text-[10px] font-extrabold uppercase text-slate-500 dark:text-slate-400 shrink-0">
                Stage:
              </label>
              <div className="relative flex-1 sm:flex-none">
                <select
                  id="stage-select"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value as CategoryType)}
                  className="w-full sm:w-36 appearance-none bg-transparent pr-7 pl-1 text-xs font-extrabold text-[var(--text-color)] outline-none cursor-pointer"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat} className="bg-[var(--card-bg)] text-[var(--text-color)] font-extrabold py-1">
                      {cat === 'All' ? 'All Stages' : cat}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Mode / Format Dropdown */}
            <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-900/60 px-3.5 py-2 rounded-2xl border border-[var(--card-border)] w-full sm:w-auto shadow-xs">
              <label htmlFor="format-select" className="text-[10px] font-extrabold uppercase text-slate-500 dark:text-slate-400 shrink-0">
                Format:
              </label>
              <div className="relative flex-1 sm:flex-none">
                <select
                  id="format-select"
                  value={selectedFormat}
                  onChange={(e) => setSelectedFormat(e.target.value as FormatType)}
                  className="w-full sm:w-40 appearance-none bg-transparent pr-7 pl-1 text-xs font-extrabold text-[var(--text-color)] outline-none cursor-pointer"
                >
                  {formats.map((fmt) => (
                    <option key={fmt.id} value={fmt.id} className="bg-[var(--card-bg)] text-[var(--text-color)] font-extrabold py-1">
                      {fmt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>
        </div>

        {/* Courses Grid */}
        {filteredCourses.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 items-start">
            {filteredCourses.map((course) => {
              const mentions = (word: string) =>
                [course.title, course.description].some(text => text?.toLowerCase().includes(word));
              const isLive = course.courseFormat === 'live' || mentions('live');
              const isRecorded = !isLive && (
                course.courseFormat === 'recorded' ||
                course.description?.toLowerCase().includes('recorded') ||
                course.schedule?.toLowerCase().includes('recorded')
              );

              const toNumber = (value: unknown) => parseInt(String(value ?? '').replace(/[^\d]/g, ''), 10) || 0;
              const feeNum = toNumber(course.fee);
              const originalNum = course.originalPrice ? toNumber(course.originalPrice) : (course.price || 0);
              const feeLabel = !course.fee
                ? 'Contact Us'
                : String(course.fee).startsWith('₹') || !feeNum
                  ? String(course.fee)
                  : `₹${feeNum.toLocaleString('en-IN')}`;
              const discountLabel = feeNum > 0
                ? course.discount || (originalNum > feeNum ? `${Math.round(((originalNum - feeNum) / originalNum) * 100)}% OFF` : null)
                : null;

              // Some courses repeat the title as their description; don't print it twice.
              const description = course.description?.trim();
              const showDescription = description && description.toLowerCase() !== course.title?.trim().toLowerCase();

              return (
                <article
                  key={course.id}
                  className="course-card-premium rounded-2xl shadow-md flex flex-col min-w-0"
                >
                  {/* Natural aspect ratio: the banner is never cropped or letterboxed */}
                  {course.thumbnailUrl && (
                    <img
                      src={course.thumbnailUrl}
                      alt={course.title}
                      className="block w-full h-auto shrink-0"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}

                  <div className="flex flex-col gap-4 p-5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 text-[11px] font-extrabold tracking-wider uppercase border border-amber-500/30">
                        {course.category || 'BATCH'}
                      </span>
                      {isLive && (
                        <span className="px-2.5 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[11px] font-extrabold tracking-wider uppercase border border-rose-500/20 flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
                          LIVE
                        </span>
                      )}
                      {isRecorded && (
                        <span className="px-2.5 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[11px] font-extrabold tracking-wider uppercase border border-blue-500/20">
                          RECORDED
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="font-heading font-bold text-base text-slate-900 dark:text-white break-words">
                        {course.title}
                      </h3>
                      {showDescription && (
                        <p className="text-xs font-medium text-slate-600 dark:text-slate-300 break-words">
                          {description}
                        </p>
                      )}
                    </div>

                    {course.syllabus?.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-amber-700 dark:text-amber-400 font-extrabold uppercase tracking-wider">Syllabus Highlights</p>
                        <ul className="space-y-1 text-slate-700 dark:text-slate-300">
                          {course.syllabus.map((item, idx) => (
                            <li key={idx} className="flex items-start gap-2 text-xs font-medium">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-[7px] shrink-0" />
                              <span className="min-w-0 break-words">{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {course.features?.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-amber-700 dark:text-amber-400 font-extrabold uppercase tracking-wider">Key Highlights</p>
                        <div className="flex flex-wrap gap-1.5">
                          {course.features.map((feat, idx) => (
                            <span key={idx} className="max-w-full px-2 py-0.5 bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-white border border-slate-200 dark:border-white/15 rounded text-[11px] font-bold break-words">
                              {feat}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {course.syllabusPdfUrl && (
                      <div className="flex items-center gap-2 p-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-900/30 text-blue-700 dark:text-blue-300">
                        <FileText className="w-4 h-4 shrink-0" />
                        <span className="text-[11px] font-bold">Official Syllabus PDF Attached</span>
                      </div>
                    )}

                    <div className="pt-4 space-y-3 border-t border-slate-200 dark:border-white/10">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-white/5 min-w-0">
                          <Clock className="w-4 h-4 mt-0.5 text-amber-500 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider">{t('courses.duration')}</p>
                            <p className="text-xs text-slate-800 dark:text-slate-200 font-extrabold break-words">{course.duration || 'Flexible'}</p>
                          </div>
                        </div>
                        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/20 min-w-0">
                          <Calendar className="w-4 h-4 mt-0.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider">{t('courses.fee')}</p>
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span className="text-xs text-amber-700 dark:text-amber-400 font-extrabold break-words min-w-0">{feeLabel}</span>
                              {feeNum > 0 && originalNum > feeNum && (
                                <span className="text-[11px] text-slate-400 line-through font-bold">₹{originalNum.toLocaleString('en-IN')}</span>
                              )}
                              {discountLabel && (
                                <span className="text-[11px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-extrabold px-1 rounded uppercase">
                                  {discountLabel}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* after:inset-0 stretches this link over the card, so the whole card is clickable */}
                      <Link
                        href={`/courses/${course.slug || course.id}`}
                        aria-label={`${t('courses.details')}: ${course.title}`}
                        className="w-full px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold rounded-xl transition-colors inline-flex items-center justify-center gap-2 uppercase tracking-wider after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-amber-600"
                      >
                        <span>{t('courses.details')}</span>
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
        </div>
      ) : (
        <div className="bg-gradient-to-br from-amber-500/5 via-slate-50 to-blue-500/5 dark:from-slate-900 dark:via-slate-900/60 dark:to-slate-900 rounded-2xl border border-dashed border-amber-500/30 p-10 sm:p-16 text-center space-y-5 shadow-xs max-w-3xl mx-auto my-8">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center mx-auto shadow-inner">
            <GraduationCap className="w-8 h-8" />
          </div>
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-[11px] font-extrabold uppercase tracking-widest">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
            Coming Soon • Upcoming Batches
          </div>
          <h3 className="text-2xl sm:text-3xl font-heading font-bold text-slate-900 dark:text-white">
            {locale === 'hi' ? 'नए कोर्सेज और टेस्ट सीरीज़ जल्द शुरू हो रहे हैं' : 'New Batches & Mentorship Modules Coming Soon'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto font-medium leading-relaxed">
            {locale === 'hi'
              ? 'प्रशासनिक सेवा (UPSC & BPSC) के नए इंटीग्रेटेड फाउंडेशन व मेन्स राइटिंग बैच तैयार किए जा रहे हैं। बैच शेड्यूल जल्द ही यहाँ एक्टिवेट होगा।'
              : 'Our faculty team is preparing the upcoming batch schedules, prelims test modules, and comprehensive mentorship cohorts. New courses will appear here dynamically as admissions open.'}
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <Link
              href="/"
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs transition-all shadow-md inline-flex items-center gap-1.5"
            >
              <span>Back to Homepage</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Courses() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-[var(--bg-color)] flex items-center justify-center text-[var(--text-color)] text-xs font-bold uppercase tracking-wider">
        Loading Courses...
      </div>
    }>
      <CoursesContent />
    </Suspense>
  );
}
