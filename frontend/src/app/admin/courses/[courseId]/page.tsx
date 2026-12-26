/* eslint-disable @next/next/no-img-element */
'use client';

import { use, useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { 
  ChevronLeft, Plus, Trash2, Edit3, FileText, Play, FolderOpen, Save, 
  Check, BookOpen, X, EyeOff, Radio, Info, Users, Video, HelpCircle, CheckSquare, Inbox,
  Copy, Key, RefreshCw, Upload, Search, Download, GraduationCap
} from 'lucide-react';
import MediaPicker from '@/components/MediaPicker';
import QuizQuestionImport from '@/components/admin/QuizQuestionImport';
import { db, ExamData } from '@/services/db';
import { notify } from '@/utils/notify';

interface Lesson {
  id: string;
  title: string;
  type: string;
  videoUrl?: string;
  duration: string;
  isFree?: boolean;
  notesPdfUrl?: string;
  dppPdfUrl?: string;
  liveClassType?: 'youtube' | 'zoom' | 'meet' | 'custom' | string;
  liveScheduledAt?: string;
  liveMeetingUrl?: string;
  liveStatus?: 'scheduled' | 'live' | 'ended' | string;
  recordingUrl?: string;
  liveStreamKey?: string;
  customRtmpUrl?: string;
  playbackHlsUrl?: string;
}

interface Section {
  id: string;
  title: string;
  lessons: Lesson[];
}

interface FacultyMember {
  id: string;
  name: string;
  role: string;
  experience: string;
  avatar: string;
  bio: string;
}

interface DemoLecture {
  title: string;
  teacher?: string;
  duration: string;
  url: string;
}

interface FaqItem {
  q: string;
  a: string;
}

interface SyllabusSubject {
  subject: string;
  topics: string[];
}

interface CourseData {
  id?: string;
  title: string;
  exam: string;
  category: string;
  description: string;
  overview: string;
  thumbnailUrl: string;
  fee: string | number;
  originalPrice?: string | number;
  discount?: string;
  duration: string;
  schedule: string;
  validityMonths?: number;
  isPublished: boolean;
  features: string[];
  faculty: FacultyMember[];
  demoLectures: DemoLecture[];
  faq: FaqItem[];
  syllabus: SyllabusSubject[];
  syllabusPdfUrl?: string;
  [key: string]: unknown;
}

interface SyllabusSubject {
  subject: string;
  topics: string[];
}

interface Quiz {
  id: string;
  title: string;
  description: string;
  timeLimitMins: number;
  passingScore: number;
  isPublished: boolean;
}

interface Question {
  id: string;
  quizId: string;
  questionText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctAnswer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  marks: number;
  negativeMarks: number;
}

interface Assignment {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  maxMarks: number;
  submissionType: 'pdf' | 'text';
  isPublished: boolean | number;
  questionPaperUrl?: string;
  modelAnswerUrl?: string;
}

interface AssignmentSubmission {
  id: string;
  userId: string;
  fullName?: string;
  email?: string;
  submissionUrl?: string;
  submissionText?: string;
  submittedAt?: string;
  grade?: number | null;
  feedback?: string;
}

const EMPTY_ASSIGNMENT: Partial<Assignment> = { title: '', description: '', dueDate: '', maxMarks: 100, submissionType: 'pdf', isPublished: true, questionPaperUrl: '', modelAnswerUrl: '' };

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';

export default function CourseEditorPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = use(params);
  const [activeTab, setActiveTab] = useState<'overview' | 'syllabus' | 'faculty' | 'demo' | 'faq' | 'quizzes' | 'assignments' | 'students'>(() => {
    if (typeof window !== 'undefined') {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const urlTab = urlParams.get('tab');
        const savedTab = localStorage.getItem(`course_editor_tab_${courseId}`);
        const validTab = urlTab || savedTab;
        if (validTab && ['overview', 'syllabus', 'faculty', 'demo', 'faq', 'quizzes', 'assignments', 'students'].includes(validTab)) {
          return validTab as 'overview' | 'syllabus' | 'faculty' | 'demo' | 'faq' | 'quizzes' | 'assignments' | 'students';
        }
      } catch {
        // Ignore storage or URL parsing errors
      }
    }
    return 'overview';
  });
  const [loading, setLoading] = useState(true);

  // Dynamic Exams List
  const [availableExams, setAvailableExams] = useState<ExamData[]>([]);

  // Enrolled Students tab states
  const [students, setStudents] = useState<Array<{ enrollmentId?: string; userId: string; fullName: string; mobile?: string; email?: string; state?: string; district?: string; enrolledAt: string; paymentStatus?: string; paymentOrderId?: string; amountPaid?: number }>>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [isAddStudentModalOpen, setIsAddStudentModalOpen] = useState(false);
  const [studentSearchText, setStudentSearchText] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ id?: string; fullName?: string; email?: string; mobile?: string }>>([]);
  const [filterEmail, setFilterEmail] = useState('');
  const [filterState, setFilterState] = useState('');
  const [filterDistrict, setFilterDistrict] = useState('');
  const [uploadingSyllabusPdf, setUploadingSyllabusPdf] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && activeTab) {
      try {
        localStorage.setItem(`course_editor_tab_${courseId}`, activeTab);
        const url = new URL(window.location.href);
        if (url.searchParams.get('tab') !== activeTab) {
          url.searchParams.set('tab', activeTab);
          window.history.replaceState(null, '', url.pathname + url.search);
        }
      } catch {
        // Ignore storage errors
      }
    }
  }, [activeTab, courseId]);

  // Course metadata state
  const [courseData, setCourseData] = useState<CourseData>({
    title: '',
    exam: 'BPSC',
    category: 'Prelims',
    description: '',
    overview: '',
    thumbnailUrl: '',
    fee: '0',
    originalPrice: '',
    discount: '',
    duration: '',
    schedule: '',
    isPublished: true,
    features: [] as string[],
    faculty: [] as FacultyMember[],
    demoLectures: [] as DemoLecture[],
    faq: [] as FaqItem[],
    syllabus: [] as SyllabusSubject[],
    syllabusPdfUrl: ''
  });
  const [savingSettings, setSavingSettings] = useState(false);

  // Curriculum State
  const [sections, setSections] = useState<Section[]>([]);
  
  // Quizzes State
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [selectedQuiz, setSelectedQuiz] = useState<Quiz | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);

  // Assignments State
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [openSubmissionsFor, setOpenSubmissionsFor] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [uploadingAssignmentFile, setUploadingAssignmentFile] = useState<'' | 'questionPaperUrl' | 'modelAnswerUrl'>('');
  const [showImportModal, setShowImportModal] = useState(false);

  // Modals / Form States
  const [showQuizModal, setShowQuizModal] = useState(false);
  const [quizForm, setQuizForm] = useState<Partial<Quiz>>({ title: '', description: '', timeLimitMins: 30, passingScore: 40 });
  const [showQuestionModal, setShowQuestionModal] = useState(false);
  const [questionForm, setQuestionForm] = useState<Partial<Question>>({ questionText: '', optionA: '', optionB: '', optionC: '', optionD: '', correctAnswer: 'A', explanation: '', marks: 1.0, negativeMarks: 0.33 });
  
  const [showAssignmentModal, setShowAssignmentModal] = useState(false);
  const [assignmentForm, setAssignmentForm] = useState<Partial<Assignment>>(EMPTY_ASSIGNMENT);

  const [showLessonModal, setShowLessonModal] = useState(false);
  const [lessonForm, setLessonForm] = useState({
    id: '',
    sectionId: '',
    title: '',
    type: 'video',
    videoUrl: '',
    duration: '15 mins',
    notesPdfUrl: '',
    dppPdfUrl: '',
    liveClassType: 'custom',
    liveScheduledAt: '',
    liveMeetingUrl: '',
    liveStatus: 'scheduled',
    recordingUrl: '',
    liveStreamKey: '',
    customRtmpUrl: 'rtmp://stream.finalattemptias.com/live',
    playbackHlsUrl: '',
    isFree: false
  });
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedRtmp, setCopiedRtmp] = useState(false);
  const [generatingKey, setGeneratingKey] = useState(false);

  // Site Course Content Edit Modals
  const [showFacultyModal, setShowFacultyModal] = useState(false);
  const [facultyForm, setFacultyForm] = useState<FacultyMember>({ id: '', name: '', role: '', experience: '', avatar: '', bio: '' });
  
  const [showDemoModal, setShowDemoModal] = useState(false);
  const [demoForm, setDemoForm] = useState<DemoLecture>({ title: '', teacher: '', duration: '15 mins', url: '' });

  const [showFaqModal, setShowFaqModal] = useState(false);
  const [faqForm, setFaqForm] = useState<{ index: number | null; q: string; a: string }>({ index: null, q: '', a: '' });

  const [showSyllabusSubjectModal, setShowSyllabusSubjectModal] = useState(false);
  const [syllabusSubjectForm, setSyllabusSubjectForm] = useState<{ index: number | null; subject: string; topicsStr: string }>({ index: null, subject: '', topicsStr: '' });

  const [newFeatureText, setNewFeatureText] = useState('');

  // Media picker target helper
  const [mediaPickerConfig, setMediaPickerConfig] = useState<{ isOpen: boolean; target: 'lesson' | 'faculty' | 'demo' | 'course_thumbnail' }>({ isOpen: false, target: 'lesson' });

  const getAdminAuthHeaders = useCallback((): Record<string, string> => {
    const token = typeof window !== 'undefined'
      ? (localStorage.getItem('admin_token') || localStorage.getItem('finalattempt_admin_token') || localStorage.getItem('access_token') || '')
      : '';
    return token ? { 'Authorization': `Bearer ${token}` } : {};
  }, []);

  const fetchCourseDetails = useCallback(async (isInitial = false) => {
    if (!isInitial) setLoading(true);
    try {
      const curRes = await fetch(`${BACKEND_URL}/api/lms/courses/${courseId}/sections`, { headers: getAdminAuthHeaders() });
      const curData = await curRes.json();
      if (curData.success && curData.data) {
        const c = curData.data.course || {};
        setCourseData({
          id: c.id || courseId,
          title: c.title || '',
          exam: c.exam || 'BPSC',
          category: c.category || 'Prelims',
          description: c.description || '',
          overview: c.overview || '',
          thumbnailUrl: c.thumbnailUrl || '',
          fee: c.fee !== undefined ? c.fee : '0',
          originalPrice: c.originalPrice || '',
          discount: c.discount || '',
          duration: c.duration || '',
          schedule: c.schedule || '',
          isPublished: c.isPublished !== false,
          features: Array.isArray(c.features) ? c.features : [],
          faculty: Array.isArray(c.faculty) ? c.faculty : [],
          demoLectures: Array.isArray(c.demoLectures) ? c.demoLectures : [],
          faq: Array.isArray(c.faq) ? c.faq : [],
          syllabus: Array.isArray(c.syllabus) ? c.syllabus : [],
          syllabusPdfUrl: c.syllabusPdfUrl || ''
        });
        setSections(curData.data.sections || []);
      }

      // Fetch dynamic exams hierarchy
      try {
        const exams = await db.getExamsHierarchy(true);
        if (exams && exams.length > 0) {
          setAvailableExams(exams);
        }
      } catch {}

      // Fetch enrolled students
      try {
        const stds = await db.getCourseEnrolledStudents(courseId);
        setStudents(stds || []);
      } catch {}

      const quizRes = await fetch(`${BACKEND_URL}/api/lms/courses/${courseId}/quizzes`, { headers: getAdminAuthHeaders() });
      const quizData = await quizRes.json();
      if (quizData.success) {
        setQuizzes(quizData.data || []);
      }

      const assignRes = await fetch(`${BACKEND_URL}/api/lms/courses/${courseId}/assignments`, { headers: getAdminAuthHeaders() });
      const assignData = await assignRes.json();
      if (assignData.success) {
        setAssignments(assignData.data || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [courseId, getAdminAuthHeaders]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) {
        fetchCourseDetails(true);
      }
    });
    return () => { active = false; };
  }, [fetchCourseDetails]);

  // Save whole Course Data parameters & tab contents to Backend DB
  const saveCourseDataToBackend = async (dataToSave?: CourseData) => {
    setSavingSettings(true);
    const payload = dataToSave || courseData;
    try {
      const res = await fetch(`${BACKEND_URL}/api/lms/courses/${courseId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        notify('Course content updated successfully!');
      } else {
        notify('Failed updating course. Check server logs.');
      }
    } catch (err) {
      console.error(err);
      notify('Error connecting to backend server.');
    } finally {
      setSavingSettings(false);
    }
  };

  // ── Overview Tab Handlers ──
  const handleAddFeature = () => {
    if (!newFeatureText.trim()) return;
    const nextFeatures = [...(courseData.features || []), newFeatureText.trim()];
    const nextData = { ...courseData, features: nextFeatures };
    setCourseData(nextData);
    setNewFeatureText('');
    saveCourseDataToBackend(nextData);
  };

  const handleRemoveFeature = (idx: number) => {
    const nextFeatures = (courseData.features || []).filter((_: string, i: number) => i !== idx);
    const nextData = { ...courseData, features: nextFeatures };
    setCourseData(nextData);
    saveCourseDataToBackend(nextData);
  };

  // ── Faculty Tab Handlers ──
  const handleSaveFaculty = (e: React.FormEvent) => {
    e.preventDefault();
    const existing: FacultyMember[] = courseData.faculty || [];
    let updated: FacultyMember[] = [];
    if (facultyForm.id) {
      updated = existing.map(f => f.id === facultyForm.id ? facultyForm : f);
    } else {
      updated = [...existing, { ...facultyForm, id: `fac-${Date.now()}` }];
    }
    const nextData = { ...courseData, faculty: updated };
    setCourseData(nextData);
    setShowFacultyModal(false);
    saveCourseDataToBackend(nextData);
  };

  const handleDeleteFaculty = (id: string) => {
    if (!window.confirm('Remove this faculty member from the course?')) return;
    const updated = (courseData.faculty || []).filter((f: FacultyMember) => f.id !== id);
    const nextData = { ...courseData, faculty: updated };
    setCourseData(nextData);
    saveCourseDataToBackend(nextData);
  };

  // ── Demo Lectures Tab Handlers ──
  const handleSaveDemo = (e: React.FormEvent) => {
    e.preventDefault();
    const existing: DemoLecture[] = courseData.demoLectures || [];
    const updated = [...existing, demoForm];
    const nextData = { ...courseData, demoLectures: updated };
    setCourseData(nextData);
    setShowDemoModal(false);
    saveCourseDataToBackend(nextData);
  };

  const handleDeleteDemo = (idx: number) => {
    if (!window.confirm('Delete this demo lecture?')) return;
    const updated = (courseData.demoLectures || []).filter((_: DemoLecture, i: number) => i !== idx);
    const nextData = { ...courseData, demoLectures: updated };
    setCourseData(nextData);
    saveCourseDataToBackend(nextData);
  };

  // ── FAQ Tab Handlers ──
  const handleSaveFaq = (e: React.FormEvent) => {
    e.preventDefault();
    const existing: FaqItem[] = courseData.faq || [];
    let updated: FaqItem[] = [];
    if (faqForm.index !== null) {
      updated = existing.map((item, i) => i === faqForm.index ? { q: faqForm.q, a: faqForm.a } : item);
    } else {
      updated = [...existing, { q: faqForm.q, a: faqForm.a }];
    }
    const nextData = { ...courseData, faq: updated };
    setCourseData(nextData);
    setShowFaqModal(false);
    saveCourseDataToBackend(nextData);
  };

  const handleDeleteFaq = (idx: number) => {
    if (!window.confirm('Delete this FAQ?')) return;
    const updated = (courseData.faq || []).filter((_: FaqItem, i: number) => i !== idx);
    const nextData = { ...courseData, faq: updated };
    setCourseData(nextData);
    saveCourseDataToBackend(nextData);
  };

  // ── Syllabus Subject/Topic Breakdown Handlers ──
  const handleSaveSyllabusSubject = (e: React.FormEvent) => {
    e.preventDefault();
    const topics = syllabusSubjectForm.topicsStr.split('\n').map(t => t.trim()).filter(Boolean);
    const existing: SyllabusSubject[] = courseData.syllabus || [];
    let updated: SyllabusSubject[] = [];
    if (syllabusSubjectForm.index !== null) {
      updated = existing.map((item, i) => i === syllabusSubjectForm.index ? { subject: syllabusSubjectForm.subject, topics } : item);
    } else {
      updated = [...existing, { subject: syllabusSubjectForm.subject, topics }];
    }
    const nextData = { ...courseData, syllabus: updated };
    setCourseData(nextData);
    setShowSyllabusSubjectModal(false);
    saveCourseDataToBackend(nextData);
  };

  const handleDeleteSyllabusSubject = (idx: number) => {
    if (!window.confirm('Delete this syllabus subject?')) return;
    const updated = (courseData.syllabus || []).filter((_: SyllabusSubject, i: number) => i !== idx);
    const nextData = { ...courseData, syllabus: updated };
    setCourseData(nextData);
    saveCourseDataToBackend(nextData);
  };

  // ── Students Management Handlers ──
  const loadStudents = useCallback(async () => {
    setLoadingStudents(true);
    try {
      const stds = await db.getCourseEnrolledStudents(courseId);
      setStudents(stds || []);
    } catch (e) {
      console.error('Error loading enrolled students:', e);
    } finally {
      setLoadingStudents(false);
    }
  }, [courseId]);

  const handleSearchStudents = async (val: string) => {
    setStudentSearchText(val);
    if (!val.trim()) { setSearchResults([]); return; }
    try {
      const token = typeof window !== 'undefined'
        ? (localStorage.getItem('admin_token') || localStorage.getItem('finalattempt_admin_token') || localStorage.getItem('access_token') || '')
        : '';
      const res = await fetch(`${BACKEND_URL}/api/auth/users`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      const list: { id?: string; fullName?: string; email?: string; mobile?: string }[] = Array.isArray(data) ? data : data.data || [];
      const query = val.toLowerCase().trim();
      const filtered = list.filter((u) => 
        (u.fullName && u.fullName.toLowerCase().includes(query)) || 
        (u.email && u.email.toLowerCase().includes(query)) ||
        (u.mobile && u.mobile.includes(query))
      );
      setSearchResults(filtered.slice(0, 10));
    } catch (searchErr) {
      console.error('Error searching students:', searchErr);
    }
  };

  const handleAddStudent = async (userId: string) => {
    try {
      const targetId = courseData.id || courseId;
      const res = await db.addStudentToCourse(targetId, userId);
      if (res.success) {
        notify('Student successfully enrolled in Course!');
        setIsAddStudentModalOpen(false);
        setStudentSearchText('');
        setSearchResults([]);
        loadStudents();
      } else {
        notify(res.error || 'Failed enrolling student.');
      }
    } catch (err: unknown) {
      notify((err instanceof Error ? err.message : String(err)) || 'Failed enrolling student.');
    }
  };

  const handleRemoveStudent = async (userId: string, name: string) => {
    if (!confirm(`Revoke access for student "${name}" from this course?`)) return;
    try {
      const targetId = courseData.id || courseId;
      const ok = await db.removeStudentFromCourse(targetId, userId);
      if (ok) {
        notify('Student access revoked.');
        loadStudents();
      } else {
        notify('Failed revoking access.');
      }
    } catch {
      notify('Failed revoking access.');
    }
  };

  // ── Section CRUD ──
  const handleAddSection = async () => {
    const title = window.prompt('Enter Section/Chapter Title:');
    if (!title) return;
    try {
      const res = await fetch(`${BACKEND_URL}/api/lms/courses/${courseId}/sections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({ title })
      });
      if (res.ok) fetchCourseDetails();
    } catch (err) { console.error(err); }
  };

  const handleUpdateSection = async (sectionId: string, currentTitle: string) => {
    const title = window.prompt('Update Section Title:', currentTitle);
    if (!title) return;
    try {
      const res = await fetch(`${BACKEND_URL}/api/lms/sections/${sectionId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({ title })
      });
      if (res.ok) fetchCourseDetails();
    } catch (err) { console.error(err); }
  };

  const handleDeleteSection = async (sectionId: string) => {
    if (!window.confirm('Delete this chapter and all its lessons?')) return;
    try {
      const res = await fetch(`${BACKEND_URL}/api/lms/sections/${sectionId}`, {
        method: 'DELETE',
        headers: getAdminAuthHeaders()
      });
      if (res.ok) fetchCourseDetails();
    } catch (err) { console.error(err); }
  };

  // ── Lesson CRUD ──
  const handleAddLesson = (sectionId: string) => {
    setLessonForm({
      id: '',
      sectionId,
      title: '',
      type: 'video',
      videoUrl: '',
      duration: '15 mins',
      notesPdfUrl: '',
      dppPdfUrl: '',
      liveClassType: 'youtube',
      liveScheduledAt: '',
      liveMeetingUrl: '',
      liveStatus: 'scheduled',
      recordingUrl: '',
      liveStreamKey: '',
      customRtmpUrl: 'rtmp://stream.finalattemptias.com/live',
      playbackHlsUrl: '',
      isFree: false
    });
    setShowLessonModal(true);
  };

  const handleAddLiveClass = (sectionId: string) => {
    setLessonForm({
      id: '',
      sectionId,
      title: 'Live Interactive Session',
      type: 'live',
      videoUrl: '',
      duration: '60 mins',
      notesPdfUrl: '',
      dppPdfUrl: '',
      liveClassType: 'meet',
      liveScheduledAt: new Date(Date.now() + 86400000).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      }),
      liveMeetingUrl: '',
      liveStatus: 'scheduled',
      recordingUrl: '',
      liveStreamKey: '',
      customRtmpUrl: 'rtmp://stream.finalattemptias.com/live',
      playbackHlsUrl: '',
      isFree: false
    });
    setShowLessonModal(true);
  };

  const handleGenerateObsCredentials = async () => {
    if (!lessonForm.id) {
      const newKey = `fa_live_${Math.random().toString(36).substring(2, 10)}_${Date.now().toString(36)}`;
      const rtmp = lessonForm.customRtmpUrl || 'rtmp://stream.finalattemptias.com/live';
      const hls = `https://stream.finalattemptias.com/live/${newKey}.m3u8`;
      setLessonForm(prev => ({
        ...prev,
        liveStreamKey: newKey,
        customRtmpUrl: rtmp,
        playbackHlsUrl: hls,
        videoUrl: prev.videoUrl || hls,
        liveMeetingUrl: prev.liveMeetingUrl || hls
      }));
      return;
    }
    setGeneratingKey(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/lms/lessons/${lessonForm.id}/live-stream-credentials`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({ regenerate: true })
      });
      const data = await res.json();
      if (data.success && data.data) {
        setLessonForm(prev => ({
          ...prev,
          liveStreamKey: data.data.streamKey,
          customRtmpUrl: data.data.rtmpServerUrl,
          playbackHlsUrl: data.data.playbackHlsUrl,
          videoUrl: prev.videoUrl || data.data.playbackHlsUrl,
          liveMeetingUrl: prev.liveMeetingUrl || data.data.playbackHlsUrl
        }));
      }
    } catch (err) {
      console.error('Error generating stream key:', err);
    } finally {
      setGeneratingKey(false);
    }
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const method = lessonForm.id ? 'PUT' : 'POST';
      const endpoint = lessonForm.id 
        ? `${BACKEND_URL}/api/lms/lessons/${lessonForm.id}` 
        : `${BACKEND_URL}/api/lms/sections/${lessonForm.sectionId}/lessons`;

      // Auto-detect live meeting type from link
      let detectedType = lessonForm.liveClassType || 'meet';
      const meetingLink = (lessonForm.liveMeetingUrl || lessonForm.videoUrl || '').trim();
      if (/meet\.google\.com/i.test(meetingLink)) {
        detectedType = 'meet';
      } else if (/zoom\.us/i.test(meetingLink)) {
        detectedType = 'zoom';
      } else if (/youtu(\.be|be\.com)/i.test(meetingLink)) {
        detectedType = 'youtube';
      }

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({
          courseId,
          title: lessonForm.title,
          type: lessonForm.type,
          videoUrl: lessonForm.videoUrl || lessonForm.liveMeetingUrl,
          duration: lessonForm.duration,
          liveClassType: detectedType,
          liveScheduledAt: lessonForm.liveScheduledAt,
          liveMeetingUrl: lessonForm.liveMeetingUrl || lessonForm.videoUrl,
          liveStatus: lessonForm.liveStatus,
          recordingUrl: lessonForm.recordingUrl,
          liveStreamKey: lessonForm.liveStreamKey,
          customRtmpUrl: lessonForm.customRtmpUrl,
          playbackHlsUrl: lessonForm.playbackHlsUrl,
          notesPdfUrl: lessonForm.notesPdfUrl,
          dppPdfUrl: lessonForm.dppPdfUrl,
          isFree: lessonForm.isFree
        })
      });
      if (res.ok) {
        setShowLessonModal(false);
        fetchCourseDetails();
      }
    } catch (err) { console.error(err); }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    if (!window.confirm('Delete this lecture lesson?')) return;
    try {
      const res = await fetch(`${BACKEND_URL}/api/lms/lessons/${lessonId}`, {
        method: 'DELETE',
        headers: { ...getAdminAuthHeaders() }
      });
      if (res.ok) fetchCourseDetails();
    } catch (err) { console.error(err); }
  };

  // ── Quiz CRUD ──
  const handleSaveQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const method = quizForm.id ? 'PUT' : 'POST';
      const endpoint = quizForm.id 
        ? `${BACKEND_URL}/api/lms/quizzes/${quizForm.id}` 
        : `${BACKEND_URL}/api/lms/courses/${courseId}/quizzes`;

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify(quizForm)
      });
      if (res.ok) {
        setShowQuizModal(false);
        fetchCourseDetails();
      }
    } catch (err) { console.error(err); }
  };

  const handleDeleteQuiz = async (quizId: string) => {
    if (!window.confirm('Delete this quiz and all its questions?')) return;
    try {
      const res = await fetch(`${BACKEND_URL}/api/lms/quizzes/${quizId}`, {
        method: 'DELETE',
        headers: { ...getAdminAuthHeaders() }
      });
      if (res.ok) {
        if (selectedQuiz?.id === quizId) setSelectedQuiz(null);
        fetchCourseDetails();
      }
    } catch (err) { console.error(err); }
  };

  const handleSelectQuiz = async (quiz: Quiz) => {
    setSelectedQuiz(quiz);
    try {
      const res = await fetch(`${BACKEND_URL}/api/lms/quizzes/${quiz.id}/questions`, {
        headers: { ...getAdminAuthHeaders() }
      });
      const data = await res.json();
      if (data.success) {
        setQuestions(data.data || []);
      }
    } catch (err) { console.error(err); }
  };

  // ── Question CRUD ──
  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedQuiz) return;
    try {
      const method = questionForm.id ? 'PUT' : 'POST';
      const endpoint = questionForm.id 
        ? `${BACKEND_URL}/api/lms/questions/${questionForm.id}` 
        : `${BACKEND_URL}/api/lms/quizzes/${selectedQuiz.id}/questions`;

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify(questionForm)
      });
      if (res.ok) {
        setShowQuestionModal(false);
        handleSelectQuiz(selectedQuiz);
      }
    } catch (err) { console.error(err); }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    if (!window.confirm('Delete this question?')) return;
    try {
      const res = await fetch(`${BACKEND_URL}/api/lms/questions/${questionId}`, {
        method: 'DELETE',
        headers: { ...getAdminAuthHeaders() }
      });
      if (res.ok && selectedQuiz) handleSelectQuiz(selectedQuiz);
    } catch (err) { console.error(err); }
  };

  // ── Assignment CRUD ──
  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const method = assignmentForm.id ? 'PUT' : 'POST';
      const endpoint = assignmentForm.id 
        ? `${BACKEND_URL}/api/lms/assignments/${assignmentForm.id}` 
        : `${BACKEND_URL}/api/lms/courses/${courseId}/assignments`;

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify(assignmentForm)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success !== false) {
        setShowAssignmentModal(false);
        fetchCourseDetails();
      } else {
        notify(data.error || 'Could not save the assignment.');
      }
    } catch (err) { console.error(err); notify('Could not save the assignment.'); }
  };

  const handleDeleteAssignment = async (a: Assignment) => {
    if (!window.confirm(`Delete "${a.title}"? Student submissions for it will no longer show here.`)) return;
    try {
      const res = await fetch(`${BACKEND_URL}/api/lms/assignments/${a.id}`, { method: 'DELETE', headers: getAdminAuthHeaders() });
      if (res.ok) {
        if (openSubmissionsFor === a.id) setOpenSubmissionsFor(null);
        fetchCourseDetails();
      }
    } catch (err) { console.error(err); }
  };

  const handleToggleAssignmentPublished = async (a: Assignment) => {
    const isPublished = !(a.isPublished !== false && a.isPublished !== 0);
    setAssignments(prev => prev.map(x => (x.id === a.id ? { ...x, isPublished } : x)));
    try {
      const res = await fetch(`${BACKEND_URL}/api/lms/assignments/${a.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
        body: JSON.stringify({ isPublished }),
      });
      if (!res.ok) throw new Error(String(res.status));
    } catch {
      setAssignments(prev => prev.map(x => (x.id === a.id ? { ...x, isPublished: a.isPublished } : x)));
      notify('Could not change the assignment status.');
    }
  };

  const handleToggleSubmissions = async (assignmentId: string) => {
    if (openSubmissionsFor === assignmentId) {
      setOpenSubmissionsFor(null);
      return;
    }
    setOpenSubmissionsFor(assignmentId);
    setSubmissions([]);
    setLoadingSubmissions(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/lms/assignments/${assignmentId}/submissions`, { headers: getAdminAuthHeaders() });
      const data = await res.json();
      if (data.success) setSubmissions(data.data || []);
    } catch (err) { console.error(err); }
    finally { setLoadingSubmissions(false); }
  };

  const handleUploadAssignmentFile = async (field: 'questionPaperUrl' | 'modelAnswerUrl', file: File) => {
    setUploadingAssignmentFile(field);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('target', 'course_assignment');
      const res = await fetch(`${BACKEND_URL}/api/upload`, { method: 'POST', headers: getAdminAuthHeaders(), body: formData });
      const data = await res.json();
      if (data.success && data.url) setAssignmentForm(prev => ({ ...prev, [field]: data.url }));
      else notify(data.error || 'Upload failed.');
    } catch (err: unknown) {
      notify('Upload failed: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setUploadingAssignmentFile('');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-10 h-10 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-3xl border border-slate-200 shadow-xs">
          <div className="flex items-center gap-4">
            <Link href="/admin" className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 transition-colors">
              <ChevronLeft className="w-4 h-4 text-slate-700" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-amber-500 font-extrabold uppercase tracking-wider">Admin CMS &bull; Course Content Editor</span>
                <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${
                  courseData.isPublished ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-slate-100 text-slate-600 border border-slate-300'
                }`}>
                  {courseData.isPublished ? 'Published' : 'Draft / Hidden'}
                </span>
              </div>
              <h1 className="text-xl font-black text-slate-950 mt-0.5">{courseData.title || 'Course Details'}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={savingSettings}
              onClick={() => saveCourseDataToBackend()}
              className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-black uppercase tracking-wider rounded-2xl cursor-pointer shadow-xs transition-all flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingSettings ? 'Saving...' : 'Save All Changes'}</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const nextStatus = !courseData.isPublished;
                const nextData = { ...courseData, isPublished: nextStatus };
                setCourseData(nextData);
                await saveCourseDataToBackend(nextData);
              }}
              className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider cursor-pointer shadow-xs transition-all flex items-center gap-1.5 ${
                courseData.isPublished
                  ? 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                  : 'bg-emerald-500 hover:bg-emerald-600 text-white'
              }`}
            >
              {courseData.isPublished ? <><EyeOff className="w-3.5 h-3.5" /><span>Unpublish</span></> : <><Radio className="w-3.5 h-3.5" /><span>Publish Live</span></>}
            </button>
          </div>
        </div>

        {/* Navigation Tabs mirroring site course content sections */}
        <div className="flex border-b border-slate-200 overflow-x-auto gap-1 bg-white p-1 rounded-2xl border">
          {[
            { id: 'overview' as const, label: 'Overview', icon: Info, desc: 'Summary & Key Features' },
            { id: 'syllabus' as const, label: 'Syllabus', icon: BookOpen, desc: 'Curriculum Chapters & Subjects' },
            { id: 'faculty' as const, label: 'Faculty', icon: Users, desc: 'Mentors & Faculty Board' },
            { id: 'demo' as const, label: 'Demo', icon: Video, desc: 'Free Demo Video Lectures' },
            { id: 'faq' as const, label: 'FAQ', icon: HelpCircle, desc: 'Questions & Answers' },
            { id: 'quizzes' as const, label: 'Quizzes', icon: CheckSquare, desc: 'MCQ Practice Tests' },
            { id: 'assignments' as const, label: 'Assignments', icon: Inbox, desc: 'Mains Descriptive Tests' },
            { id: 'students' as const, label: `Students (${students.length})`, icon: GraduationCap, desc: 'Enrolled Students & Access' }
          ].map(t => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as typeof activeTab)}
                className={`px-5 py-3 rounded-xl transition-all text-left whitespace-nowrap cursor-pointer ${
                  activeTab === t.id 
                    ? 'bg-slate-900 text-white shadow-xs font-bold' 
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-semibold'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs">
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </div>
                <div className={`text-[9px] opacity-70 ${activeTab === t.id ? 'text-slate-200' : 'text-slate-400'}`}>{t.desc}</div>
              </button>
            );
          })}
        </div>

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* ── TAB 1: OVERVIEW ── */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            
            {/* Header Parameters Form */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-6">
              <div className="flex justify-between items-center border-b pb-4">
                <div>
                  <h3 className="font-extrabold text-sm text-slate-950">Basic Program Parameters</h3>
                  <p className="text-[10px] text-slate-500">Target Exam, Pricing, Schedule & Duration details.</p>
                </div>
                <button
                  type="button"
                  onClick={() => saveCourseDataToBackend()}
                  className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" /> Save Overview
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase">Course Program Title</label>
                  <input
                    type="text"
                    value={courseData.title || ''}
                    onChange={(e) => setCourseData({ ...courseData, title: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none text-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase">Target Exam State</label>
                  <select
                    value={courseData.exam || 'BPSC'}
                    onChange={(e) => setCourseData({ ...courseData, exam: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none text-slate-900 cursor-pointer"
                  >
                    {availableExams && availableExams.length > 0 ? (
                      availableExams.map((ex: ExamData) => (
                        <option key={ex.id || ex.code} value={ex.name || ex.code}>
                          {ex.name} {ex.code && ex.code !== ex.name ? `(${ex.code})` : ''}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="BPSC">BPSC (Bihar PCS)</option>
                        <option value="APPSC">APPSC (Arunachal PCS)</option>
                        <option value="APSSB">APSSB (Staff Selection)</option>
                        <option value="UPSC">UPSC Civil Services</option>
                        <option value="UPPSC">UPPSC (Uttar Pradesh PCS)</option>
                      </>
                    )}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase">Stage Category Filter</label>
                  <select
                    value={courseData.category || 'Prelims'}
                    onChange={(e) => setCourseData({ ...courseData, category: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none text-slate-900"
                  >
                    <option value="Prelims">Prelims</option>
                    <option value="Mains">Mains</option>
                    <option value="Interview">Interview</option>
                    <option value="Foundation">Foundation</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase">Offer Price (₹ INR)</label>
                  <input
                    type="text"
                    value={courseData.fee || ''}
                    placeholder="e.g. ₹400 or ₹4,999"
                    onChange={(e) => setCourseData({ ...courseData, fee: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none text-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase">Original Price (₹ MRP)</label>
                  <input
                    type="text"
                    value={courseData.originalPrice || ''}
                    placeholder="e.g. ₹1,000"
                    onChange={(e) => setCourseData({ ...courseData, originalPrice: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none text-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase">Discount Tag Badge</label>
                  <input
                    type="text"
                    value={courseData.discount || ''}
                    placeholder="e.g. 60% OFF"
                    onChange={(e) => setCourseData({ ...courseData, discount: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none text-emerald-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase">Duration</label>
                  <input
                    type="text"
                    value={courseData.duration || ''}
                    placeholder="e.g. 6 Months"
                    onChange={(e) => setCourseData({ ...courseData, duration: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none text-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase">Schedule / Format</label>
                  <input
                    type="text"
                    value={courseData.schedule || ''}
                    placeholder="e.g. Hybrid (Patna + Online)"
                    onChange={(e) => setCourseData({ ...courseData, schedule: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none text-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase flex items-center justify-between">
                    <span>Batch Validity (Months)</span>
                    <span className="text-amber-600 font-bold text-[9px]">Auto-Expires</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={courseData.validityMonths !== undefined ? courseData.validityMonths : 12}
                    placeholder="e.g. 12"
                    onChange={(e) => setCourseData({ ...courseData, validityMonths: e.target.value ? Number(e.target.value) : 12 })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold outline-none text-slate-900"
                  />
                </div>
              </div>

              {/* Course Thumbnail Cover Image */}
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <div className="flex justify-between items-center">
                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase block">Course Cover / Thumbnail Image</label>
                    <span className="text-[10px] text-slate-400">Main header image displayed on courses page & course cards.</span>
                  </div>
                  {courseData.thumbnailUrl && (
                    <button
                      type="button"
                      onClick={() => setCourseData({ ...courseData, thumbnailUrl: '' })}
                      className="text-[10px] font-bold text-red-500 hover:underline cursor-pointer"
                    >
                      Remove Image
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                  <div className="sm:col-span-8 space-y-2">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={courseData.thumbnailUrl || ''}
                        placeholder="https://example.com/course-banner.jpg or select from DAM below"
                        onChange={(e) => setCourseData({ ...courseData, thumbnailUrl: e.target.value })}
                        className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-900 outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => setMediaPickerConfig({ isOpen: true, target: 'course_thumbnail' })}
                        className="px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5 shrink-0 transition-colors shadow-xs"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Select from DAM</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-[10px] text-slate-400 font-bold uppercase">Or Upload File:</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const formData = new FormData();
                          formData.append('file', file);
                          try {
                            const res = await fetch(`${BACKEND_URL}/api/upload`, {
                              method: 'POST',
                              headers: getAdminAuthHeaders(),
                              body: formData
                            });
                            const data = await res.json();
                            if (data && data.url) {
                              setCourseData((prev) => ({ ...prev, thumbnailUrl: data.url }));
                              notify('Course image uploaded successfully!');
                            } else {
                              const reader = new FileReader();
                              reader.onload = (ev) => {
                                if (ev.target?.result) {
                                  setCourseData((prev) => ({ ...prev, thumbnailUrl: ev.target?.result as string }));
                                }
                              };
                              reader.readAsDataURL(file);
                            }
                          } catch {
                            const reader = new FileReader();
                            reader.onload = (ev) => {
                              if (ev.target?.result) {
                                setCourseData((prev) => ({ ...prev, thumbnailUrl: ev.target?.result as string }));
                              }
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                        className="text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-[10px] file:font-extrabold file:bg-amber-500 file:text-slate-950 hover:file:bg-amber-600 cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Thumbnail Card Live Preview */}
                  <div className="sm:col-span-4 flex flex-col items-center">
                    <div className="w-full h-28 rounded-2xl bg-slate-100 border border-slate-200 overflow-hidden relative flex items-center justify-center shadow-xs">
                      {courseData.thumbnailUrl ? (
                        <img
                          src={courseData.thumbnailUrl}
                          alt="Course Banner Preview"
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.currentTarget as HTMLElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <div className="text-center p-3">
                          <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-1" />
                          <span className="text-[10px] text-slate-400 font-bold block">No Cover Image</span>
                        </div>
                      )}
                    </div>
                    <span className="text-[9px] text-slate-400 font-bold mt-1">Live Card Banner Preview</span>
                  </div>
                </div>
              </div>

              {/* Descriptions & Overview text */}
              <div className="space-y-4 pt-2 border-t border-slate-100">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase">Short Subtitle Description</label>
                  <input
                    type="text"
                    value={courseData.description || ''}
                    placeholder="Short course card subtitle..."
                    onChange={(e) => setCourseData({ ...courseData, description: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold outline-none text-slate-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase">Full Program Overview Notes (Displayed under Overview Tab)</label>
                  <textarea
                    rows={7}
                    value={courseData.overview || ''}
                    placeholder="Detailed explanation of program objectives, mentorship approach, study materials provided..."
                    onChange={(e) => setCourseData({ ...courseData, overview: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none text-slate-900 leading-relaxed"
                  />
                </div>
              </div>
            </div>

            {/* Features Bullet Points List Editor */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex justify-between items-center border-b pb-3">
                <div>
                  <h3 className="font-extrabold text-sm text-slate-950">Program Key Features (Checklist Items)</h3>
                  <p className="text-[10px] text-slate-500">Highlights displayed with checkmarks on the course overview page.</p>
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newFeatureText}
                  onChange={(e) => setNewFeatureText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleAddFeature(); }}
                  placeholder="e.g. Full Access to mock tests and video recordings"
                  className="flex-grow px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none text-slate-900"
                />
                <button
                  type="button"
                  onClick={handleAddFeature}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shrink-0 flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Feature
                </button>
              </div>

              <div className="space-y-2">
                {(!courseData.features || courseData.features.length === 0) ? (
                  <p className="text-xs text-slate-400 italic py-2">No custom feature bullet points added yet.</p>
                ) : (
                  courseData.features.map((feat: string, idx: number) => (
                    <div key={idx} className="flex justify-between items-center p-3 bg-slate-50 border border-slate-200 rounded-xl">
                      <div className="flex items-center gap-2.5">
                        <div className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3" />
                        </div>
                        <span className="text-xs font-semibold text-slate-800">{feat}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveFeature(idx)}
                        className="p-1 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* ── TAB 2: SYLLABUS ── */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        {activeTab === 'syllabus' && (
          <div className="space-y-8">

            {/* Official Course Syllabus PDF Upload Card */}
            <div className="bg-white p-6 rounded-3xl border border-blue-200 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 pb-3">
                <div>
                  <h3 className="font-extrabold text-sm text-blue-950 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-blue-600" />
                    <span>Official Course Syllabus Document (PDF)</span>
                  </h3>
                  <p className="text-[10px] text-slate-500">
                    Upload official micro-listing syllabus or curriculum PDF that students can view and download on the course page.
                  </p>
                </div>
                {courseData.syllabusPdfUrl && (
                  <a
                    href={courseData.syllabusPdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 border border-blue-200 text-blue-700 text-xs font-bold rounded-xl hover:bg-blue-100"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>View Uploaded PDF</span>
                  </a>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3">
                <input
                  type="text"
                  placeholder="Paste PDF link (https://.../syllabus.pdf) or upload below"
                  value={courseData.syllabusPdfUrl || ''}
                  onChange={(e) => setCourseData({ ...courseData, syllabusPdfUrl: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800 outline-none"
                />

                <label className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-black cursor-pointer inline-flex items-center gap-2 shrink-0 transition-all shadow-sm">
                  <Upload className="w-4 h-4" />
                  <span>{uploadingSyllabusPdf ? 'Uploading PDF…' : 'Upload Syllabus PDF'}</span>
                  <input
                    type="file"
                    accept="application/pdf"
                    className="hidden"
                    disabled={uploadingSyllabusPdf}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadingSyllabusPdf(true);
                      try {
                        const formData = new FormData();
                        formData.append('file', file);
                        formData.append('target', 'course_syllabus');
                        const res = await fetch(`${BACKEND_URL}/api/upload`, {
                          method: 'POST',
                          headers: { ...getAdminAuthHeaders() },
                          body: formData
                        });
                        const data = await res.json();
                        if (data.success && data.url) {
                          const updated = { ...courseData, syllabusPdfUrl: data.url };
                          setCourseData(updated);
                          await saveCourseDataToBackend(updated);
                          notify('✓ Course Syllabus PDF uploaded and saved successfully!');
                        } else {
                          notify(data.error || 'Failed to upload syllabus PDF.');
                        }
                      } catch (err: unknown) {
                        notify('Upload failed: ' + (err instanceof Error ? err.message : String(err)));
                      } finally {
                        setUploadingSyllabusPdf(false);
                      }
                    }}
                  />
                </label>
              </div>
            </div>
            
            {/* Chapters & Video Lectures Builder */}
            <div className="space-y-4">
              <div className="flex justify-between items-center bg-white p-4 rounded-3xl border border-slate-200 shadow-xs">
                <div>
                  <h3 className="font-bold text-sm text-slate-950">Curriculum Outline (Chapters & Lectures)</h3>
                  <p className="text-[10px] text-slate-500">Organize video lectures, notes, and study modules into chapters.</p>
                </div>
                <button 
                  onClick={handleAddSection} 
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-4 h-4" /> Add Chapter
                </button>
              </div>

              <div className="space-y-4">
                {sections.length === 0 ? (
                  <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-400">
                    No chapters created yet. Click &ldquo;Add Chapter&rdquo; to build your curriculum.
                  </div>
                ) : (
                  sections.map((sec, sIdx) => (
                    <div key={sec.id} className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
                      <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
                        <div className="flex items-center gap-3">
                          <span className="w-6 h-6 rounded-lg bg-slate-200 text-slate-800 flex items-center justify-center text-[10px] font-bold">
                            {sIdx + 1}
                          </span>
                          <h4 className="font-bold text-xs text-slate-900">{sec.title}</h4>
                        </div>
                        <div className="flex gap-2">
                          <button 
                            onClick={() => handleUpdateSection(sec.id, sec.title)}
                            className="p-1.5 border border-slate-200 bg-white rounded-lg text-slate-500 hover:bg-slate-100"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button 
                            onClick={() => handleDeleteSection(sec.id)}
                            className="p-1.5 border border-slate-200 bg-white rounded-lg text-red-500 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <button 
                            onClick={() => handleAddLesson(sec.id)}
                            className="px-3 py-1.5 bg-slate-900 text-white rounded-lg text-[10px] font-bold hover:bg-slate-800 flex items-center gap-1 transition-all"
                          >
                            <Plus className="w-3 h-3" /> Add Lecture
                          </button>
                          <button 
                            onClick={() => handleAddLiveClass(sec.id)}
                            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                            Schedule Live Class
                          </button>
                        </div>
                      </div>

                      <div className="p-4 divide-y divide-slate-100">
                        {(!sec.lessons || sec.lessons.length === 0) ? (
                          <div className="text-center py-6 text-slate-400 text-xs italic">
                            No lecture contents inside this chapter.
                          </div>
                        ) : (
                          sec.lessons.map(les => {
                            const isVideo = les.type !== 'pdf' && les.type !== 'resource';
                            return (
                              <div key={les.id} className="py-3 flex justify-between items-center">
                                <div className="flex items-center gap-3">
                                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                                    les.type === 'live'
                                      ? 'bg-rose-500/10 text-rose-600 animate-pulse'
                                      : isVideo ? 'bg-amber-500/10 text-amber-600' : 'bg-blue-500/10 text-blue-600'
                                  }`}>
                                    {les.type === 'live' ? (
                                      <span className="text-xs">🔴</span>
                                    ) : isVideo ? (
                                      <Play className="w-3.5 h-3.5 fill-current" />
                                    ) : (
                                      <FileText className="w-3.5 h-3.5" />
                                    )}
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <p className="text-xs font-semibold text-slate-800">{les.title}</p>
                                      {les.type === 'live' && (
                                        <span className="px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wider bg-rose-100 text-rose-700 border border-rose-200">
                                          {les.liveStatus === 'live' ? 'LIVE NOW' : les.liveStatus === 'ended' ? 'ENDED' : 'SCHEDULED LIVE'}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-slate-400 mt-0.5">
                                      {les.duration} &bull; <span className="uppercase text-[9px] font-bold text-slate-450">{les.type || 'video'}</span>
                                      {les.liveScheduledAt && ` &bull; 🗓 ${les.liveScheduledAt}`}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  {les.type === 'live' && les.liveStatus === 'live' && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        if (!window.confirm(`End live class "${les.title}" now?`)) return;
                                        try {
                                          const res = await fetch(`${BACKEND_URL}/api/lms/lessons/${les.id}`, {
                                            method: 'PUT',
                                            headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                                            body: JSON.stringify({ liveStatus: 'ended' })
                                          });
                                          if (res.ok) {
                                            await fetchCourseDetails(true);
                                          } else {
                                            notify('Failed to end live class.');
                                          }
                                        } catch {
                                          notify('Connection error while ending class.');
                                        }
                                      }}
                                      className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black rounded-lg shadow-xs cursor-pointer transition-colors"
                                      title="End this live class now"
                                    >
                                      ⏹ End Class
                                    </button>
                                  )}
                                  {les.type === 'live' && les.liveStatus !== 'live' && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          const res = await fetch(`${BACKEND_URL}/api/lms/lessons/${les.id}`, {
                                            method: 'PUT',
                                            headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
                                            body: JSON.stringify({ liveStatus: 'live' })
                                          });
                                          if (res.ok) {
                                            await fetchCourseDetails(true);
                                          }
                                        } catch {}
                                      }}
                                      className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black rounded-lg shadow-xs cursor-pointer transition-colors"
                                      title="Mark this class as Live Now"
                                    >
                                      ▶ Go Live
                                    </button>
                                  )}
                                  <button 
                                    onClick={() => {
                                      setLessonForm({
                                        id: les.id,
                                        sectionId: sec.id,
                                        title: les.title,
                                        type: les.type || 'video',
                                        videoUrl: les.videoUrl || '',
                                        duration: les.duration || '15 mins',
                                        notesPdfUrl: les.notesPdfUrl || '',
                                        dppPdfUrl: les.dppPdfUrl || '',
                                        liveClassType: les.liveClassType || (les.type === 'live' ? 'custom' : 'youtube'),
                                        liveScheduledAt: les.liveScheduledAt || '',
                                        liveMeetingUrl: les.liveMeetingUrl || '',
                                        liveStatus: les.liveStatus || 'scheduled',
                                        recordingUrl: les.recordingUrl || '',
                                        liveStreamKey: les.liveStreamKey || '',
                                        customRtmpUrl: les.customRtmpUrl || 'rtmp://stream.finalattemptias.com/live',
                                        playbackHlsUrl: les.playbackHlsUrl || '',
                                        isFree: !!les.isFree
                                      });
                                      setShowLessonModal(true);
                                    }}
                                    className="p-1.5 border border-slate-200 bg-white rounded-lg text-slate-550 hover:bg-slate-100 transition-colors"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button 
                                    onClick={() => handleDeleteLesson(les.id)}
                                    className="p-1.5 border border-slate-200 bg-white rounded-lg hover:bg-red-50 text-red-500 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Subject & Topics Structured Breakdown Builder */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex justify-between items-center border-b pb-3">
                <div>
                  <h3 className="font-extrabold text-sm text-slate-950">Subject & Micro-Topic Syllabus Breakdown</h3>
                  <p className="text-[10px] text-slate-500">Structured subjects and key topics listed on the Syllabus tab.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSyllabusSubjectForm({ index: null, subject: '', topicsStr: '' });
                    setShowSyllabusSubjectModal(true);
                  }}
                  className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Subject Group
                </button>
              </div>

              <div className="space-y-4">
                {(!courseData.syllabus || courseData.syllabus.length === 0) ? (
                  <p className="text-xs text-slate-400 italic py-2">No subject breakdown added yet.</p>
                ) : (
                  courseData.syllabus.map((item: SyllabusSubject | string, idx: number) => {
                    const isObj = typeof item === 'object' && item !== null;
                    const subjectName = isObj ? item.subject : `Module ${idx + 1}`;
                    const topicsList = isObj ? (item.topics || []) : [String(item)];
                    return (
                      <div key={idx} className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                        <div className="flex justify-between items-center">
                          <h5 className="font-extrabold text-xs text-slate-900">{subjectName}</h5>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSyllabusSubjectForm({
                                  index: idx,
                                  subject: subjectName,
                                  topicsStr: Array.isArray(topicsList) ? topicsList.join('\n') : String(topicsList)
                                });
                                setShowSyllabusSubjectModal(true);
                              }}
                              className="p-1 text-slate-600 hover:bg-slate-200 rounded"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSyllabusSubject(idx)}
                              className="p-1 text-red-500 hover:bg-red-100 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {topicsList.map((t: string, tIdx: number) => (
                            <span key={tIdx} className="px-2.5 py-1 bg-white border border-slate-200 text-slate-700 text-[10px] font-semibold rounded-lg">
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* ── TAB 3: FACULTY ── */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        {activeTab === 'faculty' && (
          <div className="space-y-6">
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs flex justify-between items-center">
              <div>
                <h3 className="font-extrabold text-sm text-slate-950">Faculty & Mentorship Board</h3>
                <p className="text-[10px] text-slate-500">Assign course instructors, subject experts, and mentors.</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFacultyForm({ id: '', name: '', role: 'Senior GS Mentor', experience: '8+ Yrs', avatar: '', bio: '' });
                  setShowFacultyModal(true);
                }}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Add Faculty Member
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {(!courseData.faculty || courseData.faculty.length === 0) ? (
                <div className="col-span-2 bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-400">
                  No faculty members assigned to this course yet.
                </div>
              ) : (
                courseData.faculty.map((member: FacultyMember) => (
                  <div key={member.id} className="bg-white p-5 rounded-3xl border border-slate-200 flex gap-4 items-start shadow-xs">
                    <div className="w-16 h-16 rounded-2xl overflow-hidden bg-slate-100 shrink-0 border border-slate-200">
                      <img src={member.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200'} alt={member.name} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-grow space-y-1">
                      <div className="flex justify-between items-start">
                        <div>
                          <h4 className="font-extrabold text-sm text-slate-900">{member.name}</h4>
                          <p className="text-[10px] text-slate-400 font-bold uppercase">{member.role} &bull; {member.experience} exp</p>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setFacultyForm(member);
                              setShowFacultyModal(true);
                            }}
                            className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteFaculty(member.id)}
                            className="p-1.5 border border-red-100 rounded-lg hover:bg-red-50 text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed line-clamp-2 mt-1">{member.bio}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* ── TAB 4: DEMO ── */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        {activeTab === 'demo' && (
          <div className="space-y-6">
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs flex justify-between items-center">
              <div>
                <h3 className="font-extrabold text-sm text-slate-950">Free Demo Video Lectures</h3>
                <p className="text-[10px] text-slate-500">Lectures accessible freely on the course detail page.</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDemoForm({ title: '', teacher: '', duration: '20 mins', url: '' });
                  setShowDemoModal(true);
                }}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Add Demo Lecture
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {(!courseData.demoLectures || courseData.demoLectures.length === 0) ? (
                <div className="col-span-2 bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-400">
                  No demo lectures configured for this course yet.
                </div>
              ) : (
                courseData.demoLectures.map((lec: DemoLecture, idx: number) => (
                  <div key={idx} className="bg-white p-5 rounded-3xl border border-slate-200 flex justify-between items-center shadow-xs">
                    <div className="space-y-1">
                      <h4 className="font-extrabold text-xs text-slate-900">{lec.title}</h4>
                      <p className="text-[10px] text-slate-400 font-semibold">{lec.teacher ? `By ${lec.teacher} • ` : ''}{lec.duration || '15 mins'}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={lec.url}
                        target="_blank"
                        rel="noreferrer"
                        className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-xs hover:bg-blue-700"
                      >
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDeleteDemo(idx)}
                        className="p-1.5 border border-red-100 rounded-lg hover:bg-red-50 text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* ── TAB 5: FAQ ── */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        {activeTab === 'faq' && (
          <div className="space-y-6">
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs flex justify-between items-center">
              <div>
                <h3 className="font-extrabold text-sm text-slate-950">Course FAQs (Frequently Asked Questions)</h3>
                <p className="text-[10px] text-slate-500">Questions and answers displayed on the FAQ tab.</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFaqForm({ index: null, q: '', a: '' });
                  setShowFaqModal(true);
                }}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Add FAQ Item
              </button>
            </div>

            <div className="space-y-4 max-w-4xl">
              {(!courseData.faq || courseData.faq.length === 0) ? (
                <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-400">
                  No FAQs added for this course yet.
                </div>
              ) : (
                courseData.faq.map((item: FaqItem, idx: number) => (
                  <div key={idx} className="bg-white p-5 rounded-3xl border border-slate-200 space-y-2 shadow-xs">
                    <div className="flex justify-between items-start gap-4">
                      <h4 className="font-extrabold text-xs text-slate-900">Q: {item.q}</h4>
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setFaqForm({ index: idx, q: item.q, a: item.a });
                            setShowFaqModal(true);
                          }}
                          className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteFaq(idx)}
                          className="p-1.5 border border-red-100 rounded-lg hover:bg-red-50 text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100">
                      {item.a}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* ── TAB 6: QUIZZES ── */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        {activeTab === 'quizzes' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1 space-y-4">
              <div className="bg-white p-4 rounded-3xl border border-slate-200 flex justify-between items-center">
                <h3 className="font-bold text-xs text-slate-900">Quizzes</h3>
                <button 
                  onClick={() => {
                    setQuizForm({ title: '', description: '', timeLimitMins: 30, passingScore: 40 });
                    setShowQuizModal(true);
                  }}
                  className="p-1.5 bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3">
                {quizzes.length === 0 ? (
                  <p className="text-center py-6 text-xs text-slate-400">No quizzes configured.</p>
                ) : (
                  quizzes.map(q => (
                    <div 
                      key={q.id}
                      onClick={() => handleSelectQuiz(q)}
                      className={`p-4 bg-white rounded-2xl border transition-all cursor-pointer ${
                        selectedQuiz?.id === q.id ? 'border-amber-500 shadow-sm' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex justify-between items-start gap-4">
                        <div>
                          <h4 className="font-bold text-xs text-slate-900">{q.title}</h4>
                          <p className="text-[10px] text-slate-400 mt-1">{q.timeLimitMins} mins &bull; {q.passingScore}% passing score</p>
                        </div>
                        <div className="flex gap-1.5 shrink-0">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setQuizForm(q);
                              setShowQuizModal(true);
                            }}
                            className="p-1 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-650"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteQuiz(q.id);
                            }}
                            className="p-1 border border-red-100 rounded-lg hover:bg-red-50 text-red-500"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="lg:col-span-2 space-y-4">
              {selectedQuiz ? (
                <div className="bg-white p-6 rounded-3xl border border-slate-200 space-y-6">
                  <div className="flex flex-wrap justify-between items-center gap-3 pb-4 border-b border-slate-100">
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-slate-950">{selectedQuiz.title}</h3>
                      <p className="text-[10px] text-slate-500">{questions.length} question{questions.length === 1 ? '' : 's'} &bull; add one by one or import from a file.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => setShowImportModal(true)}
                        className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1"
                      >
                        <Upload className="w-3.5 h-3.5" /> Import from File
                      </button>
                      <button
                        onClick={() => {
                          setQuestionForm({ questionText: '', optionA: '', optionB: '', optionC: '', optionD: '', correctAnswer: 'A', explanation: '', marks: 1.0, negativeMarks: 0.33 });
                          setShowQuestionModal(true);
                        }}
                        className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Question
                      </button>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {questions.length === 0 ? (
                      <p className="text-center py-10 text-slate-400 text-xs italic">
                        This quiz has no questions yet. Click &ldquo;Add Question&rdquo;, or &ldquo;Import from File&rdquo; to bring in a whole paper.
                      </p>
                    ) : (
                      questions.map((q, idx) => (
                        <div key={q.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-200 relative">
                          <div className="flex justify-between items-start gap-4">
                            <span className="text-[10px] font-bold text-slate-400 uppercase">Q{idx + 1}</span>
                            <div className="flex gap-2">
                              <button 
                                onClick={() => {
                                  setQuestionForm(q);
                                  setShowQuestionModal(true);
                                }}
                                className="p-1 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-650"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                              <button 
                                onClick={() => handleDeleteQuestion(q.id)}
                                className="p-1 bg-white border border-red-100 rounded-lg hover:bg-red-50 text-red-500"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                          <p className="text-xs font-semibold text-slate-900 mt-2">{q.questionText}</p>
                          <div className="grid grid-cols-2 gap-3 mt-4">
                            {['A', 'B', 'C', 'D'].map(opt => (
                              <div 
                                key={opt} 
                                className={`p-2.5 rounded-xl border text-[11px] font-medium ${
                                  q.correctAnswer === opt 
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-bold' 
                                    : 'bg-white border-slate-200 text-slate-600'
                                }`}
                              >
                                <span className="font-bold mr-1.5">{opt}.</span>
                                {q[`option${opt as 'A' | 'B' | 'C' | 'D'}`]}
                              </div>
                            ))}
                          </div>
                          {q.explanation && (
                            <div className="mt-3 p-3 bg-amber-500/5 border border-amber-500/10 rounded-xl text-[10px] text-amber-800">
                              <span className="font-bold">Explanation:</span> {q.explanation}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="bg-white p-12 rounded-3xl border border-slate-200 text-center text-slate-400">
                  Select a quiz from the list to manage its questions.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* ── TAB 7: ASSIGNMENTS ── */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        {activeTab === 'assignments' && (
          <div className="space-y-4">
            <div className="bg-white p-5 rounded-3xl border border-slate-200 flex flex-wrap justify-between items-center gap-3">
              <div className="min-w-0">
                <h3 className="font-bold text-sm text-slate-900">Assignments</h3>
                <p className="text-[11px] text-slate-500">Written tasks for students of this course. Drafts stay hidden from students until published.</p>
              </div>
              <button
                onClick={() => { setAssignmentForm(EMPTY_ASSIGNMENT); setShowAssignmentModal(true); }}
                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Add Assignment
              </button>
            </div>

            {assignments.length === 0 ? (
              <div className="bg-white p-12 rounded-3xl border border-slate-200 text-center">
                <Inbox className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-bold text-slate-700">No assignments yet</p>
                <p className="text-xs text-slate-400 mt-1">Add one with a question paper and a due date; students see it in their course page.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {assignments.map(a => {
                  const published = a.isPublished !== false && a.isPublished !== 0;
                  const open = openSubmissionsFor === a.id;
                  return (
                    <div key={a.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                      <div className="p-4 flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-bold text-sm text-slate-900 break-words">{a.title}</h4>
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${published ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                              {published ? 'Published' : 'Draft'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {a.maxMarks} marks &bull; Due: {a.dueDate || 'No limit'} &bull; {a.submissionType === 'text' ? 'Typed answer' : 'PDF upload'}
                          </p>
                          {a.description && <p className="text-xs text-slate-600 line-clamp-2 whitespace-pre-line">{a.description}</p>}
                          <div className="flex flex-wrap gap-3 pt-1 text-[11px] font-semibold">
                            {a.questionPaperUrl && <a href={a.questionPaperUrl} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-1"><FileText className="w-3 h-3" /> Question paper</a>}
                            {a.modelAnswerUrl && <a href={a.modelAnswerUrl} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-1"><FileText className="w-3 h-3" /> Model answer</a>}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5 shrink-0">
                          <button onClick={() => handleToggleSubmissions(a.id)} className={`px-2.5 py-1.5 border rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${open ? 'border-amber-400 bg-amber-50 text-amber-800' : 'border-slate-200 hover:bg-slate-50 text-slate-700'}`}>
                            <Users className="w-3 h-3" /> Submissions
                          </button>
                          <button onClick={() => handleToggleAssignmentPublished(a)} className="px-2.5 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1">
                            {published ? <><EyeOff className="w-3 h-3" /> Unpublish</> : <><Check className="w-3 h-3" /> Publish</>}
                          </button>
                          <button onClick={() => { setAssignmentForm({ ...EMPTY_ASSIGNMENT, ...a, isPublished: published }); setShowAssignmentModal(true); }} className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600" aria-label="Edit assignment">
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => handleDeleteAssignment(a)} className="p-1.5 border border-red-100 rounded-lg hover:bg-red-50 text-red-500" aria-label="Delete assignment">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {open && (
                        <div className="border-t border-slate-100 bg-slate-50/60 p-4">
                          {loadingSubmissions ? (
                            <p className="text-xs text-slate-400">Loading submissions…</p>
                          ) : submissions.length === 0 ? (
                            <p className="text-xs text-slate-400">No student has submitted this yet.</p>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="text-left text-[10px] uppercase text-slate-400">
                                    <th className="py-1.5 pr-3 font-bold">Student</th>
                                    <th className="py-1.5 pr-3 font-bold">Submitted</th>
                                    <th className="py-1.5 pr-3 font-bold">Answer</th>
                                    <th className="py-1.5 font-bold">Grade</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                  {submissions.map(s => (
                                    <tr key={s.id} className="align-top">
                                      <td className="py-2 pr-3">
                                        <p className="font-semibold text-slate-800">{s.fullName || s.userId}</p>
                                        {s.email && <p className="text-[10px] text-slate-400 break-all">{s.email}</p>}
                                      </td>
                                      <td className="py-2 pr-3 text-slate-500 whitespace-nowrap">{s.submittedAt ? new Date(s.submittedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</td>
                                      <td className="py-2 pr-3 max-w-xs">
                                        {s.submissionUrl && <a href={s.submissionUrl} target="_blank" rel="noreferrer" className="text-blue-600 font-semibold hover:underline">Open file</a>}
                                        {s.submissionText && <p className="text-slate-600 line-clamp-3 whitespace-pre-line">{s.submissionText}</p>}
                                        {!s.submissionUrl && !s.submissionText && <span className="text-slate-400">—</span>}
                                      </td>
                                      <td className="py-2 text-slate-700 whitespace-nowrap">{s.grade !== null && s.grade !== undefined ? `${s.grade} / ${a.maxMarks}` : 'Not graded'}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ─────────────────────────────────────────────────────────────────── */}
        {/* ── TAB 8: ENROLLED STUDENTS ── */}
        {/* ─────────────────────────────────────────────────────────────────── */}
        {activeTab === 'students' && (() => {
          const filteredStudents = students.filter(st => {
            const matchEmail = !filterEmail.trim() || st.email?.toLowerCase().includes(filterEmail.toLowerCase()) || st.fullName?.toLowerCase().includes(filterEmail.toLowerCase());
            const matchState = !filterState.trim() || (st.state && st.state.toLowerCase().includes(filterState.toLowerCase()));
            const matchDistrict = !filterDistrict.trim() || (st.district && st.district.toLowerCase().includes(filterDistrict.toLowerCase()));
            return matchEmail && matchState && matchDistrict;
          });

          return (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 uppercase tracking-wider">
                    Course Students ({filteredStudents.length} / {students.length})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Students who have purchased or been manually enrolled in this course program.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddStudentModalOpen(true)}
                  className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-2xl text-xs flex items-center gap-1.5 cursor-pointer shadow-md transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>Enroll Student Manually</span>
                </button>
              </div>

              {/* Filter Toolbar */}
              <div className="p-4 bg-white border border-slate-200 rounded-2xl grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs shadow-xs">
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Search Name / Email</label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      placeholder="Filter by name or email..."
                      value={filterEmail}
                      onChange={e => setFilterEmail(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Filter State</label>
                  <input
                    type="text"
                    placeholder="Filter by State (e.g. Bihar)..."
                    value={filterState}
                    onChange={e => setFilterState(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 outline-none"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Filter District</label>
                  <input
                    type="text"
                    placeholder="Filter by District (e.g. Patna)..."
                    value={filterDistrict}
                    onChange={e => setFilterDistrict(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 outline-none"
                  />
                </div>
              </div>

              {loadingStudents ? (
                <p className="text-xs text-slate-400 py-4">Loading enrolled course students...</p>
              ) : filteredStudents.length === 0 ? (
                <div className="p-12 bg-white border border-slate-200 rounded-3xl text-center space-y-2 shadow-xs">
                  <Users className="w-10 h-10 text-slate-400 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-600">No students enrolled in this course yet.</p>
                  <p className="text-[11px] text-slate-400">Click &ldquo;Enroll Student Manually&rdquo; above to assign access to any student.</p>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white text-xs shadow-xs">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-500">
                      <tr>
                        <th className="p-4">Student Name</th>
                        <th className="p-4">Mobile / Email</th>
                        <th className="p-4">State & District</th>
                        <th className="p-4">Enrolled At</th>
                        <th className="p-4">Payment</th>
                        <th className="p-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {filteredStudents.map((st) => (
                        <tr key={st.enrollmentId || `${st.userId}_${st.enrolledAt}`}>
                          <td className="p-4 font-bold text-slate-900">{st.fullName}</td>
                          <td className="p-4 text-slate-600">
                            <div>{st.mobile || 'N/A'}</div>
                            <div className="text-[10px] text-slate-400">{st.email}</div>
                          </td>
                          <td className="p-4 text-slate-600">
                            {st.state || st.district ? (
                              <span className="px-2 py-0.5 bg-amber-500/10 border border-amber-500/20 rounded-md text-[10px] text-amber-700 font-bold">
                                {[st.district, st.state].filter(Boolean).join(', ')}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[10px]">Not Specified</span>
                            )}
                          </td>
                          <td className="p-4 text-slate-500">{new Date(st.enrolledAt).toLocaleDateString('en-IN')}</td>
                          <td className="p-4">
                            <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 rounded-md text-[9px] uppercase font-bold">
                              {st.paymentOrderId === 'ADMIN_MANUAL' ? 'ADMIN / MANUAL' : ((st.amountPaid || 0) > 0 ? `₹${st.amountPaid}` : 'PAID (ONLINE)')}
                            </span>
                          </td>
                          <td className="p-4 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveStudent(st.userId, st.fullName)}
                              className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 font-bold rounded-lg text-[10px] cursor-pointer transition-colors"
                            >
                              Revoke Access
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })()}

      </div>

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* ── MODALS ── */}
      {/* ─────────────────────────────────────────────────────────────────── */}

      {/* ── Faculty Modal ── */}
      {showFacultyModal && (
        <div className="admin-modal fixed inset-0 bg-slate-950/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveFaculty} className="admin-modal-panel w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-slate-900">{facultyForm.id ? 'Edit Faculty Member' : 'Add Faculty Member'}</h3>
              <button type="button" onClick={() => setShowFacultyModal(false)} className="text-slate-400 hover:text-slate-950">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Faculty Full Name</label>
              <input 
                type="text" required value={facultyForm.name} 
                onChange={(e) => setFacultyForm({ ...facultyForm, name: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                placeholder="e.g. Dr. Mahendra Kumar"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Role / Designation</label>
                <input 
                  type="text" required value={facultyForm.role} 
                  onChange={(e) => setFacultyForm({ ...facultyForm, role: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                  placeholder="e.g. Senior GS Mentor"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Experience</label>
                <input 
                  type="text" required value={facultyForm.experience} 
                  onChange={(e) => setFacultyForm({ ...facultyForm, experience: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                  placeholder="e.g. 10+ Yrs"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Avatar / Photo URL</label>
              <div className="flex gap-2">
                <input 
                  type="text" value={facultyForm.avatar} 
                  onChange={(e) => setFacultyForm({ ...facultyForm, avatar: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                  placeholder="https://..."
                />
                <button
                  type="button"
                  onClick={() => setMediaPickerConfig({ isOpen: true, target: 'faculty' })}
                  className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shrink-0"
                >
                  Pick
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Faculty Bio / Summary</label>
              <textarea 
                rows={3} value={facultyForm.bio} 
                onChange={(e) => setFacultyForm({ ...facultyForm, bio: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                placeholder="Ex-Civil Servant & Mentor for GS Mains..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setShowFacultyModal(false)} className="px-4 py-2 border rounded-xl text-xs font-semibold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold">Save Member</button>
            </div>
          </form>
        </div>
      )}

      {/* ── Demo Lecture Modal ── */}
      {showDemoModal && (
        <div className="admin-modal fixed inset-0 bg-slate-950/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveDemo} className="admin-modal-panel w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-slate-900">Add Demo Lecture Video</h3>
              <button type="button" onClick={() => setShowDemoModal(false)} className="text-slate-400 hover:text-slate-950">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Demo Title</label>
              <input 
                type="text" required value={demoForm.title} 
                onChange={(e) => setDemoForm({ ...demoForm, title: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                placeholder="e.g. Overview of BPSC Prelims Strategy"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Instructor Name</label>
                <input 
                  type="text" value={demoForm.teacher || ''} 
                  onChange={(e) => setDemoForm({ ...demoForm, teacher: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                  placeholder="e.g. Dr. Mahendra Kumar"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Duration</label>
                <input 
                  type="text" required value={demoForm.duration} 
                  onChange={(e) => setDemoForm({ ...demoForm, duration: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                  placeholder="e.g. 20 mins"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Video URL / YouTube Embed</label>
              <div className="flex gap-2">
                <input 
                  type="text" required value={demoForm.url} 
                  onChange={(e) => setDemoForm({ ...demoForm, url: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                  placeholder="https://youtu.be/... or video URL"
                />
                <button
                  type="button"
                  onClick={() => setMediaPickerConfig({ isOpen: true, target: 'demo' })}
                  className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shrink-0"
                >
                  Pick
                </button>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setShowDemoModal(false)} className="px-4 py-2 border rounded-xl text-xs font-semibold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold">Save Demo Lecture</button>
            </div>
          </form>
        </div>
      )}

      {/* ── FAQ Modal ── */}
      {showFaqModal && (
        <div className="admin-modal fixed inset-0 bg-slate-950/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveFaq} className="admin-modal-panel w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-slate-900">{faqForm.index !== null ? 'Edit FAQ' : 'Add FAQ Item'}</h3>
              <button type="button" onClick={() => setShowFaqModal(false)} className="text-slate-400 hover:text-slate-950">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Question (Q)</label>
              <input 
                type="text" required value={faqForm.q} 
                onChange={(e) => setFaqForm({ ...faqForm, q: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                placeholder="e.g. Is this course available in offline mode?"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Answer (A)</label>
              <textarea 
                rows={4} required value={faqForm.a} 
                onChange={(e) => setFaqForm({ ...faqForm, a: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                placeholder="Detailed answer explanation..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setShowFaqModal(false)} className="px-4 py-2 border rounded-xl text-xs font-semibold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold">Save FAQ Item</button>
            </div>
          </form>
        </div>
      )}

      {/* ── Syllabus Subject Modal ── */}
      {showSyllabusSubjectModal && (
        <div className="admin-modal fixed inset-0 bg-slate-950/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveSyllabusSubject} className="admin-modal-panel w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-slate-900">{syllabusSubjectForm.index !== null ? 'Edit Subject Group' : 'Add Subject Group'}</h3>
              <button type="button" onClick={() => setShowSyllabusSubjectModal(false)} className="text-slate-400 hover:text-slate-950">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Subject Name</label>
              <input 
                type="text" required value={syllabusSubjectForm.subject} 
                onChange={(e) => setSyllabusSubjectForm({ ...syllabusSubjectForm, subject: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                placeholder="e.g. General Studies Paper I & Bihar Special"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Topics List (One topic per line)</label>
              <textarea 
                rows={5} required value={syllabusSubjectForm.topicsStr} 
                onChange={(e) => setSyllabusSubjectForm({ ...syllabusSubjectForm, topicsStr: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                placeholder="History of Bihar&#10;Geography & Environment&#10;Polity & Economy"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setShowSyllabusSubjectModal(false)} className="px-4 py-2 border rounded-xl text-xs font-semibold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold">Save Subject</button>
            </div>
          </form>
        </div>
      )}

      {/* ── Quiz Modal ── */}
      {showQuizModal && (
        <div className="admin-modal fixed inset-0 bg-slate-950/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveQuiz} className="admin-modal-panel w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-xl">
            <h3 className="font-bold text-sm text-slate-900">{quizForm.id ? 'Edit Quiz' : 'Add New Quiz'}</h3>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Quiz Title</label>
              <input 
                type="text" required value={quizForm.title} 
                onChange={(e) => setQuizForm({ ...quizForm, title: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Description</label>
              <textarea 
                rows={3} value={quizForm.description || ''} 
                onChange={(e) => setQuizForm({ ...quizForm, description: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Time Limit (mins)</label>
                <input 
                  type="number" required value={quizForm.timeLimitMins} 
                  onChange={(e) => setQuizForm({ ...quizForm, timeLimitMins: Number(e.target.value) })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Passing Score (%)</label>
                <input 
                  type="number" required value={quizForm.passingScore} 
                  onChange={(e) => setQuizForm({ ...quizForm, passingScore: Number(e.target.value) })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowQuizModal(false)} className="px-4 py-2 border rounded-xl text-xs font-semibold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold">Save Quiz</button>
            </div>
          </form>
        </div>
      )}

      {/* ── Question Modal ── */}
      {showQuestionModal && (
        <div className="admin-modal fixed inset-0 bg-slate-950/40 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveQuestion} className="admin-modal-panel w-full max-w-lg bg-white rounded-3xl border border-slate-200 p-6 space-y-4 my-8 shadow-xl">
            <h3 className="font-bold text-sm text-slate-900">{questionForm.id ? 'Edit Question' : 'Add Question'}</h3>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Question Text</label>
              <textarea 
                rows={3} required value={questionForm.questionText} 
                onChange={(e) => setQuestionForm({ ...questionForm, questionText: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Option A</label>
                <input 
                  type="text" required value={questionForm.optionA} 
                  onChange={(e) => setQuestionForm({ ...questionForm, optionA: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Option B</label>
                <input 
                  type="text" required value={questionForm.optionB} 
                  onChange={(e) => setQuestionForm({ ...questionForm, optionB: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Option C</label>
                <input 
                  type="text" required value={questionForm.optionC} 
                  onChange={(e) => setQuestionForm({ ...questionForm, optionC: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Option D</label>
                <input 
                  type="text" required value={questionForm.optionD} 
                  onChange={(e) => setQuestionForm({ ...questionForm, optionD: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Correct Answer</label>
                <select 
                  value={questionForm.correctAnswer} 
                  onChange={(e) => setQuestionForm({ ...questionForm, correctAnswer: e.target.value as 'A' | 'B' | 'C' | 'D' })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none bg-white"
                >
                  <option value="A">Option A</option>
                  <option value="B">Option B</option>
                  <option value="C">Option C</option>
                  <option value="D">Option D</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Marks</label>
                <input 
                  type="number" step="0.1" required value={questionForm.marks} 
                  onChange={(e) => setQuestionForm({ ...questionForm, marks: Number(e.target.value) })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Neg. Marks</label>
                <input 
                  type="number" step="0.01" required value={questionForm.negativeMarks} 
                  onChange={(e) => setQuestionForm({ ...questionForm, negativeMarks: Number(e.target.value) })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Explanation (Optional)</label>
              <textarea 
                rows={2} value={questionForm.explanation || ''} 
                onChange={(e) => setQuestionForm({ ...questionForm, explanation: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowQuestionModal(false)} className="px-4 py-2 border rounded-xl text-xs font-semibold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold">Save Question</button>
            </div>
          </form>
        </div>
      )}

      {/* ── Assignment Modal ── */}
      {showAssignmentModal && (
        <div className="admin-modal fixed inset-0 bg-slate-950/40 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveAssignment} className="admin-modal-panel w-full max-w-lg bg-white rounded-3xl border border-slate-200 p-6 space-y-4 my-8 shadow-xl">
            <h3 className="font-bold text-sm text-slate-900">{assignmentForm.id ? 'Edit Assignment' : 'Add Assignment'}</h3>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Assignment Title</label>
              <input 
                type="text" required value={assignmentForm.title || ''} 
                onChange={(e) => setAssignmentForm({ ...assignmentForm, title: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[9px] font-bold text-slate-400 uppercase">Instructions / Question</label>
              <textarea 
                rows={4} value={assignmentForm.description || ''} 
                placeholder="What students should write, word limit, how to submit…"
                onChange={(e) => setAssignmentForm({ ...assignmentForm, description: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Max Marks</label>
                <input 
                  type="number" min={1} required value={assignmentForm.maxMarks ?? 100} 
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, maxMarks: Number(e.target.value) })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Due Date</label>
                <input 
                  type="text" placeholder="e.g. 15 July 2026" value={assignmentForm.dueDate || ''} 
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, dueDate: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">Answer Type</label>
                <select
                  value={assignmentForm.submissionType || 'pdf'}
                  onChange={(e) => setAssignmentForm({ ...assignmentForm, submissionType: e.target.value as 'pdf' | 'text' })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none bg-white"
                >
                  <option value="pdf">PDF upload</option>
                  <option value="text">Typed answer</option>
                </select>
              </div>
            </div>
            {([['questionPaperUrl', 'Question Paper (PDF, optional)'], ['modelAnswerUrl', 'Model Answer (PDF, optional)']] as const).map(([field, label]) => (
              <div key={field} className="space-y-1.5">
                <label className="text-[9px] font-bold text-slate-400 uppercase">{label}</label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="url" placeholder="https://… or upload" value={assignmentForm[field] || ''}
                    onChange={(e) => setAssignmentForm({ ...assignmentForm, [field]: e.target.value })}
                    className="flex-1 min-w-0 px-4 py-2 border border-slate-200 rounded-xl text-xs outline-none"
                  />
                  <label className="px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold cursor-pointer hover:bg-slate-50 inline-flex items-center gap-1.5 shrink-0">
                    <Upload className="w-3.5 h-3.5" /> {uploadingAssignmentFile === field ? 'Uploading…' : 'Upload'}
                    <input
                      type="file" accept="application/pdf" className="hidden" disabled={!!uploadingAssignmentFile}
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUploadAssignmentFile(field, f); e.target.value = ''; }}
                    />
                  </label>
                </div>
              </div>
            ))}
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox" className="w-4 h-4 accent-amber-500"
                checked={assignmentForm.isPublished !== false && assignmentForm.isPublished !== 0}
                onChange={(e) => setAssignmentForm({ ...assignmentForm, isPublished: e.target.checked })}
              />
              Published (students can see it)
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAssignmentModal(false)} className="px-4 py-2 border rounded-xl text-xs font-semibold">Cancel</button>
              <button type="submit" disabled={!!uploadingAssignmentFile} className="px-5 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold disabled:opacity-50">Save Assignment</button>
            </div>
          </form>
        </div>
      )}

      {/* ── Import Questions Modal ── */}
      {showImportModal && selectedQuiz && (
        <QuizQuestionImport
          quizId={selectedQuiz.id}
          quizTitle={selectedQuiz.title}
          backendUrl={BACKEND_URL}
          getAuthHeaders={getAdminAuthHeaders}
          onClose={() => setShowImportModal(false)}
          onImported={(count) => {
            setShowImportModal(false);
            handleSelectQuiz(selectedQuiz);
            notify(`${count} question${count === 1 ? '' : 's'} added to "${selectedQuiz.title}".`);
          }}
        />
      )}

      {/* ── Lesson Modal ── */}
      {showLessonModal && (
        <div className="admin-modal fixed inset-0 bg-slate-950/60 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <form 
            onSubmit={handleSaveLesson} 
            className="admin-modal-panel w-full max-w-2xl bg-white rounded-3xl border border-slate-200 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden my-auto"
          >
            {/* Sticky Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/80">
              <div className="flex items-center gap-2.5">
                <span className={`w-3 h-3 rounded-full ${lessonForm.type === 'live' ? 'bg-rose-500 animate-pulse' : 'bg-amber-500'}`} />
                <h3 className="font-extrabold text-sm sm:text-base text-slate-900">
                  {lessonForm.id 
                    ? (lessonForm.type === 'live' ? 'Edit Live Class Session' : 'Edit Course Lesson / Lecture') 
                    : (lessonForm.type === 'live' ? 'Schedule Live Class / Interactive Session' : 'Add Course Lesson / Lecture')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLessonModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-xl transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-6 space-y-5 overflow-y-auto flex-1 overscroll-contain">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider">Lesson / Session Title</label>
                <input 
                  type="text" required value={lessonForm.title} 
                  onChange={(e) => setLessonForm({ ...lessonForm, title: e.target.value })}
                  placeholder="e.g. Modern Indian History - Freedom Movement (Part 1)"
                  className="w-full px-4 py-2.5 border border-slate-200 focus:border-slate-400 rounded-xl text-xs sm:text-sm font-semibold outline-none text-slate-900 bg-white transition-colors"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider">Content Type</label>
                  <select 
                    value={lessonForm.type} 
                    onChange={(e) => setLessonForm({ ...lessonForm, type: e.target.value })}
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs sm:text-sm outline-none bg-white text-slate-900 font-bold cursor-pointer"
                  >
                    <option value="video">📼 Recorded Video Lecture</option>
                    <option value="live">🔴 Live Class / Interactive Session</option>
                    <option value="pdf">📄 PDF Document / Notes</option>
                    <option value="resource">🔗 Study Resource / Link</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider">Duration / Session Length</label>
                  <input 
                    type="text" required value={lessonForm.duration} 
                    onChange={(e) => setLessonForm({ ...lessonForm, duration: e.target.value })}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-xs sm:text-sm outline-none text-slate-900 bg-white"
                    placeholder="e.g. 60 mins or 1h 30m"
                  />
                </div>
              </div>

              {/* If Content Type is LIVE CLASS */}
              {lessonForm.type === 'live' && (
                <div className="p-5 bg-rose-50/80 border border-rose-200 rounded-2xl space-y-4 shadow-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-rose-100">
                    <span className="text-[11px] font-black uppercase text-rose-700 tracking-wider flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping inline-block" /> Live Class Settings & Schedule
                    </span>
                    <select
                      value={lessonForm.liveStatus || 'scheduled'}
                      onChange={(e) => setLessonForm({ ...lessonForm, liveStatus: e.target.value })}
                      className="px-3 py-1.5 bg-white border border-rose-300 rounded-xl text-xs font-bold text-rose-700 outline-none shadow-xs cursor-pointer"
                    >
                      <option value="scheduled">🗓 Scheduled (Upcoming)</option>
                      <option value="live">🔴 LIVE NOW (Broadcasting)</option>
                      <option value="ended">✅ Ended (Archived / Recording Available)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-slate-700 uppercase">Live Broadcast Platform</label>
                      <select
                        value={lessonForm.liveClassType || 'meet'}
                        onChange={(e) => setLessonForm({ ...lessonForm, liveClassType: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-rose-200 rounded-xl text-xs font-semibold text-slate-800 outline-none cursor-pointer"
                      >
                        <option value="meet">🟢 Google Meet (Direct Join Link)</option>
                        <option value="zoom">🔵 Zoom Meeting (Direct Join Link)</option>
                        <option value="youtube">🔴 YouTube Live (Embed / Stream)</option>
                        <option value="custom">🎥 OBS Studio (Custom RTMP + Stream Key)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-slate-700 uppercase">Live Scheduled Time</label>
                      <input
                        type="text"
                        value={lessonForm.liveScheduledAt || ''}
                        onChange={(e) => setLessonForm({ ...lessonForm, liveScheduledAt: e.target.value })}
                        placeholder="e.g. 05 Oct 2026, 6:00 PM"
                        className="w-full px-3 py-2 bg-white border border-rose-200 rounded-xl text-xs font-semibold text-slate-800 outline-none"
                      />
                    </div>
                  </div>

                  {/* OBS Studio Custom RTMP & Stream Key Box */}
                  {lessonForm.liveClassType === 'custom' && (
                    <div className="p-4 bg-white/90 border border-rose-300 rounded-2xl space-y-3.5 shadow-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black uppercase text-rose-900 tracking-wider flex items-center gap-1.5">
                          <Key className="w-3.5 h-3.5 text-rose-600" /> OBS Studio Streaming Credentials
                        </span>
                        <button
                          type="button"
                          disabled={generatingKey}
                          onClick={handleGenerateObsCredentials}
                          className="px-2.5 py-1 text-[10px] font-bold bg-rose-100 hover:bg-rose-200 text-rose-700 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${generatingKey ? 'animate-spin' : ''}`} />
                          <span>{generatingKey ? 'Generating...' : 'Regenerate Key'}</span>
                        </button>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between items-center text-[10px]">
                          <span className="font-bold text-slate-700">OBS Server URL (RTMP Destination)</span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(lessonForm.customRtmpUrl || 'rtmp://stream.finalattemptias.com/live');
                              setCopiedRtmp(true);
                              setTimeout(() => setCopiedRtmp(false), 2000);
                            }}
                            className="text-rose-600 hover:text-rose-800 font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>{copiedRtmp ? 'Copied!' : 'Copy URL'}</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          readOnly
                          value={lessonForm.customRtmpUrl || 'rtmp://stream.finalattemptias.com/live'}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-700 outline-none select-all"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between items-center text-[10px]">
                          <span className="font-bold text-slate-700">Private Stream Key (Paste into OBS Stream Key field)</span>
                          <button
                            type="button"
                            onClick={() => {
                              if (lessonForm.liveStreamKey) {
                                navigator.clipboard.writeText(lessonForm.liveStreamKey);
                                setCopiedKey(true);
                                setTimeout(() => setCopiedKey(false), 2000);
                              }
                            }}
                            className="text-rose-600 hover:text-rose-800 font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>{copiedKey ? 'Copied!' : 'Copy Key'}</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          readOnly
                          value={lessonForm.liveStreamKey || 'Click regenerate to create key'}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-rose-600 outline-none select-all"
                        />
                      </div>

                      <p className="text-[10px] text-slate-500 leading-snug">
                        💡 <strong>How to stream via OBS:</strong> In OBS Studio &rarr; <em>Settings &rarr; Stream</em> &rarr; Service: <em>Custom...</em> &rarr; Paste Server & Stream Key &rarr; Click <em>Start Streaming</em>.
                      </p>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-700 uppercase">
                      {lessonForm.liveClassType === 'zoom' 
                        ? 'Zoom Join Link' 
                        : lessonForm.liveClassType === 'meet' 
                        ? 'Google Meet Link' 
                        : lessonForm.liveClassType === 'custom'
                        ? 'Student HLS Playback URL (.m3u8 link or auto-generated)'
                        : 'Live Stream / Embed Link'}
                    </label>
                    <input
                      type="text"
                      value={lessonForm.liveMeetingUrl || lessonForm.videoUrl || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const updates: Partial<typeof lessonForm> = { liveMeetingUrl: val, videoUrl: val };
                        if (/meet\.google\.com/i.test(val)) updates.liveClassType = 'meet';
                        else if (/zoom\.us/i.test(val)) updates.liveClassType = 'zoom';
                        else if (/youtu(\.be|be\.com)/i.test(val)) updates.liveClassType = 'youtube';
                        setLessonForm({ ...lessonForm, ...updates });
                      }}
                      placeholder={
                        lessonForm.liveClassType === 'meet' ? 'https://meet.google.com/xxx-yyyy-zzz'
                        : lessonForm.liveClassType === 'zoom' ? 'https://us04web.zoom.us/j/123456789'
                        : lessonForm.liveClassType === 'youtube' ? 'https://youtube.com/live/... or https://youtu.be/...'
                        : 'https://stream.finalattemptias.com/live/stream.m3u8'
                      }
                      className="w-full px-3.5 py-2 bg-white border border-rose-200 rounded-xl text-xs font-mono text-slate-800 outline-none"
                    />
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-rose-100">
                    <label className="text-[10px] font-bold text-slate-700 uppercase">
                      Backup Recording URL (Automatically displayed after session ends)
                    </label>
                    <input
                      type="text"
                      value={lessonForm.recordingUrl || ''}
                      onChange={(e) => setLessonForm({ ...lessonForm, recordingUrl: e.target.value })}
                      placeholder="Paste recorded session URL for students who missed the live class"
                      className="w-full px-3.5 py-2 bg-white border border-rose-200 rounded-xl text-xs font-mono text-slate-800 outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
                  {lessonForm.type === 'live' ? 'Primary Video Stream URL (or YouTube Link)' : 'File Link / Video or Document URL'}
                </label>
                <input 
                  type="text" required value={lessonForm.videoUrl} 
                  onChange={(e) => setLessonForm({ ...lessonForm, videoUrl: e.target.value })}
                  placeholder="https://... or paste Youtube link"
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-xs sm:text-sm outline-none text-slate-900 bg-white"
                />
              </div>

              {/* Attached Class Notes & DPP Section (Phase 2 EdTech Feature) */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 block">
                  Attach Class Notes & Practice Sheets (PDF)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      Class Handwritten Notes (PDF URL)
                    </label>
                    <input
                      type="text"
                      value={lessonForm.notesPdfUrl || ''}
                      onChange={(e) => setLessonForm({ ...lessonForm, notesPdfUrl: e.target.value })}
                      placeholder="https://.../notes.pdf"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-400 font-mono text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      Daily Practice Sheet / DPP (PDF URL)
                    </label>
                    <input
                      type="text"
                      value={lessonForm.dppPdfUrl || ''}
                      onChange={(e) => setLessonForm({ ...lessonForm, dppPdfUrl: e.target.value })}
                      placeholder="https://.../dpp.pdf"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-400 font-mono text-slate-800"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <input
                  type="checkbox"
                  id="isFreeLesson"
                  checked={!!lessonForm.isFree}
                  onChange={(e) => setLessonForm({ ...lessonForm, isFree: e.target.checked })}
                  className="rounded text-amber-500 focus:ring-amber-500 w-4 h-4 cursor-pointer"
                />
                <label htmlFor="isFreeLesson" className="text-xs font-bold text-slate-700 cursor-pointer">
                  Free Demo / Preview (Accessible to all students without purchasing course)
                </label>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider block">Media Storage & Cloud Assets</span>
                  <span className="text-[11px] text-slate-400">Choose lectures or study materials directly from your Media Library</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMediaPickerConfig({ isOpen: true, target: 'lesson' })}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5 transition-colors shrink-0 shadow-xs"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Select File
                </button>
              </div>
            </div>

            {/* Sticky Footer */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end items-center gap-3 shrink-0">
              <button 
                type="button" 
                onClick={() => setShowLessonModal(false)} 
                className="px-5 py-2.5 border border-slate-200 hover:bg-slate-100 rounded-xl text-xs font-bold text-slate-700 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button 
                type="submit" 
                className="px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-md transition-all cursor-pointer"
              >
                Save Lesson
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Media Picker Modal */}
      {mediaPickerConfig.isOpen && (
        <MediaPicker
          onSelect={(url) => {
            if (mediaPickerConfig.target === 'lesson') {
              setLessonForm(prev => ({ ...prev, videoUrl: url }));
            } else if (mediaPickerConfig.target === 'faculty') {
              setFacultyForm(prev => ({ ...prev, avatar: url }));
            } else if (mediaPickerConfig.target === 'demo') {
              setDemoForm(prev => ({ ...prev, url: url }));
            } else if (mediaPickerConfig.target === 'course_thumbnail') {
              setCourseData((prev) => ({ ...prev, thumbnailUrl: url }));
            }
            setMediaPickerConfig({ isOpen: false, target: 'lesson' });
          }}
          onClose={() => setMediaPickerConfig({ isOpen: false, target: 'lesson' })}
        />
      )}

      {/* ── ADD STUDENT MANUALLY MODAL ── */}
      {isAddStudentModalOpen && (
        <div className="admin-modal fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6">
          <div className="admin-modal-panel max-w-md w-full p-8 bg-white border border-slate-200 rounded-3xl space-y-4 text-xs font-bold shadow-2xl">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="text-sm text-slate-900 uppercase">Search & Enroll Student</h3>
              <button type="button" onClick={() => setIsAddStudentModalOpen(false)}>
                <X className="w-4 h-4 text-slate-400 hover:text-slate-700" />
              </button>
            </div>

            <div>
              <label className="text-[10px] text-slate-500 uppercase">Search by Name, Mobile, or Email</label>
              <input
                type="text"
                placeholder="Type student name or email..."
                value={studentSearchText}
                onChange={e => handleSearchStudents(e.target.value)}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-slate-800 outline-none mt-1"
              />
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {searchResults.length === 0 && studentSearchText.trim() ? (
                <p className="text-center py-4 text-slate-400 text-xs">No matching student accounts found.</p>
              ) : (
                searchResults.map(st => {
                  const isAlreadyEnrolled = students.some(s => s.userId === st.id);
                  return (
                    <div key={st.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                      <div>
                        <p className="text-slate-900 font-bold">{st.fullName}</p>
                        <p className="text-[10px] text-slate-400">{st.mobile || st.email}</p>
                      </div>
                      {isAlreadyEnrolled ? (
                        <span className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold rounded-lg uppercase">
                          Enrolled
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => st.id && handleAddStudent(st.id)}
                          className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-lg text-[10px] cursor-pointer shadow-xs"
                        >
                          Enroll
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
