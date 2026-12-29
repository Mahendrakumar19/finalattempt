/* eslint-disable @typescript-eslint/no-explicit-any */
import { shortSeriesSlug } from '@/utils/slug';
import { courseData, facultyData, resultData, currentAffairsData, pyqData, blogData, resourceData, TestSeriesItem } from './seedData';
import { warnIfRefused } from '@/utils/adminAuth';
export type { TestSeriesItem };

export interface ExamStageData {
  id: string;
  examId: string;
  name: string;
  slug: string;
  sortOrder: number;
  isActive: boolean;
}

export interface ExamData {
  id: string;
  name: string;
  code: string;
  slug: string;
  logoUrl?: string;
  description?: string;
  hasStages: boolean;
  displayOrder: number;
  isActive: boolean;
  stages?: ExamStageData[];
  testSeries?: TestSeriesItem[];
}

export interface PromoBannerConfig {
  enabled: boolean;
  imageUrl: string;
  title?: string;
  linkUrl?: string;
  ctaText?: string;
  displayMode?: 'once_per_session' | 'first_visit_only' | 'always';
}

export interface SiteSettings {
  heroTitle: string;
  heroSubtitle: string;
  tagline: string;
  heroImageUrl?: string;
  heroMobileImageUrl?: string;
  visitorsCount?: number;
  contactTitle?: string;
  contactSubtitle?: string;
  contactAddress?: string;
  contactPhone?: string;
  contactEmail?: string;
  contactHours?: string;
  whatsappLink?: string;
  telegramLink?: string;
  googleMapUrl?: string;
  aboutTitle?: string;
  aboutSubtitle?: string;
  aboutMission?: string;
  aboutVision?: string;
  aboutValues?: string;
  aboutMethodology?: { title: string; desc?: string; description?: string }[];
  announcements?: { date: string; text: string; link?: string; isNew?: boolean; createdAt?: string }[];
  featureFlags?: Record<string, any>;
  promoBanner?: PromoBannerConfig | null;
}

export interface Course {
  id: string;
  slug?: string;
  title: string;
  exam?: 'BPSC' | 'Arunachal PCS' | string;
  category: 'BPSC' | 'Foundation' | 'Prelims' | 'Mains' | 'Interview' | string;
  description: string;
  overview?: string;
  thumbnailUrl?: string;
  bannerUrl?: string;
  duration: string;
  fee: string | number;
  price?: number;
  originalPrice?: number | string | null;
  discount?: string | null;
  discountedPrice?: number;
  syllabus: string[];
  syllabusPdfUrl?: string;
  features: string[];
  schedule: string;
  courseFormat?: 'live' | 'recorded' | string;
  demoLectures?: { title: string; duration: string; url: string; teacher?: string }[];
  faq: { q: string; a: string }[];
  enrolledCount: number;
  isPublished?: boolean;
}

export interface BlogItem {
  id: string;
  title: string;
  slug?: string;
  publishDate: string;
  readTime: string;
  category: string;
  content: string;
  imageUrl?: string;
  cover_image_url?: string;
  photo?: string;
  displayImage?: string;
  author?: string;
  author_name?: string;
  author_image?: string;
  authorImage?: string;
  blurb?: string;
  excerpt?: string;
  summary?: string;
  title_hi?: string;
  content_hi?: string;
  blurb_hi?: string;
  /** English originals, sent by the API when the site locale is Hindi */
  title_en?: string;
  content_en?: string;
  blurb_en?: string;
  seoTitle?: string;
  seoKeywords?: string;
  seoDescription?: string;
  status?: string;
  customHtml?: string;
  language?: 'en' | 'hi' | 'bilingual' | string;
  publish_target?: string;
  publishTarget?: string;
  tags?: string[];
  canonicalUrl?: string;
  createdAt?: string;
}

/** Today's date in India (YYYY-MM-DD), whatever the browser's timezone. */
export function istTodayDateString(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export interface DailyQuizItem {
  id: string;
  slug?: string;
  title: string;
  description?: string;
  publishDate: string;
  timeLimitMins?: number;
  totalQuestions?: number;
  difficulty?: string;
  category?: string;
  attemptsCount?: number;
  passingScore?: number;
  isFree?: boolean;
  customHtml?: string;
  hasCustomHtml?: boolean;
  isPublished?: boolean;
  source?: 'manual' | 'auto' | string;
  [key: string]: unknown;
}

export interface DailyQuizQuestion {
  id: string;
  questionText: string;
  optionA?: string;
  optionB?: string;
  optionC?: string;
  optionD?: string;
  optionE?: string;
  correctAnswer?: string;
  explanation?: string;
  marks?: number;
  negativeMarks?: number;
  [key: string]: unknown;
}

export interface CourseSection {
  id: string;
  courseId: string;
  title: string;
  orderIndex: number;
}

export interface CourseLesson {
  id: string;
  sectionId: string;
  title: string;
  videoUrl: string;
  duration: string;
  orderIndex: number;
  type?: 'video' | 'pdf' | 'text' | 'quiz' | 'live' | string;
  liveClassType?: 'youtube' | 'zoom' | 'meet' | 'custom' | string;
  liveScheduledAt?: string;
  liveMeetingUrl?: string;
  liveStatus?: 'scheduled' | 'live' | 'ended' | string;
  recordingUrl?: string;
  notesPdfUrl?: string;
  dppPdfUrl?: string;
  isFree?: boolean;
}

export interface CourseProgress {
  studentId: string;
  courseId: string;
  lessonId: string;
  completed: boolean;
  updatedAt: string;
}

export interface DynamicCurrentAffairSeo {
  id?: string;
  canonicalUrl?: string;
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string;
}

export interface DynamicCurrentAffairMedia {
  id?: string;
  type: 'COVER' | 'FEATURED' | 'INLINE';
  url: string;
}

export interface DynamicCurrentAffairArticle {
  id: string;
  slug: string;
  title: string;
  summary: string;
  category: 'NATIONAL' | 'INTERNATIONAL' | 'BIHAR' | 'ARUNACHAL' | 'UP' | 'EDITORIAL' | 'PLACES_IN_NEWS';
  publishStatus: 'DRAFT' | 'PUBLISHED';
  publishedDate: string;
  readingTime: string;
  importance: 'HIGH' | 'MEDIUM' | 'LOW';
  content?: string;
  
  // Multi-language & separate destination controls
  publish_target?: 'english' | 'hindi' | 'both';
  language?: 'en' | 'hi' | 'bilingual';
  title_hi?: string;
  summary_hi?: string;
  content_hi?: string;
  // Original English, sent by the API when the request locale is Hindi (title/summary/content are then Hindi)
  title_en?: string;
  summary_en?: string;
  content_en?: string;
  
  // Editorial template fields
  whyInNews?: string;
  context?: string;
  background?: string;
  keyHighlights?: string;
  importantFacts?: string;
  examRelevance?: string;
  previousContext?: string;
  wayForward?: string;
  keyTakeaways?: string;
  
  editionId: string;
  seo?: DynamicCurrentAffairSeo;
  media?: DynamicCurrentAffairMedia[];
  subjects?: string[]; // Array of subject names
  exams?: string[];    // Array of exam names
  tags?: string[];     // Array of tag names
  
  createdAt?: string;
  updatedAt?: string;
}

export interface DynamicCurrentAffairEdition {
  id: string;
  publishDate: string; // YYYY-MM-DD
  summary?: string;
  title_hi?: string;
  summary_hi?: string;
  publish_target?: 'english' | 'hindi' | 'both';
  articles?: DynamicCurrentAffairArticle[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CurrentAffairDocument {
  id: string; title: string; kind: 'MAGAZINE' | 'PRACTICE' | 'NOTES' | 'OTHER'; lang: 'en' | 'hi' | 'both';
  date: string; pages: number; bytes: number; url: string;
  /** Cover image, or null when none was uploaded. */
  cover: string | null;
}

export interface CurrentAffairCompilation {
  id: string;
  type: 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  periodKey: string;
  title: string;
  fromDate: string;
  toDate: string;
  articleIds: string[];
  articleCount: number;
  categoryStats: Record<string, number>;
  availableMonths?: string[];
  missingMonths?: string[];
  publishStatus: 'PUBLISHED' | 'DRAFT';
  createdAt: string;
  updatedAt: string;
  /** Approved, watermarked PDFs by language */
  pdfs?: { en?: string; hi?: string };
  /** Only on a single compilation, without the article bodies */
  articles?: DynamicCurrentAffairArticle[];
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  targetAudience: 'ALL' | 'STUDENTS' | 'FACULTY' | 'SPECIFIC_COURSE';
  courseId?: string;
  actionUrl?: string;
  imageUrl?: string;
  isOfferNotification?: boolean;
  offerId?: string;
  offerCode?: string;
  isRead?: boolean;
  createdAt: string;
  sentAt?: string;
  scheduledAt?: string;
}

export interface OfferPromo {
  id: string;
  code: string;
  title: string;
  description?: string;
  discountType: 'PERCENT' | 'PERCENTAGE' | 'FLAT';
  discountValue: number;
  bannerUrl?: string;
  applicableTo: 'ALL' | 'COURSES' | 'TEST_SERIES' | 'BOOKS';
  targetCourseId?: string;
  minOrderAmount?: number;
  maxDiscount?: number;
  maxDiscountAmount?: number;
  startDate?: string;
  endDate?: string;
  expiryDate?: string;
  isActive: boolean;
  usageCount?: number;
  usedCount?: number;
  usageLimit?: number;
  createdAt?: string;
}

export interface Lead {
  id: string;
  fullName: string;
  mobile: string;
  email?: string;
  targetExam: string;
  status: string;
  createdAt: string;
}
export interface ResultTopper {
  id: string;
  name: string;
  rank: string;
  exam: string;
  course: string;
  service: string;
  district: string;
  photo: string;
  year: number;
  story: string;
}
const getBackendUrl = () => {
  if (process.env.NEXT_PUBLIC_BACKEND_URL) return process.env.NEXT_PUBLIC_BACKEND_URL;
  if (typeof window !== 'undefined') {
    const protocol = window.location.protocol;
    const hostname = window.location.hostname;
    // In production HTTPS domain (e.g. finalattemptias.com), return relative "" so requests hit Next.js API proxy cleanly
    if (protocol === 'https:' || (hostname !== 'localhost' && hostname !== '127.0.0.1')) {
      return '';
    }
    return `http://${hostname}:5000`;
  }
  return 'http://127.0.0.1:5000';
};
const BACKEND_URL = getBackendUrl();


export interface BookOrder {
  id: string;
  orderId: string;
  paymentId?: string;
  bookId?: string;
  bookTitle: string;
  editionYear?: string;
  language?: string;
  price: number;
  deliveryFee: number;
  totalAmount: number;
  customerName: string;
  customerMobile: string;
  customerEmail?: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  paymentStatus: 'PAID' | 'FAILED' | 'PENDING';
  deliveryStatus: 'PROCESSING' | 'SHIPPED' | 'OUT_FOR_DELIVERY' | 'DELIVERED';
  courierName?: string;
  trackingNumber?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DownloadItem {
  id: string;
  title: string;
  /** Address of the file's own page, under its downloads page */
  slug?: string;
  description?: string;
  size?: string;
  type?: string;          // Category / Vault Section (e.g. "BPSC", "State PCS")
  url: string;           // Main File / Full PDF / Buy Link
  thumbnailUrl?: string; // Cover Image / Book Thumbnail

  // Catalogue & Publication Extensions (Optional & Backward Compatible)
  language?: 'English' | 'Hindi' | string;
  editionYear?: string;      // e.g. "2025-26 Edition"
  price?: number;            // Original MRP in ₹ (e.g. 450)
  discountedPrice?: number;  // Offer Price in ₹ (e.g. 299)
  samplePdfUrl?: string;     // Free Sample PDF URL
  examCategory?: string;     // Primary Exam Subcategory (e.g. "BPSC", "State PCS")
  buyUrl?: string;           // Custom Order / WhatsApp Buy Link
  displayOrder?: number;
  downloadCount?: number;
}

export interface CustomPage {
  id: string;
  title: string;
  slug: string;
  content: string;
  showLocation: 'NAVBAR' | 'FOOTER' | 'HEADER_TOP' | 'SLUG_ONLY' | 'DOWNLOADS_HUB';
  displayOrder?: number;
  metaTitle?: string;
  metaKeywords?: string;
  metaDescription?: string;
  bannerUrl?: string;
  logoUrl?: string;
  downloadItems?: DownloadItem[];
  isPublished?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

class FinalAttemptDB {
  private fallbackLeads: Lead[] = [];

  private getLocale(): string {
    if (typeof document !== 'undefined') {
      const match = document.cookie.match(/(?:^|; )NEXT_LOCALE=([^;]*)/);
      if (match) return decodeURIComponent(match[1]);
    }
    return 'en';
  }

  // Fetch helper to handle offline backend gracefully
  private async apiFetch(endpoint: string, options?: RequestInit) {
    try {
      const locale = this.getLocale();
      const headers = new Headers(options?.headers || {});
      if (!headers.has('x-locale')) {
        headers.set('x-locale', locale);
      }
      if (!headers.has('Authorization') && typeof window !== 'undefined') {
        const adminTok = localStorage.getItem('admin_token') || localStorage.getItem('finalattempt_admin_token');
        const userTok = localStorage.getItem('access_token') || localStorage.getItem('token');
        const activeTok = adminTok || userTok;
        if (activeTok && activeTok !== 'null' && activeTok !== 'undefined') {
          headers.set('Authorization', `Bearer ${activeTok}`);
        }
      }
      const res = await fetch(`${BACKEND_URL}${endpoint}`, {
        ...options,
        headers,
        credentials: 'include'
      });
      if (!res.ok) {
        const method = (options?.method || 'GET').toUpperCase();
        if (method !== 'GET' && typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
          warnIfRefused(res.status);
        }
        try {
          const errJson = await res.json();
          return errJson;
        } catch {
          return { success: false, error: `HTTP ${res.status}: ${res.statusText}` };
        }
      }
      const json = await res.json();
      return json;
    } catch {
      return null;
    }
  }

  public async getSettings(): Promise<SiteSettings> {
    const data = await this.apiFetch('/api/settings');
    return data || {
      heroTitle: 'The Next Generation Mentorship & Learning Platform',
      heroSubtitle: 'Empowering aspirants through personalized mentorship, high-quality content, strategic preparation, an innovative AI-powered learning ecosystem and continuous performance tracking - everything designed with one goal: to help make this attempt your final attempt.',
      tagline: "Let's Make Your Attempt Final with FINAL ATTEMPT"
    };
  }

  public async updateSettings(settings: Partial<SiteSettings>): Promise<boolean> {
    const res = await this.apiFetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings)
    });
    return res?.success !== false;
  }

  public async incrementVisitorCount(): Promise<number | null> {
    const res = await this.apiFetch('/api/visitors/increment', { method: 'POST' });
    if (res && res.success && typeof res.visitorsCount === 'number') {
      return Math.max(2000, res.visitorsCount);
    }
    return null;
  }

  // FA PUBLICATIONS BOOK ORDERING & PAYMENT METHODS
  public async createPublicationOrder(bookTitle: string, price: number, deliveryFee: number = 0, bookId?: string) {
    // The server prices the book from the catalogue; price/deliveryFee are informational only
    return this.apiFetch('/api/payments/create-publication-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId, bookTitle, price, deliveryFee })
    });
  }

  public async verifyPublicationOrder(payload: Record<string, unknown>) {
    return this.apiFetch('/api/payments/verify-publication-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  public async getBookOrders(statusFilter?: string): Promise<BookOrder[]> {
    const res = await this.apiFetch(`/api/payments/admin/book-orders${statusFilter ? `?status=${statusFilter}` : ''}`);
    return res?.data || [];
  }

  public async updateBookOrder(id: string, updates: Partial<BookOrder>): Promise<boolean> {
    const res = await this.apiFetch(`/api/payments/admin/book-orders/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
    return Boolean(res?.success);
  }

  public async updateBookOrderShipping(id: string, updates: { deliveryStatus?: string; courierName?: string; trackingNumber?: string; notes?: string }): Promise<boolean> {
    return this.updateBookOrder(id, updates as Partial<BookOrder>);
  }

  public async deleteBookOrder(id: string): Promise<boolean> {
    const res = await this.apiFetch(`/api/payments/admin/book-orders/${id}`, {
      method: 'DELETE'
    });
    return Boolean(res?.success);
  }

  public async trackBookOrder(orderIdOrMobile: string): Promise<BookOrder[]> {
    const res = await this.apiFetch(`/api/payments/track-order/${encodeURIComponent(orderIdOrMobile)}`);
    return res?.data || [];
  }

  public async getCustomPages(publishedOnly: boolean = false): Promise<CustomPage[]> {
    const res = await this.apiFetch(`/api/custom-pages?publishedOnly=${publishedOnly}`);
    if (res && res.success && Array.isArray(res.data)) {
      return res.data;
    }
    return [];
  }

  public async getCustomPageBySlug(slug: string): Promise<CustomPage | null> {
    const res = await this.apiFetch(`/api/custom-pages/${slug}`);
    if (res && res.success && res.data) {
      return res.data;
    }
    return null;
  }

  public async saveCustomPage(page: Partial<CustomPage>): Promise<boolean> {
    const res = await this.apiFetch('/api/custom-pages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(page)
    });
    return res?.success || false;
  }

  public async deleteCustomPage(id: string): Promise<boolean> {
    const res = await this.apiFetch(`/api/custom-pages/${id}`, {
      method: 'DELETE'
    });
    return res?.success || false;
  }

  public async getCourses(includeUnpublished: boolean = false): Promise<Course[]> {
    const res = await this.apiFetch(`/api/lms/courses?includeUnpublished=${includeUnpublished}`);
    if (res && res.success && Array.isArray(res.data)) {
      return includeUnpublished ? res.data : res.data.filter((c: Course) => c.isPublished !== false);
    }
    return [];
  }

  public async getCourseById(id: string): Promise<Course | undefined> {
    const courses = await this.getCourses();
    return courses.find(c => String(c.id) === String(id) || String((c as unknown as { slug?: string }).slug) === String(id));
  }

  public async getSectionsByCourseId(courseId: string): Promise<CourseSection[]> {
    const res = await this.apiFetch(`/api/lms/courses/${courseId}/sections`);
    if (res && res.success && res.data) {
      return res.data.sections || (Array.isArray(res.data) ? res.data : []);
    }
    return [];
  }

  public async getLessonsBySectionId(sectionId: string): Promise<CourseLesson[]> {
    const res = await this.apiFetch(`/api/lms/sections/${sectionId}/lessons`);
    if (res && res.success && Array.isArray(res.data)) {
      return res.data;
    }
    return [];
  }

  public async getStudentProgress(studentId: string, courseId: string): Promise<CourseProgress[]> {
    const data = await this.apiFetch(`/api/student/progress/${studentId}`);
    if (data && Array.isArray(data)) {
      return data.filter((p: CourseProgress) => p.courseId === courseId);
    }
    return [
      { studentId, courseId, lessonId: `les-${courseId}-1-1`, completed: true, updatedAt: new Date().toISOString() },
      { studentId, courseId, lessonId: `les-${courseId}-1-2`, completed: true, updatedAt: new Date().toISOString() }
    ];
  }

  public async markLessonComplete(studentId: string, courseId: string, lessonId: string, completed: boolean): Promise<boolean> {
    const ok = await this.apiFetch('/api/student/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId, courseId, lessonId, completed })
    });
    return ok?.success || true;
  }

  public async getLeads(): Promise<Lead[]> {
    const data = await this.apiFetch('/api/leads');
    if (data) return data;
    return this.fallbackLeads;
  }

  public async createLead(fullName: string, mobile: string, targetExam: string, email?: string): Promise<Lead> {
    const data = await this.apiFetch('/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, mobile, targetExam, email })
    });
    if (data) return data;

    const mockLead: Lead = {
      id: `lead-${Date.now()}`,
      fullName,
      mobile,
      email,
      targetExam,
      status: 'New',
      createdAt: new Date().toISOString()
    };
    this.fallbackLeads.unshift(mockLead);
    return mockLead;
  }

  public async updateLeadStatus(id: string, status: string): Promise<boolean> {
    const ok = await this.apiFetch(`/api/leads/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    return ok?.success || true;
  }

  public async getFaculty() {
    const data = await this.apiFetch('/api/faculty');
    return Array.isArray(data) ? data : [];
  }

  public async deleteFaculty(id: string): Promise<boolean> {
    const ok = await this.apiFetch(`/api/faculty/${id}`, {
      method: 'DELETE'
    });
    return ok?.success || false;
  }

  public async getResults(): Promise<ResultTopper[]> {
    const data = await this.apiFetch('/api/results');
    return Array.isArray(data) ? data : [];
  }

  public async deleteResult(id: string): Promise<boolean> {
    const ok = await this.apiFetch(`/api/results/${id}`, {
      method: 'DELETE'
    });
    return ok?.success || false;
  }

  private memoryCache: Map<string, { data: unknown; timestamp: number }> = new Map();

  private getCachedData<T>(key: string, ttlMs: number = 60000): T | null {
    const item = this.memoryCache.get(key);
    if (!item) return null;
    if (Date.now() - item.timestamp > ttlMs) {
      this.memoryCache.delete(key);
      return null;
    }
    return item.data as T;
  }

  private setCachedData(key: string, data: unknown): void {
    this.memoryCache.set(key, { data, timestamp: Date.now() });
  }

  public clearCache(prefix?: string): void {
    if (prefix) {
      for (const key of this.memoryCache.keys()) {
        if (key.startsWith(prefix)) {
          this.memoryCache.delete(key);
        }
      }
    } else {
      this.memoryCache.clear();
    }
  }

  public async getCurrentAffairs() {
    const locale = this.getLocale();
    const cacheKey = `current_affairs_cache_${locale}`;
    const cached = this.getCachedData<unknown[]>(cacheKey, 60000);
    if (cached && cached.length > 0) return cached;

    const data = await this.apiFetch('/api/current-affairs');
    let result = data || currentAffairsData;
    if ((!result || result.length === 0) && typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(`finalattempt_${cacheKey}`);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) result = parsed;
        }
      } catch {}
    }
    if (result && result.length > 0) {
      this.setCachedData(cacheKey, result);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(`finalattempt_${cacheKey}`, JSON.stringify(result));
        } catch {}
      }
    }
    return result;
  }

  public async getBlogs() {
    const locale = this.getLocale();
    const cacheKey = `blogs_cache_${locale}`;
    const cached = this.getCachedData<unknown[]>(cacheKey, 60000);
    if (cached) return cached;

    const data = await this.apiFetch('/api/blogs');
    const list = Array.isArray(data) ? data : (data?.data || blogData);
    const sorted = [...list].reverse();
    this.setCachedData(cacheKey, sorted);
    return sorted;
  }

  /** Blog cards without the article bodies, for lists such as the home page; open a post with getBlogById. */
  public async getBlogSummaries() {
    const locale = this.getLocale();
    const cacheKey = `blogs_lite_cache_${locale}`;
    const cached = this.getCachedData<unknown[]>(cacheKey, 60000);
    if (cached) return cached;

    const data = await this.apiFetch('/api/blogs?lite=1');
    const list = Array.isArray(data) ? data : (data?.data || blogData);
    const sorted = [...list].reverse();
    this.setCachedData(cacheKey, sorted);
    return sorted;
  }

  public async getBlogById(id: string) {
    const locale = this.getLocale();
    const cacheKey = `blog_id_${id}_${locale}`;
    const cached = this.getCachedData<unknown>(cacheKey, 60000);
    if (cached) return cached;

    const data = await this.apiFetch(`/api/blogs/${encodeURIComponent(id)}`);
    if (data) this.setCachedData(cacheKey, data);
    return data;
  }

  public async getResources() {
    const cached = this.getCachedData<unknown[]>('resources_cache', 60000);
    if (cached) return cached;

    const data = await this.apiFetch('/api/resources');
    const result = data || resourceData;
    this.setCachedData('resources_cache', result);
    return result;
  }

  public async syncMoodleData() {
    const data = await this.apiFetch('/api/sync', { method: 'POST' });
    return data || {
      status: 'success',
      timestamp: new Date().toISOString(),
      syncedCourses: courseData.length,
      syncedLessons: 12
    };
  }

  // ── Daily Quiz Service Methods & Fallback Stores ─────────────────────────
  private getLocalDailyQuizStore(): DailyQuizItem[] {
    const DEFAULT_DAILY_QUIZZES: DailyQuizItem[] = [
      {
        id: 'dq-today-set-1',
        title: 'Daily Practice: Current Affairs & Bihar GS',
        description: '10 high-yield questions covering National & Bihar Current Affairs, Polity, and Bihar Special static GS.',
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
        id: 'dq-prev-set-13',
        title: 'Daily Practice: Polity & Constitutional Landmarks',
        description: '10 Questions on Fundamental Rights, DPSP, Executive Powers, and Supreme Court Landmark Rulings.',
        publishDate: new Date(Date.now() - 86400000).toISOString().split('T')[0],
        timeLimitMins: 10,
        totalQuestions: 10,
        difficulty: 'HIGH',
        category: 'Polity Special',
        attemptsCount: 230,
        passingScore: 40,
        isFree: true
      },
      {
        id: 'dq-prev-set-12',
        title: 'Daily Practice: Bihar History & Freedom Struggle',
        description: '10 Questions on Champaran Satyagraha, 1857 Revolt in Bihar, and Quit India Movement leadership.',
        publishDate: new Date(Date.now() - 2 * 86400000).toISOString().split('T')[0],
        timeLimitMins: 10,
        totalQuestions: 10,
        difficulty: 'MEDIUM',
        category: 'Bihar Special',
        attemptsCount: 310,
        passingScore: 40,
        isFree: true
      }
    ];

    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('finalattempt_daily_quizzes_store');
        if (stored !== null) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } else {
          localStorage.setItem('finalattempt_daily_quizzes_store', JSON.stringify(DEFAULT_DAILY_QUIZZES));
          return DEFAULT_DAILY_QUIZZES;
        }
      } catch {}
    }
    return DEFAULT_DAILY_QUIZZES;
  }

  private setLocalDailyQuizStore(list: DailyQuizItem[]) {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('finalattempt_daily_quizzes_store', JSON.stringify(list));
      } catch {}
    }
  }

  private getLocalDailyQuestionStore(quizId: string): DailyQuizQuestion[] {
    const DEFAULT_QUESTIONS: DailyQuizQuestion[] = [
      {
        id: 'q-1',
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
        id: 'q-2',
        questionText: 'Under Article 213 of the Indian Constitution, the Governor of a State can promulgate Ordinances when:',
        optionA: 'The State Legislative Assembly is dissolved only',
        optionB: 'Both Houses of the State Legislature (or Assembly) are not in session',
        optionC: 'The High Court approves the emergency situation',
        optionD: 'The Chief Minister submits a written emergency decree',
        correctAnswer: 'B',
        explanation: 'The Governor can promulgate an ordinance under Article 213 only when the Legislative Assembly (or both Houses in a bicameral legislature) is not in session.',
        marks: 1,
        negativeMarks: 0.33
      }
    ];

    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(`finalattempt_dq_questions_${quizId}`);
        if (stored !== null) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
    }
    return DEFAULT_QUESTIONS;
  }

  private setLocalDailyQuestionStore(quizId: string, questions: DailyQuizQuestion[]) {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(`finalattempt_dq_questions_${quizId}`, JSON.stringify(questions));
      } catch {}
    }
  }

  public async getTodayDailyQuiz<T = any>(): Promise<T> {
    const res = (await this.apiFetch('/api/quizzes/daily/today')) || (await this.apiFetch('/api/lms/quizzes/daily/today'));
    // The server answered: trust it, including "no quiz yet" (data: null).
    if (res && res.success) {
      return (res.data ?? null) as T;
    }
    const store = this.getLocalDailyQuizStore();
    const todayStr = istTodayDateString();
    return (store.find((q: DailyQuizItem) => q.publishDate === todayStr) || store[0]) as unknown as T;
  }

  public async getPreviousDailyQuizzes<T = any>(): Promise<T[]> {
    const res = (await this.apiFetch('/api/quizzes/daily/list')) || (await this.apiFetch('/api/lms/quizzes/daily/list'));
    if (res && res.success && Array.isArray(res.data)) {
      if (res.data.length > 0) this.setLocalDailyQuizStore(res.data);
      return res.data as T[];
    }
    return this.getLocalDailyQuizStore() as unknown as T[];
  }

  /** Admin: every daily quiz, including drafts and future-dated ones. Throws if the server refuses. */
  public async getAdminDailyQuizzes<T = DailyQuizItem>(): Promise<T[]> {
    const res = await this.apiFetch('/api/quizzes/admin/daily');
    if (res && res.success && Array.isArray(res.data)) return res.data as T[];
    throw new Error(res?.error || 'Could not load daily quizzes from the server.');
  }

  /** The quiz made from one current-affairs article, or null. */
  public async getTopicQuiz(articleId: string): Promise<{ id: string; totalQuestions: number } | null> {
    const res = await this.apiFetch(`/api/quizzes/topic/${encodeURIComponent(articleId)}`);
    return res?.success ? res.data : null;
  }

  /** Admin: the automatic quizzes on single articles. Throws if the server refuses. */
  public async getAdminTopicQuizzes<T = DailyQuizItem>(): Promise<T[]> {
    const res = await this.apiFetch('/api/quizzes/admin/topic');
    if (res && res.success && Array.isArray(res.data)) return res.data;
    throw new Error(res?.error || 'Could not load topic quizzes from the server.');
  }

  /** Admin: publish or unpublish a daily quiz. */
  public async setDailyQuizPublished<T = DailyQuizItem>(id: string, isPublished: boolean): Promise<T> {
    const res = await this.apiFetch(`/api/quizzes/admin/daily/${encodeURIComponent(id)}/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isPublished })
    });
    if (res && res.success) return res.data as T;
    throw new Error(res?.error || 'Could not change the publish state.');
  }

  /** Admin: build the automatic quiz for a date (default: today in IST) from published current affairs. */
  public async autoGenerateDailyQuiz(date?: string, force = false): Promise<{ status: string; quizId?: string; questionCount?: number; reason?: string }> {
    const res = await this.apiFetch('/api/quizzes/admin/daily/auto-generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, force })
    });
    if (res && res.data && res.data.status) return res.data;
    throw new Error(res?.error || 'Automatic quiz generation failed.');
  }

  public async getDailyQuizByIdOrSlug<T = any>(idOrSlug: string): Promise<T | null> {
    const res = (await this.apiFetch(`/api/quizzes/daily/${idOrSlug}`)) || (await this.apiFetch(`/api/lms/quizzes/daily/${idOrSlug}`));
    if (res && res.data) {
      return res.data as T;
    }
    const store = this.getLocalDailyQuizStore();
    const found = store.find((q: DailyQuizItem) => q.id === idOrSlug || q.slug === idOrSlug);
    return (found || null) as unknown as T;
  }

  public async startDailyQuiz<T = any>(quizId: string): Promise<T> {
    const res = (await this.apiFetch(`/api/quizzes/daily/${quizId}/start`)) || (await this.apiFetch(`/api/lms/quizzes/daily/${quizId}/start`));
    if (res && res.data && res.data.questions) {
      return res.data as T;
    }
    const store = this.getLocalDailyQuizStore();
    const quiz = store.find((q: DailyQuizItem) => q.id === quizId || q.slug === quizId) || { ...store[0], id: quizId };
    const questions = this.getLocalDailyQuestionStore(quiz.id || quizId);
    return { quiz, questions } as unknown as T;
  }

  public async submitDailyQuiz<T = any>(quizId: string, answers: Record<string, string>, timeTakenSecs: number): Promise<T> {
    const res = (await this.apiFetch(`/api/quizzes/daily/${quizId}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers, timeTakenSecs })
    })) || (await this.apiFetch(`/api/lms/quizzes/daily/${quizId}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers, timeTakenSecs })
    }));
    if (res && res.data) return res.data as T;

    // Local fallback evaluation
    const questions = this.getLocalDailyQuestionStore(quizId);
    let score = 0;
    let maxScore = 0;
    let correctCount = 0;
    let incorrectCount = 0;
    let unansweredCount = 0;
    const details = [];

    for (const q of questions) {
      const studentAnswer = answers[q.id];
      const correct = studentAnswer === q.correctAnswer;
      const questionMarks = (q.marks as number) || 1.0;
      const negativeVal = (q.negativeMarks as number) || 0.33;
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
        questionImageUrl: (q as any).questionImageUrl || (q as any).imageUrl || null,
        isCorrect: correct
      });
    }

    if (score < 0) score = 0;
    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
    const passed = percentage >= 40;

    return {
      attemptId: `att-local-${Date.now()}`,
      score,
      maxScore,
      percentage,
      passed,
      correctCount,
      incorrectCount,
      unansweredCount,
      timeTakenSecs: timeTakenSecs || 0,
      details
    } as unknown as T;
  }

  public async getDailyQuizLeaderboard<T = any>(quizId: string): Promise<T[]> {
    const res = (await this.apiFetch(`/api/quizzes/daily/${quizId}/leaderboard`)) || (await this.apiFetch(`/api/lms/quizzes/daily/${quizId}/leaderboard`));
    return (res?.data || []) as T[];
  }

  public async saveDailyQuiz<T = any>(quiz: any): Promise<T> {
    const res = await this.apiFetch('/api/quizzes/admin/daily', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(quiz)
    });
    if (!res || !res.success) {
      throw new Error(res?.error || 'Server did not save the daily quiz.');
    }
    const saved = { ...quiz, ...(res.data || {}) };
    const store = this.getLocalDailyQuizStore();
    const existingIdx = store.findIndex((q: DailyQuizItem) => q.id === saved.id);
    let nextStore: DailyQuizItem[] = [];
    if (existingIdx >= 0) {
      nextStore = [...store];
      nextStore[existingIdx] = { ...nextStore[existingIdx], ...saved };
    } else {
      nextStore = [saved, ...store];
    }
    this.setLocalDailyQuizStore(nextStore);
    return saved as T;
  }

  public async deleteDailyQuiz(id: string): Promise<boolean> {
    const res = await this.apiFetch(`/api/quizzes/admin/daily/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    if (!res || !res.success) {
      throw new Error(res?.error || 'Server did not delete the daily quiz.');
    }
    this.setLocalDailyQuizStore(this.getLocalDailyQuizStore().filter((q: DailyQuizItem) => q.id !== id));
    return true;
  }

  public async getAdminDailyQuizQuestions<T = any>(quizId: string): Promise<T[]> {
    const res = await this.apiFetch(`/api/quizzes/admin/daily/${encodeURIComponent(quizId)}/questions`);
    if (res && res.success && Array.isArray(res.data)) {
      return res.data as T[];
    }
    throw new Error(res?.error || 'Could not load this quiz\'s questions.');
  }

  public async saveDailyQuizQuestion<T = any>(quizId: string, question: any): Promise<T> {
    const qStore = this.getLocalDailyQuestionStore(quizId);
    const existingIdx = qStore.findIndex((q: DailyQuizQuestion) => q.id === question.id);
    let nextQStore: DailyQuizQuestion[] = [];
    if (existingIdx >= 0) {
      nextQStore = [...qStore];
      nextQStore[existingIdx] = { ...nextQStore[existingIdx], ...question };
    } else {
      nextQStore = [...qStore, question];
    }
    const res = await this.apiFetch(`/api/quizzes/admin/daily/${encodeURIComponent(quizId)}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(question)
    });
    if (!res || !res.success) {
      throw new Error(res?.error || 'Server did not save the question.');
    }
    this.setLocalDailyQuestionStore(quizId, nextQStore);
    return (res.data || question) as T;
  }

  public async saveDailyQuizQuestionsBulk<T = any>(quizId: string, questions: any[]): Promise<T> {
    const qStore = this.getLocalDailyQuestionStore(quizId);
    const idMap = new Map(questions.map((q: any) => [q.id, q]));
    const nextQStore = qStore.filter((q: DailyQuizQuestion) => !idMap.has(q.id)).concat(questions);
    const res = await this.apiFetch(`/api/quizzes/admin/daily/${encodeURIComponent(quizId)}/questions/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions })
    });
    if (!res || !res.success) {
      throw new Error(res?.error || 'Server did not save the questions.');
    }
    this.setLocalDailyQuestionStore(quizId, nextQStore);
    return (res.data || questions) as T;
  }

  public async deleteDailyQuizQuestion(quizId: string, qId: string): Promise<boolean> {
    const qStore = this.getLocalDailyQuestionStore(quizId);
    const nextQStore = qStore.filter((q: DailyQuizQuestion) => q.id !== qId);
    const res = await this.apiFetch(`/api/quizzes/admin/daily/${encodeURIComponent(quizId)}/questions/${encodeURIComponent(qId)}`, {
      method: 'DELETE'
    });
    if (!res || !res.success) {
      throw new Error(res?.error || 'Server did not delete the question.');
    }
    this.setLocalDailyQuestionStore(quizId, nextQStore);
    return true;
  }

  // ── Database Backup & Restore Methods ──────────────────────────────────────
  public async exportDatabaseBackup(): Promise<Record<string, unknown> | null> {
    const res = await this.apiFetch('/api/lms/admin/database/export');
    return res || null;
  }

  public async importDatabaseBackup(backupData: Record<string, unknown>): Promise<boolean> {
    const res = await this.apiFetch('/api/lms/admin/database/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(backupData)
    });
    return res?.success || false;
  }

  public async updateStudentProfile(userId: string, profileData: { fullName?: string; email?: string; mobile?: string; state?: string; district?: string; targetExam?: string }): Promise<boolean> {
    const res = await this.apiFetch(`/api/lms/admin/students/${userId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profileData)
    });
    return res?.success !== false;
  }

  /** Result of an admin change, with the reason in plain words when it did not go through. */
  private saveOutcome(data: { success?: boolean; error?: string; code?: string } | null): { success: boolean; error?: string } {
    if (data?.success) return { success: true };
    if (!data) return { success: false, error: 'the server could not be reached.' };
    if (String(data.code || '').startsWith('AUTH_')) return { success: false, error: 'your login has expired. Please log in again in another tab, then retry.' };
    return { success: false, error: data.error || 'the server refused the change.' };
  }

  // Dynamic Current Affairs API calls
  /** The newest published editions in the light form, for a short list such as the home page's What's New. */
  public async getRecentCurrentAffairsEditions(limit: number): Promise<DynamicCurrentAffairEdition[]> {
    const cacheKey = `ca_editions_recent_${limit}_${this.getLocale()}`;
    const cached = this.getCachedData<DynamicCurrentAffairEdition[]>(cacheKey, 30000);
    if (cached && Array.isArray(cached)) return cached;
    const data = await this.apiFetch(`/api/dynamic-current-affairs/editions?includeDrafts=false&lite=1&limit=${limit}`);
    const list: DynamicCurrentAffairEdition[] = Array.isArray(data) ? data : (data && data.success && Array.isArray(data.data) ? data.data : []);
    // An older server ignores ?limit and sends every edition: keep the newest ones here as well
    const result = [...list].sort((x, y) => String(y.publishDate || '').localeCompare(String(x.publishDate || ''))).slice(0, limit);
    if (data && (Array.isArray(data) || data.success)) this.setCachedData(cacheKey, result);
    return result;
  }

  public async getDynamicCurrentAffairsEditions(includeDrafts: boolean = false): Promise<DynamicCurrentAffairEdition[]> {
    const locale = this.getLocale();
    // Public pages only need dates, titles and categories: ask for the light list (the full one is several MB)
    const cacheKey = `ca_editions_${includeDrafts}_${locale}${includeDrafts ? '' : '_lite'}`;
    if (!includeDrafts) {
      const cached = this.getCachedData<DynamicCurrentAffairEdition[]>(cacheKey, 30000);
      if (cached && Array.isArray(cached) && cached.length > 0) return cached;
    }

    const data = await this.apiFetch(`/api/dynamic-current-affairs/editions?includeDrafts=${includeDrafts}${includeDrafts ? `&_t=${Date.now()}` : '&lite=1'}`);
    let result: DynamicCurrentAffairEdition[] = Array.isArray(data)
      ? data
      : (data && data.success && Array.isArray(data.data) ? data.data : []);

    // Use the saved copy only when the server could not be reached. An empty answer from the server is
    // real: falling back to the copy kept showing editions that had been deleted.
    const serverAnswered = Array.isArray(data) || Boolean(data?.success);
    if (!serverAnswered && !includeDrafts && typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(`finalattempt_${cacheKey}`);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) result = parsed;
        }
      } catch {}
    }

    if (!includeDrafts && serverAnswered) {
      this.setCachedData(cacheKey, result);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(`finalattempt_${cacheKey}`, JSON.stringify(result));
        } catch {}
      }
    }
    return result;
  }

  public async getDynamicCurrentAffairsEditionByDate(date: string, includeDrafts: boolean = false): Promise<DynamicCurrentAffairEdition | null> {
    const locale = this.getLocale();
    const cacheKey = `ca_daily_${date}_${includeDrafts}_${locale}`;
    if (!includeDrafts) {
      const cached = this.getCachedData<DynamicCurrentAffairEdition>(cacheKey, 60000);
      if (cached) return cached;
    }

    const data = await this.apiFetch(`/api/dynamic-current-affairs/daily/${date}?includeDrafts=${includeDrafts}${includeDrafts ? `&_t=${Date.now()}` : ''}`);
    const result: DynamicCurrentAffairEdition | null = (data && data.success && data.data) ? data.data : null;

    if (!includeDrafts && result) {
      this.setCachedData(cacheKey, result);
    }
    return result;
  }

  public async getDynamicCurrentAffairArticle(slug: string, includeDrafts: boolean = false): Promise<DynamicCurrentAffairArticle | null> {
    const locale = this.getLocale();
    const cacheKey = `ca_article_${slug}_${includeDrafts}_${locale}`;
    if (!includeDrafts) {
      const cached = this.getCachedData<DynamicCurrentAffairArticle>(cacheKey, 60000);
      if (cached) return cached;
    }

    const data = await this.apiFetch(`/api/dynamic-current-affairs/article/${slug}?includeDrafts=${includeDrafts}${includeDrafts ? `&_t=${Date.now()}` : ''}`);
    const result: DynamicCurrentAffairArticle | null = (data && data.success && data.data) ? data.data : null;

    if (!includeDrafts && result) {
      this.setCachedData(cacheKey, result);
    }
    return result;
  }

  public async getDynamicCurrentAffairsSearch(params: Record<string, string>): Promise<DynamicCurrentAffairArticle[]> {
    const qs = new URLSearchParams(params).toString();
    const data = await this.apiFetch(`/api/dynamic-current-affairs/search?${qs}`);
    const result: DynamicCurrentAffairArticle[] = Array.isArray(data)
      ? data
      : (data && data.success && Array.isArray(data.data) ? data.data : []);
    return result;
  }

  public async saveDynamicCurrentAffairsEdition(edition: DynamicCurrentAffairEdition): Promise<{ success: boolean; error?: string }> {
    this.memoryCache.clear();
    const data = await this.apiFetch('/api/admin/dynamic-current-affairs/edition', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(edition)
    });
    return this.saveOutcome(data);
  }

  public async deleteDynamicCurrentAffairsEdition(id: string): Promise<boolean> {
    this.memoryCache.clear();
    const data = await this.apiFetch(`/api/admin/dynamic-current-affairs/edition/${id}`, {
      method: 'DELETE'
    });
    return data?.success || false;
  }

  public async deleteDynamicCurrentAffairsArticle(id: string): Promise<{ success: boolean; error?: string }> {
    this.memoryCache.clear();
    const data = await this.apiFetch(`/api/admin/dynamic-current-affairs/article/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    return this.saveOutcome(data);
  }

  public async autoGenerateDailyCurrentAffairs(targetDate?: string): Promise<{ success: boolean; data?: DynamicCurrentAffairEdition; error?: string }> {
    this.memoryCache.clear();
    const start: any = await this.apiFetch('/api/admin/dynamic-current-affairs/auto-generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetDate, asDraft: true })
    });
    if (!start?.success || !start.jobId) return start || { success: false, error: 'Network error' };

    // The draft runs on the server for 1–3 minutes; poll until it finishes
    const deadline = Date.now() + 8 * 60 * 1000;
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 4000));
      const st: any = await this.apiFetch(`/api/admin/dynamic-current-affairs/auto-generate/status?jobId=${encodeURIComponent(start.jobId)}`);
      const job = st?.job;
      if (!st?.success || !job) return { success: false, error: st?.error || 'Lost track of the auto-draft job.' };
      if (job.status === 'done') {
        this.memoryCache.clear();
        return { success: true, data: job.data };
      }
      if (job.status === 'error') return { success: false, error: job.error || 'Auto-draft failed.' };
    }
    return { success: false, error: 'Auto-draft is taking longer than 8 minutes. Refresh the editions list in a while.' };
  }

  /** Design a 16:9 Final Attempt cover for an article (background + logo + title). */
  public async generateArticleCover(input: { title: string; title_hi?: string; category?: string; date?: string; slug?: string; imagePrompt?: string }): Promise<{ success: boolean; url?: string; url_hi?: string; html?: string; html_hi?: string; credit?: string; backgroundSource?: string; error?: string }> {
    const res: any = await this.apiFetch('/api/admin/dynamic-current-affairs/cover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    });
    return res || { success: false, error: 'Network error' };
  }

  public async publishDynamicCurrentAffairsEdition(id: string): Promise<boolean> {
    this.memoryCache.clear();
    const res: any = await this.apiFetch(`/api/admin/dynamic-current-affairs/edition/${id}/publish`, {
      method: 'PUT'
    });
    return Boolean(res && res.success);
  }

  // ── Aggregation & Compilation Service Methods ─────────────────────────────
  public async getCompilations(type?: string): Promise<CurrentAffairCompilation[]> {
    const url = type ? `/api/dynamic-current-affairs/compilations?type=${type}` : '/api/dynamic-current-affairs/compilations';
    const res = await this.apiFetch(url);
    return res?.data || [];
  }

  /** Magazines, practice sets and other PDFs added by hand. Throws when they cannot be loaded. */
  public async getCurrentAffairDocuments(): Promise<CurrentAffairDocument[]> {
    const res = await this.apiFetch('/api/current-affairs-documents');
    if (!res?.success) throw new Error('Documents could not be loaded');
    return res.data;
  }

  public async getCompilationByKey(key: string): Promise<CurrentAffairCompilation | null> {
    const res = await this.apiFetch(`/api/dynamic-current-affairs/compilations/${encodeURIComponent(key)}`);
    return res?.data || null;
  }

  public async previewCombineWeekly<T = any>(fromDate: string, toDate: string): Promise<T> {
    const res = await this.apiFetch('/api/admin/dynamic-current-affairs/combine/weekly/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate, toDate })
    });
    return res;
  }

  public async combineWeekly<T = any>(fromDate: string, toDate: string): Promise<T> {
    const res = await this.apiFetch('/api/admin/dynamic-current-affairs/combine/weekly', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromDate, toDate })
    });
    return res;
  }

  public async previewCombineMonthly<T = any>(year: string, month: string): Promise<T> {
    const res = await this.apiFetch('/api/admin/dynamic-current-affairs/combine/monthly/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year, month })
    });
    return res;
  }

  public async combineMonthly<T = any>(year: string, month: string): Promise<T> {
    const res = await this.apiFetch('/api/admin/dynamic-current-affairs/combine/monthly', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year, month })
    });
    return res;
  }

  public async previewCombineYearly<T = any>(year: string): Promise<T> {
    const res = await this.apiFetch('/api/admin/dynamic-current-affairs/combine/yearly/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year })
    });
    return res;
  }

  public async combineYearly<T = any>(year: string, combineAvailableOnly: boolean = false): Promise<T> {
    const res = await this.apiFetch('/api/admin/dynamic-current-affairs/combine/yearly', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year, combineAvailableOnly })
    });
    return res;
  }

  // YOUTUBE INTEGRATION API WRAPPERS
  public async getYoutubeVideos(limit: number = 9, page: number = 1, search: string = ''): Promise<{ videos: Record<string, unknown>[], total: number }> {
    const data = await this.apiFetch(`/api/youtube/videos?limit=${limit}&page=${page}&search=${encodeURIComponent(search)}`);
    return data || { videos: [], total: 0 };
  }

  public async getYoutubeSyncStatus(): Promise<{ lastSyncTime: string | null; videosSynced: number; status: string; error: string | null }> {
    const data = await this.apiFetch('/api/youtube/status');
    return data || { lastSyncTime: null, videosSynced: 0, status: 'IDLE', error: null };
  }

  public async triggerYoutubeSync(token: string): Promise<{ success: boolean; syncedCount?: number; error?: string }> {
    const data = await this.apiFetch('/api/youtube/sync', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    return data || { success: false, error: 'Failed connecting to server' };
  }

  // ── Test Series Methods ──────────────────────────────────────────────────
  private getLocalTestSeriesStore(): TestSeriesItem[] {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('finalattempt_test_series_store');
        if (stored !== null) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
    }
    return [];
  }

  private setLocalTestSeriesStore(list: TestSeriesItem[]) {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('finalattempt_test_series_store', JSON.stringify(list));
        window.dispatchEvent(new CustomEvent('test_series_updated', { detail: list }));
      } catch {}
    }
  }

  private getLocalExamsStore(): ExamData[] {
    const DEFAULT_HIERARCHY: ExamData[] = [
      {
        id: '5cb632ed-d17d-4f2d-af21-8d5374782f5e',
        name: 'BPSC',
        code: 'BPSC',
        slug: 'bpsc',
        hasStages: true,
        displayOrder: 1,
        isActive: true,
        stages: [
          { id: 'stage-bpsc-prelims', examId: '5cb632ed-d17d-4f2d-af21-8d5374782f5e', name: 'Prelims', slug: 'prelims', sortOrder: 1, isActive: true },
          { id: 'stage-bpsc-mains', examId: '5cb632ed-d17d-4f2d-af21-8d5374782f5e', name: 'Mains', slug: 'mains', sortOrder: 2, isActive: true }
        ]
      },
      {
        id: 'exam-appsc',
        name: 'APPSC',
        code: 'APPSC',
        slug: 'appsc',
        hasStages: true,
        displayOrder: 2,
        isActive: true,
        stages: [
          { id: 'stage-appsc-prelims', examId: 'exam-appsc', name: 'Prelims', slug: 'prelims', sortOrder: 1, isActive: true },
          { id: 'stage-appsc-mains', examId: 'exam-appsc', name: 'Mains', slug: 'mains', sortOrder: 2, isActive: true }
        ]
      },
      {
        id: 'exam-apssb',
        name: 'APSSB',
        code: 'APSSB',
        slug: 'apssb',
        hasStages: false,
        displayOrder: 3,
        isActive: true,
        stages: []
      }
    ];

    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('finalattempt_exams_store');
        if (stored !== null) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        } else {
          localStorage.setItem('finalattempt_exams_store', JSON.stringify(DEFAULT_HIERARCHY));
          return DEFAULT_HIERARCHY;
        }
      } catch {}
    }
    return DEFAULT_HIERARCHY;
  }

  private setLocalExamsStore(list: ExamData[]) {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('finalattempt_exams_store', JSON.stringify(list));
      } catch {}
    }
  }

  public async getExamsHierarchy(includeUnpublished: boolean = false): Promise<ExamData[]> {
    const locale = this.getLocale();
    const cacheKey = `exams_hierarchy_${includeUnpublished}_${locale}`;
    const cached = this.getCachedData<ExamData[]>(cacheKey, 30000);
    if (cached) return cached;

    const data = await this.apiFetch(`/api/test-series/hierarchy?includeUnpublished=${includeUnpublished}`);
    const localExams = this.getLocalExamsStore();
    const getExamIdentityKeys = (e: ExamData): string[] => {
      const keys: string[] = [];
      if (e.id) keys.push(e.id.toLowerCase().trim());
      if (e.code) keys.push(e.code.toLowerCase().trim());
      if (e.slug) keys.push(e.slug.toLowerCase().trim());
      if (e.name) keys.push(e.name.toLowerCase().trim());
      return keys;
    };

    let exams: ExamData[] = [];

    const mergedList: ExamData[] = [];
    const seenKeys = new Set<string>();

    const addExamIfUnique = (e: ExamData) => {
      const eKeys = getExamIdentityKeys(e);
      const isDuplicate = eKeys.some(k => seenKeys.has(k));
      if (!isDuplicate) {
        mergedList.push(e);
        eKeys.forEach(k => seenKeys.add(k));
      }
    };

    if (data && data.success && Array.isArray(data.data) && data.data.length > 0) {
      data.data.forEach((e: ExamData) => addExamIfUnique(e));
      // Only cache to localStorage if server returned active testSeries items
      const hasAnyTestSeries = mergedList.some(e => e.testSeries && e.testSeries.length > 0);
      if (hasAnyTestSeries) {
        this.setLocalExamsStore(mergedList);
      } else {
        // If server data has empty testSeries (e.g. temporary API load delay), fall back to merge with local cached items
        localExams.forEach((le: ExamData) => {
          const matchIdx = mergedList.findIndex(e => getExamIdentityKeys(e).some(k => getExamIdentityKeys(le).includes(k)));
          if (matchIdx >= 0 && le.testSeries && le.testSeries.length > 0) {
            if (!mergedList[matchIdx].testSeries || mergedList[matchIdx].testSeries!.length === 0) {
              mergedList[matchIdx].testSeries = le.testSeries;
            }
          } else if (matchIdx < 0) {
            addExamIfUnique(le);
          }
        });
      }
      exams = mergedList;
    } else {
      localExams.forEach((e: ExamData) => addExamIfUnique(e));
      exams = mergedList;
    }

    const result = exams.map((ex) => {
      const matchedSeries = ex.testSeries || [];

      // Ensure stage-wise exams have default Prelims and Mains stages if empty
      let resolvedStages = ex.stages || [];
      if (ex.hasStages && resolvedStages.length === 0) {
        resolvedStages = [
          { id: `stage-${ex.id}-prelims`, examId: ex.id, name: 'Prelims', slug: 'prelims', sortOrder: 1, isActive: true },
          { id: `stage-${ex.id}-mains`, examId: ex.id, name: 'Mains', slug: 'mains', sortOrder: 2, isActive: true }
        ];
      }

      return {
        ...ex,
        stages: resolvedStages,
        testSeries: matchedSeries
      };
    }).sort((a, b) => {
      const orderA = Number(a.displayOrder ?? 999);
      const orderB = Number(b.displayOrder ?? 999);
      if (orderA !== orderB) return orderA - orderB;
      return (a.code || '').localeCompare(b.code || '', undefined, { numeric: true, sensitivity: 'base' });
    });

    this.setCachedData(cacheKey, result);
    return result;
  }

  public async getTestSeries(includeUnpublished: boolean = false): Promise<TestSeriesItem[]> {
    const locale = this.getLocale();
    const cacheKey = `test_series_all_${includeUnpublished}_${locale}`;
    if (!includeUnpublished) {
      const cached = this.getCachedData<TestSeriesItem[]>(cacheKey, 3000);
      if (cached) return cached;
    }

    const data = await this.apiFetch(`/api/test-series?includeUnpublished=${includeUnpublished}`);
    const localStore = this.getLocalTestSeriesStore();
    let combined: TestSeriesItem[] = [];

    if (data && data.success && Array.isArray(data.data)) {
      combined = data.data;
      this.setLocalTestSeriesStore(combined);
    } else {
      combined = localStore;
    }

    // Auto-Publish Schedule Evaluation
    combined.forEach(s => {
      if (s.scheduledReleaseAt) {
        const releaseTime = new Date(s.scheduledReleaseAt).getTime();
        if (!isNaN(releaseTime) && Date.now() >= releaseTime) {
          s.isPublished = true;
          if (s.status === 'scheduled' || s.status === 'coming_soon') {
            s.status = 'active';
          }
        }
      }
    });

    const finalResult = includeUnpublished ? combined : combined.filter(s => s.isPublished !== false);
    this.setCachedData(cacheKey, finalResult);
    return finalResult;
  }

  public async getTestSeriesBySlug(slug: string): Promise<TestSeriesItem | null> {
    const data = await this.apiFetch(`/api/test-series/${slug}`);
    if (data && data.success && data.data) {
      return data.data;
    }
    const list = this.getLocalTestSeriesStore();
    const found = list.find(s => s.slug === slug || s.id === slug);
    if (found) return found;

    // Fallback: check exams hierarchy
    const hierarchy = await this.getExamsHierarchy(true);
    for (const ex of hierarchy) {
      const item = (ex.testSeries || []).find(s => s.slug === slug || s.id === slug);
      if (item) return item;
    }
    // Links use the short form of the saved slug
    const all = [...hierarchy.flatMap(ex => ex.testSeries || []), ...await this.getTestSeries()];
    return all.find(s => shortSeriesSlug(s.slug || s.id) === slug) || null;
  }

  public async getTestSeriesById(idOrSlug: string): Promise<TestSeriesItem | null> {
    return this.getTestSeriesBySlug(idOrSlug);
  }

  public async saveTestSeries(series: Partial<TestSeriesItem>): Promise<boolean> {
    this.clearCache('test_series');
    this.clearCache('exams');

    // Dynamically match valid Exam record ID from available exams (prevents FK constraint fails)
    const localExams = this.getLocalExamsStore();
    const searchExamName = (series.exam || series.examId || '').toLowerCase().trim();
    
    let resolvedExamId = series.examId;
    const matchedEx = localExams.find(e =>
      e.id === series.examId ||
      e.code?.toLowerCase() === searchExamName ||
      e.name?.toLowerCase() === searchExamName ||
      (e.slug && searchExamName.includes(e.slug.toLowerCase()))
    );

    if (matchedEx) {
      resolvedExamId = matchedEx.id;
    } else if (localExams.length > 0) {
      resolvedExamId = localExams[0].id;
    }

    const sanitizedSeries = {
      ...series,
      examId: resolvedExamId
    };

    const currentList = this.getLocalTestSeriesStore();
    const existingIdx = currentList.findIndex(s => s.id === sanitizedSeries.id);
    let nextList: TestSeriesItem[] = [];

    if (existingIdx >= 0) {
      nextList = [...currentList];
      nextList[existingIdx] = { ...nextList[existingIdx], ...sanitizedSeries } as TestSeriesItem;
    } else {
      nextList = [...currentList, sanitizedSeries as TestSeriesItem];
    }

    this.setLocalTestSeriesStore(nextList);

    const res = await this.apiFetch('/api/admin/test-series', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitizedSeries)
    });
    if (res && !res.success) this.setLocalTestSeriesStore(currentList); // refused by the server: undo the local copy
    this.clearCache();
    return Boolean(res?.success);
  }

  /** Save the admin's test-series order: ids[0] shows first everywhere. */
  public async reorderTestSeries(ids: string[]): Promise<boolean> {
    this.clearCache('test_series');
    const byId = new Map(this.getLocalTestSeriesStore().map(s => [s.id, s]));
    const reordered = ids
      .map((id, i) => byId.get(id) ? { ...byId.get(id)!, displayOrder: i + 1 } : null)
      .filter(Boolean) as TestSeriesItem[];
    if (reordered.length) this.setLocalTestSeriesStore(reordered);
    const res = await this.apiFetch('/api/admin/test-series/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids })
    });
    this.clearCache();
    return Boolean(res?.success);
  }

  /** Returns why the server refused, or nothing when the series is gone */
  public async deleteTestSeries(id: string): Promise<string | undefined> {
    this.clearCache('test_series');
    this.clearCache('exams');
    const currentList = this.getLocalTestSeriesStore();
    const nextList = currentList.filter(s => s.id !== id);
    this.setLocalTestSeriesStore(nextList);

    const res = await this.apiFetch(`/api/admin/test-series/${id}`, {
      method: 'DELETE'
    });
    if (!res || res.error) this.setLocalTestSeriesStore(currentList); // refused by the server: undo the local copy
    this.clearCache();
    // No error but success: false means the server never had it, so there is nothing left to delete
    return res ? res.error : 'The server could not be reached.';
  }

  public async saveExam(exam: Partial<ExamData>): Promise<boolean> {
    this.clearCache();
    const currentList = this.getLocalExamsStore();
    const existingIdx = currentList.findIndex(e => e.id === exam.id);
    let nextList: ExamData[] = [];
    if (existingIdx >= 0) {
      nextList = [...currentList];
      nextList[existingIdx] = { ...nextList[existingIdx], ...exam } as ExamData;
    } else {
      nextList = [...currentList, exam as ExamData];
    }
    this.setLocalExamsStore(nextList);

    const res = await this.apiFetch('/api/admin/exams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(exam)
    });
    if (res && !res.success) this.setLocalExamsStore(currentList); // refused by the server: undo the local copy
    this.clearCache();
    return Boolean(res?.success);
  }

  public async deleteExam(id: string): Promise<boolean> {
    this.clearCache();
    const currentList = this.getLocalExamsStore();
    const nextList = currentList.filter(e => e.id !== id);
    this.setLocalExamsStore(nextList);

    const res = await this.apiFetch(`/api/admin/exams/${id}`, {
      method: 'DELETE'
    });
    if (res && !res.success) this.setLocalExamsStore(currentList); // refused by the server: undo the local copy
    this.clearCache();
    return Boolean(res?.success);
  }

  public async getTestSeriesQuizzes<T = any>(seriesId: string): Promise<T[]> {
    // In order, each with its number in the series. Drafts are in the list for staff only.
    const data = await this.apiFetch(`/api/lms/courses/${seriesId}/quizzes`);
    const list: any[] = data?.success && Array.isArray(data.data) ? data.data : [];
    return list.filter(q => !String(q.id).includes('-default')).map(q => {
      const price = Number(q.individual_price ?? q.individualPrice ?? 49);
      const validPrice = isNaN(price) ? 49 : price;
      return { ...q, individual_price: validPrice, individualPrice: validPrice } as T;
    });
  }

  public async getQuizById<T = any>(quizId: string): Promise<T | null> {
    const data = await this.apiFetch(`/api/lms/quizzes/${quizId}`);
    if (data && data.success && data.data) {
      return data.data as T;
    }
    return null;
  }

  public async saveQuiz(quiz: any): Promise<boolean> {
    const res = await this.apiFetch(`/api/lms/courses/${quiz.courseId}/quizzes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(quiz)
    });
    if (res && (res.success || res.data)) {
      if (typeof window !== 'undefined') {
        try {
          const stored = localStorage.getItem(`finalattempt_quizzes_${quiz.courseId}`);
          const current: any[] = stored ? JSON.parse(stored) : [];
          const idx = current.findIndex(q => q.id === quiz.id);
          let next: any[] = [];
          if (idx >= 0) {
            next = [...current];
            next[idx] = { ...next[idx], ...quiz };
          } else {
            next = [...current, quiz];
          }
          localStorage.setItem(`finalattempt_quizzes_${quiz.courseId}`, JSON.stringify(next));
        } catch {}
      }
      return true;
    }
    return false;
  }

  public async deleteQuiz(quizId: string, seriesId: string): Promise<boolean> {
    const res = await this.apiFetch(`/api/lms/quizzes/${quizId}`, {
      method: 'DELETE'
    });
    if (res && res.success) {
      if (typeof window !== 'undefined') {
        try {
          const stored = localStorage.getItem(`finalattempt_quizzes_${seriesId}`);
          if (stored) {
            const current: any[] = JSON.parse(stored);
            const next = current.filter(q => q.id !== quizId);
            localStorage.setItem(`finalattempt_quizzes_${seriesId}`, JSON.stringify(next));
          }
        } catch {}
      }
      return true;
    }
    return false;
  }

  public async getQuizQuestions<T = any>(quizId: string): Promise<T[]> {
    const data = await this.apiFetch(`/api/lms/quizzes/${quizId}/questions`);
    if (data && data.success && Array.isArray(data.data) && data.data.length > 0) {
      return data.data as T[];
    }
    return [];
  }

  public async saveQuestion(question: any): Promise<boolean> {
    let res: any = null;
    if (question.id) {
      res = await this.apiFetch(`/api/lms/questions/${question.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(question)
      });
    }
    if (!res || !res.success) {
      res = await this.apiFetch(`/api/lms/quizzes/${question.quizId}/questions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(question)
      });
    }

    if (res && (res.success || res.data)) {
      if (typeof window !== 'undefined') {
        try {
          const stored = localStorage.getItem(`finalattempt_questions_${question.quizId}`);
          const current: any[] = stored ? JSON.parse(stored) : [];
          const idx = current.findIndex(q => q.id === question.id);
          let next: any[] = [];
          if (idx >= 0) {
            next = [...current];
            next[idx] = { ...next[idx], ...question };
          } else {
            next = [...current, question];
          }
          localStorage.setItem(`finalattempt_questions_${question.quizId}`, JSON.stringify(next));
        } catch {}
      }
      return true;
    }
    return false;
  }

  public async saveBulkQuestions(quizId: string, questions: any[]): Promise<boolean> {
    let allSuccess = true;
    for (const q of questions) {
      const res = await this.apiFetch(`/api/lms/quizzes/${quizId}/questions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(q)
      });
      if (!res || (!res.success && !res.data)) {
        allSuccess = false;
        break;
      }
    }
    if (allSuccess && typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(`finalattempt_questions_${quizId}`);
        const current: any[] = stored ? JSON.parse(stored) : [];
        const next = [...current, ...questions];
        localStorage.setItem(`finalattempt_questions_${quizId}`, JSON.stringify(next));
      } catch {}
    }
    return allSuccess;
  }

  public async deleteQuestion(questionId: string, quizId: string): Promise<boolean> {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(`finalattempt_questions_${quizId}`);
        if (stored) {
          const current: any[] = JSON.parse(stored);
          const next = current.filter(q => q.id !== questionId);
          localStorage.setItem(`finalattempt_questions_${quizId}`, JSON.stringify(next));
        }
      } catch {}
    }

    const res = await this.apiFetch(`/api/lms/questions/${questionId}`, {
      method: 'DELETE'
    });
    return res?.success || true;
  }

  async parseBilingualPdf<T = any>(file: File): Promise<T> {
    const formData = new FormData();
    formData.append('file', file);
    return this.apiFetch('/api/quizzes/admin/parse-bilingual-pdf', {
      method: 'POST',
      body: formData
    });
  }

  async parseExcel<T = any>(file: File): Promise<T> {
    const formData = new FormData();
    formData.append('file', file);
    return this.apiFetch('/api/quizzes/admin/parse-excel', {
      method: 'POST',
      body: formData
    });
  }

  async downloadExcelTemplate(): Promise<void> {
    if (typeof window !== 'undefined') {
      window.open('/api/quizzes/admin/download-excel-template', '_blank');
    }
  }

  async parseBilingualText<T = any>(text: string): Promise<T> {
    return this.apiFetch('/api/quizzes/admin/parse-bilingual-text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
  }

  async importBilingualQuiz<T = any>(payload: {
    quizId?: string;
    title: string;
    courseId?: string;
    description?: string;
    questions: any[];
    replaceExisting?: boolean;
  }): Promise<T> {
    return this.apiFetch('/api/quizzes/admin/import-bilingual-quiz', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  private getAdminToken(): string {
    if (typeof window === 'undefined') return '';
    return (
      localStorage.getItem('admin_token') ||
      localStorage.getItem('finalattempt_admin_token') ||
      localStorage.getItem('access_token') ||
      ''
    );
  }

  async getCourseEnrolledStudents<T = any>(courseId: string): Promise<T[]> {
    const token = this.getAdminToken();
    const res = await this.apiFetch(`/api/lms/admin/courses/${courseId}/students`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    return res?.data || [];
  }

  async addStudentToCourse(courseId: string, userId: string): Promise<{ success: boolean; message?: string; error?: string }> {
    const token = this.getAdminToken();
    const res = await this.apiFetch(`/api/lms/admin/courses/${courseId}/enroll`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ userId })
    });
    return {
      success: Boolean(res?.success),
      message: res?.message,
      error: res?.error
    };
  }

  async removeStudentFromCourse(courseId: string, userId: string): Promise<boolean> {
    const token = this.getAdminToken();
    const res = await this.apiFetch(`/api/lms/admin/courses/${courseId}/enroll/${userId}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    return res?.success || false;
  }

  async getTestSeriesEnrolledStudents<T = any>(testSeriesId: string): Promise<T[]> {
    const token = this.getAdminToken();
    const res = await this.apiFetch(`/api/lms/admin/test-series/${testSeriesId}/students`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    return res?.data || [];
  }

  async addStudentToTestSeries(testSeriesId: string, userId: string): Promise<boolean> {
    const token = this.getAdminToken();
    const res = await this.apiFetch(`/api/lms/admin/test-series/${testSeriesId}/enroll`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ userId })
    });
    return res?.success || false;
  }

  async removeStudentFromTestSeries(testSeriesId: string, userId: string): Promise<boolean> {
    const token = this.getAdminToken();
    const res = await this.apiFetch(`/api/lms/admin/test-series/${testSeriesId}/enroll/${userId}`, {
      method: 'DELETE',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {}
    });
    return res?.success || false;
  }

  async getStudentQuizAttempts<T = any>(userId: string): Promise<T[]> {
    const token = typeof window !== 'undefined'
      ? (localStorage.getItem('admin_token') || localStorage.getItem('finalattempt_admin_token') || localStorage.getItem('access_token') || localStorage.getItem('token'))
      : null;
    const res = await this.apiFetch(`/api/lms/admin/students/${userId}/attempts`, {
      headers: token ? { 'Authorization': `Bearer ${token}` } : {}
    });
    return res?.data || [];
  }

  // ── Test Series Purchase & Entitlements API ────────────────────────────────
  /** Includes packages that are switched off (is_active: false): all for staff, for students those they own */
  public async getTestSeriesPurchasePlans<T = any>(seriesId: string, accessToken?: string | null): Promise<T[]> {
    const headers: Record<string, string> = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
    const res = await this.apiFetch(`/api/test-series-purchase/${seriesId}/plans?all=1`, { headers });
    return res?.data || [];
  }

  public async getStudentEntitlements<T = any>(seriesId?: string, accessToken?: string): Promise<T[]> {
    const url = seriesId ? `/api/test-series-purchase/entitlements?seriesId=${seriesId}` : '/api/test-series-purchase/entitlements';
    const headers: Record<string, string> = {};
    if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
    const res = await this.apiFetch(url, { headers });
    return res?.data || [];
  }

  public async getCartPreview<T = any>(seriesId: string, items: any[], accessToken?: string): Promise<T> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
    const res = await this.apiFetch('/api/test-series-purchase/cart/preview', {
      method: 'POST',
      headers,
      body: JSON.stringify({ seriesId, items })
    });
    return res;
  }

  public async createTestSeriesOrder<T = any>(seriesId: string, items: any[], idempotencyKey?: string, accessToken?: string): Promise<T> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
    const res = await this.apiFetch('/api/test-series-purchase/order/create', {
      method: 'POST',
      headers,
      body: JSON.stringify({ seriesId, items, idempotencyKey })
    });
    return res;
  }

  public async verifyTestSeriesOrder<T = any>(payload: { orderId: string; razorpayPaymentId?: string; razorpayOrderId?: string; razorpaySignature?: string }, accessToken?: string): Promise<T> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
    const res = await this.apiFetch('/api/test-series-purchase/order/verify', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });
    return res;
  }

  public async saveTestSeriesPlanAdmin<T = any>(payload: {
    seriesId: string;
    planCode: string;
    title?: string;
    description?: string;
    sequenceStartNumber?: number;
    sequenceEndNumber: number;
    price: number;
    discountedPrice?: number;
    includedQuizIds?: string[];
    isActive?: boolean;
  }): Promise<T> {
    const token = typeof window !== 'undefined'
      ? (localStorage.getItem('admin_token') || localStorage.getItem('finalattempt_admin_token') || localStorage.getItem('access_token') || localStorage.getItem('token'))
      : null;
    const res = await this.apiFetch('/api/test-series-purchase/plans/admin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      body: JSON.stringify(payload)
    });
    return res;
  }

  public async deleteTestSeriesPlanAdmin<T = any>(planId: string): Promise<T> {
    const token = typeof window !== 'undefined'
      ? (localStorage.getItem('admin_token') || localStorage.getItem('finalattempt_admin_token') || localStorage.getItem('access_token') || localStorage.getItem('token'))
      : null;
    const res = await this.apiFetch(`/api/test-series-purchase/plans/admin/${planId}`, {
      method: 'DELETE',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {}
    });
    return res;
  }

  public async saveQuizPricingAdmin<T = any>(payload: {
    seriesId: string;
    quizId: string;
    individualPrice: number;
    isStandalonePurchasable?: boolean;
    isFree?: boolean;
  }): Promise<T> {
    const token = typeof window !== 'undefined'
      ? (localStorage.getItem('admin_token') || localStorage.getItem('finalattempt_admin_token') || localStorage.getItem('access_token') || localStorage.getItem('token'))
      : null;
    const res = await this.apiFetch('/api/test-series-purchase/quizzes/pricing/admin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      body: JSON.stringify(payload)
    });
    return res;
  }

  public async getNotifications(audience?: string): Promise<AppNotification[]> {
    try {
      const url = audience ? `/api/notifications?audience=${encodeURIComponent(audience)}` : '/api/notifications';
      const res: any = await this.apiFetch(url);
      if (res && res.success && Array.isArray(res.data)) return res.data;
      if (Array.isArray(res)) return res;
      return [];
    } catch {
      return [];
    }
  }

  public async createNotification(item: Partial<AppNotification>): Promise<AppNotification | null> {
    try {
      const res: any = await this.apiFetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item)
      });
      return res?.success ? res.data : null;
    } catch {
      return null;
    }
  }

  public async deleteNotification(id: string): Promise<boolean> {
    try {
      const res: any = await this.apiFetch(`/api/notifications/${id}`, { method: 'DELETE' });
      return Boolean(res && res.success);
    } catch {
      return false;
    }
  }

  public async getOffers(activeOnly: boolean = false): Promise<OfferPromo[]> {
    try {
      const url = activeOnly ? '/api/offers?activeOnly=true' : '/api/offers';
      const res: any = await this.apiFetch(url);
      if (res && res.success && Array.isArray(res.data)) return res.data;
      if (Array.isArray(res)) return res;
      return [];
    } catch {
      return [];
    }
  }

  public async createOffer(item: Partial<OfferPromo>): Promise<OfferPromo | null> {
    try {
      const res: any = await this.apiFetch('/api/offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item)
      });
      return res?.success ? res.data : null;
    } catch {
      return null;
    }
  }

  public async updateOffer(id: string, updates: Partial<OfferPromo>): Promise<boolean> {
    try {
      const res: any = await this.apiFetch(`/api/offers/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      });
      return Boolean(res && res.success);
    } catch {
      return false;
    }
  }

  public async deleteOffer(id: string): Promise<boolean> {
    try {
      const res: any = await this.apiFetch(`/api/offers/${id}`, { method: 'DELETE' });
      return Boolean(res && res.success);
    } catch {
      return false;
    }
  }

  public async validateCouponCode(code: string, cartAmount: number, itemType: string = 'COURSES', itemId?: string): Promise<any> {
    try {
      const res: any = await this.apiFetch('/api/offers/validate-coupon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, cartAmount, itemType, itemId })
      });
      return res;
    } catch (e: any) {
      return { valid: false, message: e.message || 'Validation error' };
    }
  }
}


export const db = new FinalAttemptDB();
export const pyqs = pyqData;
export const fallbackFaculty = facultyData;
export const fallbackResults = resultData;
export const fallbackCurrentAffairs = currentAffairsData;
export const fallbackBlogs = blogData;
export const fallbackResources = resourceData;
