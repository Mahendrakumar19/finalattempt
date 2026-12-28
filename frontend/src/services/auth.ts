/* eslint-disable @typescript-eslint/no-explicit-any */
import { useAuthStore, AuthUser } from '@/stores/authStore';

const getBackendUrl = () => {
  if (process.env.NEXT_PUBLIC_BACKEND_URL) return process.env.NEXT_PUBLIC_BACKEND_URL;
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname || 'localhost';
    return `http://${hostname}:5000`;
  }
  return 'http://127.0.0.1:5000';
};
const BACKEND_URL = getBackendUrl();

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
  code?: string;
}

/** Where the PYQ Samagra guest token is kept in this browser. */
export const SAMAGRA_GUEST_KEY = 'samagra_guest_token';

async function apiFetch<T>(
  endpoint: string,
  options?: RequestInit,
  accessToken?: string,
  _isRetry = false   // internal flag — prevents infinite refresh loop
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.headers as Record<string, string>)
  };

  const isTokenAcceptable = (tok?: string | null): tok is string => {
    return !!tok && tok !== 'guest-token' && tok !== 'null' && tok !== 'undefined' && tok.trim().length > 0;
  };

  // Determine which token to send:
  let resolvedToken: string | undefined = undefined;

  if (endpoint.includes('/admin/')) {
    // When calling an admin endpoint, prioritize the admin master token
    if (typeof window !== 'undefined') {
      const adminTok = localStorage.getItem('admin_token') || localStorage.getItem('finalattempt_admin_token');
      if (isTokenAcceptable(adminTok)) {
        resolvedToken = adminTok;
      }
    }
    if (!resolvedToken && isTokenAcceptable(accessToken)) {
      resolvedToken = accessToken;
    }
  } else {
    // For student & general public/protected endpoints:
    // 1. Explicit accessToken passed in
    if (isTokenAcceptable(accessToken)) {
      resolvedToken = accessToken;
    }
    // 2. Zustand authStore accessToken
    if (!resolvedToken) {
      try {
        const storeToken = useAuthStore.getState().accessToken;
        if (isTokenAcceptable(storeToken)) {
          resolvedToken = storeToken;
        }
      } catch {}
    }
    // 3. localStorage student access_token / token
    if (!resolvedToken && typeof window !== 'undefined') {
      const localToken = localStorage.getItem('access_token') || localStorage.getItem('token');
      if (isTokenAcceptable(localToken)) {
        resolvedToken = localToken;
      }
    }
    // 4. Fallback to admin token ONLY if no student token exists
    if (!resolvedToken && typeof window !== 'undefined') {
      const adminTok = localStorage.getItem('admin_token') || localStorage.getItem('finalattempt_admin_token');
      if (isTokenAcceptable(adminTok)) {
        resolvedToken = adminTok;
      }
    }
  }

  if (resolvedToken) {
    headers['Authorization'] = `Bearer ${resolvedToken}`;
  }

  // A PYQ Samagra guest (started with name and number) is known to the practice routes by this token.
  if (endpoint.startsWith('/api/practice/') && typeof window !== 'undefined') {
    try { const g = localStorage.getItem(SAMAGRA_GUEST_KEY); if (g) headers['x-samagra-guest'] = g; } catch { /* private mode */ }
  }

  try {
    const res = await fetch(`${BACKEND_URL}${endpoint}`, {
      ...options,
      headers,
      credentials: 'include' // Send cookies (refresh token)
    });

    const data: ApiResponse<T> = await res.json();

    // ── Auto token-refresh retry ─────────────────────────────────────────────
    // Retry on explicit token expiration/invalidation if we sent a user bearer token
    const isAuthFailure = !data.success && (data.code === 'AUTH_TOKEN_EXPIRED' || data.code === 'AUTH_INVALID_TOKEN');
    const isMasterKey = resolvedToken && (resolvedToken.includes('master') || resolvedToken.includes('admin'));

    if (
      !_isRetry &&
      isAuthFailure &&
      resolvedToken &&
      !isMasterKey &&
      !endpoint.includes('/auth/login') &&
      !endpoint.includes('/auth/refresh')
    ) {
      const refreshResult = await singletonRefresh();
      if (refreshResult.success && refreshResult.data) {
        const newToken = refreshResult.data.accessToken;
        // Persist the fresh credentials so every subsequent call uses the new token
        useAuthStore.getState().setAuth(refreshResult.data.user, newToken);
        // Replay the original request with the new token (retry flag = true)
        return apiFetch<T>(endpoint, options, newToken, true);
      }
      // If refresh failed due to a NETWORK ERROR, do not wipe the session —
      // the backend may be temporarily unavailable.  Return the original error.
      if (refreshResult.error === 'Network error. Please check your connection.') {
        return data;
      }
      // Auth error (refresh token expired/revoked) — session is dead.
      if (refreshResult.code === 'AUTH_SESSION_EXPIRED' || refreshResult.code === 'AUTH_INVALID_TOKEN') {
        useAuthStore.getState().clearAuth();
      }
    }

    return data;
  } catch {
    return { success: false, error: 'Network error. Please check your connection.' };
  }
}

// ─── Singleton Refresh Guard ──────────────────────────────────────────────────
// Prevents multiple simultaneous refresh calls (race condition that breaks session rotation)
let _refreshPromise: Promise<ApiResponse<{ accessToken: string; user: AuthUser }>> | null = null;

function singletonRefresh(): Promise<ApiResponse<{ accessToken: string; user: AuthUser }>> {
  if (_refreshPromise) return _refreshPromise;
  _refreshPromise = apiFetch<{ accessToken: string; user: AuthUser }>('/api/auth/refresh', { method: 'POST' })
    .finally(() => { _refreshPromise = null; });
  return _refreshPromise;
}

// ─── Register ────────────────────────────────────────────────────────────────
export async function registerUser(payload: {
  fullName: string;
  email: string;
  mobile: string;
  password: string;
  targetExam?: string;
}) {
  return apiFetch<{ accessToken: string; user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

// ─── Login ───────────────────────────────────────────────────────────────────
export async function loginUser(email: string, password: string) {
  return apiFetch<{ accessToken: string; user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });
}

// ─── Send OTP ────────────────────────────────────────────────────────────────
export async function sendOTP(identifier: string, type: 'email' | 'mobile', purpose: 'login' | 'register' | 'reset' | 'verify') {
  return apiFetch<Record<string, unknown>>('/api/auth/send-otp', {
    method: 'POST',
    body: JSON.stringify({ identifier, type, purpose })
  });
}

// ─── Verify OTP ──────────────────────────────────────────────────────────────
export async function verifyOTP(identifier: string, type: 'email' | 'mobile', otp: string, purpose: 'login' | 'register' | 'reset' | 'verify') {
  return apiFetch<{ accessToken: string; user: AuthUser }>('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ identifier, type, otp, purpose })
  });
}

// ─── Refresh Token ───────────────────────────────────────────────────────────
export async function refreshAccessToken() {
  return singletonRefresh();
}

// ─── Logout ──────────────────────────────────────────────────────────────────
export async function logoutUser(accessToken: string) {
  return apiFetch<Record<string, unknown>>('/api/auth/logout', { method: 'POST' }, accessToken);
}

// ─── Get Profile ─────────────────────────────────────────────────────────────
export async function getProfile(accessToken: string) {
  return apiFetch<AuthUser>('/api/auth/me', {}, accessToken);
}

// ─── Update Profile ──────────────────────────────────────────────────────────
export async function updateProfile(accessToken: string, payload: { fullName: string; mobile?: string; targetExam?: string; avatarUrl?: string }) {
  return apiFetch<AuthUser>('/api/auth/profile', {
    method: 'PUT',
    body: JSON.stringify(payload)
  }, accessToken);
}

// ─── Forgot Password ─────────────────────────────────────────────────────────
export async function forgotPassword(email: string) {
  return apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email })
  });
}

// ─── Reset Password ──────────────────────────────────────────────────────────
export async function resetPassword(email: string, otp: string, newPassword: string) {
  return apiFetch('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ email, otp, newPassword })
  });
}

// ─── LMS: Get Enrollments ────────────────────────────────────────────────────
export async function getMyEnrollments(accessToken: string) {
  return apiFetch<any[]>('/api/lms/enrollments/me', {}, accessToken);
}

/** A package of a test series that the student owns, or their single tests of it together */
export interface PurchasedPackage {
  id: string;
  seriesId: string;
  seriesTitle: string;
  category: string;
  /** Package code, or INDIVIDUAL_TEST for single tests */
  type: string;
  title: string | null;
  testCount: number;
  purchasedAt: string;
}

export async function getMyPackages(accessToken: string) {
  return apiFetch<PurchasedPackage[]>('/api/test-series-purchase/my-packages', {}, accessToken);
}

/** Ids of the tests opened by the student's packages and single purchases */
export async function getMyPurchasedTests(accessToken: string) {
  return apiFetch<string[]>('/api/test-series-purchase/my-tests', {}, accessToken);
}

// ─── LMS: Check Enrollment ───────────────────────────────────────────────────
export async function checkEnrollment(courseId: string, accessToken: string) {
  return apiFetch<{ enrolled: boolean }>(`/api/lms/enrollments/check/${courseId}`, {}, accessToken);
}

// ─── LMS: Get Course Progress ────────────────────────────────────────────────
export async function getCourseProgress(courseId: string, accessToken: string) {
  return apiFetch(`/api/lms/progress/${courseId}`, {}, accessToken);
}

// ─── LMS: Save Lesson Progress ───────────────────────────────────────────────
export async function saveLessonProgress(
  accessToken: string,
  data: { courseId: string; lessonId: string; completed?: boolean; watchedSeconds?: number; lastPosition?: number }
) {
  return apiFetch('/api/lms/progress', {
    method: 'POST',
    body: JSON.stringify(data)
  }, accessToken);
}

// ─── Payments: Create Order ──────────────────────────────────────────────────
// Free courses / test series: enroll directly (backend rejects ₹0 payment orders)
export async function enrollFree(courseId: string, accessToken?: string) {
  return apiFetch<unknown>('/api/lms/enrollments', {
    method: 'POST',
    body: JSON.stringify({ courseId })
  }, accessToken);
}

export async function createRazorpayOrder(courseId: string, accessToken?: string) {
  return apiFetch<{ id: string; order_id: string; amount: number; currency: string; key: string }>('/api/create-order', {
    method: 'POST',
    body: JSON.stringify({ courseId })
  }, accessToken);
}

export async function createCustomRazorpayOrder(payload: { amount: number; currency?: string; receipt?: string; courseId?: string }, accessToken?: string) {
  return apiFetch<{ id: string; order_id: string; amount: number; currency: string; key: string }>('/api/create-order', {
    method: 'POST',
    body: JSON.stringify(payload)
  }, accessToken);
}

// ─── Payments: Verify Payment ────────────────────────────────────────────────
export async function verifyRazorpayPayment(
  payload: {
    razorpayPaymentId?: string;
    razorpayOrderId?: string;
    razorpaySignature?: string;
    razorpay_payment_id?: string;
    razorpay_order_id?: string;
    razorpay_signature?: string;
    courseId?: string;
  },
  accessToken?: string
) {
  return apiFetch<any>('/api/verify-payment', {
    method: 'POST',
    body: JSON.stringify(payload)
  }, accessToken);
}

// ─── Quizzes: Get Quizzes for a Course ───────────────────────────────────────
export async function getCourseQuizzes(courseId: string, accessToken: string) {
  return apiFetch<any[]>(`/api/lms/courses/${courseId}/quizzes`, {}, accessToken);
}

// ─── Quizzes: Get Details ────────────────────────────────────────────────────
export async function getQuizDetails(quizId: string, accessToken: string) {
  return apiFetch<any>(`/api/quizzes/${quizId}`, {}, accessToken);
}

// ─── Quizzes: Start Quiz ─────────────────────────────────────────────────────
export async function startQuiz(quizId: string, accessToken: string) {
  return apiFetch<{ quiz: any; session?: any; questions: any[] }>(`/api/quizzes/${quizId}/start`, {}, accessToken);
}

// ─── Quizzes: Question Paper & Solution PDFs ─────────────────────────────────
export async function getQuizPdfs(quizId: string, accessToken: string) {
  return apiFetch<Record<string, string>>(`/api/quizzes/${encodeURIComponent(quizId)}/pdfs`, {}, accessToken);
}

// ─── Quizzes: Auto-Save Answer ───────────────────────────────────────────────
export async function saveQuizProgress(
  quizId: string,
  attemptId: string,
  questionId: string,
  answer: string | null, // null clears the saved answer
  accessToken: string
) {
  return apiFetch('/api/quizzes/' + quizId + '/save-answer', {
    method: 'POST',
    body: JSON.stringify({ attemptId, questionId, answer })
  }, accessToken);
}

// ─── Quizzes: Submit Answers ──────────────────────────────────────────────────
export async function submitQuizAnswers(
  quizId: string,
  payload: { answers: Record<string, string>; timeTakenSecs: number; attemptId?: string },
  accessToken: string
) {
  return apiFetch<any>(`/api/quizzes/${quizId}/submit`, {
    method: 'POST',
    body: JSON.stringify(payload)
  }, accessToken);
}

// ─── Quizzes: Get Leaderboard ────────────────────────────────────────────────
export async function getQuizLeaderboard(quizId: string, accessToken: string) {
  return apiFetch<any[]>(`/api/quizzes/${quizId}/leaderboard`, {}, accessToken);
}

// ─── Quizzes: Get My Attempts ────────────────────────────────────────────────
export async function getMyQuizAttempts(accessToken: string) {
  return apiFetch<any[]>('/api/quizzes/attempts/me', {}, accessToken);
}

// ─── Quizzes: Get My Quiz Result & Explanations ─────────────────────────────
export async function getMyQuizResult(quizId: string, accessToken: string) {
  return apiFetch<any>(`/api/quizzes/${quizId}/my-result`, {}, accessToken);
}

// ─── Quizzes: Begin / Activate Quiz Session ──────────────────────────────────
export async function beginQuizSession(quizId: string, accessToken: string) {
  return apiFetch<{ session: any; secsLeft: number; durationMins: number }>(`/api/quizzes/${quizId}/begin`, { method: 'POST' }, accessToken);
}

// ─── Chats: Get Rooms ────────────────────────────────────────────────────────
export async function getChatRooms(courseId: string, accessToken: string) {
  return apiFetch<any[]>(`/api/chats/rooms/${courseId}`, {}, accessToken);
}

// ─── Chats: Support Room & Admin Chat Rooms ─────────────────────────────────
export async function getSupportRoom(accessToken: string) {
  return apiFetch<any>('/api/chats/support-room', {}, accessToken);
}

export async function getAdminChatRooms(accessToken: string) {
  return apiFetch<any[]>('/api/chats/admin/all-rooms', {}, accessToken);
}

// ─── Chats: Get Messages History ─────────────────────────────────────────────
export async function getChatMessages(roomId: string, accessToken: string) {
  return apiFetch<any[]>(`/api/chats/messages/${roomId}`, {}, accessToken);
}

// ─── Analytics: Get Metrics ──────────────────────────────────────────────────
export async function getStudentAnalytics(accessToken: string) {
  return apiFetch<{ courseCompletion: any[]; quizAnalytics: any[] }>('/api/lms/analytics/me', {}, accessToken);
}

// ─── Mains: Get Tests ────────────────────────────────────────────────────────
export async function getMainsTests(testSeriesId?: string) {
  const query = testSeriesId ? `?testSeriesId=${encodeURIComponent(testSeriesId)}` : '';
  return apiFetch<any[]>(`/api/lms/mains/tests${query}`);
}

// ─── Mains: Get Single Test Detail ───────────────────────────────────────────
export async function getMainsTestDetail(testId: string, accessToken?: string) {
  return apiFetch<{ test: any; submission?: any }>(`/api/lms/mains/tests/${testId}`, {}, accessToken);
}

// ─── Mains: Student Submit Answer Copy (PDF) ──────────────────────────────────
export async function submitMainsCopy(
  testId: string, 
  payload: { submissionUrl: string; submissionText?: string; medium?: string }, 
  accessToken: string
) {
  return apiFetch<any>(`/api/lms/mains/tests/${testId}/submit`, {
    method: 'POST',
    body: JSON.stringify(payload)
  }, accessToken);
}

// ─── Mains: Student Get My Submissions ───────────────────────────────────────
export async function getMyMainsSubmissions(accessToken: string) {
  return apiFetch<any[]>('/api/lms/mains/submissions/me', {}, accessToken);
}

// ─── Mains Admin: Get All Submissions ────────────────────────────────────────
export async function getAllMainsSubmissionsAdmin(accessToken: string) {
  return apiFetch<any[]>('/api/lms/admin/mains-submissions', {}, accessToken);
}

// ─── Mains Admin: Get All Tests by Test Series ID ────────────────────────────
export async function getAdminMainsTests(testSeriesId?: string, accessToken?: string) {
  const query = testSeriesId ? `?testSeriesId=${encodeURIComponent(testSeriesId)}` : '';
  return apiFetch<any[]>(`/api/lms/admin/mains-tests${query}`, {}, accessToken);
}

// ─── Mains Admin: Create Mains Paper / Test ─────────────────────────────────
export async function createAdminMainsTest(payload: any, accessToken: string) {
  return apiFetch<any>('/api/lms/admin/mains-tests', {
    method: 'POST',
    body: JSON.stringify(payload)
  }, accessToken);
}

// ─── Mains Admin: Update Mains Paper / Test ─────────────────────────────────
export async function updateAdminMainsTest(id: string, payload: any, accessToken: string) {
  return apiFetch<any>(`/api/lms/admin/mains-tests/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  }, accessToken);
}

// ─── Mains Admin: Set paper order (ids[0] = first test) ─────────────────────
export async function reorderAdminMainsTests(ids: string[], accessToken: string) {
  return apiFetch<any>('/api/lms/admin/mains-tests/reorder', {
    method: 'POST',
    body: JSON.stringify({ ids })
  }, accessToken);
}

// ─── Mains Admin: Delete Mains Paper / Test ─────────────────────────────────
export async function deleteAdminMainsTest(id: string, accessToken: string) {
  return apiFetch<any>(`/api/lms/admin/mains-tests/${id}`, {
    method: 'DELETE'
  }, accessToken);
}

// ─── Mains Admin: Evaluate Submission ───────────────────────────────────────
export async function evaluateMainsSubmissionAdmin(
  submissionId: string,
  payload: { 
    grade?: number; 
    feedback?: string; 
    evaluatedCopyUrl?: string; 
    status?: string;
    rubricsBreakdown?: any;
    assignedToUserId?: string;
    assignedToName?: string;
    evaluationDeadline?: string;
  },
  accessToken: string
) {
  return apiFetch<any>(`/api/lms/admin/mains-submissions/${submissionId}/evaluate`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  }, accessToken);
}

export async function assignMainsEvaluatorAdmin(
  submissionId: string,
  payload: { assignedToUserId: string; assignedToName: string; evaluationDeadline?: string },
  accessToken: string
) {
  return apiFetch<any>(`/api/lms/admin/mains-submissions/${submissionId}/assign`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  }, accessToken);
}

// ─── Mains Admin: Delete Submission ─────────────────────────────────────────
export async function deleteMainsSubmissionAdmin(submissionId: string, accessToken: string) {
  return apiFetch<{ success: boolean; message?: string }>(`/api/lms/admin/mains-submissions/${submissionId}`, {
    method: 'DELETE'
  }, accessToken);
}

// ─── Mains Admin: Remove Evaluated Copy ─────────────────────────────────────
export async function deleteMainsEvaluatedCopyAdmin(submissionId: string, accessToken: string) {
  return apiFetch<{ success: boolean; message?: string }>(`/api/lms/admin/mains-submissions/${submissionId}/evaluated-copy`, {
    method: 'DELETE'
  }, accessToken);
}

// ─── Doubts & Community Discussion ──────────────────────────────────────────
export async function getCourseDoubts(courseId: string, lessonId?: string) {
  const query = lessonId ? `?lessonId=${encodeURIComponent(lessonId)}` : '';
  return apiFetch<any[]>(`/api/lms/courses/${courseId}/doubts${query}`);
}

export async function getDoubtDetail(doubtId: string) {
  return apiFetch<any>(`/api/lms/doubts/${doubtId}`);
}

export async function askCourseDoubt(
  courseId: string,
  payload: {
    title: string;
    description: string;
    lessonId?: string;
    timestampSec?: number;
    userName?: string;
    userAvatar?: string;
  },
  accessToken: string
) {
  return apiFetch<any>(`/api/lms/courses/${courseId}/doubts`, {
    method: 'POST',
    body: JSON.stringify(payload)
  }, accessToken);
}

export async function replyToDoubt(
  doubtId: string,
  payload: {
    replyText: string;
    userName?: string;
    userAvatar?: string;
  },
  accessToken: string
) {
  return apiFetch<any>(`/api/lms/doubts/${doubtId}/replies`, {
    method: 'POST',
    body: JSON.stringify(payload)
  }, accessToken);
}

export async function upvoteCourseDoubt(doubtId: string) {
  return apiFetch<{ success: boolean; upvotes: number }>(`/api/lms/doubts/${doubtId}/upvote`, {
    method: 'PUT'
  });
}

export async function resolveCourseDoubt(doubtId: string, isResolved: boolean, accessToken: string) {
  return apiFetch<{ success: boolean }>(`/api/lms/doubts/${doubtId}/resolve`, {
    method: 'PUT',
    body: JSON.stringify({ isResolved })
  }, accessToken);
}

// ─── Practice tests (built by the student from previous year questions) ─────
// The player calls have the same signatures as the quiz ones above, so QuizEngine can use them.

export interface PracticeCreateInput {
  exam?: string | null;
  nodeIds?: string[];
  yearFrom?: number | null;
  yearTo?: number | null;
  difficulty?: number[];
  skill?: string[];
  questions: number;
  minutes: number;
  /** TOPICS (default): the chosen topics. WEAK: the student's weakest topics. REVIEW: questions due for review. */
  mode?: 'TOPICS' | 'WEAK' | 'REVIEW' | 'PAPER' | 'PICK';
  /** PICK: the questions chosen in PYQ Samagra, in their order. */
  questionIds?: string[];
}

const practiceUrl = (id: string, action: string) => `/api/practice/tests/${encodeURIComponent(id)}/${action}`;

export async function createPracticeTest(input: PracticeCreateInput, accessToken?: string) {
  return apiFetch<{ id: string; title: string; questions: number; requested: number; timeLimitMins: number }>(
    '/api/practice/tests', { method: 'POST', body: JSON.stringify(input) }, accessToken);
}

export async function getMyPracticeTests(accessToken?: string) {
  return apiFetch<any[]>('/api/practice/tests', {}, accessToken);
}

export async function retakePracticeTest(id: string, accessToken?: string) {
  return apiFetch<{ id: string }>(practiceUrl(id, 'retake'), { method: 'POST' }, accessToken);
}

export async function startPracticeTest(id: string, accessToken: string) {
  return apiFetch<{ quiz: any; session?: any; questions: any[] }>(practiceUrl(id, 'start'), {}, accessToken);
}

export async function beginPracticeTest(id: string, accessToken: string) {
  return apiFetch<{ session: any; secsLeft: number; durationMins: number }>(practiceUrl(id, 'begin'), { method: 'POST' }, accessToken);
}

export async function savePracticeAnswer(id: string, attemptId: string, questionId: string, answer: string | null, accessToken: string) {
  return apiFetch(practiceUrl(id, 'save-answer'), { method: 'POST', body: JSON.stringify({ attemptId, questionId, answer }) }, accessToken);
}

export async function submitPracticeTest(
  id: string,
  payload: { answers: Record<string, string>; timeTakenSecs: number; attemptId?: string },
  accessToken: string
) {
  return apiFetch<any>(practiceUrl(id, 'submit'), { method: 'POST', body: JSON.stringify(payload) }, accessToken);
}

export async function getPracticeResult(id: string, accessToken: string) {
  return apiFetch<any>(practiceUrl(id, 'my-result'), {}, accessToken);
}

export interface PracticeOptionsQuery {
  exam?: string | null;
  yearFrom?: number | null;
  yearTo?: number | null;
  difficulty?: number[];
  skill?: string[];
}

/** Public: exams, topic tree with question counts, years and presets for the practice builder. */
export async function getPracticeOptions(q: PracticeOptionsQuery = {}) {
  const p = new URLSearchParams();
  if (q.exam) p.set('exam', q.exam);
  if (q.yearFrom) p.set('yearFrom', String(q.yearFrom));
  if (q.yearTo) p.set('yearTo', String(q.yearTo));
  if (q.difficulty?.length) p.set('difficulty', q.difficulty.join(','));
  if (q.skill?.length) p.set('skill', q.skill.join(','));
  return apiFetch<any>(`/api/practice/options?${p}`);
}

/** The student's mastery by topic, weak topics, review queue and recent scores. */
export async function getPracticeProgress(exam: string | null, accessToken?: string) {
  return apiFetch<any>(`/api/practice/progress${exam ? `?exam=${encodeURIComponent(exam)}` : ''}`, {}, accessToken);
}

/** Public: today's Orbit360 edition (date, number of stories, the stories as cards). */
export async function getOrbitHome(lang: 'en' | 'hi') {
  return apiFetch<any>(`/api/orbit/v1/home?lang=${lang}`, { headers: { 'x-locale': lang } });
}

/** Public: PYQ Samagra counts by subject, topic and paper year. */
export async function getSamagraOverview(exam: string | null) {
  return apiFetch<any>(`/api/practice/samagra/overview${exam ? `?exam=${encodeURIComponent(exam)}` : ''}`);
}

/** PYQ Samagra questions with answers and explanations, 20 a page. Needs login. */
export interface SamagraQuery {
  exam?: string | null; year?: number | null; nodeId?: string | null; page?: number;
  q?: string | null; status?: 'all' | 'new' | 'wrong' | 'right' | 'saved'; sort?: 'new' | 'old';
}

export async function getSamagraQuestions(q: SamagraQuery, accessToken?: string) {
  const p = new URLSearchParams();
  if (q.exam) p.set('exam', q.exam);
  if (q.year) p.set('year', String(q.year));
  if (q.nodeId) p.set('nodeId', q.nodeId);
  if (q.page) p.set('page', String(q.page));
  if (q.q) p.set('q', q.q);
  if (q.status && q.status !== 'all') p.set('status', q.status);
  if (q.sort === 'old') p.set('sort', 'old');
  return apiFetch<any>(`/api/practice/samagra/questions?${p}`, {}, accessToken);
}

/** Answer one PYQ Samagra question; it counts in the student's record and review queue. */
export async function answerSamagraQuestion(questionId: string, answer: string, accessToken?: string) {
  return apiFetch<{ isCorrect: boolean; correctAnswer: string }>('/api/practice/samagra/answer',
    { method: 'POST', body: JSON.stringify({ questionId, answer }) }, accessToken);
}

/** Save a PYQ Samagra question for later, or remove it from the saved list. */
export async function saveSamagraQuestion(questionId: string, saved: boolean, accessToken?: string) {
  return apiFetch<{ saved: boolean }>('/api/practice/samagra/save',
    { method: 'POST', body: JSON.stringify({ questionId, saved }) }, accessToken);
}

/** Public: every PYQ Samagra question as a short row, the exams and the topic tree. */
export async function getSamagraIndex() {
  return apiFetch<any>('/api/practice/samagra/index');
}

/** Public: ids of the PYQ Samagra questions whose text has the words searched for. */
export async function searchSamagra(q: string) {
  return apiFetch<string[]>(`/api/practice/samagra/search?q=${encodeURIComponent(q)}`);
}

/** The student's right, wrong and saved PYQ Samagra questions. */
export async function getSamagraMine(accessToken?: string) {
  return apiFetch<{ right: string[]; wrong: string[]; saved: string[] }>('/api/practice/samagra/mine', {}, accessToken);
}

/** Chosen PYQ Samagra questions with answers and explanations (up to 200). */
export async function getSamagraItems(ids: string[], accessToken?: string) {
  return apiFetch<any[]>('/api/practice/samagra/items', { method: 'POST', body: JSON.stringify({ ids }) }, accessToken);
}

/** Public: the All India Rank list, with the student's own place when logged in. */
export async function getSamagraRank(accessToken?: string) {
  return apiFetch<any>('/api/practice/samagra/rank', {}, accessToken);
}

/** A PYQ Samagra test's questions in their own words: the page shows Hindi and English itself. */
export async function startSamagraTest(id: string, accessToken: string) {
  return apiFetch<{ quiz: any; session?: any; questions: any[] }>(practiceUrl(id, 'start'), { headers: { 'x-locale': 'en' } }, accessToken);
}

/** PYQ Samagra: start with a name and mobile number (no OTP). Gives a token for this browser. */
export async function joinSamagra(name: string, mobile: string) {
  return apiFetch<{ token: string; name: string }>('/api/practice/samagra/join', { method: 'POST', body: JSON.stringify({ name, mobile }) });
}

/** PYQ Samagra: move the guest's record to the account they just logged in with. */
export async function linkSamagraGuest(accessToken?: string) {
  return apiFetch<{ linked: boolean }>('/api/practice/samagra/link', { method: 'POST' }, accessToken);
}
