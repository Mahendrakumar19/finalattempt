import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { MAX_SLUG_LENGTH, shortSeriesSlug, shortenSlug, slugFromText, withItemSlugs } from './services/slug';
import { QUIZ_PDF_FIELDS, cleanPdfUrl } from './services/quizPdfs';
import { QUIZ_SUBMIT_GRACE_MS, cleanAnswers, negativeMarksOf, scoreQuiz } from './services/quizScoring';
import { cleanTestNumber, numberTests } from './services/testNumber';
import { initEnv } from './bootstrap';
import { hideCoachingSources } from './services/hiddenSources';

// Ensure .env is deterministically loaded
initEnv();

// Seed Data
import { courseData, facultyData, resultData, currentAffairsData, pyqData, blogData, resourceData } from '../frontend/src/services/seedData';

// Connection details
const dbConfig = {
  host: process.env.DB_HOST || '',
  user: process.env.DB_USER || '',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || '',
  port: Number(process.env.DB_PORT || '3306')
};

const useRealDB = process.env.USE_LOCAL_DB !== 'true' && !!(dbConfig.host && dbConfig.user && dbConfig.database);

// ── Persistent Storage Location ────────────────────────────────────────────────
const getPersistentDataDir = (): string => {
  if (process.env.PERSISTENT_DATA_DIR) {
    if (!fs.existsSync(process.env.PERSISTENT_DATA_DIR)) {
      try { fs.mkdirSync(process.env.PERSISTENT_DATA_DIR, { recursive: true }); } catch (_) {}
    }
    return process.env.PERSISTENT_DATA_DIR;
  }

  // System-level persistent candidates outside git root:
  const candidates = [
    process.platform === 'win32' ? 'C:\\finalattempt_production_data' : '/var/lib/finalattempt_data',
    path.join(process.env.APPDATA || process.env.HOME || process.cwd(), '.finalattempt_production_data'),
    path.resolve(__dirname, '..', '..', 'finalattempt_persistent_storage')
  ];

  for (const dir of candidates) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      // Verify directory is writable
      const testFile = path.join(dir, '.write_test');
      fs.writeFileSync(testFile, 'ok', 'utf-8');
      fs.unlinkSync(testFile);
      return dir;
    } catch (_) {}
  }

  return __dirname;
};

export const PERSISTENT_DIR = getPersistentDataDir();
const JSON_DB_PATH = path.join(PERSISTENT_DIR, 'database_store.json');
const JSON_DB_BACKUP_PATH = path.join(PERSISTENT_DIR, 'database_store_backup.json');
const LOCAL_REPO_JSON_PATH = path.join(__dirname, 'database_store.json');

let inMemoryStore: any = null;

export function getLocalStore(): any {
  if (inMemoryStore) return inMemoryStore;
  try {
    if (fs.existsSync(JSON_DB_PATH)) {
      inMemoryStore = JSON.parse(fs.readFileSync(JSON_DB_PATH, 'utf-8'));
      return inMemoryStore;
    }
  } catch (_) {}
  inMemoryStore = {
    leads: [], progress: [], queries: [], faculty: [], results: [],
    currentAffairs: [], blogs: [], resources: [], settings: {} as any,
    courses: [], sections: [], lessons: [], documentImports: [], documentQnas: []
  };
  return inMemoryStore;
}

export function saveLocalStore(store: any): void {
  inMemoryStore = store;
  try {
    fs.writeFileSync(JSON_DB_PATH, JSON.stringify(store, null, 2), 'utf-8');
  } catch (_) {}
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

export interface QueryMsg {
  id: string;
  studentName: string;
  subject: string;
  text: string;
  status: string;
  replyText?: string;
}

export interface FacultyMember {
  id: string;
  name: string;
  role: string;
  experience: string;
  avatar: string;
  bio: string;
  demoLectures: { title: string; duration: string; url: string }[];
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

export interface Course {
  id: string;
  title: string;
  exam?: 'BPSC' | 'Arunachal PCS' | string;
  category: 'Prelims' | 'Mains' | 'Interview' | 'Foundation' | string;
  description: string;
  duration: string;
  fee: string;
  price?: number;
  discountedPrice?: number;
  syllabus: string[];
  features: string[];
  schedule: string;
  faq: { q: string; a: string }[];
  enrolledCount: number;
  isPublished?: boolean;
}

export interface CurrentAffairArticle {
  id: string;
  title: string;
  category: string;
  publishDate: string;
  summary: string;
  content: string;
  relevance?: string;
  context?: string;
  analysis?: string;
  wayForward?: string;
  practiceQuestion?: string;
}

/** Today's calendar date in India (YYYY-MM-DD), independent of the server's own timezone. */
export function istTodayDateString(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

/** A quiz on one current-affairs article (topicQuizAgent.ts). It has a page of its own but is not a daily quiz. */
const TOPIC_SOURCE = 'topic';
export const topicQuizId = (articleId: string) => `tq-${articleId}`;

/** Normalise a stored publish date (string, Date or datetime) to YYYY-MM-DD in IST. */
/** Link slug of a daily quiz. Some were saved without one, or with their id in its place. */
function dailyQuizSlug(quiz: any, publishDate: string): string {
  const saved = String(quiz.slug || '').trim();
  if (saved && !/^dq-\d+/.test(saved)) return saved;
  return `${slugFromText(quiz.title || '') || 'daily-quiz'}-${publishDate}`;
}

/**
 * Gives every blog post a readable link of its own: posts saved without a slug get one from their
 * title, and when two posts share a slug the newer one is numbered, so that both can be opened.
 */
function withBlogSlugs(blogs: BlogItem[]): BlogItem[] {
  const oldestFirst = [...blogs].sort((a, b) => String(a.id).localeCompare(String(b.id), 'en', { numeric: true }));
  const taken = new Set<string>();
  const slugs = new Map<string, string>();
  const isReadable = (slug?: string) => Boolean(slug) && !/^blog-\d+$/.test(slug!);
  // Saved slugs come first, so that a slug made from a title never takes over a link already shared
  for (const blog of [...oldestFirst.filter(b => isReadable(b.slug)), ...oldestFirst.filter(b => !isReadable(b.slug))]) {
    const base = isReadable(blog.slug) ? blog.slug! : slugFromText(blog.title || '') || String(blog.id);
    let slug = base;
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
    taken.add(slug);
    slugs.set(String(blog.id), slug);
  }
  return blogs.map(blog => ({ ...blog, slug: slugs.get(String(blog.id)) }));
}

export function normalizeDailyQuizDate(value: unknown): string {
  if (value instanceof Date && !isNaN(value.getTime())) return istTodayDateString(value);
  const str = String(value ?? '').trim();
  const m = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const parsed = new Date(str);
  return str && !isNaN(parsed.getTime()) ? istTodayDateString(parsed) : str;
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

/** The columns of an article that editArticleText may change. */
const ARTICLE_TEXT = ['content', 'content_hi', 'title_hi', 'summary', 'summary_hi', 'keyHighlights'] as const;
export type ArticleText = Record<(typeof ARTICLE_TEXT)[number], string>;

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
  
  title_hi?: string;
  summary_hi?: string;
  content_hi?: string;
  language?: string;
  publish_target?: string;
  
  createdAt?: string;
  updatedAt?: string;
}

export interface DynamicCurrentAffairEdition {
  id: string;
  title?: string;
  title_hi?: string;
  publishDate: string; // YYYY-MM-DD
  summary?: string;
  summary_hi?: string;
  publish_target?: string;
  articles?: DynamicCurrentAffairArticle[];
  createdAt?: string;
  updatedAt?: string;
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
}

/** The two sites a compilation is approved for, each on its own. */
export type CompilationSite = 'FA' | 'ORBIT';
export const COMPILATION_SITES: CompilationSite[] = ['FA', 'ORBIT'];
export interface CompilationRelease {
  compilationId: string;
  site: CompilationSite;
  status: 'LIVE' | 'DOWN';
  /** The compilation as it was approved: this is what readers see, whatever is combined later. */
  snapshot: CurrentAffairCompilation;
  approvedAt: string | null;
  approvedBy: string | null;
}

/** Paper order: admin position first (unplaced last), then oldest created first. */
function compareAssignmentOrder(a: any, b: any): number {
  const sa = a?.sortOrder == null ? Infinity : Number(a.sortOrder);
  const sb = b?.sortOrder == null ? Infinity : Number(b.sortOrder);
  if (sa !== sb) return sa < sb ? -1 : 1;
  return (new Date(a?.createdAt || 0).getTime() || 0) - (new Date(b?.createdAt || 0).getTime() || 0);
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
  excerpt?: string;
  status?: string;
  author_name?: string;
  author_image?: string;
  seoTitle?: string;
  seoKeywords?: string;
  seoDescription?: string;
  blurb?: string;
  title_hi?: string;
  content_hi?: string;
  blurb_hi?: string;
  language?: string;
  publish_target?: string;
  customHtml?: string;
}

export interface ResourceDownload {
  id: string;
  title: string;
  size: string;
  type: string;
  downloadCount: number;
  url: string;
  category?: string;
  subcategory?: string;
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
  /** Phone-shaped banners (comma-separated, same order as heroImageUrl); used on phones and in the app */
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
  aboutMethodology?: { title: string; desc: string }[];
  announcements?: { date: string; text: string; link?: string; isNew?: boolean }[];
  featureFlags?: Record<string, any>;
  promoBanner?: PromoBannerConfig | null;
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
  language?: 'English' | 'Hindi' | 'Bilingual' | string;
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
  showLocation: 'NAVBAR' | 'FOOTER' | 'HEADER_TOP' | 'SLUG_ONLY';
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
  isRead?: boolean;
  createdAt: string;
  scheduledAt?: string;
}

export interface OfferPromo {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: 'PERCENT' | 'FLAT';
  discountValue: number;
  bannerUrl?: string;
  applicableTo: 'ALL' | 'COURSES' | 'TEST_SERIES' | 'BOOKS';
  targetCourseId?: string;
  minOrderAmount?: number;
  maxDiscount?: number;
  startDate?: string;
  endDate?: string;
  isActive: boolean;
  usageCount: number;
  createdAt: string;
}

export interface TestSeriesMaterial {
  id: string;
  seriesId: string;
  title: string;
  kind: 'question-paper' | 'explanation';
  language: 'en' | 'hi';
  url: string;
  /** Opens for every logged-in student, also without buying the series */
  isFree?: boolean;
}

interface LocalDBStore {
  leads: Lead[];
  progress: { studentId: string; courseId: string; lessonId: string; completed: boolean; updatedAt: string }[];
  queries: QueryMsg[];
  faculty: FacultyMember[];
  results: ResultTopper[];
  currentAffairs: CurrentAffairArticle[];
  blogs: BlogItem[];
  resources: ResourceDownload[];
  settings: SiteSettings;
  courses: any[];
  sections: any[];
  lessons: any[];
  users?: any[];
  sessions?: any[];
  otps?: any[];
  dynamicCurrentAffairEditions?: DynamicCurrentAffairEdition[];
  youtubeVideos?: any[];
  youtubeSyncLogs?: any[];
  customPages?: CustomPage[];
  exams?: any[];
  testSeriesMaterials?: TestSeriesMaterial[];
  chatRooms?: any[];
  chatMessages?: any[];
  lmsQuizzes?: any[];
  lmsQuestions?: any[];
  lmsAttempts?: any[];
  lmsEnrollments?: any[];
  bookOrders?: BookOrder[];
  notifications?: AppNotification[];
  offers?: OfferPromo[];
}

export let mysqlPool: mysql.Pool | null = null;

export function handlePoolDegrade(err: any) {
  if (err && (err.code === 'ECONNRESET' || err.code === 'ETIMEDOUT' || err.fatal)) {
    console.warn('[MySQL Pool] Degrading to local store fallback permanently due to query error:', err.code);
    mysqlPool = null;
  }
}

async function initializeMySQLTables(pool: mysql.Pool) {
  try {
    console.log('Initializing MySQL Database tables if they do not exist...');
    
    // 1. Settings
    await pool.query(`
      CREATE TABLE IF NOT EXISTS settings (
        id INT PRIMARY KEY DEFAULT 1,
        heroTitle TEXT,
        heroSubtitle TEXT,
        tagline TEXT,
        heroImageUrl TEXT,
        visitorsCount INT DEFAULT 0
      )
    `);
    const settingsCols = [
      { name: 'heroImageUrl', def: 'TEXT NULL' },
      { name: 'heroMobileImageUrl', def: 'TEXT NULL' },
      { name: 'visitorsCount', def: 'INT DEFAULT 0' },
      { name: 'featureFlags', def: 'LONGTEXT NULL' },
      { name: 'promoBanner', def: 'LONGTEXT NULL' },
      { name: 'contactTitle', def: 'TEXT NULL' },
      { name: 'contactSubtitle', def: 'TEXT NULL' },
      { name: 'contactAddress', def: 'TEXT NULL' },
      { name: 'contactPhone', def: 'TEXT NULL' },
      { name: 'contactEmail', def: 'TEXT NULL' },
      { name: 'contactHours', def: 'TEXT NULL' },
      { name: 'whatsappLink', def: 'TEXT NULL' },
      { name: 'telegramLink', def: 'TEXT NULL' },
      { name: 'googleMapUrl', def: 'TEXT NULL' },
      { name: 'aboutTitle', def: 'TEXT NULL' },
      { name: 'aboutSubtitle', def: 'TEXT NULL' },
      { name: 'aboutMission', def: 'TEXT NULL' },
      { name: 'aboutVision', def: 'TEXT NULL' },
      { name: 'aboutValues', def: 'TEXT NULL' },
      { name: 'aboutMethodology', def: 'LONGTEXT NULL' },
      { name: 'announcements', def: 'LONGTEXT NULL' }
    ];
    for (const col of settingsCols) {
      try {
        const [cRows]: any = await pool.query(
          'SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = "settings" AND COLUMN_NAME = ?',
          [col.name]
        );
        if (!cRows || cRows.length === 0) {
          await pool.query(`ALTER TABLE settings ADD COLUMN \`${col.name}\` ${col.def}`);
          console.log(`[BackendDB] Added missing settings column: ${col.name}`);
        }
      } catch (colErr: any) {
        console.warn(`[BackendDB] Could not ensure column ${col.name}:`, colErr.message);
      }
    }
    
    // 2. Leads
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS leads (
          id VARCHAR(255) PRIMARY KEY,
          fullName VARCHAR(255) NOT NULL,
          mobile VARCHAR(50) NOT NULL,
          email VARCHAR(255),
          targetExam VARCHAR(255) NOT NULL,
          status VARCHAR(50) NOT NULL,
          createdAt VARCHAR(255) NOT NULL
        )
      `);
    } catch (_) {}
    
    // 3. Faculty
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS faculty (
          id VARCHAR(255) PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          role VARCHAR(255) NOT NULL,
          experience VARCHAR(255) NOT NULL,
          avatar TEXT,
          bio TEXT,
          demoLectures TEXT
        )
      `);
    } catch (_) {}
    
    // 4. Results
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS results (
          id VARCHAR(255) PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          \`rank\` VARCHAR(100) NOT NULL,
          exam VARCHAR(100) NOT NULL,
          course VARCHAR(255) NOT NULL,
          service VARCHAR(255) NOT NULL,
          district VARCHAR(100) NOT NULL,
          photo TEXT,
          year INT NOT NULL,
          story TEXT
        )
      `);
    } catch (_) {}

    // 4b. Book Orders (FA Publications Sales)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS book_orders (
        id VARCHAR(255) PRIMARY KEY,
        orderId VARCHAR(255) UNIQUE NOT NULL,
        paymentId VARCHAR(255),
        bookId VARCHAR(255),
        bookTitle VARCHAR(255) NOT NULL,
        editionYear VARCHAR(100),
        language VARCHAR(50),
        price DOUBLE DEFAULT 0,
        deliveryFee DOUBLE DEFAULT 0,
        totalAmount DOUBLE DEFAULT 0,
        customerName VARCHAR(255) NOT NULL,
        customerMobile VARCHAR(50) NOT NULL,
        customerEmail VARCHAR(255),
        address TEXT NOT NULL,
        city VARCHAR(100) NOT NULL,
        state VARCHAR(100) NOT NULL,
        pincode VARCHAR(20) NOT NULL,
        paymentStatus VARCHAR(50) DEFAULT 'PAID',
        deliveryStatus VARCHAR(50) DEFAULT 'PROCESSING',
        courierName VARCHAR(255),
        trackingNumber VARCHAR(255),
        notes TEXT,
        createdAt VARCHAR(255) NOT NULL,
        updatedAt VARCHAR(255) NOT NULL
      )
    `);

    // 4c. App Push Notifications & Announcements
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_notifications (
        id VARCHAR(255) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        targetAudience VARCHAR(50) DEFAULT 'ALL',
        courseId VARCHAR(255),
        actionUrl TEXT,
        imageUrl TEXT,
        isOfferNotification TINYINT(1) DEFAULT 0,
        offerId VARCHAR(255),
        isRead TINYINT(1) DEFAULT 0,
        createdAt VARCHAR(255) NOT NULL,
        scheduledAt VARCHAR(255)
      )
    `);

    // 4d. Offers, Discounts & Coupons System
    await pool.query(`
      CREATE TABLE IF NOT EXISTS offer_promos (
        id VARCHAR(255) PRIMARY KEY,
        code VARCHAR(100) UNIQUE NOT NULL,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        discountType VARCHAR(20) DEFAULT 'PERCENT',
        discountValue DOUBLE DEFAULT 0,
        bannerUrl TEXT,
        applicableTo VARCHAR(50) DEFAULT 'ALL',
        targetCourseId VARCHAR(255),
        minOrderAmount DOUBLE DEFAULT 0,
        maxDiscount DOUBLE DEFAULT 0,
        startDate VARCHAR(50),
        endDate VARCHAR(50),
        isActive TINYINT(1) DEFAULT 1,
        usageCount INT DEFAULT 0,
        createdAt VARCHAR(255) NOT NULL
      )
    `);
    
    // 5. Current Affairs
    await pool.query(`
      CREATE TABLE IF NOT EXISTS current_affairs (
        id VARCHAR(255) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        category VARCHAR(100) NOT NULL,
        publishDate VARCHAR(100) NOT NULL,
        summary TEXT,
        content TEXT,
        relevance TEXT,
        context TEXT,
        analysis TEXT,
        wayForward TEXT,
        practiceQuestion TEXT
      )
    `);
    try {
      await pool.query('ALTER TABLE current_affairs ADD COLUMN IF NOT EXISTS relevance TEXT');
      await pool.query('ALTER TABLE current_affairs ADD COLUMN IF NOT EXISTS context TEXT');
      await pool.query('ALTER TABLE current_affairs ADD COLUMN IF NOT EXISTS analysis TEXT');
      await pool.query('ALTER TABLE current_affairs ADD COLUMN IF NOT EXISTS wayForward TEXT');
      await pool.query('ALTER TABLE current_affairs ADD COLUMN IF NOT EXISTS practiceQuestion TEXT');
    } catch (_) {}

    // 5b. Dynamic Current Affairs System Tables
    await pool.query(`
      CREATE TABLE IF NOT EXISTS current_affair_editions (
        id VARCHAR(255) PRIMARY KEY,
        publishDate VARCHAR(100) UNIQUE NOT NULL,
        summary TEXT,
        createdAt VARCHAR(255) NOT NULL,
        updatedAt VARCHAR(255) NOT NULL
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS current_affair_seo (
        id VARCHAR(255) PRIMARY KEY,
        canonicalUrl TEXT,
        seoTitle VARCHAR(255),
        seoDescription TEXT,
        seoKeywords TEXT
      )
    `);

    // Translation Cache Table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS translation_cache (
        id VARCHAR(255) PRIMARY KEY,
        entityType VARCHAR(100) NOT NULL,
        entityId VARCHAR(255) NOT NULL,
        fieldName VARCHAR(100) NOT NULL,
        sourceLanguage VARCHAR(10) NOT NULL DEFAULT 'en',
        targetLanguage VARCHAR(10) NOT NULL DEFAULT 'hi',
        sourceHash VARCHAR(64) NOT NULL,
        translatedText LONGTEXT NOT NULL,
        createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY entityType_entityId_fieldName_sourceLanguage_targetLanguage (entityType, entityId, fieldName, sourceLanguage, targetLanguage),
        INDEX idx_entity (entityType, entityId)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS current_affair_articles (
        id VARCHAR(255) PRIMARY KEY,
        slug VARCHAR(255) UNIQUE NOT NULL,
        title VARCHAR(255) NOT NULL,
        summary TEXT NOT NULL,
        category VARCHAR(100) NOT NULL,
        publishStatus VARCHAR(50) DEFAULT 'DRAFT',
        publishedDate VARCHAR(100) NOT NULL,
        readingTime VARCHAR(100) DEFAULT '5 min read',
        importance VARCHAR(50) DEFAULT 'MEDIUM',
        whyInNews TEXT,
        context TEXT,
        background TEXT,
        keyHighlights TEXT,
        importantFacts TEXT,
        examRelevance TEXT,
        previousContext TEXT,
        wayForward TEXT,
        keyTakeaways TEXT,
        editionId VARCHAR(255) NOT NULL,
        seoId VARCHAR(255),
        content LONGTEXT,
        createdAt VARCHAR(255) NOT NULL,
        updatedAt VARCHAR(255) NOT NULL,
        FOREIGN KEY (editionId) REFERENCES current_affair_editions(id) ON DELETE CASCADE,
        FOREIGN KEY (seoId) REFERENCES current_affair_seo(id) ON DELETE SET NULL
      )
    `);
    const caEditionCols = [
      'ALTER TABLE current_affair_editions ADD COLUMN title_hi TEXT',
      'ALTER TABLE current_affair_editions ADD COLUMN summary_hi TEXT',
      'ALTER TABLE current_affair_editions ADD COLUMN publish_target VARCHAR(50) DEFAULT "both"'
    ];
    for (const sql of caEditionCols) {
      try { await pool.query(sql); } catch (_) {}
    }

    const caArticleCols = [
      'ALTER TABLE current_affair_articles ADD COLUMN content TEXT',
      'ALTER TABLE current_affair_articles ADD COLUMN title_hi TEXT',
      'ALTER TABLE current_affair_articles ADD COLUMN summary_hi TEXT',
      'ALTER TABLE current_affair_articles ADD COLUMN content_hi LONGTEXT',
      'ALTER TABLE current_affair_articles ADD COLUMN publish_target VARCHAR(50) DEFAULT "both"',
      'ALTER TABLE current_affair_articles ADD COLUMN language VARCHAR(50) DEFAULT "en"'
    ];
    for (const sql of caArticleCols) {
      try { await pool.query(sql); } catch (_) {}
    }
    // Older databases created content as TEXT (64 KB), so a long English article could not be saved
    try {
      const [contentCol]: any = await pool.query(
        "SELECT DATA_TYPE AS dataType FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'current_affair_articles' AND COLUMN_NAME = 'content'"
      );
      if (contentCol[0] && String(contentCol[0].dataType).toLowerCase() !== 'longtext') {
        await pool.query('ALTER TABLE current_affair_articles MODIFY COLUMN content LONGTEXT');
      }
    } catch (err: any) {
      console.error('[BackendDB] Could not widen current_affair_articles.content:', err.message || err);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS current_affair_subjects (
        id VARCHAR(255) PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS current_affair_exams (
        id VARCHAR(255) PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS current_affair_tags (
        id VARCHAR(255) PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS current_affair_media (
        id VARCHAR(255) PRIMARY KEY,
        type VARCHAR(100) NOT NULL,
        url TEXT NOT NULL,
        articleId VARCHAR(255) NOT NULL,
        FOREIGN KEY (articleId) REFERENCES current_affair_articles(id) ON DELETE CASCADE
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS current_affair_article_subjects (
        articleId VARCHAR(255) NOT NULL,
        subjectId VARCHAR(255) NOT NULL,
        PRIMARY KEY (articleId, subjectId),
        FOREIGN KEY (articleId) REFERENCES current_affair_articles(id) ON DELETE CASCADE,
        FOREIGN KEY (subjectId) REFERENCES current_affair_subjects(id) ON DELETE CASCADE
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS current_affair_article_exams (
        articleId VARCHAR(255) NOT NULL,
        examId VARCHAR(255) NOT NULL,
        PRIMARY KEY (articleId, examId),
        FOREIGN KEY (articleId) REFERENCES current_affair_articles(id) ON DELETE CASCADE,
        FOREIGN KEY (examId) REFERENCES current_affair_exams(id) ON DELETE CASCADE
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS current_affair_article_tags (
        articleId VARCHAR(255) NOT NULL,
        tagId VARCHAR(255) NOT NULL,
        PRIMARY KEY (articleId, tagId),
        FOREIGN KEY (articleId) REFERENCES current_affair_articles(id) ON DELETE CASCADE,
        FOREIGN KEY (tagId) REFERENCES current_affair_tags(id) ON DELETE CASCADE
      )
    `);

    // Seed default subjects
    const defaultSubjects = ['Polity', 'Economy', 'Geography', 'History', 'Environment', 'Science & Technology', 'Agriculture', 'Culture', 'Governance', 'International Relations'];
    for (const sub of defaultSubjects) {
      try {
        await pool.query('INSERT IGNORE INTO current_affair_subjects (id, name) VALUES (?, ?)', [`sub-${sub.toLowerCase().replace(/[^a-z0-9]/g, '-')}`, sub]);
      } catch (_) {}
    }

    // Seed default exams
    const defaultExams = ['BPSC', 'BSSC', 'SSC', 'Railway'];
    for (const ex of defaultExams) {
      try {
        await pool.query('INSERT IGNORE INTO current_affair_exams (id, name) VALUES (?, ?)', [`ex-${ex.toLowerCase()}`, ex]);
      } catch (_) {}
    }
    
    // 6. Blogs
    await pool.query(`
      CREATE TABLE IF NOT EXISTS blogs (
        id VARCHAR(255) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        slug VARCHAR(255),
        publishDate VARCHAR(100) NOT NULL,
        readTime VARCHAR(100) NOT NULL,
        category VARCHAR(100) NOT NULL,
        content TEXT,
        imageUrl TEXT,
        excerpt TEXT,
        status VARCHAR(50) DEFAULT 'published',
        author_name VARCHAR(255) DEFAULT 'Admin',
        author_image TEXT,
        seoTitle VARCHAR(255),
        seoKeywords TEXT,
        seoDescription TEXT,
        blurb TEXT,
        title_hi TEXT,
        content_hi TEXT,
        blurb_hi TEXT,
        customHtml LONGTEXT
      )
    `);
    try {
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS slug VARCHAR(255)');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS imageUrl TEXT');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS excerpt TEXT');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT "published"');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS author_name VARCHAR(255) DEFAULT "Admin"');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS author_image TEXT');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS seoTitle VARCHAR(255)');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS seoKeywords TEXT');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS seoDescription TEXT');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS blurb TEXT');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS title_hi TEXT');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS content_hi TEXT');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS blurb_hi TEXT');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS language VARCHAR(50) DEFAULT "en"');
      await pool.query('ALTER TABLE blogs ADD COLUMN IF NOT EXISTS publish_target VARCHAR(50) DEFAULT "both"');
    } catch (_) {}
    try {
      await pool.query('ALTER TABLE blogs ADD COLUMN customHtml LONGTEXT');
    } catch (_) {}
    
    // 7. Resources
    await pool.query(`
      CREATE TABLE IF NOT EXISTS resources (
        id VARCHAR(255) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        size VARCHAR(100) NOT NULL,
        type VARCHAR(100) NOT NULL,
        downloadCount INT DEFAULT 0,
        url TEXT,
        category VARCHAR(100),
        subcategory VARCHAR(100)
      )
    `);
    // Add category/subcategory columns if upgrading existing DB
    try { await pool.query('ALTER TABLE resources ADD COLUMN IF NOT EXISTS category VARCHAR(100)'); } catch (_) {}
    try { await pool.query('ALTER TABLE resources ADD COLUMN IF NOT EXISTS subcategory VARCHAR(100)'); } catch (_) {}
    
    // 8. Course Progress
    await pool.query(`
      CREATE TABLE IF NOT EXISTS course_progress (
        studentId VARCHAR(255),
        courseId VARCHAR(255),
        lessonId VARCHAR(255),
        completed TINYINT(1) DEFAULT 0,
        updatedAt VARCHAR(255),
        PRIMARY KEY (studentId, lessonId)
      )
    `);
    
    // 9. Student Queries
    await pool.query(`
      CREATE TABLE IF NOT EXISTS student_queries (
        id VARCHAR(255) PRIMARY KEY,
        studentName VARCHAR(255) NOT NULL,
        subject VARCHAR(255) NOT NULL,
        text TEXT NOT NULL,
        status VARCHAR(50) NOT NULL,
        replyText TEXT
      )
    `);

    // 10. LMS Quizzes
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_quizzes (
        id VARCHAR(255) PRIMARY KEY,
        courseId VARCHAR(255) NOT NULL,
        lessonId VARCHAR(255),
        title VARCHAR(255) NOT NULL,
        description TEXT,
        timeLimitMins INT DEFAULT 30,
        passingScore DECIMAL(5,2) DEFAULT 40.00,
        isPublished TINYINT(1) DEFAULT 1,
        createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_quiz_course (courseId),
        INDEX idx_quiz_lesson (lessonId)
      )
    `);

    // Auto-migrate lessonId, isFree, and isFirstTestFree columns on existing lms_quizzes table
    try { await pool.query('ALTER TABLE lms_quizzes ADD COLUMN lessonId VARCHAR(255)'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_quizzes ADD COLUMN isFree TINYINT(1) DEFAULT 0'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_quizzes ADD COLUMN isFirstTestFree TINYINT(1) DEFAULT 0'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_quizzes ADD COLUMN scheduledReleaseAt VARCHAR(100)'); } catch (_) {}
    for (const column of QUIZ_PDF_FIELDS) {
      try { await pool.query(`ALTER TABLE lms_quizzes ADD COLUMN ${column} TEXT NULL`); } catch (_) {}
    }

    // 11. LMS Questions
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_questions (
        id VARCHAR(255) PRIMARY KEY,
        quizId VARCHAR(255) NOT NULL,
        questionText TEXT NOT NULL,
        optionA TEXT NOT NULL,
        optionB TEXT NOT NULL,
        optionC TEXT NOT NULL,
        optionD TEXT NOT NULL,
        correctAnswer CHAR(1) NOT NULL,
        explanation TEXT,
        questionTextHi TEXT,
        optionAHi TEXT,
        optionBHi TEXT,
        optionCHi TEXT,
        optionDHi TEXT,
        explanationHi TEXT,
        marks DECIMAL(5,2) DEFAULT 1.00,
        negativeMarks DECIMAL(5,2) DEFAULT 0.33,
        orderIndex INT DEFAULT 1,
        INDEX idx_question_quiz (quizId)
      )
    `);

    // Auto-migrate optional Hindi, Option E, and score columns on existing lms_questions table
    try { await pool.query('ALTER TABLE lms_questions ADD COLUMN questionTextHi TEXT'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_questions ADD COLUMN optionAHi TEXT'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_questions ADD COLUMN optionBHi TEXT'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_questions ADD COLUMN optionCHi TEXT'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_questions ADD COLUMN optionDHi TEXT'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_questions ADD COLUMN optionE TEXT'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_questions ADD COLUMN optionEHi TEXT'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_questions ADD COLUMN explanationHi TEXT'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_questions ADD COLUMN marks DECIMAL(5,2) DEFAULT 1.00'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_questions ADD COLUMN negativeMarks DECIMAL(5,2) DEFAULT 0.33'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_questions ADD COLUMN orderIndex INT DEFAULT 1'); } catch (_) {}

    // 12. LMS Quiz Attempts
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_quiz_attempts (
        id VARCHAR(255) PRIMARY KEY,
        userId VARCHAR(255) NOT NULL,
        quizId VARCHAR(255) NOT NULL,
        answers JSON,
        score DECIMAL(8,2) DEFAULT 0,
        maxScore DECIMAL(8,2) DEFAULT 0,
        passed TINYINT(1) DEFAULT 0,
        timeTakenSecs INT DEFAULT 0,
        setCode VARCHAR(20) DEFAULT 'SET-A',
        seed VARCHAR(100) NULL,
        status VARCHAR(50) DEFAULT 'SUBMITTED',
        startedAt TIMESTAMP NULL,
        expiresAt TIMESTAMP NULL,
        submittedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_attempt_user (userId),
        INDEX idx_attempt_quiz (quizId)
      )
    `);
    try {
      await pool.query('ALTER TABLE lms_quiz_attempts ADD COLUMN setCode VARCHAR(20) DEFAULT "SET-A", ADD COLUMN seed VARCHAR(100) NULL, ADD COLUMN status VARCHAR(50) DEFAULT "SUBMITTED", ADD COLUMN startedAt TIMESTAMP NULL, ADD COLUMN expiresAt TIMESTAMP NULL');
    } catch (_) {}

    // 13. LMS Assignments
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_assignments (
        id VARCHAR(255) PRIMARY KEY,
        courseId VARCHAR(255) NOT NULL,
        lessonId VARCHAR(255),
        title VARCHAR(255) NOT NULL,
        description TEXT,
        dueDate VARCHAR(100),
        maxMarks INT DEFAULT 100,
        submissionType VARCHAR(50) DEFAULT 'pdf',
        isPublished TINYINT(1) DEFAULT 1,
        createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_assign_course (courseId),
        INDEX idx_assign_lesson (lessonId)
      )
    `);

    // 14. LMS Assignment Submissions
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_assignment_submissions (
        id VARCHAR(255) PRIMARY KEY,
        userId VARCHAR(255) NOT NULL,
        assignmentId VARCHAR(255) NOT NULL,
        submissionUrl TEXT,
        submissionText TEXT,
        submittedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        grade INT,
        feedback TEXT,
        INDEX idx_submission_user (userId),
        INDEX idx_submission_assignment (assignmentId)
      )
    `);

    // Dynamically ensure new Mains columns exist on lms_assignments & lms_assignment_submissions
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN testSeriesId VARCHAR(255) NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN questionPaperUrl TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN questionPaperUrlHi TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN answerBookletUrl TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN answerBookletUrlHi TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN modelAnswerUrl TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN modelAnswerUrlHi TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN discussionVideoUrl TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN discussionVideoUrlHi TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN syllabusPdfUrl TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN syllabusPdfUrlHi TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN syllabus TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN syllabusHi TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN titleHi VARCHAR(255) NULL"); } catch (e) {}
    // Admin-chosen paper order inside a series (NULL = not placed yet → after placed ones, oldest first)
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN sortOrder INT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN descriptionHi TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN medium VARCHAR(50) DEFAULT 'Bilingual'"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_assignments ADD COLUMN isFree TINYINT(1) DEFAULT 0"); } catch (e) {}

    // Safe column migrations for lms_assignment_submissions across all MySQL versions
    const ensureSubmissionColumn = async (colName: string, colDef: string) => {
      try {
        const [colCheck]: any = await pool.query(`
          SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lms_assignment_submissions' AND COLUMN_NAME = ?
        `, [colName]);
        if (!colCheck || colCheck.length === 0) {
          await pool.query(`ALTER TABLE lms_assignment_submissions ADD COLUMN ${colName} ${colDef}`);
        }
      } catch (_) {
        try { await pool.query(`ALTER TABLE lms_assignment_submissions ADD COLUMN ${colName} ${colDef}`); } catch (__) {}
      }
    };

    await ensureSubmissionColumn('medium', "VARCHAR(50) DEFAULT 'English'");
    await ensureSubmissionColumn('status', "VARCHAR(50) DEFAULT 'Submitted'");
    await ensureSubmissionColumn('evaluatedCopyUrl', 'TEXT NULL');
    await ensureSubmissionColumn('evaluatedAt', 'TIMESTAMP NULL');
    await ensureSubmissionColumn('assignedToUserId', 'VARCHAR(255) NULL');
    await ensureSubmissionColumn('assignedToName', 'VARCHAR(255) NULL');
    await ensureSubmissionColumn('rubricsBreakdown', 'JSON NULL');
    await ensureSubmissionColumn('evaluationDeadline', 'TIMESTAMP NULL');
    try { await pool.query("ALTER TABLE lms_assignment_submissions MODIFY COLUMN grade DECIMAL(6,2) NULL"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_questions ADD COLUMN optionE TEXT NULL"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_questions ADD COLUMN optionEHi TEXT NULL"); } catch (e) {}

    // 15. YouTube Videos Cached Metadata Table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS youtube_videos (
        youtubeVideoId VARCHAR(100) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        thumbnail TEXT,
        duration VARCHAR(50),
        publishedAt VARCHAR(100) NOT NULL,
        channelTitle VARCHAR(255) NOT NULL,
        createdAt VARCHAR(255) NOT NULL
      )
    `);

    // 16. YouTube Synchronization Execution Logs Table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS youtube_sync_logs (
        id INT PRIMARY KEY AUTO_INCREMENT,
        syncTime VARCHAR(255) NOT NULL,
        videosSynced INT NOT NULL,
        status VARCHAR(50) NOT NULL,
        error TEXT
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS custom_pages (
        id VARCHAR(255) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        slug VARCHAR(255) UNIQUE NOT NULL,
        content LONGTEXT,
        showLocation VARCHAR(50) DEFAULT 'NAVBAR',
        displayOrder INT DEFAULT 0,
        metaTitle VARCHAR(255),
        metaDescription TEXT,
        bannerUrl TEXT,
        logoUrl TEXT,
        downloadItems JSON,
        isPublished TINYINT(1) DEFAULT 1,
        createdAt VARCHAR(255),
        updatedAt VARCHAR(255)
      )
    `);

    try { await pool.query('ALTER TABLE custom_pages ADD COLUMN bannerUrl TEXT'); } catch (_) {}
    try { await pool.query('ALTER TABLE custom_pages ADD COLUMN logoUrl TEXT'); } catch (_) {}
    try { await pool.query('ALTER TABLE custom_pages ADD COLUMN downloadItems JSON'); } catch (_) {}
    try { await pool.query('ALTER TABLE custom_pages ADD COLUMN metaKeywords TEXT'); } catch (_) {}

    // LMS Courses column migrations (add exam, schedule, courseFormat, syllabusPdfUrl, validityMonths)
    try { await pool.query("ALTER TABLE lms_courses ADD COLUMN exam VARCHAR(100) DEFAULT 'BPSC'"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_courses ADD COLUMN schedule VARCHAR(255)"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_courses ADD COLUMN courseFormat VARCHAR(50) DEFAULT 'hybrid'"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_courses ADD COLUMN syllabusPdfUrl TEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_courses ADD COLUMN validityMonths INT DEFAULT 12"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_courses MODIFY COLUMN thumbnailUrl LONGTEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_courses MODIFY COLUMN bannerUrl LONGTEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_courses MODIFY COLUMN previewVideoUrl LONGTEXT"); } catch (_) {}
    try {
      await pool.query("UPDATE lms_courses SET slug = LOWER(REPLACE(REPLACE(title, ' ', '-'), '/', '-')) WHERE slug IS NULL OR slug = ''");
    } catch (_) {}

    // LMS Lessons live class schema auto-migrations (safe across all MySQL/MariaDB engines)
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN liveClassType VARCHAR(50) DEFAULT 'youtube'"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN liveScheduledAt VARCHAR(100)"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN liveMeetingUrl TEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN liveStatus VARCHAR(50) DEFAULT 'scheduled'"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN recordingUrl TEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN liveStreamKey VARCHAR(100)"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN customRtmpUrl TEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN playbackHlsUrl TEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN notesPdfUrl TEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN dppPdfUrl TEXT"); } catch (_) {}

    // TestSeries table column auto-migrations
    try { await pool.query('ALTER TABLE TestSeries ADD COLUMN exam VARCHAR(100)'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_quiz_attempts ADD COLUMN isActivated TINYINT(1) DEFAULT 0'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_questions ADD COLUMN questionImageUrl MEDIUMTEXT NULL'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_quizzes ADD COLUMN enableProctoring TINYINT(1) NULL'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_quizzes ADD COLUMN requireFullscreen TINYINT(1) NULL'); } catch (_) {}
    try {
      const [testNumberColumn]: any = await pool.query("SHOW COLUMNS FROM lms_quizzes LIKE 'testNumber'");
      if (testNumberColumn.length === 0) {
        // Runs once, on the first start after drafts became hidden. Until then every test was shown to students,
        // most of them saved as drafts by mistake, so they are published here to keep the lists as they were.
        await pool.query('UPDATE lms_quizzes SET isPublished = 1');
        // Tests left unfinished before the time limit was enforced can be started again, as they could until now.
        await pool.query("UPDATE lms_quiz_attempts SET status = 'EXPIRED' WHERE status = 'IN_PROGRESS' AND expiresAt < ?", [new Date()]);
        await pool.query('ALTER TABLE lms_quizzes ADD COLUMN testNumber INT NULL');
      }
    } catch (err) { console.error('[BackendDB] Could not prepare the test settings columns:', err); }
    try { await pool.query('ALTER TABLE TestSeries ADD COLUMN schedulePdfUrl TEXT'); } catch (_) {}
    try { await pool.query('ALTER TABLE TestSeries ADD COLUMN moduleCode VARCHAR(100)'); } catch (_) {}
    try { await pool.query('ALTER TABLE TestSeries ADD COLUMN medium VARCHAR(100)'); } catch (_) {}
    try { await pool.query('ALTER TABLE TestSeries ADD COLUMN programDetails TEXT'); } catch (_) {}
    await pool.query(`
      CREATE TABLE IF NOT EXISTS test_series_materials (
        id VARCHAR(36) PRIMARY KEY,
        seriesId VARCHAR(191) NOT NULL,
        title VARCHAR(200) NOT NULL,
        kind VARCHAR(20) NOT NULL,
        language CHAR(2) NOT NULL,
        url TEXT NOT NULL,
        createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_series_materials (seriesId, createdAt)
      )
    `);
    try { await pool.query('ALTER TABLE test_series_materials ADD COLUMN isFree TINYINT(1) NOT NULL DEFAULT 0'); } catch (_) {}

    // Drop restrictive Foreign Key on lms_enrollments.courseId & lms_quizzes.courseId so TestSeries enrollments & quizzes succeed on MySQL
    try { await pool.query('ALTER TABLE lms_enrollments DROP FOREIGN KEY lms_enrollments_ibfk_2'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_enrollments DROP FOREIGN KEY lms_enrollments_courseId_fkey'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_quizzes DROP FOREIGN KEY lms_quizzes_ibfk_1'); } catch (_) {}
    try { await pool.query('ALTER TABLE lms_quizzes DROP FOREIGN KEY lms_quizzes_courseId_fkey'); } catch (_) {}

    // Ensure lms_enrollments has expiresAt column on MySQL (safe across all MySQL/MariaDB versions)
    try {
      const [colCheck]: any = await pool.query(`
        SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lms_enrollments' AND COLUMN_NAME = 'expiresAt'
      `);
      if (!colCheck || colCheck.length === 0) {
        await pool.query('ALTER TABLE lms_enrollments ADD COLUMN expiresAt DATETIME NULL');
      }
    } catch (_) {
      try { await pool.query('ALTER TABLE lms_enrollments ADD COLUMN expiresAt DATETIME NULL'); } catch (_) {}
    }

    // 17. Daily Quizzes & Questions System (Ensure tables & 5-option columns exist on boot)
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS daily_quizzes (
          id VARCHAR(100) PRIMARY KEY,
          title VARCHAR(255) NOT NULL,
          slug VARCHAR(255),
          description TEXT,
          publishDate VARCHAR(20) NOT NULL,
          timeLimitMins INT DEFAULT 10,
          totalQuestions INT DEFAULT 10,
          difficulty VARCHAR(50) DEFAULT 'MEDIUM',
          category VARCHAR(100) DEFAULT 'Daily Practice',
          attemptsCount INT DEFAULT 0,
          passingScore INT DEFAULT 40,
          isFree TINYINT(1) DEFAULT 1,
          title_hi TEXT,
          description_hi TEXT,
          createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
          updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS daily_quiz_questions (
          id VARCHAR(100) PRIMARY KEY,
          quizId VARCHAR(100) NOT NULL,
          questionText TEXT NOT NULL,
          optionA TEXT NOT NULL,
          optionB TEXT NOT NULL,
          optionC TEXT NOT NULL,
          optionD TEXT NOT NULL,
          optionE TEXT,
          correctAnswer VARCHAR(10) NOT NULL,
          explanation TEXT,
          questionTextHi TEXT,
          optionAHi TEXT,
          optionBHi TEXT,
          optionCHi TEXT,
          optionDHi TEXT,
          optionEHi TEXT,
          questionImageUrl TEXT,
          explanationHi TEXT,
          marks FLOAT DEFAULT 1.0,
          negativeMarks FLOAT DEFAULT 0.33,
          createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (quizId) REFERENCES daily_quizzes(id) ON DELETE CASCADE
        )
      `);

      const dqCols = [
        'ALTER TABLE daily_quizzes ADD COLUMN IF NOT EXISTS slug VARCHAR(255)',
        'ALTER TABLE daily_quizzes ADD COLUMN IF NOT EXISTS title_hi TEXT',
        'ALTER TABLE daily_quizzes ADD COLUMN IF NOT EXISTS description_hi TEXT',
        'ALTER TABLE daily_quizzes ADD COLUMN isPublished TINYINT(1) DEFAULT 1',
        'ALTER TABLE daily_quizzes ADD COLUMN source VARCHAR(50)',
        'ALTER TABLE daily_quiz_questions ADD COLUMN optionE TEXT',
        'ALTER TABLE daily_quiz_questions ADD COLUMN optionEHi TEXT',
        'ALTER TABLE daily_quiz_questions ADD COLUMN questionImageUrl TEXT',
        'ALTER TABLE daily_quiz_questions ADD COLUMN questionTextHi TEXT',
        'ALTER TABLE daily_quiz_questions ADD COLUMN optionAHi TEXT',
        'ALTER TABLE daily_quiz_questions ADD COLUMN optionBHi TEXT',
        'ALTER TABLE daily_quiz_questions ADD COLUMN optionCHi TEXT',
        'ALTER TABLE daily_quiz_questions ADD COLUMN optionDHi TEXT',
        'ALTER TABLE daily_quiz_questions ADD COLUMN explanationHi TEXT',
        'ALTER TABLE daily_quiz_questions ADD COLUMN marks FLOAT DEFAULT 1.0',
        'ALTER TABLE daily_quiz_questions ADD COLUMN negativeMarks FLOAT DEFAULT 0.33'
      ];
      for (const sql of dqCols) {
        try { await pool.query(sql); } catch (_) {}
      }
    } catch (e) {
      console.warn('[LmsDB] Startup auto-migration for daily quiz tables:', e);
    }
    // 18. Current Affair Compilations Table
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS current_affair_compilations (
          id VARCHAR(255) PRIMARY KEY,
          type VARCHAR(50) NOT NULL,
          periodKey VARCHAR(100) NOT NULL,
          title VARCHAR(255) NOT NULL,
          fromDate VARCHAR(20) NOT NULL,
          toDate VARCHAR(20) NOT NULL,
          articleIds JSON NOT NULL,
          articleCount INT NOT NULL,
          categoryStats JSON NOT NULL,
          availableMonths JSON,
          missingMonths JSON,
          publishStatus VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED',
          createdAt VARCHAR(50) NOT NULL,
          updatedAt VARCHAR(50) NOT NULL
        )
      `);
    } catch (_) {}

    // 19. Ensure Critical High-Traffic Performance Indexes
    const perfIndexes = [
      // Blogs: list queries filter by status, publish_target, category and sort by publishDate
      { table: 'blogs', index: 'idx_blogs_perf', sql: 'CREATE INDEX idx_blogs_perf ON blogs (status, publish_target, publishDate)' },
      { table: 'blogs', index: 'idx_blogs_category_perf', sql: 'CREATE INDEX idx_blogs_category_perf ON blogs (category, status, publishDate)' },
      { table: 'blogs', index: 'idx_blogs_slug', sql: 'CREATE INDEX idx_blogs_slug ON blogs (slug)' },
      
      // Dynamic Current Affairs: editions, articles, media & compilations
      { table: 'current_affair_editions', index: 'idx_cae_publish_date', sql: 'CREATE INDEX idx_cae_publish_date ON current_affair_editions (publishDate)' },
      { table: 'current_affair_articles', index: 'idx_ca_perf', sql: 'CREATE INDEX idx_ca_perf ON current_affair_articles (publishStatus, publishedDate)' },
      { table: 'current_affair_articles', index: 'idx_ca_edition', sql: 'CREATE INDEX idx_ca_edition ON current_affair_articles (editionId, publishStatus)' },
      { table: 'current_affair_articles', index: 'idx_ca_edition_created', sql: 'CREATE INDEX idx_ca_edition_created ON current_affair_articles (editionId, publishStatus, createdAt)' },
      { table: 'current_affair_articles', index: 'idx_ca_cat_status_date', sql: 'CREATE INDEX idx_ca_cat_status_date ON current_affair_articles (category, publishStatus, publishedDate)' },
      { table: 'current_affair_articles', index: 'idx_ca_slug', sql: 'CREATE INDEX idx_ca_slug ON current_affair_articles (slug)' },
      { table: 'current_affair_media', index: 'idx_cam_article', sql: 'CREATE INDEX idx_cam_article ON current_affair_media (articleId)' },
      { table: 'current_affair_compilations', index: 'idx_cac_type_period', sql: 'CREATE INDEX idx_cac_type_period ON current_affair_compilations (type, periodKey)' },
      
      // Daily Quizzes: queries filter by publishDate and isPublished
      { table: 'daily_quizzes', index: 'idx_dq_perf', sql: 'CREATE INDEX idx_dq_perf ON daily_quizzes (publishDate, isPublished)' },
      { table: 'daily_quizzes', index: 'idx_dq_slug', sql: 'CREATE INDEX idx_dq_slug ON daily_quizzes (slug)' },
      { table: 'daily_quiz_questions', index: 'idx_dqq_quiz', sql: 'CREATE INDEX idx_dqq_quiz ON daily_quiz_questions (quizId, createdAt)' },

      // LMS Courses, Sections, Lessons, Quizzes & Attempts
      { table: 'lms_courses', index: 'idx_lms_courses_slug', sql: 'CREATE INDEX idx_lms_courses_slug ON lms_courses (slug)' },
      { table: 'lms_courses', index: 'idx_lms_courses_pub', sql: 'CREATE INDEX idx_lms_courses_pub ON lms_courses (isPublished, createdAt)' },
      { table: 'lms_sections', index: 'idx_lms_sections_course_order', sql: 'CREATE INDEX idx_lms_sections_course_order ON lms_sections (courseId, isPublished, orderIndex)' },
      { table: 'lms_lessons', index: 'idx_lms_lessons_section_order', sql: 'CREATE INDEX idx_lms_lessons_section_order ON lms_lessons (sectionId, isPublished, orderIndex)' },
      { table: 'lms_lessons', index: 'idx_lms_lessons_live_key', sql: 'CREATE INDEX idx_lms_lessons_live_key ON lms_lessons (liveStreamKey, isPublished)' },
      { table: 'lms_quizzes', index: 'idx_lms_quizzes_perf', sql: 'CREATE INDEX idx_lms_quizzes_perf ON lms_quizzes (courseId, isPublished, createdAt)' },
      { table: 'lms_questions', index: 'idx_lms_questions_quiz_order', sql: 'CREATE INDEX idx_lms_questions_quiz_order ON lms_questions (quizId, orderIndex)' },
      { table: 'lms_quiz_attempts', index: 'idx_lms_attempts_user_quiz', sql: 'CREATE INDEX idx_lms_attempts_user_quiz ON lms_quiz_attempts (userId, quizId, submittedAt)' },
      { table: 'lms_quiz_attempts', index: 'idx_lms_attempts_quiz_status', sql: 'CREATE INDEX idx_lms_attempts_quiz_status ON lms_quiz_attempts (quizId, status, submittedAt)' },
      { table: 'lms_enrollments', index: 'idx_lms_enrollments_user_course', sql: 'CREATE INDEX idx_lms_enrollments_user_course ON lms_enrollments (userId, courseId, enrolledAt)' },
      { table: 'lms_enrollments', index: 'idx_lms_enrollments_course_user', sql: 'CREATE INDEX idx_lms_enrollments_course_user ON lms_enrollments (courseId, userId)' },
      { table: 'lms_assignment_submissions', index: 'idx_lms_sub_assign_user', sql: 'CREATE INDEX idx_lms_sub_assign_user ON lms_assignment_submissions (assignmentId, userId)' },
      { table: 'lms_assignment_submissions', index: 'idx_lms_sub_user_time', sql: 'CREATE INDEX idx_lms_sub_user_time ON lms_assignment_submissions (userId, submittedAt)' },
      { table: 'course_progress', index: 'idx_course_progress_student_course', sql: 'CREATE INDEX idx_course_progress_student_course ON course_progress (studentId, courseId)' },

      // Chat & Doubts (high-frequency messaging & Q&A)
      { table: 'lms_chat_messages', index: 'idx_chat_msg_room_created', sql: 'CREATE INDEX idx_chat_msg_room_created ON lms_chat_messages (roomId, createdAt)' },
      { table: 'lms_doubts', index: 'idx_doubts_course_created', sql: 'CREATE INDEX idx_doubts_course_created ON lms_doubts (courseId, createdAt)' },
      { table: 'lms_doubts', index: 'idx_doubts_lesson_created', sql: 'CREATE INDEX idx_doubts_lesson_created ON lms_doubts (lessonId, createdAt)' },
      { table: 'lms_doubt_replies', index: 'idx_doubt_replies_doubt_created', sql: 'CREATE INDEX idx_doubt_replies_doubt_created ON lms_doubt_replies (doubtId, createdAt)' },

      // Auth & Sessions
      { table: 'user_sessions', index: 'idx_user_sessions_user_exp', sql: 'CREATE INDEX idx_user_sessions_user_exp ON user_sessions (userId, expiresAt)' },
      { table: 'otp_verifications', index: 'idx_otp_identifier_exp', sql: 'CREATE INDEX idx_otp_identifier_exp ON otp_verifications (identifier, expiresAt)' },

      // CMS Pages, Resources, Notifications & YouTube
      { table: 'custom_pages', index: 'idx_custom_pages_loc_pub', sql: 'CREATE INDEX idx_custom_pages_loc_pub ON custom_pages (showLocation, isPublished, displayOrder)' },
      { table: 'custom_pages', index: 'idx_custom_pages_slug_pub', sql: 'CREATE INDEX idx_custom_pages_slug_pub ON custom_pages (slug, isPublished)' },
      { table: 'resources', index: 'idx_resources_cat_sub', sql: 'CREATE INDEX idx_resources_cat_sub ON resources (category, subcategory)' },
      { table: 'resources', index: 'idx_resources_downloads', sql: 'CREATE INDEX idx_resources_downloads ON resources (downloadCount)' },
      { table: 'app_notifications', index: 'idx_app_notif_created', sql: 'CREATE INDEX idx_app_notif_created ON app_notifications (createdAt)' },
      { table: 'youtube_videos', index: 'idx_yt_videos_published', sql: 'CREATE INDEX idx_yt_videos_published ON youtube_videos (publishedAt)' },

      // Test Series, Orders & Entitlements
      { table: 'TestSeries', index: 'idx_testseries_exam_pub', sql: 'CREATE INDEX idx_testseries_exam_pub ON TestSeries (examId, isPublished)' },
      { table: 'TestSeries', index: 'idx_testseries_slug', sql: 'CREATE INDEX idx_testseries_slug ON TestSeries (slug)' },
      { table: 'orders', index: 'idx_orders_user_status', sql: 'CREATE INDEX idx_orders_user_status ON orders (user_id, status)' },
      { table: 'orders', index: 'idx_orders_series_status', sql: 'CREATE INDEX idx_orders_series_status ON orders (series_id, status)' },
      { table: 'user_entitlements', index: 'idx_entitlements_user_series', sql: 'CREATE INDEX idx_entitlements_user_series ON user_entitlements (user_id, series_id, status)' },

      // Leads & Book Orders
      { table: 'leads', index: 'idx_leads_created', sql: 'CREATE INDEX idx_leads_created ON leads (createdAt)' },
      { table: 'book_orders', index: 'idx_book_orders_order', sql: 'CREATE INDEX idx_book_orders_order ON book_orders (orderId)' }
    ];

    for (const item of perfIndexes) {
      try {
        const [existing]: any = await pool.query(
          `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
          [item.table, item.index]
        );
        if (!existing || existing.length === 0) {
          await pool.query(item.sql);
        }
      } catch (e) {
        // Silently skip if table doesn't exist yet or index already in place
      }
    }

    console.log('MySQL Database tables and performance indexes initialized successfully.');

    
    // Seed settings table if empty
    const [settingsRows]: any = await pool.query('SELECT COUNT(*) as count FROM settings');
    if (settingsRows[0].count === 0) {
      await pool.query(
        'INSERT INTO settings (id, heroTitle, heroSubtitle, tagline) VALUES (1, ?, ?, ?)',
        [
          'The Next Generation Mentorship & Learning Platform',
          'Empowering aspirants through personalized mentorship, high-quality content, strategic preparation, an innovative AI-powered learning ecosystem and continuous performance tracking - everything designed with one goal: to help make this attempt your final attempt.',
          "Let's Make Your Attempt Final with FINAL ATTEMPT"
        ]
      );
      console.log('Seeded settings table.');
    }

  } catch (err) {
    console.error('Failed to initialize MySQL Database tables:', err);
  }
}

// Global safety handlers for unhandled errors/rejections (prevent crashes on remote MySQL dropouts)
process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT EXCEPTION] Gracefully caught error to prevent server crash:', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('[UNHANDLED REJECTION] Gracefully caught promise rejection:', reason);
});

if (useRealDB) {
  try {
    const tempPool = mysql.createPool({
      ...dbConfig,
      waitForConnections: true,
      connectionLimit: 25,
      maxIdle: 25,                    // Max idle connections
      idleTimeout: 30000,             // Close idle connections after 30s
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,   // Ping every 10s to keep connection alive
      connectTimeout: 10000,          // 10s connect timeout for remote Hostinger host
      charset: 'utf8mb4'
    });
    mysqlPool = tempPool;

    // Handle connection pool errors gracefully (log warnings without permanently breaking the connection pool)
    (tempPool as any).on('error', (err: any) => {
      console.warn('[MySQL Pool Warning] Connection pool error event:', err.code || err.message);
      // mysql2 pool automatically handles connection re-establishment on subsequent queries
    });

    // Test connection synchronously during pool startup (with a short timeout fallback check)
    console.log('Testing MySQL Database connection...');
    
    // Asynchronously verify connection and initialize tables
    tempPool.getConnection()
      .then(async (connection) => {
        console.log('MySQL Database connection verified successfully.');
        connection.release();
        
        // Run schema tables setup
        await initializeMySQLTables(tempPool);
        await initializeAuthTables(tempPool);
        // Every student should have a roll number; give one to anyone still without
        authDB.assignMissingRollNumbers().catch((e: any) =>
          console.error('[AuthDB] Startup roll number backfill failed:', e?.message || e));
      })
      .catch((err) => {
        console.error('MySQL connection validation failed. Falling back to local store file:', err.message);
        mysqlPool = null;
        tempPool.end().catch(() => {});
      });

  } catch (error: any) {
    console.error('MySQL connection pool setup failed:', error.message);
    mysqlPool = null;
  }
}

// ═════════════════════════════════════════════════════════════════════════════
//  LMS LOCAL FALLBACK MEMORY ARRAYS (Declared before BackendDB initialization)
// ═════════════════════════════════════════════════════════════════════════════
export const lmsLocalEnrollments: Array<{ id: string; userId: string; courseId: string; enrolledAt: string; expiresAt?: string | null }> = [];
export const lmsLocalProgress: Array<{ id: string; userId: string; courseId: string; lessonId: string; completed: boolean; watchedSeconds: number; lastPosition: number; updatedAt: string }> = [];
export const lmsLocalQuizzes: any[] = [];
export const lmsLocalQuestions: any[] = [];
export const lmsLocalAttempts: any[] = [];

/** The slug to save for an article: the one asked for if it works as a link, otherwise one made from the title. */
function requestedArticleSlug(slug: string | undefined, title: string): string {
  // A slug with a slash, space, ?, # or % would not open as a link
  const usable = slug && !/[/?#%\\\s]/.test(slug) ? shortenSlug(slug) : '';
  return usable || slugFromText(title) || `article-${Date.now()}`;
}

/** The slug with a number at the end, still within the length limit (otherwise it would be shortened again). */
function numberedSlug(base: string, n: number): string {
  const suffix = `-${n}`;
  const room = MAX_SLUG_LENGTH - suffix.length;
  const cut = base.length > room ? base.slice(0, room).replace(/-[^-]*$/, '') : base;
  return cut + suffix;
}

/**
 * The slug each article is shown with. Articles saved before slugs were short keep their long one in the
 * database and are only shown with a short one, so nothing is rewritten and old links can still be found.
 * Rows must come oldest first: when two shorten to the same slug, the newer one gets a number.
 */
function publicArticleSlugs(rows: { id: string; slug: string }[]): Map<string, string> {
  const byId = new Map<string, string>();
  const taken = new Set<string>();
  for (const { id, slug } of rows) {
    if (slug && shortenSlug(slug) === slug) {
      byId.set(id, slug);
      taken.add(slug);
    }
  }
  for (const { id, slug } of rows) {
    if (byId.has(id)) continue;
    const base = shortenSlug(slug) || id;
    let candidate = base;
    for (let n = 2; taken.has(candidate); n++) candidate = numberedSlug(base, n);
    byId.set(id, candidate);
    taken.add(candidate);
  }
  return byId;
}

/** Same headline in either language: a re-import of one story, not a different story that happens to share a slug. */
function isSameHeadline(a: { title?: string | null; title_hi?: string | null }, b: { title?: string | null; title_hi?: string | null }): boolean {
  const norm = (t?: string | null) => (t || '').trim().toLowerCase();
  return (!!norm(a.title) && norm(a.title) === norm(b.title)) || (!!norm(a.title_hi) && norm(a.title_hi) === norm(b.title_hi));
}

type EditionDetails = { summary?: string | null; title_hi?: string | null; summary_hi?: string | null; publish_target?: string | null };

/**
 * Summary, Hindi title and language of an edition when a save lands on a date that already has one.
 * A moved article or an import knows nothing about that day, so blanks keep what the day already had.
 */
function detailsForExistingDate(saved: EditionDetails, incoming: EditionDetails & { title?: string | null }, isMerge: boolean) {
  const pick = (savedValue?: string | null, newValue?: string | null) => (isMerge ? savedValue || newValue : newValue || savedValue) || null;
  const savedTarget = saved.publish_target || 'both';
  const newTarget = incoming.publish_target || savedTarget;
  return {
    summary: pick(saved.summary, incoming.summary) || incoming.summary_hi || null,
    title_hi: pick(saved.title_hi, incoming.title_hi) || incoming.title || null,
    summary_hi: pick(saved.summary_hi, incoming.summary_hi) || incoming.summary || null,
    // Hindi articles added to an English day (or the other way round) make it a day for both
    publish_target: savedTarget === newTarget ? savedTarget : 'both'
  };
}

/** A real calendar date written YYYY-MM-DD */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Article slugs are unique across all dates: if one is taken, add a number. */
async function uniqueArticleSlug(base: string, isTaken: (slug: string) => boolean | Promise<boolean>): Promise<string> {
  let candidate = base;
  for (let n = 2; await isTaken(candidate); n++) candidate = numberedSlug(base, n);
  return candidate;
}

/** Same order, with the day's "Place in News" articles, then "Also in News", moved to the end. */
function placesInNewsLast<T extends { title?: string; tags?: string[] }>(articles: T[]): T[] {
  const isPlace = (a: T) => /^place in news\b/i.test(String(a?.title || '')) || (Array.isArray(a?.tags) && a.tags.includes('Places in News'));
  const isAlso = (a: T) => /^also in news\b/i.test(String(a?.title || '')) || (Array.isArray(a?.tags) && a.tags.includes('Also in News'));
  return [...articles.filter(a => !isPlace(a) && !isAlso(a)), ...articles.filter(a => isPlace(a) && !isAlso(a)), ...articles.filter(isAlso)];
}

class BackendDB {
  public localStore: LocalDBStore = {
    leads: [
      { id: 'lead-1', fullName: 'Aman Kumar', mobile: '9123456780', targetExam: 'BPSC Target Batch', status: 'New', createdAt: new Date().toISOString() },
      { id: 'lead-2', fullName: 'Priya Singh', mobile: '9876543210', targetExam: 'BPSC Mentorship', status: 'Contacted', createdAt: new Date().toISOString() },
      { id: 'lead-3', fullName: 'Ramesh Pathak', mobile: '8877665544', targetExam: 'Prelims Test Series', status: 'Enrolled', createdAt: new Date().toISOString() }
    ],
    progress: [
      { studentId: 'std-123', courseId: 'bpsc-foundation', lessonId: 'les-bpsc-foundation-1-1', completed: true, updatedAt: new Date().toISOString() }
    ],
    queries: [
      { id: 'q-1', studentName: 'Ritik Kumar', subject: 'Polity Centre-State relations doubt', text: 'Should we quote case laws in Article 356 explanations?', status: 'Unread' }
    ],
    faculty: [...facultyData],
    results: [...resultData],
    currentAffairs: [...currentAffairsData],
    blogs: [...blogData],
    resources: [...resourceData],
    settings: {
      heroTitle: 'The Next Generation Mentorship & Learning Platform',
      heroSubtitle: 'Empowering aspirants through personalized mentorship, high-quality content, strategic preparation, an innovative AI-powered learning ecosystem and continuous performance tracking - everything designed with one goal: to help make this attempt your final attempt.',
      tagline: "Let's Make Your Attempt Final with FINAL ATTEMPT",
      heroImageUrl: ''
    },
    courses: [...courseData],
    sections: [
      { id: 'sect-bpsc-foundation-1', courseId: 'bpsc-foundation', title: 'Foundational Concepts & Strategy', orderIndex: 1, isPublished: 1 },
      { id: 'sect-bpsc-foundation-2', courseId: 'bpsc-foundation', title: 'Core Syllabus Depth Integration', orderIndex: 2, isPublished: 1 },
      { id: 'sect-bpsc-foundation-3', courseId: 'bpsc-foundation', title: 'Mock Tests & Essay Mentorship', orderIndex: 3, isPublished: 1 }
    ],
    lessons: [
      { id: 'les-bpsc-foundation-1-1', sectionId: 'sect-bpsc-foundation-1', courseId: 'bpsc-foundation', title: 'Introduction & Micro-Syllabus Analysis', type: 'video', videoUrl: 'https://sample-videos.com/video321/mp4/720/big_buck_bunny_720p_1mb.mp4', duration: '45 mins', durationSeconds: 2700, orderIndex: 1, isFree: 1, isPublished: 1 },
      { id: 'les-bpsc-foundation-1-2', sectionId: 'sect-bpsc-foundation-1', courseId: 'bpsc-foundation', title: 'Strategic Reading of Newspapers', type: 'video', videoUrl: 'https://sample-videos.com/video321/mp4/720/big_buck_bunny_720p_1mb.mp4', duration: '60 mins', durationSeconds: 3600, orderIndex: 2, isFree: 0, isPublished: 1 }
    ],
    users: [],
    sessions: [],
    otps: [],
    dynamicCurrentAffairEditions: [],
    youtubeVideos: [],
    youtubeSyncLogs: [],
    chatRooms: [],
    chatMessages: []
  };

  constructor() {
    this.loadLocalData();
  }

  private loadLocalData() {
    let loadedData: any = null;

    // 1. Try reading from persistent store
    if (fs.existsSync(JSON_DB_PATH)) {
      try {
        const raw = fs.readFileSync(JSON_DB_PATH, 'utf-8');
        loadedData = JSON.parse(raw);
        console.log('[DB Persistence] Successfully loaded database_store.json from persistent directory:', JSON_DB_PATH);
      } catch (e) {
        console.error('[DB Persistence] Failed reading persistent database_store.json:', e);
      }
    }

    // 2. Try reading from persistent backup store if primary failed
    if (!loadedData && fs.existsSync(JSON_DB_BACKUP_PATH)) {
      try {
        const raw = fs.readFileSync(JSON_DB_BACKUP_PATH, 'utf-8');
        loadedData = JSON.parse(raw);
        console.log('[DB Persistence] Restored database_store.json from persistent BACKUP:', JSON_DB_BACKUP_PATH);
      } catch (e) {
        console.error('[DB Persistence] Failed reading persistent backup database_store.json:', e);
      }
    }

    // 3. Fallback to local repository seed database_store.json if persistent file does not exist yet
    if (!loadedData && fs.existsSync(LOCAL_REPO_JSON_PATH)) {
      try {
        const raw = fs.readFileSync(LOCAL_REPO_JSON_PATH, 'utf-8');
        loadedData = JSON.parse(raw);
        console.log('[DB Persistence] Initialized persistent database_store.json from repository template.');
      } catch (e) {
        console.error('[DB Persistence] Failed reading local repo template database_store.json:', e);
      }
    }

    if (loadedData) {
      this.localStore = {
        ...this.localStore,
        ...loadedData
      };
    }

    if (!this.localStore.users || this.localStore.users.length === 0) {
      this.localStore.users = [...authLocalUsers];
    }
    if (!this.localStore.sessions) this.localStore.sessions = [];
    if (!this.localStore.otps) this.localStore.otps = [];
    if (!this.localStore.chatRooms) this.localStore.chatRooms = [];
    if (!this.localStore.chatMessages) this.localStore.chatMessages = [];
    if (!this.localStore.lmsQuizzes) this.localStore.lmsQuizzes = [];
    if (!this.localStore.lmsQuestions) this.localStore.lmsQuestions = [];
    if (!this.localStore.lmsAttempts) this.localStore.lmsAttempts = [];
    if (!this.localStore.lmsEnrollments) this.localStore.lmsEnrollments = [];

    // Once: tests were shown to students whether or not they were published, see the same step for MySQL
    if (!(this.localStore as any).draftTestsHidden) {
      this.localStore.lmsQuizzes.forEach((q: any) => { q.isPublished = 1; });
      (this.localStore as any).draftTestsHidden = true;
    }

    // Sync memory arrays with persistent localStore
    lmsLocalQuizzes.length = 0;
    lmsLocalQuizzes.push(...this.localStore.lmsQuizzes);

    lmsLocalQuestions.length = 0;
    lmsLocalQuestions.push(...this.localStore.lmsQuestions);

    lmsLocalAttempts.length = 0;
    lmsLocalAttempts.push(...this.localStore.lmsAttempts);

    lmsLocalEnrollments.length = 0;
    lmsLocalEnrollments.push(...this.localStore.lmsEnrollments);

    // Save back to persistent storage immediately
    this.saveLocalData();
  }

  public saveLocalData() {
    try {
      this.localStore.lmsQuizzes = lmsLocalQuizzes;
      this.localStore.lmsQuestions = lmsLocalQuestions;
      this.localStore.lmsAttempts = lmsLocalAttempts;
      this.localStore.lmsEnrollments = lmsLocalEnrollments;
      if (!this.localStore.chatRooms) this.localStore.chatRooms = [];
      if (!this.localStore.chatMessages) this.localStore.chatMessages = [];

      const dataStr = JSON.stringify(this.localStore, null, 2);
      fs.writeFileSync(JSON_DB_PATH, dataStr, 'utf-8');
      fs.writeFileSync(JSON_DB_BACKUP_PATH, dataStr, 'utf-8');
      if (fs.existsSync(LOCAL_REPO_JSON_PATH)) {
        try { fs.writeFileSync(LOCAL_REPO_JSON_PATH, dataStr, 'utf-8'); } catch (_) {}
      }
    } catch (err) {
      console.error('[DB Persistence] Error saving persistent database_store.json:', err);
    }
  }

  public exportBackup(): any {
    return this.localStore;
  }

  public importBackup(data: any): boolean {
    if (!data || typeof data !== 'object') return false;
    this.localStore = {
      ...this.localStore,
      ...data
    };
    this.saveLocalData();
    return true;
  }

  // SETTINGS
  public async getSettings(): Promise<SiteSettings> {
    const safeJsonParse = (val: any, fallback: any = null) => {
      if (val === undefined || val === null || val === '') return fallback;
      if (typeof val !== 'string') return val;
      try {
        return JSON.parse(val);
      } catch {
        return fallback;
      }
    };

    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM settings LIMIT 1');
        if (rows && rows.length > 0) {
          const row = rows[0];
          const parsedFeatureFlags = safeJsonParse(row.featureFlags, {});
          let parsedPromoBanner = safeJsonParse(row.promoBanner, null);
          if (!parsedPromoBanner && parsedFeatureFlags?.promoBanner) {
            parsedPromoBanner = safeJsonParse(parsedFeatureFlags.promoBanner, null);
          }

          return {
            ...row,
            visitorsCount: Math.max(2000, Number(row.visitorsCount || 0)),
            aboutMethodology: safeJsonParse(row.aboutMethodology, null),
            announcements: safeJsonParse(row.announcements, null),
            featureFlags: parsedFeatureFlags,
            promoBanner: parsedPromoBanner
          } as SiteSettings;
        }
      } catch (err) {
        console.error('MySQL query error, using local fallback:', err);
      }
    }
    const settings = this.localStore.settings || {
      heroTitle: '72nd BPSC Preparation Starts Here',
      heroSubtitle: 'Personalized mentorship, smart study tools, and Bihar-focused content designed to help you clear BPSC with confidence.',
      tagline: 'One Mentor. One Strategy. One Final Attempt.'
    };
    return {
      ...settings,
      featureFlags: settings.featureFlags || {},
      visitorsCount: Math.max(2000, Number(settings.visitorsCount || 0))
    };
  }

  public async updateSettings(settings: SiteSettings): Promise<boolean> {
    const existing = await this.getSettings().catch(() => ({} as Partial<SiteSettings>));
    const mergedFlags = {
      ...(typeof existing?.featureFlags === 'object' && existing.featureFlags !== null ? existing.featureFlags : {}),
      ...(typeof settings.featureFlags === 'object' && settings.featureFlags !== null ? settings.featureFlags : {}),
      ...(settings.promoBanner !== undefined ? { promoBanner: settings.promoBanner } : {})
    };
    const mergedSettings: SiteSettings = {
      ...existing,
      ...settings,
      featureFlags: mergedFlags
    };

    // Always keep localStore synced
    this.localStore.settings = {
      ...this.localStore.settings,
      ...mergedSettings
    };
    this.saveLocalData();

    if (mysqlPool) {
      try {
        const promoBannerJson = mergedSettings.promoBanner ? JSON.stringify(mergedSettings.promoBanner) : null;
        const flagsJson = JSON.stringify(mergedFlags);

        await mysqlPool.query(
          `INSERT INTO settings (id, heroTitle, heroSubtitle, tagline, heroImageUrl, heroMobileImageUrl, contactTitle, contactSubtitle, contactAddress, contactPhone, contactEmail, contactHours, whatsappLink, telegramLink, googleMapUrl, aboutTitle, aboutSubtitle, aboutMission, aboutVision, aboutValues, aboutMethodology, announcements, featureFlags, promoBanner)
           VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
           heroTitle = VALUES(heroTitle),
           heroSubtitle = VALUES(heroSubtitle),
           tagline = VALUES(tagline),
           heroImageUrl = VALUES(heroImageUrl),
           heroMobileImageUrl = VALUES(heroMobileImageUrl),
           contactTitle = VALUES(contactTitle),
           contactSubtitle = VALUES(contactSubtitle),
           contactAddress = VALUES(contactAddress),
           contactPhone = VALUES(contactPhone),
           contactEmail = VALUES(contactEmail),
           contactHours = VALUES(contactHours),
           whatsappLink = VALUES(whatsappLink),
           telegramLink = VALUES(telegramLink),
           googleMapUrl = VALUES(googleMapUrl),
           aboutTitle = VALUES(aboutTitle),
           aboutSubtitle = VALUES(aboutSubtitle),
           aboutMission = VALUES(aboutMission),
           aboutVision = VALUES(aboutVision),
           aboutValues = VALUES(aboutValues),
           aboutMethodology = VALUES(aboutMethodology),
           announcements = VALUES(announcements),
           featureFlags = VALUES(featureFlags),
           promoBanner = VALUES(promoBanner)`,
          [
            mergedSettings.heroTitle || '', mergedSettings.heroSubtitle || '', mergedSettings.tagline || '', mergedSettings.heroImageUrl || null, mergedSettings.heroMobileImageUrl || null,
            mergedSettings.contactTitle || null, mergedSettings.contactSubtitle || null, mergedSettings.contactAddress || null,
            mergedSettings.contactPhone || null, mergedSettings.contactEmail || null, mergedSettings.contactHours || null,
            mergedSettings.whatsappLink || null, mergedSettings.telegramLink || null, mergedSettings.googleMapUrl || null,
            mergedSettings.aboutTitle || null, mergedSettings.aboutSubtitle || null, mergedSettings.aboutMission || null,
            mergedSettings.aboutVision || null, mergedSettings.aboutValues || null,
            mergedSettings.aboutMethodology ? JSON.stringify(mergedSettings.aboutMethodology) : null,
            mergedSettings.announcements ? JSON.stringify(mergedSettings.announcements) : null,
            flagsJson,
            promoBannerJson
          ]
        );
        return true;
      } catch (err: any) {
        console.error('MySQL updateSettings error, attempting targeted featureFlags heal:', err.message);
        try {
          await mysqlPool.query('ALTER TABLE settings ADD COLUMN featureFlags LONGTEXT NULL').catch(() => {});
          await mysqlPool.query(
            `UPDATE settings SET heroTitle = ?, heroSubtitle = ?, tagline = ?, heroImageUrl = ?, featureFlags = ? WHERE id = 1`,
            [mergedSettings.heroTitle || '', mergedSettings.heroSubtitle || '', mergedSettings.tagline || '', mergedSettings.heroImageUrl || null, JSON.stringify(mergedFlags)]
          );
          return true;
        } catch (innerErr: any) {
          console.error('MySQL targeted featureFlags heal failed:', innerErr?.message || innerErr);
        }
      }
    }
    return true;
  }

  public async getAndIncrementVisitorCount(): Promise<number> {
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO settings (id, heroTitle, heroSubtitle, tagline, visitorsCount) VALUES (1, "", "", "", 2001) ON DUPLICATE KEY UPDATE visitorsCount = IF(visitorsCount < 2000, 2001, visitorsCount + 1)'
        );
        const [rows]: any = await mysqlPool.query('SELECT visitorsCount FROM settings WHERE id = 1');
        if (rows && rows.length > 0) return Math.max(2000, Number(rows[0].visitorsCount || 2000));
      } catch (err: any) {
        console.error('[BackendDB] MySQL visitor count error, using local fallback:', err);
        handlePoolDegrade(err);
      }
    }
    const current = Math.max(2000, Number(this.localStore.settings.visitorsCount || 0));
    const nextVal = current + 1;
    this.localStore.settings.visitorsCount = nextVal;
    this.saveLocalData();
    return nextVal;
  }

  // YOUTUBE INTEGRATION METHODS
  public async getYoutubeVideos(limit: number = 9, page: number = 1, search: string = ''): Promise<{ videos: any[], total: number }> {
    const offset = (page - 1) * limit;
    if (mysqlPool) {
      try {
        let query = 'SELECT * FROM youtube_videos';
        let countQuery = 'SELECT COUNT(*) as count FROM youtube_videos';
        const params: any[] = [];
        
        if (search) {
          query += ' WHERE title LIKE ? OR description LIKE ?';
          countQuery += ' WHERE title LIKE ? OR description LIKE ?';
          const searchParam = `%${search}%`;
          params.push(searchParam, searchParam);
        }
        
        query += ' ORDER BY publishedAt DESC LIMIT ? OFFSET ?';
        const queryParams = [...params, limit, offset];
        
        const [rows]: any = await mysqlPool.query(query, queryParams);
        const [countRows]: any = await mysqlPool.query(countQuery, params);
        const total = countRows[0]?.count || 0;
        
        return { videos: rows, total };
      } catch (err) {
        console.error('MySQL getYoutubeVideos error:', err);
      }
    }
    
    // Fallback to memory localStore
    if (!this.localStore.youtubeVideos) this.localStore.youtubeVideos = [];
    let filtered = this.localStore.youtubeVideos;
    if (search) {
      const kw = search.toLowerCase();
      filtered = filtered.filter(v => 
        v.title.toLowerCase().includes(kw) || 
        (v.description || '').toLowerCase().includes(kw)
      );
    }
    // Sort by publishedAt DESC
    filtered.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
    const total = filtered.length;
    const sliced = filtered.slice(offset, offset + limit);
    return { videos: sliced, total };
  }

  public async upsertYoutubeVideo(video: any): Promise<boolean> {
    const now = new Date().toISOString();
    if (mysqlPool) {
      try {
        await mysqlPool.query(`
          INSERT INTO youtube_videos (youtubeVideoId, title, description, thumbnail, duration, publishedAt, channelTitle, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            title = VALUES(title),
            description = VALUES(description),
            thumbnail = VALUES(thumbnail),
            duration = VALUES(duration),
            publishedAt = VALUES(publishedAt),
            channelTitle = VALUES(channelTitle)
        `, [
          video.youtubeVideoId, video.title, video.description, video.thumbnail,
          video.duration, video.publishedAt, video.channelTitle, now
        ]);
        return true;
      } catch (err) {
        console.error('MySQL upsertYoutubeVideo error:', err);
      }
    }
    
    // Fallback
    if (!this.localStore.youtubeVideos) this.localStore.youtubeVideos = [];
    const idx = this.localStore.youtubeVideos.findIndex(v => v.youtubeVideoId === video.youtubeVideoId);
    if (idx >= 0) {
      this.localStore.youtubeVideos[idx] = { ...this.localStore.youtubeVideos[idx], ...video };
    } else {
      this.localStore.youtubeVideos.push({ ...video, createdAt: now });
    }
    this.saveLocalData();
    return true;
  }

  public async logYoutubeSync(videosSynced: number, status: string, error: string | null): Promise<boolean> {
    const now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
    if (mysqlPool) {
      try {
        await mysqlPool.query(`
          INSERT INTO youtube_sync_logs (syncTime, videosSynced, status, error)
          VALUES (?, ?, ?, ?)
        `, [now, videosSynced, status, error]);
        return true;
      } catch (err) {
        console.error('MySQL logYoutubeSync error:', err);
      }
    }
    // Fallback
    if (!this.localStore.youtubeSyncLogs) this.localStore.youtubeSyncLogs = [];
    this.localStore.youtubeSyncLogs.push({ syncTime: now, videosSynced, status, error });
    if (this.localStore.youtubeSyncLogs.length > 50) {
      this.localStore.youtubeSyncLogs.shift();
    }
    this.saveLocalData();
    return true;
  }

  public async getLastSyncLog(): Promise<any | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM youtube_sync_logs ORDER BY id DESC LIMIT 1');
        if (rows && rows.length > 0) return rows[0];
        return null;
      } catch (err) {
        console.error('MySQL getLastSyncLog error:', err);
      }
    }
    if (!this.localStore.youtubeSyncLogs || this.localStore.youtubeSyncLogs.length === 0) return null;
    return this.localStore.youtubeSyncLogs[this.localStore.youtubeSyncLogs.length - 1];
  }

  // LEADS
  public async getLeads(): Promise<Lead[]> {
    if (mysqlPool) {
      try {
        const [rows] = await mysqlPool.query('SELECT * FROM leads ORDER BY createdAt DESC');
        return rows as Lead[];
      } catch (err) {
        console.error('MySQL query error, using local fallback:', err);
      }
    }
    return this.localStore.leads;
  }

  public async createLead(fullName: string, mobile: string, targetExam: string, email?: string): Promise<Lead> {
    const lead: Lead = {
      id: `lead-${Date.now()}`,
      fullName,
      mobile,
      email,
      targetExam,
      status: 'New',
      createdAt: new Date().toISOString()
    };
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO leads (id, fullName, mobile, email, targetExam, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [lead.id, lead.fullName, lead.mobile, lead.email || null, lead.targetExam, lead.status, lead.createdAt]
        );
        return lead;
      } catch (err) {
        console.error('MySQL insert error, using local fallback:', err);
      }
    }
    this.localStore.leads.unshift(lead);
    this.saveLocalData();
    return lead;
  }

  public async updateLeadStatus(id: string, status: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query('UPDATE leads SET status = ? WHERE id = ?', [status, id]);
        return result.affectedRows > 0;
      } catch (err) {
        console.error('MySQL update error, using local fallback:', err);
      }
    }
    const lead = this.localStore.leads.find(l => l.id === id);
    if (lead) {
      lead.status = status;
      this.saveLocalData();
      return true;
    }
    return false;
  }

  // FACULTY
  public async getFaculty(): Promise<FacultyMember[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM faculty');
        return rows.map((r: any) => ({
          ...r,
          demoLectures: typeof r.demoLectures === 'string' ? JSON.parse(r.demoLectures) : r.demoLectures || []
        }));
      } catch (err) {
        console.error('MySQL query error, using local fallback:', err);
      }
    }
    return this.localStore.faculty;
  }

  public async createFaculty(member: FacultyMember): Promise<FacultyMember> {
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO faculty (id, name, role, experience, avatar, bio, demoLectures) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [member.id, member.name, member.role, member.experience, member.avatar, member.bio, JSON.stringify(member.demoLectures)]
        );
        return member;
      } catch (err) {
        console.error('MySQL insert error, using local fallback:', err);
      }
    }
    this.localStore.faculty.push(member);
    this.saveLocalData();
    return member;
  }

  public async updateFaculty(id: string, updated: FacultyMember): Promise<boolean> {
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query(
          'UPDATE faculty SET name = ?, role = ?, experience = ?, avatar = ?, bio = ?, demoLectures = ? WHERE id = ?',
          [updated.name, updated.role, updated.experience, updated.avatar, updated.bio, JSON.stringify(updated.demoLectures), id]
        );
        return result.affectedRows > 0;
      } catch (err) {
        console.error('MySQL update error, using local fallback:', err);
      }
    }
    const idx = this.localStore.faculty.findIndex(f => f.id === id);
    if (idx >= 0) {
      this.localStore.faculty[idx] = updated;
      this.saveLocalData();
      return true;
    }
    return false;
  }

  public async deleteFaculty(id: string): Promise<boolean> {
    let deletedInMySQL = false;
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query('DELETE FROM faculty WHERE id = ? OR name = ?', [id, id]);
        deletedInMySQL = result.affectedRows > 0;
      } catch (err) {
        console.error('MySQL delete error, using local fallback:', err);
      }
    }
    const idx = this.localStore.faculty.findIndex(f => f.id === id || f.name === id);
    if (idx >= 0) {
      this.localStore.faculty.splice(idx, 1);
      this.saveLocalData();
      return true;
    }
    return deletedInMySQL;
  }

  // RESULTS
  public async getResults(): Promise<ResultTopper[]> {
    if (mysqlPool) {
      try {
        const [rows] = await mysqlPool.query('SELECT * FROM results');
        return rows as ResultTopper[];
      } catch (err) {
        console.error('MySQL query error, using local fallback:', err);
      }
    }
    return this.localStore.results;
  }

  public async createResult(item: ResultTopper): Promise<ResultTopper> {
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO results (id, name, `rank`, exam, course, service, district, photo, year, story) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [item.id, item.name, item.rank, item.exam, item.course, item.service, item.district, item.photo, item.year, item.story]
        );
        return item;
      } catch (err) {
        console.error('MySQL insert error:', err);
      }
    }
    this.localStore.results.unshift(item);
    this.saveLocalData();
    return item;
  }

  public async updateResult(id: string, updated: ResultTopper): Promise<boolean> {
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query(
          'UPDATE results SET name = ?, `rank` = ?, exam = ?, course = ?, service = ?, district = ?, photo = ?, year = ?, story = ? WHERE id = ? OR name = ?',
          [updated.name, updated.rank, updated.exam, updated.course, updated.service, updated.district, updated.photo, updated.year, updated.story, id, id]
        );
        return result.affectedRows > 0;
      } catch (err) {
        console.error('MySQL update error:', err);
      }
    }
    const idx = this.localStore.results.findIndex(r => r.id === id || r.name === id);
    if (idx >= 0) {
      this.localStore.results[idx] = updated;
      this.saveLocalData();
      return true;
    }
    return false;
  }

  public async deleteResult(id: string): Promise<boolean> {
    let deletedInMySQL = false;
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query('DELETE FROM results WHERE id = ? OR name = ?', [id, id]);
        deletedInMySQL = result.affectedRows > 0;
      } catch (err) {
        console.error('MySQL delete error:', err);
      }
    }
    const idx = this.localStore.results.findIndex(r => r.id === id || r.name === id);
    if (idx >= 0) {
      this.localStore.results.splice(idx, 1);
      this.saveLocalData();
      return true;
    }
    return deletedInMySQL;
  }

  // ── TEST SERIES & EXAM HIERARCHY METHODS ────────────────────────────────────
  public async getExamsHierarchy(includeUnpublished: boolean = false): Promise<any[]> {
    if (mysqlPool) {
      try {
        let seriesQuery = `
          SELECT ts.*,
                 COALESCE(
                   GREATEST(
                     COALESCE(ts.enrolledCount, 0),
                     COALESCE((SELECT COUNT(DISTINCT e.userId) FROM lms_enrollments e WHERE e.courseId = ts.id OR e.courseId = ts.slug), 0)
                   ),
                   0
                 ) AS enrolledCount
          FROM TestSeries ts
        `;
        if (!includeUnpublished) seriesQuery += ` WHERE ts.isPublished = 1`;
        seriesQuery += ` ORDER BY ts.displayOrder ASC, ts.createdAt ASC, ts.id ASC`;

        // Execute batch queries in parallel for instant response
        const [[examRows], [stageRows], [seriesRows]]: [any[], any[], any[]] = await Promise.all([
          mysqlPool.query(
            `SELECT e.id, e.name, e.code, e.slug, e.logoUrl, e.logoMediaId, e.description, e.hasStages, e.displayOrder, e.isActive,
                    m.storagePath AS logoStoragePath
             FROM Exam e
             LEFT JOIN Media m ON m.id = e.logoMediaId
             WHERE e.isActive = 1 ORDER BY e.displayOrder ASC`
          ),
          mysqlPool.query(
            `SELECT * FROM ExamStageModel WHERE isActive = 1 ORDER BY sortOrder ASC`
          ),
          mysqlPool.query(seriesQuery)
        ]);

        // Group stages and series by examId in memory (O(1) lookup)
        const stagesMap = new Map<string, any[]>();
        for (const stg of stageRows) {
          if (!stagesMap.has(stg.examId)) stagesMap.set(stg.examId, []);
          stagesMap.get(stg.examId)!.push(stg);
        }

        const seriesMap = new Map<string, any[]>();
        for (const s of seriesRows) {
          const parsed = {
            ...s,
            isPublished: Boolean(s.isPublished),
            highlights: typeof s.highlights === 'string' ? JSON.parse(s.highlights) : s.highlights || [],
            syllabus: typeof s.syllabus === 'string' ? JSON.parse(s.syllabus) : s.syllabus || [],
            faq: typeof s.faq === 'string' ? JSON.parse(s.faq) : s.faq || []
          };
          if (!seriesMap.has(s.examId)) seriesMap.set(s.examId, []);
          seriesMap.get(s.examId)!.push(parsed);
        }

        const exams: any[] = [];
        for (const ex of examRows) {
          let rawLogo = ex.logoUrl || ex.logoStoragePath || null;
          if (rawLogo && typeof rawLogo === 'string') {
            rawLogo = rawLogo.trim().replace(/^uploads[\/\\]+/, '');
          }
          const resolvedLogoUrl = rawLogo
            ? (rawLogo.startsWith('http://') || rawLogo.startsWith('https://') || rawLogo.startsWith('/') ? rawLogo : `/uploads/${rawLogo}`)
            : null;

          const matchedSeries = seriesRows.filter((s: any) => 
            s.examId === ex.id || 
            (s.exam && (s.exam.toLowerCase() === ex.name?.toLowerCase() || s.exam.toLowerCase() === ex.code?.toLowerCase() || s.exam.toLowerCase() === ex.slug?.toLowerCase())) ||
            (s.examId && (s.examId.toLowerCase() === ex.name?.toLowerCase() || s.examId.toLowerCase() === ex.code?.toLowerCase() || s.examId.toLowerCase() === ex.slug?.toLowerCase()))
          ).map((s: any) => ({
            ...s,
            isPublished: Boolean(s.isPublished),
            highlights: typeof s.highlights === 'string' ? JSON.parse(s.highlights) : s.highlights || [],
            syllabus: typeof s.syllabus === 'string' ? JSON.parse(s.syllabus) : s.syllabus || [],
            faq: typeof s.faq === 'string' ? JSON.parse(s.faq) : s.faq || []
          }));

          exams.push({
            ...ex,
            logoUrl: resolvedLogoUrl,
            hasStages: !!ex.hasStages,
            stages: stagesMap.get(ex.id) || [],
            testSeries: matchedSeries
          });
        }

        exams.sort((a, b) => (a.code || '').localeCompare(b.code || '', undefined, { numeric: true, sensitivity: 'base' }));
        return exams;
      } catch (err: any) {
        console.error('[BackendDB] getExamsHierarchy MySQL error:', err.message || err);
      }
    }

    const localStore = getLocalStore();
    return localStore.exams || [];
  }

  public async getExamBySlug(slug: string): Promise<any | null> {
    const exams = await this.getExamsHierarchy(true);
    return exams.find((e: any) => e.slug.toLowerCase() === slug.toLowerCase() || e.id === slug) || null;
  }

  public async getTestSeriesBySlugOrId(identifier: string): Promise<any | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          `SELECT * FROM TestSeries WHERE slug = ? OR id = ? LIMIT 1`,
          [identifier, identifier]
        );
        if (rows && rows.length > 0) {
          const s = rows[0];
          return {
            ...s,
            highlights: typeof s.highlights === 'string' ? JSON.parse(s.highlights) : s.highlights || [],
            syllabus: typeof s.syllabus === 'string' ? JSON.parse(s.syllabus) : s.syllabus || [],
            faq: typeof s.faq === 'string' ? JSON.parse(s.faq) : s.faq || []
          };
        }
      } catch (err) {
        console.error('[BackendDB] getTestSeriesBySlugOrId MySQL error:', err);
      }
    }
    const exams = await this.getExamsHierarchy(true);
    for (const ex of exams) {
      const found = (ex.testSeries || []).find((s: any) => s.slug === identifier || s.id === identifier);
      if (found) return found;
    }
    return null;
  }

  /** A test series from its public link, which carries the short form of the saved slug. */
  public async getTestSeriesByLink(identifier: string): Promise<any | null> {
    const exact = await this.getTestSeriesBySlugOrId(identifier);
    if (exact) return exact;
    let all: { id: string; slug: string }[];
    if (mysqlPool) [all] = (await mysqlPool.query('SELECT id, slug FROM TestSeries ORDER BY createdAt, id')) as any;
    else all = (await this.getExamsHierarchy(true)).flatMap((ex: any) => ex.testSeries || []);
    const match = all.find(s => shortSeriesSlug(s.slug || s.id) === identifier);
    return match ? this.getTestSeriesBySlugOrId(match.id) : null;
  }

  public async getTestSeriesMaterials(seriesId: string): Promise<TestSeriesMaterial[]> {
    if (mysqlPool) {
      const [rows] = await mysqlPool.query<mysql.RowDataPacket[]>(
        'SELECT id, seriesId, title, kind, language, url, isFree FROM test_series_materials WHERE seriesId = ? ORDER BY createdAt DESC, id DESC',
        [seriesId]
      );
      return rows.map(row => ({ ...row, isFree: Boolean(row.isFree) })) as TestSeriesMaterial[];
    }
    return (this.localStore.testSeriesMaterials ?? []).filter(material => material.seriesId === seriesId);
  }

  public async addTestSeriesMaterial(material: TestSeriesMaterial): Promise<void> {
    if (mysqlPool) {
      const { id, seriesId, title, kind, language, url, isFree } = material;
      await mysqlPool.query(
        'INSERT INTO test_series_materials (id, seriesId, title, kind, language, url, isFree) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, seriesId, title, kind, language, url, isFree ? 1 : 0]
      );
      return;
    }
    this.localStore.testSeriesMaterials = [material, ...(this.localStore.testSeriesMaterials ?? [])];
    this.saveLocalData();
  }

  public async removeTestSeriesMaterial(seriesId: string, id: string): Promise<void> {
    if (mysqlPool) {
      await mysqlPool.query('DELETE FROM test_series_materials WHERE seriesId = ? AND id = ?', [seriesId, id]);
      return;
    }
    this.localStore.testSeriesMaterials = (this.localStore.testSeriesMaterials ?? [])
      .filter(material => material.seriesId !== seriesId || material.id !== id);
    this.saveLocalData();
  }

  public async saveTestSeriesRecord(item: any): Promise<any> {
    const now = new Date().toISOString();
    const id = item.id || `ts-${Date.now()}`;
    const slug = item.slug || item.title.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-');
    
    if (mysqlPool) {
      try {
        // A new series goes to the end of the list (oldest first); an existing one keeps
        // its place — positions only change through reorderTestSeries.
        const [[maxRow]]: any = await mysqlPool.query('SELECT COALESCE(MAX(displayOrder), 0) AS maxOrder FROM TestSeries');
        const nextOrder = (Number(maxRow?.maxOrder) || 0) + 1;
        await mysqlPool.query(
          `INSERT INTO TestSeries (
            id, examId, exam, stageId, title, slug, category, language, status, thumbnailUrl, bannerUrl,
            price, discountedPrice, totalTests, totalQuestions, duration, description, highlights, syllabus, faq,
            batchStartDate, scheduledReleaseAt, enrolledCount, validityDays, isPublished, displayOrder, schedulePdfUrl, moduleCode, medium, programDetails, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
          ON DUPLICATE KEY UPDATE
            examId = VALUES(examId),
            exam = VALUES(exam),
            stageId = VALUES(stageId),
            title = VALUES(title),
            slug = VALUES(slug),
            category = VALUES(category),
            language = VALUES(language),
            status = VALUES(status),
            thumbnailUrl = VALUES(thumbnailUrl),
            bannerUrl = VALUES(bannerUrl),
            price = VALUES(price),
            discountedPrice = VALUES(discountedPrice),
            totalTests = VALUES(totalTests),
            totalQuestions = VALUES(totalQuestions),
            duration = VALUES(duration),
            description = VALUES(description),
            highlights = VALUES(highlights),
            syllabus = VALUES(syllabus),
            faq = VALUES(faq),
            batchStartDate = VALUES(batchStartDate),
            scheduledReleaseAt = VALUES(scheduledReleaseAt),
            enrolledCount = IF(VALUES(enrolledCount) > 0, VALUES(enrolledCount), TestSeries.enrolledCount),
            validityDays = VALUES(validityDays),
            isPublished = VALUES(isPublished),
            displayOrder = TestSeries.displayOrder,
            schedulePdfUrl = VALUES(schedulePdfUrl),
            moduleCode = VALUES(moduleCode),
            medium = VALUES(medium),
            programDetails = VALUES(programDetails),
            updatedAt = NOW()`,
          [
            id, item.examId, item.exam || 'BPSC', item.stageId || null, item.title, slug, item.category || null, item.language || 'Bilingual (Hindi & English)',
            item.status || 'active', item.thumbnailUrl || null, item.bannerUrl || null, Number(item.price) || 0,
            item.discountedPrice ? Number(item.discountedPrice) : null, Number(item.totalTests) || 0, Number(item.totalQuestions) || 0,
            item.duration || '6 Months Validity', item.description || null, JSON.stringify(item.highlights || []),
            JSON.stringify(item.syllabus || []), JSON.stringify(item.faq || []), item.batchStartDate || null, item.scheduledReleaseAt || null,
            Number(item.enrolledCount) || 0, Number(item.validityDays) || 180, item.isPublished !== false ? 1 : 0, nextOrder,
            item.schedulePdfUrl || null, item.moduleCode || null, item.medium || null, item.programDetails || null
          ]
        );

        // Sync corresponding lms_courses record for foreign key integrity in orders/user_entitlements
        try {
          if (mysqlPool) {
            await mysqlPool.query(
              `INSERT INTO lms_courses (id, title, slug, category, fee, discountedFee, isPublished, isActive, createdAt, updatedAt)
               VALUES (?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW())
               ON DUPLICATE KEY UPDATE
                 title = VALUES(title),
                 slug = VALUES(slug),
                 category = VALUES(category),
                 fee = VALUES(fee),
                 discountedFee = VALUES(discountedFee),
                 isPublished = VALUES(isPublished),
                 updatedAt = NOW()`,
              [
                id, item.title, slug, item.category || 'Test Series', Number(item.price) || 0,
                item.discountedPrice ? Number(item.discountedPrice) : null, item.isPublished !== false ? 1 : 0
              ]
            ).catch(() => null);
          }
        } catch (e: any) {
          console.warn('[BackendDB] lms_courses upsert warning:', e.message);
        }

        return { ...item, id, slug };
      } catch (err) {
        console.error('[BackendDB] saveTestSeriesRecord MySQL error:', err);
        handlePoolDegrade(err);
      }
    }

    // Local fallback
    if (!this.localStore.exams) this.seedInitialExamsStore();
    return { ...item, id, slug };
  }

  /** Saves the admin's chosen order: ids[0] becomes position 1, and so on. */
  public async reorderTestSeries(ids: string[]): Promise<boolean> {
    const clean = ids.map(String).filter(Boolean);
    if (this.localStore && Array.isArray(this.localStore.exams)) {
      this.localStore.exams.forEach((ex: any) => {
        (ex.testSeries || []).forEach((s: any) => {
          const pos = clean.indexOf(String(s.id));
          if (pos >= 0) s.displayOrder = pos + 1;
        });
      });
    }
    if (mysqlPool && clean.length) {
      try {
        const cases = clean.map(() => 'WHEN ? THEN ?').join(' ');
        const params: any[] = [];
        clean.forEach((id, i) => params.push(id, i + 1));
        await mysqlPool.query(
          `UPDATE TestSeries SET displayOrder = CASE id ${cases} ELSE displayOrder END WHERE id IN (${clean.map(() => '?').join(',')})`,
          [...params, ...clean]
        );
        return true;
      } catch (err) {
        console.error('[BackendDB] reorderTestSeries MySQL error:', err);
        return false;
      }
    }
    return true;
  }

  /** Deletes a series with its tests and packages. Throws, and deletes nothing, when students have paid for it. */
  public async deleteTestSeriesRecord(id: string): Promise<boolean> {
    let deleted = true;
    if (mysqlPool) {
      const conn = await mysqlPool.getConnection();
      try {
        await conn.beginTransaction();
        const [rows]: any = await conn.query(
          'SELECT id FROM TestSeries WHERE id = ? OR slug = ? UNION SELECT id FROM lms_courses WHERE id = ? OR slug = ?', [id, id, id, id]);
        const ids = rows.map((row: any) => row.id);
        deleted = ids.length > 0;
        if (deleted) {
          // An order opened in the last hour may still be paid
          const [[{ paid }]]: any = await conn.query(
            `SELECT COUNT(*) AS paid FROM orders WHERE series_id IN (?) AND net_amount > 0 AND (
               status IN ('PAID', 'PENDING', 'REFUNDED') OR (status = 'CREATED' AND created_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR))`, [ids]);
          if (paid > 0) {
            throw new Error(`Not deleted: this series has ${paid} paid or open order(s). Set it to Draft instead, then students no longer see it.`);
          }
          // What is left of the orders is free or was never paid. They would block the delete.
          await conn.query('DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE series_id IN (?))', [ids]);
          await conn.query('DELETE FROM orders WHERE series_id IN (?)', [ids]);
          await conn.query('DELETE FROM test_series_plans WHERE series_id IN (?)', [ids]);
          await conn.query('DELETE FROM test_series_materials WHERE seriesId IN (?)', [ids]);
          await conn.query('DELETE FROM lms_courses WHERE id IN (?)', [ids]);
          await conn.query('DELETE FROM TestSeries WHERE id IN (?)', [ids]);
        }
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    }

    if (this.localStore && Array.isArray(this.localStore.exams)) {
      this.localStore.exams.forEach((ex: any) => {
        if (Array.isArray(ex.testSeries)) {
          ex.testSeries = ex.testSeries.filter((s: any) => s.id !== id && s.slug !== id);
        }
      });
    }
    return deleted;
  }

  // BOOK ORDERS (FA PUBLICATIONS SALES & SHIPPING)
  public async saveBookOrder(data: any): Promise<BookOrder> {
    const id = data.id || `book-ord-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();
    const shipping = data.shippingAddress || data.shipping || {};
    
    const record: BookOrder = {
      id,
      orderId: data.orderId || data.razorpayOrderId || `ORD-PUB-${Date.now()}`,
      paymentId: data.paymentId || data.razorpayPaymentId || `PAY-${Date.now()}`,
      bookId: data.bookId || null,
      bookTitle: data.bookTitle || 'FA Publication Book',
      editionYear: data.editionYear || '2025-26 Edition',
      language: data.language || 'Bilingual',
      price: Number(data.price || data.amount || 0),
      deliveryFee: Number(data.deliveryFee || 0),
      totalAmount: Number(data.amount || data.totalAmount || 0),
      customerName: shipping.fullName || data.customerName || 'Aspirant',
      customerMobile: shipping.mobile || data.customerMobile || '',
      customerEmail: shipping.email || data.customerEmail || '',
      address: shipping.address || data.address || '',
      city: shipping.city || data.city || '',
      state: shipping.state || data.state || '',
      pincode: shipping.pincode || data.pincode || '',
      paymentStatus: data.paymentStatus || 'PAID',
      deliveryStatus: data.deliveryStatus || 'PROCESSING',
      courierName: data.courierName || '',
      trackingNumber: data.trackingNumber || '',
      notes: data.notes || '',
      createdAt: data.createdAt || now,
      updatedAt: now
    };

    if (mysqlPool) {
      try {
        await mysqlPool.query(
          `INSERT INTO book_orders (
            id, orderId, paymentId, bookId, bookTitle, editionYear, language, price, deliveryFee, totalAmount,
            customerName, customerMobile, customerEmail, address, city, state, pincode, paymentStatus, deliveryStatus, courierName, trackingNumber, notes, createdAt, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            paymentId = VALUES(paymentId),
            paymentStatus = VALUES(paymentStatus),
            deliveryStatus = VALUES(deliveryStatus),
            courierName = VALUES(courierName),
            trackingNumber = VALUES(trackingNumber),
            notes = VALUES(notes),
            updatedAt = VALUES(updatedAt)`,
          [
            record.id, record.orderId, record.paymentId, record.bookId, record.bookTitle, record.editionYear, record.language,
            record.price, record.deliveryFee, record.totalAmount, record.customerName, record.customerMobile, record.customerEmail,
            record.address, record.city, record.state, record.pincode, record.paymentStatus, record.deliveryStatus,
            record.courierName, record.trackingNumber, record.notes, record.createdAt, record.updatedAt
          ]
        );
      } catch (err) {
        console.error('[BackendDB] saveBookOrder MySQL error:', err);
        handlePoolDegrade(err);
      }
    }

    if (!this.localStore.bookOrders) this.localStore.bookOrders = [];
    const idx = this.localStore.bookOrders.findIndex((o: any) => o.id === id || o.orderId === record.orderId);
    if (idx >= 0) {
      this.localStore.bookOrders[idx] = record;
    } else {
      this.localStore.bookOrders.unshift(record);
    }
    this.saveLocalData();

    return record;
  }

  public async getBookOrders(statusFilter?: string): Promise<BookOrder[]> {
    if (mysqlPool) {
      try {
        let sql = 'SELECT * FROM book_orders';
        const params: any[] = [];
        if (statusFilter && statusFilter !== 'ALL') {
          sql += ' WHERE deliveryStatus = ? OR paymentStatus = ?';
          params.push(statusFilter, statusFilter);
        }
        sql += ' ORDER BY createdAt DESC';
        const [rows]: any = await mysqlPool.query(sql, params);
        if (Array.isArray(rows)) return rows as BookOrder[];
      } catch (err) {
        console.error('[BackendDB] getBookOrders MySQL error:', err);
        handlePoolDegrade(err);
      }
    }

    let list = this.localStore.bookOrders || [];
    if (statusFilter && statusFilter !== 'ALL') {
      list = list.filter((o: any) => o.deliveryStatus === statusFilter || o.paymentStatus === statusFilter);
    }
    return list;
  }

  public async updateBookOrder(id: string, updates: Record<string, any>): Promise<boolean> {
    const now = new Date().toISOString();
    if (mysqlPool) {
      try {
        const fields: string[] = [];
        const params: any[] = [];

        const allowedKeys = [
          'customerName', 'customerMobile', 'customerEmail', 'address', 'city', 'state', 'pincode',
          'bookTitle', 'language', 'price', 'deliveryFee', 'totalAmount',
          'paymentStatus', 'deliveryStatus', 'courierName', 'trackingNumber', 'notes'
        ];

        for (const key of allowedKeys) {
          if (updates[key] !== undefined) {
            fields.push(`${key} = ?`);
            params.push(updates[key]);
          }
        }

        if (fields.length > 0) {
          fields.push('updatedAt = ?');
          params.push(now);
          params.push(id, id);

          await mysqlPool.query(
            `UPDATE book_orders SET ${fields.join(', ')} WHERE id = ? OR orderId = ?`,
            params
          );
        }
      } catch (err) {
        console.error('[BackendDB] updateBookOrder MySQL error:', err);
        handlePoolDegrade(err);
      }
    }

    if (this.localStore.bookOrders) {
      const idx = this.localStore.bookOrders.findIndex((o: any) => o.id === id || o.orderId === id);
      if (idx >= 0) {
        this.localStore.bookOrders[idx] = {
          ...this.localStore.bookOrders[idx],
          ...updates,
          updatedAt: now
        };
        this.saveLocalData();
      }
    }
    return true;
  }

  public async updateBookOrderShipping(id: string, updates: { deliveryStatus?: string; courierName?: string; trackingNumber?: string; notes?: string }): Promise<boolean> {
    return this.updateBookOrder(id, updates);
  }

  public async deleteBookOrder(id: string): Promise<boolean> {
    let deletedInMySQL = false;
    if (mysqlPool) {
      try {
        const [res]: any = await mysqlPool.query('DELETE FROM book_orders WHERE id = ? OR orderId = ?', [id, id]);
        deletedInMySQL = res.affectedRows > 0;
      } catch (err) {
        console.error('[BackendDB] deleteBookOrder MySQL error:', err);
        handlePoolDegrade(err);
      }
    }

    if (this.localStore.bookOrders) {
      const idx = this.localStore.bookOrders.findIndex((o: any) => o.id === id || o.orderId === id);
      if (idx >= 0) {
        this.localStore.bookOrders.splice(idx, 1);
        this.saveLocalData();
        return true;
      }
    }
    return deletedInMySQL;
  }

  // ── Push Notifications & Announcements ───────────────────────────────────
  public async getNotifications(targetAudience?: string): Promise<AppNotification[]> {
    if (mysqlPool) {
      try {
        let sql = 'SELECT * FROM app_notifications';
        const params: any[] = [];
        if (targetAudience && targetAudience !== 'ALL') {
          sql += ' WHERE targetAudience = ? OR targetAudience = "ALL"';
          params.push(targetAudience);
        }
        sql += ' ORDER BY createdAt DESC';
        const [rows]: any = await mysqlPool.query(sql, params);
        if (Array.isArray(rows)) {
          return rows.map((r: any) => ({
            ...r,
            isOfferNotification: Boolean(r.isOfferNotification),
            isRead: Boolean(r.isRead)
          })) as AppNotification[];
        }
      } catch (err) {
        console.error('[BackendDB] getNotifications MySQL error:', err);
        handlePoolDegrade(err);
      }
    }

    let list = this.localStore.notifications || [];
    if (targetAudience && targetAudience !== 'ALL') {
      list = list.filter((n: any) => n.targetAudience === targetAudience || n.targetAudience === 'ALL');
    }
    return list;
  }

  public async createNotification(item: Partial<AppNotification>): Promise<AppNotification> {
    const id = item.id || `notif-${Date.now()}`;
    const now = new Date().toISOString();
    const record: AppNotification = {
      id,
      title: item.title || 'Announcement',
      message: item.message || '',
      targetAudience: item.targetAudience || 'ALL',
      courseId: item.courseId || undefined,
      actionUrl: item.actionUrl || '',
      imageUrl: item.imageUrl || '',
      isOfferNotification: Boolean(item.isOfferNotification),
      offerId: item.offerId || undefined,
      isRead: false,
      createdAt: now,
      scheduledAt: item.scheduledAt || now
    };

    if (mysqlPool) {
      try {
        await mysqlPool.query(
          `INSERT INTO app_notifications (id, title, message, targetAudience, courseId, actionUrl, imageUrl, isOfferNotification, offerId, isRead, createdAt, scheduledAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            record.id,
            record.title,
            record.message,
            record.targetAudience,
            record.courseId || null,
            record.actionUrl || null,
            record.imageUrl || null,
            record.isOfferNotification ? 1 : 0,
            record.offerId || null,
            0,
            record.createdAt,
            record.scheduledAt || record.createdAt
          ]
        );
      } catch (err) {
        console.error('[BackendDB] createNotification MySQL error:', err);
        handlePoolDegrade(err);
      }
    }

    if (!this.localStore.notifications) this.localStore.notifications = [];
    this.localStore.notifications.unshift(record);
    this.saveLocalData();
    return record;
  }

  public async deleteNotification(id: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM app_notifications WHERE id = ?', [id]);
      } catch (err) {
        console.error('[BackendDB] deleteNotification MySQL error:', err);
        handlePoolDegrade(err);
      }
    }
    if (this.localStore.notifications) {
      this.localStore.notifications = this.localStore.notifications.filter((n: any) => n.id !== id);
      this.saveLocalData();
    }
    return true;
  }

  // ── Offers, Discounts & Coupons System ───────────────────────────────────
  public async getOffers(activeOnly: boolean = false): Promise<OfferPromo[]> {
    if (mysqlPool) {
      try {
        let sql = 'SELECT * FROM offer_promos';
        if (activeOnly) {
          sql += ' WHERE isActive = 1';
        }
        sql += ' ORDER BY createdAt DESC';
        const [rows]: any = await mysqlPool.query(sql);
        if (Array.isArray(rows)) {
          return rows.map((r: any) => ({
            ...r,
            isActive: Boolean(r.isActive)
          })) as OfferPromo[];
        }
      } catch (err) {
        console.error('[BackendDB] getOffers MySQL error:', err);
        handlePoolDegrade(err);
      }
    }

    let list = this.localStore.offers || [];
    if (activeOnly) {
      list = list.filter((o: any) => o.isActive);
    }
    return list;
  }

  public async createOffer(item: Partial<OfferPromo>): Promise<OfferPromo> {
    const id = item.id || `offer-${Date.now()}`;
    const code = (item.code || `SAVE${Math.floor(Math.random() * 90 + 10)}`).toUpperCase().trim();
    const now = new Date().toISOString();
    const record: OfferPromo = {
      id,
      code,
      title: item.title || 'Special Discount',
      description: item.description || '',
      discountType: item.discountType || 'PERCENT',
      discountValue: Number(item.discountValue || 10),
      bannerUrl: item.bannerUrl || '',
      applicableTo: item.applicableTo || 'ALL',
      targetCourseId: item.targetCourseId || undefined,
      minOrderAmount: Number(item.minOrderAmount || 0),
      maxDiscount: Number(item.maxDiscount || 0),
      startDate: item.startDate || now.split('T')[0],
      endDate: item.endDate || undefined,
      isActive: item.isActive !== undefined ? Boolean(item.isActive) : true,
      usageCount: 0,
      createdAt: now
    };

    if (mysqlPool) {
      try {
        await mysqlPool.query(
          `INSERT INTO offer_promos (id, code, title, description, discountType, discountValue, bannerUrl, applicableTo, targetCourseId, minOrderAmount, maxDiscount, startDate, endDate, isActive, usageCount, createdAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             title = VALUES(title),
             description = VALUES(description),
             discountType = VALUES(discountType),
             discountValue = VALUES(discountValue),
             bannerUrl = VALUES(bannerUrl),
             applicableTo = VALUES(applicableTo),
             targetCourseId = VALUES(targetCourseId),
             minOrderAmount = VALUES(minOrderAmount),
             maxDiscount = VALUES(maxDiscount),
             startDate = VALUES(startDate),
             endDate = VALUES(endDate),
             isActive = VALUES(isActive)`,
          [
            record.id,
            record.code,
            record.title,
            record.description,
            record.discountType,
            record.discountValue,
            record.bannerUrl || null,
            record.applicableTo,
            record.targetCourseId || null,
            record.minOrderAmount,
            record.maxDiscount,
            record.startDate || null,
            record.endDate || null,
            record.isActive ? 1 : 0,
            0,
            record.createdAt
          ]
        );
      } catch (err) {
        console.error('[BackendDB] createOffer MySQL error:', err);
        handlePoolDegrade(err);
      }
    }

    if (!this.localStore.offers) this.localStore.offers = [];
    const existingIdx = this.localStore.offers.findIndex((o: any) => o.id === record.id || o.code === record.code);
    if (existingIdx >= 0) {
      this.localStore.offers[existingIdx] = record;
    } else {
      this.localStore.offers.unshift(record);
    }
    this.saveLocalData();
    return record;
  }

  public async updateOffer(id: string, updates: Partial<OfferPromo>): Promise<boolean> {
    if (mysqlPool) {
      try {
        const fields: string[] = [];
        const params: any[] = [];
        const allowed = ['code', 'title', 'description', 'discountType', 'discountValue', 'bannerUrl', 'applicableTo', 'targetCourseId', 'minOrderAmount', 'maxDiscount', 'startDate', 'endDate', 'isActive'];
        for (const key of allowed) {
          if ((updates as any)[key] !== undefined) {
            fields.push(`${key} = ?`);
            params.push((updates as any)[key]);
          }
        }
        if (fields.length > 0) {
          params.push(id);
          await mysqlPool.query(`UPDATE offer_promos SET ${fields.join(', ')} WHERE id = ?`, params);
        }
      } catch (err) {
        console.error('[BackendDB] updateOffer MySQL error:', err);
        handlePoolDegrade(err);
      }
    }

    if (this.localStore.offers) {
      const idx = this.localStore.offers.findIndex((o: any) => o.id === id);
      if (idx >= 0) {
        this.localStore.offers[idx] = { ...this.localStore.offers[idx], ...updates };
        this.saveLocalData();
      }
    }
    return true;
  }

  public async deleteOffer(id: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM offer_promos WHERE id = ?', [id]);
      } catch (err) {
        console.error('[BackendDB] deleteOffer MySQL error:', err);
        handlePoolDegrade(err);
      }
    }
    if (this.localStore.offers) {
      this.localStore.offers = this.localStore.offers.filter((o: any) => o.id !== id);
      this.saveLocalData();
    }
    return true;
  }

  public async validateCouponCode(code: string, cartAmount: number, itemType: string = 'COURSES', itemId?: string): Promise<{ valid: boolean; discountAmount: number; finalAmount: number; message: string; offer?: OfferPromo }> {
    const cleanCode = (code || '').trim().toUpperCase();
    const offers = await this.getOffers(true);
    const offer = offers.find(o => o.code === cleanCode && o.isActive);

    if (!offer) {
      return { valid: false, discountAmount: 0, finalAmount: cartAmount, message: 'Invalid or expired coupon code' };
    }

    // Check expiration date (support endDate and expiryDate)
    const expiry = offer.endDate || (offer as any).expiryDate;
    if (expiry) {
      const now = new Date().toISOString().split('T')[0];
      if (now > expiry) {
        return { valid: false, discountAmount: 0, finalAmount: cartAmount, message: 'This coupon has expired' };
      }
    }

    // Check usage limits if configured
    const usageLimit = (offer as any).usageLimit || 0;
    const usageCount = (offer as any).usageCount || (offer as any).usedCount || 0;
    if (usageLimit > 0 && usageCount >= usageLimit) {
      return { valid: false, discountAmount: 0, finalAmount: cartAmount, message: 'This coupon usage limit has been reached' };
    }

    // Check minimum order amount
    if (offer.minOrderAmount && cartAmount < offer.minOrderAmount) {
      return { valid: false, discountAmount: 0, finalAmount: cartAmount, message: `Minimum order amount of ₹${offer.minOrderAmount} required` };
    }

    // Check applicability ('ALL' or matching itemType)
    if (offer.applicableTo !== 'ALL' && offer.applicableTo !== itemType) {
      return { valid: false, discountAmount: 0, finalAmount: cartAmount, message: `Coupon applicable only on ${offer.applicableTo}` };
    }

    if (offer.targetCourseId && itemId && offer.targetCourseId !== itemId) {
      return { valid: false, discountAmount: 0, finalAmount: cartAmount, message: 'Coupon not valid for this specific program' };
    }

    let discount = 0;
    const isPercent = offer.discountType === 'PERCENT' || (offer.discountType as any) === 'PERCENTAGE';
    const maxCap = offer.maxDiscount || (offer as any).maxDiscountAmount || 0;

    if (isPercent) {
      discount = Math.round((cartAmount * Number(offer.discountValue || 0)) / 100);
      if (maxCap > 0 && discount > maxCap) {
        discount = maxCap;
      }
    } else {
      discount = Number(offer.discountValue || 0);
    }

    if (discount > cartAmount) discount = cartAmount;
    const finalAmount = Math.max(0, cartAmount - discount);

    return {
      valid: true,
      discountAmount: discount,
      finalAmount,
      message: `Coupon applied successfully! You saved ₹${discount}`,
      offer
    };
  }

  public async saveExamRecord(item: any): Promise<any> {
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          `UPDATE Exam SET 
            name = ?,
            code = ?,
            logoUrl = ?,
            description = ?,
            hasStages = ?,
            displayOrder = ?,
            updatedAt = NOW()
           WHERE id = ? OR slug = ? OR code = ?`,
          [
            item.name, item.code, item.logoUrl || null, item.description || null,
            item.hasStages ? 1 : 0, Number(item.displayOrder) || 1,
            item.id, item.slug || item.id, item.code || item.id
          ]
        );
        return item;
      } catch (err) {
        console.error('[BackendDB] saveExamRecord MySQL error:', err);
      }
    }
    // Update local store fallback
    if (this.localStore.exams) {
      const ex = this.localStore.exams.find((e: any) => e.id === item.id || e.slug === item.slug || e.code === item.code);
      if (ex) {
        ex.logoUrl = item.logoUrl;
        if (item.name) ex.name = item.name;
        if (item.code) ex.code = item.code;
        if (item.description) ex.description = item.description;
      }
    }
    return item;
  }

  private seedInitialExamsStore() {
    this.localStore.exams = [
      {
        id: 'exam-bpsc',
        name: 'BPSC',
        code: 'BPSC',
        slug: 'bpsc',
        description: 'Bihar Public Service Commission Civil Services Examination',
        hasStages: true,
        displayOrder: 1,
        isActive: true,
        stages: [
          { id: 'stage-bpsc-prelims', examId: 'exam-bpsc', name: 'Prelims', slug: 'prelims', sortOrder: 1, isActive: true },
          { id: 'stage-bpsc-mains', examId: 'exam-bpsc', name: 'Mains', slug: 'mains', sortOrder: 2, isActive: true }
        ],
        testSeries: [
          {
            id: 'bpsc-71st-prelims-mock-vault',
            examId: 'exam-bpsc',
            stageId: 'stage-bpsc-prelims',
            title: '71st All India Standard Test Series 2025-26',
            slug: 'bpsc-71st-prelims-mock-vault',
            category: 'Prelims',
            language: 'Bilingual (Hindi & English)',
            status: 'active',
            price: 4999,
            discountedPrice: 2499,
            totalTests: 45,
            totalQuestions: 6750,
            duration: '6 Months Validity',
            description: 'Comprehensive 45-Test Series engineered strictly according to the latest BPSC micro-pattern.',
            highlights: ['20 Micro Sectional Tests', '10 Bihar Special Exclusive Mock Tests', '15 Full Length Grand Mock Papers'],
            syllabus: [{ subject: 'General Studies & Bihar Special', topics: ['History of Bihar', 'Geography & Polity'] }],
            faq: [{ q: 'Can I attempt tests anytime?', a: 'Yes, tests are accessible 24/7 once unlocked.' }],
            isPublished: true,
            displayOrder: 1
          },
          {
            id: 'bpsc-70th-mains-evaluator-workbench',
            examId: 'exam-bpsc',
            stageId: 'stage-bpsc-mains',
            title: '70th Daily Answer Evaluation & Grand Mock Series',
            slug: 'bpsc-70th-mains-evaluator-workbench',
            category: 'Mains',
            language: 'Bilingual (Hindi & English)',
            status: 'active',
            price: 8999,
            discountedPrice: 4499,
            totalTests: 24,
            totalQuestions: 192,
            duration: 'Until Mains Exam',
            description: 'Expert evaluation by selected BPSC officers within 48 hours for GS Paper I, GS Paper II, Essay paper.',
            highlights: ['8 Full Length GS Paper I Mocks', '8 Full Length GS Paper II Mocks', '4 Dedicated Essay Paper Mocks'],
            syllabus: [{ subject: 'GS Paper I & II', topics: ['Modern History & Culture', 'Polity & Economy'] }],
            faq: [{ q: 'How do I submit answers?', a: 'Upload photos/scans of handwritten answer sheets.' }],
            isPublished: true,
            displayOrder: 2
          }
        ]
      },
      {
        id: 'exam-appsc',
        name: 'APPSC',
        code: 'APPSC',
        slug: 'appsc',
        description: 'Arunachal Pradesh Public Service Commission Combined Competitive Examination',
        hasStages: true,
        displayOrder: 2,
        isActive: true,
        stages: [
          { id: 'stage-appsc-prelims', examId: 'exam-appsc', name: 'Prelims', slug: 'prelims', sortOrder: 1, isActive: true },
          { id: 'stage-appsc-mains', examId: 'exam-appsc', name: 'Mains', slug: 'mains', sortOrder: 2, isActive: true }
        ],
        testSeries: [
          {
            id: 'appsc-cee-prelims-standard',
            examId: 'exam-appsc',
            stageId: 'stage-appsc-prelims',
            title: 'CEE Prelims GS & CSAT Standard Mock Series',
            slug: 'appsc-cee-prelims-standard',
            category: 'Prelims',
            language: 'English',
            status: 'active',
            price: 3999,
            discountedPrice: 1999,
            totalTests: 25,
            totalQuestions: 3750,
            duration: '6 Months Validity',
            description: 'Targeted test series for APPSC CEE General Studies Paper I and CSAT Paper II.',
            highlights: ['15 Sectional Tests', '10 Full Length Mock Papers', 'State Specific GS Special Modules'],
            syllabus: [{ subject: 'General Studies Paper I', topics: ['History & Geography of Arunachal Pradesh', 'Indian Polity'] }],
            faq: [{ q: 'Are video solutions provided?', a: 'Yes, detailed solution booklets are provided.' }],
            isPublished: true,
            displayOrder: 1
          }
        ]
      },
      {
        id: 'exam-apssb',
        name: 'APSSB',
        code: 'APSSB',
        slug: 'apssb',
        description: 'Arunachal Pradesh Staff Selection Board Combined Examinations',
        hasStages: false,
        displayOrder: 3,
        isActive: true,
        stages: [],
        testSeries: [
          {
            id: 'apssb-combined-mock-vault',
            examId: 'exam-apssb',
            stageId: null,
            title: 'General Combined Recruitment Practice Series 2025',
            slug: 'apssb-combined-mock-vault',
            category: null,
            language: 'English',
            status: 'active',
            price: 1999,
            discountedPrice: 999,
            totalTests: 30,
            totalQuestions: 4500,
            duration: '1 Year Validity',
            description: 'Comprehensive practice tests for APSSB CGL, CHSL, and General Officers competitive exams.',
            highlights: ['Full Mock Tests', 'General Knowledge & English Language Practice', 'Instant Automated CBT Scorecard'],
            syllabus: [{ subject: 'General Knowledge & English', topics: ['General Awareness', 'Basic Mathematics & Reasoning'] }],
            faq: [{ q: 'Is this test series bilingual?', a: 'Tests are in English medium.' }],
            isPublished: true,
            displayOrder: 1
          }
        ]
      }
    ];
  }

  // CURRENT AFFAIRS
  public async getCurrentAffairs(): Promise<CurrentAffairArticle[]> {
    if (mysqlPool) {
      try {
        const [rows] = await mysqlPool.query('SELECT * FROM current_affairs');
        return rows as CurrentAffairArticle[];
      } catch (err) {
        console.error('MySQL query error:', err);
      }
    }
    return this.localStore.currentAffairs;
  }

  public async createCurrentAffair(item: CurrentAffairArticle): Promise<CurrentAffairArticle> {
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO current_affairs (id, title, category, publishDate, summary, content, relevance, context, analysis, wayForward, practiceQuestion) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            item.id, item.title, item.category, item.publishDate, item.summary, item.content,
            item.relevance ?? null, item.context ?? null, item.analysis ?? null, item.wayForward ?? null, item.practiceQuestion ?? null
          ]
        );
        return item;
      } catch (err) {
        console.error('MySQL insert error:', err);
      }
    }
    this.localStore.currentAffairs.unshift(item);
    this.saveLocalData();
    return item;
  }

  public async updateCurrentAffair(id: string, updated: CurrentAffairArticle): Promise<boolean> {
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query(
          'UPDATE current_affairs SET title = ?, category = ?, publishDate = ?, summary = ?, content = ?, relevance = ?, context = ?, analysis = ?, wayForward = ?, practiceQuestion = ? WHERE id = ?',
          [
            updated.title, updated.category, updated.publishDate, updated.summary, updated.content,
            updated.relevance ?? null, updated.context ?? null, updated.analysis ?? null, updated.wayForward ?? null, updated.practiceQuestion ?? null, id
          ]
        );
        return result.affectedRows > 0;
      } catch (err) {
        console.error('MySQL update error:', err);
      }
    }
    const idx = this.localStore.currentAffairs.findIndex(c => c.id === id);
    if (idx >= 0) {
      this.localStore.currentAffairs[idx] = updated;
      this.saveLocalData();
      return true;
    }
    return false;
  }

  public async deleteCurrentAffair(id: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query('DELETE FROM current_affairs WHERE id = ?', [id]);
        return result.affectedRows > 0;
      } catch (err) {
        console.error('MySQL delete error:', err);
      }
    }
    const idx = this.localStore.currentAffairs.findIndex(c => c.id === id);
    if (idx >= 0) {
      this.localStore.currentAffairs.splice(idx, 1);
      this.saveLocalData();
      return true;
    }
    return false;
  }

  // DYNAMIC CURRENT AFFAIRS SYSTEM METHODS
  private editionsCache: { data: DynamicCurrentAffairEdition[]; timestamp: number; includeDrafts: boolean } | null = null;

  public async getDynamicCurrentAffairsEditions(includeDrafts: boolean = false): Promise<DynamicCurrentAffairEdition[]> {
    if (this.editionsCache && this.editionsCache.includeDrafts === includeDrafts && (Date.now() - this.editionsCache.timestamp < 60000)) {
      return this.editionsCache.data;
    }

    let resultEditions: DynamicCurrentAffairEdition[] = [];

    if (mysqlPool) {
      try {
        // 1. Fetch all editions in one query
        const [editionsRows]: any = await mysqlPool.query('SELECT * FROM current_affair_editions ORDER BY publishDate DESC');
        if (!editionsRows || editionsRows.length === 0) {
          resultEditions = [];
        } else {
          const statusFilter = includeDrafts ? '' : "AND publishStatus = 'PUBLISHED'";
          const editionIds = editionsRows.map((e: any) => e.id);

          // 2. Bulk-fetch ALL articles for all editions in ONE query
          const [allArticlesRows]: any = await mysqlPool.query(
            `SELECT * FROM current_affair_articles WHERE editionId IN (?) ${statusFilter} ORDER BY createdAt DESC`,
            [editionIds]
          );

          if (!allArticlesRows || allArticlesRows.length === 0) {
            resultEditions = editionsRows.map((edRow: any) => ({ ...edRow, articles: [] }));
          } else {
            const articleIds = allArticlesRows.map((a: any) => a.id);
            const seoIds = allArticlesRows.map((a: any) => a.seoId).filter(Boolean);

            // 3. Bulk-fetch ALL related data in parallel (5 queries total instead of N*5)
            const [seoRowsAll, subRowsAll, exRowsAll, tagRowsAll, medRowsAll]: any[] = await Promise.all([
              seoIds.length > 0
                ? mysqlPool.query('SELECT * FROM current_affair_seo WHERE id IN (?)', [seoIds]).then(([r]: any) => r)
                : Promise.resolve([]),
              mysqlPool.query(
                'SELECT asub.articleId, s.name FROM current_affair_subjects s JOIN current_affair_article_subjects asub ON s.id = asub.subjectId WHERE asub.articleId IN (?)',
                [articleIds]
              ).then(([r]: any) => r),
              mysqlPool.query(
                'SELECT aex.articleId, e.name FROM current_affair_exams e JOIN current_affair_article_exams aex ON e.id = aex.examId WHERE aex.articleId IN (?)',
                [articleIds]
              ).then(([r]: any) => r),
              mysqlPool.query(
                'SELECT atg.articleId, t.name FROM current_affair_tags t JOIN current_affair_article_tags atg ON t.id = atg.tagId WHERE atg.articleId IN (?)',
                [articleIds]
              ).then(([r]: any) => r),
              mysqlPool.query(
                'SELECT articleId, type, url FROM current_affair_media WHERE articleId IN (?)',
                [articleIds]
              ).then(([r]: any) => r)
            ]);

            // 4. Build lookup maps for O(1) access
            const seoMap = new Map((seoRowsAll as any[]).map((s: any) => [s.id, s]));
            const subMap = new Map<string, string[]>();
            const exMap = new Map<string, string[]>();
            const tagMap = new Map<string, string[]>();
            const medMap = new Map<string, { type: string; url: string }[]>();

            for (const row of (subRowsAll as any[])) {
              if (!subMap.has(row.articleId)) subMap.set(row.articleId, []);
              subMap.get(row.articleId)!.push(row.name);
            }
            for (const row of (exRowsAll as any[])) {
              if (!exMap.has(row.articleId)) exMap.set(row.articleId, []);
              exMap.get(row.articleId)!.push(row.name);
            }
            for (const row of (tagRowsAll as any[])) {
              if (!tagMap.has(row.articleId)) tagMap.set(row.articleId, []);
              tagMap.get(row.articleId)!.push(row.name);
            }
            for (const row of (medRowsAll as any[])) {
              if (!medMap.has(row.articleId)) medMap.set(row.articleId, []);
              medMap.get(row.articleId)!.push({ type: row.type, url: row.url });
            }

            // 5. Group articles by editionId using lookup maps
            const articlesByEdition = new Map<string, DynamicCurrentAffairArticle[]>();
            for (const artRow of (allArticlesRows as any[])) {
              const articleData: DynamicCurrentAffairArticle = {
                ...artRow,
                title: artRow.title || artRow.title_hi || '',
                summary: artRow.summary || artRow.summary_hi || '',
                title_hi: artRow.title_hi || artRow.title || '',
                summary_hi: artRow.summary_hi || artRow.summary || '',
                seo: artRow.seoId ? (seoMap.get(artRow.seoId) || {}) : {},
                media: medMap.get(artRow.id) || [],
                subjects: subMap.get(artRow.id) || [],
                exams: exMap.get(artRow.id) || [],
                tags: tagMap.get(artRow.id) || []
              };
              if (!articlesByEdition.has(artRow.editionId)) articlesByEdition.set(artRow.editionId, []);
              articlesByEdition.get(artRow.editionId)!.push(articleData);
            }

            // 6. Assemble final editions
            resultEditions = editionsRows.map((edRow: any) => ({
              ...edRow,
              articles: articlesByEdition.get(edRow.id) || []
            }));
          }
        }
      } catch (err) {
        console.error('[BackendDB] getDynamicCurrentAffairsEditions error:', err);
      }
    } else {
      // Local Store Fallback
      const storeEditions = (this.localStore.dynamicCurrentAffairEditions || []).filter(ed => ed && (ed.id || ed.publishDate));
      if (includeDrafts) {
        resultEditions = storeEditions;
      } else {
        resultEditions = storeEditions.map(ed => ({
          ...ed,
          articles: (ed.articles || []).filter(a => a.publishStatus === 'PUBLISHED')
        }));
      }
    }

    // A day with nothing published yet must not be announced (date, summary) or opened as the latest edition
    if (!includeDrafts) resultEditions = resultEditions.filter(ed => (ed.articles || []).length > 0);

    let slugRows: { id: string; slug: string }[] = [];
    if (mysqlPool) {
      try {
        [slugRows] = (await mysqlPool.query('SELECT id, slug FROM current_affair_articles ORDER BY createdAt, id')) as any;
      } catch (err) {
        console.error('[BackendDB] article slugs query error:', err);
      }
    } else {
      slugRows = this.localArticlesOldestFirst();
    }
    const publicSlugs = publicArticleSlugs(slugRows);
    // Saved slugs first, shown slugs second: a shown slug never belongs to two articles
    this.articleIdBySlug = new Map([...slugRows.map(r => [r.slug, r.id] as const), ...Array.from(publicSlugs, ([id, slug]) => [slug, id] as const)]);
    resultEditions = resultEditions.map(ed => ({
      ...ed,
      // "Place in News" then "Also in News" always close the day's list (they are written last, so newest-first would put them on top)
      articles: placesInNewsLast((ed.articles || []).map(a => hideCoachingSources({ ...a, slug: publicSlugs.get(a.id) || a.slug })))
    }));

    this.editionsCache = { data: resultEditions, timestamp: Date.now(), includeDrafts };
    return resultEditions;
  }

  /** Finds an article by any slug it has had, so links shared before slugs were shortened still open. */
  private articleIdBySlug = new Map<string, string>();

  private localArticlesOldestFirst(): DynamicCurrentAffairArticle[] {
    return (this.localStore.dynamicCurrentAffairEditions || [])
      .flatMap(ed => ed?.articles || [])
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || a.id.localeCompare(b.id));
  }

  public async getDynamicCurrentAffairsEditionByDate(date: string, includeDrafts: boolean = false): Promise<DynamicCurrentAffairEdition | null> {
    const editions = await this.getDynamicCurrentAffairsEditions(includeDrafts);
    return editions.find(e => e.publishDate === date) || null;
  }

  public async getDynamicCurrentAffairArticle(slug: string, includeDrafts: boolean = false): Promise<DynamicCurrentAffairArticle | null> {
    const editions = await this.getDynamicCurrentAffairsEditions(includeDrafts);
    const articleId = this.articleIdBySlug.get(slug) || this.articleIdBySlug.get(shortenSlug(slug)) || slug;
    for (const ed of editions) {
      const found = (ed.articles || []).find(a => a.id === articleId);
      if (found) return found;
    }
    return null;
  }

  public async createOrUpdateDynamicCurrentAffairEdition(edition: DynamicCurrentAffairEdition): Promise<boolean> {
    const timestamp = new Date().toISOString();
    let edId = edition.id;
    const edDate = edition.publishDate; // YYYY-MM-DD
    
    if (mysqlPool) {
      let attempt = 0;
      const maxAttempts = 5;
      while (attempt < maxAttempts) {
        attempt++;
        const conn = await mysqlPool.getConnection();
        try {
          await conn.query('SET SESSION innodb_lock_wait_timeout = 15');
          await conn.beginTransaction();
          
          // 1. Resolve exact edition ID to ensure foreign key constraint integrity
          const edSummary = edition.summary || edition.summary_hi || null;
          const edTitleHi = edition.title_hi || edition.title || null;
          const edSummaryHi = edition.summary_hi || edition.summary || null;
          const edPublishTarget = edition.publish_target || 'both';

          // An edition being edited (known id) may have had its date changed in the admin.
          const [ownRows]: any = edId ? await conn.query('SELECT id, publishDate FROM current_affair_editions WHERE id = ?', [edId]) : [[]];
          const own = ownRows && ownRows.length > 0 ? ownRows[0] : null;
          const [dateRows]: any = await conn.query('SELECT id, summary, title_hi, summary_hi, publish_target FROM current_affair_editions WHERE publishDate = ? AND id <> ?', [edDate, edId || '']);
          const otherAtDate = dateRows && dateRows.length > 0 ? dateRows[0] : null;

          if (own && String(own.publishDate).slice(0, 10) !== edDate) {
            if (otherAtDate) {
              // That date already has an edition: move this edition's articles into it
              await conn.query('UPDATE current_affair_articles SET editionId = ?, publishedDate = ? WHERE editionId = ?', [otherAtDate.id, edDate, own.id]);
              await conn.query('DELETE FROM current_affair_editions WHERE id = ?', [own.id]);
              edId = otherAtDate.id;
            } else {
              await conn.query('UPDATE current_affair_editions SET publishDate = ? WHERE id = ?', [edDate, own.id]);
              await conn.query('UPDATE current_affair_articles SET publishedDate = ? WHERE editionId = ?', [edDate, own.id]);
            }
          }

          const existingId = own && !(otherAtDate && String(own.publishDate).slice(0, 10) !== edDate) ? own.id : otherAtDate?.id;
          if (existingId) {
            edId = existingId;
            const details = otherAtDate && existingId === otherAtDate.id
              ? detailsForExistingDate(otherAtDate, edition, Boolean(own))
              : { summary: edSummary, title_hi: edTitleHi, summary_hi: edSummaryHi, publish_target: edPublishTarget };
            await conn.query(
              'UPDATE current_affair_editions SET summary = ?, title_hi = ?, summary_hi = ?, publish_target = ?, updatedAt = ? WHERE id = ?',
              [details.summary, details.title_hi, details.summary_hi, details.publish_target, timestamp, edId]
            );
          } else {
            edId = edId || `edition-${Date.now()}`;
            await conn.query(
              'INSERT INTO current_affair_editions (id, publishDate, summary, title_hi, summary_hi, publish_target, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
              [edId, edDate, edSummary, edTitleHi, edSummaryHi, edPublishTarget, timestamp, timestamp]
            );
          }
          
          if (edition.articles) {
            // Upsert only. Articles missing from the incoming list are NOT deleted here:
            // a stale admin copy, a "new" edition for an existing date, or an AI auto-draft
            // used to wipe every other article of that day. Removing an article goes through
            // DELETE /api/admin/dynamic-current-affairs/article/:id instead.
            const savedIds = new Set<string>();
            const [slugRows]: any = await conn.query('SELECT id, slug FROM current_affair_articles ORDER BY createdAt, id');
            const publicSlugs = publicArticleSlugs(slugRows);
            for (const art of edition.articles) {
              let artId = art.id || `art-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
              const finalTitle = (art.title || art.title_hi || 'Current Affairs Article').trim();
              const finalSummary = (art.summary || art.summary_hi || '').trim();
              const finalContent = art.content || art.content_hi || null;
              const finalTitleHi = (art.title_hi || art.title || finalTitle).trim();
              const finalSummaryHi = (art.summary_hi || art.summary || finalSummary).trim();
              const finalContentHi = art.content_hi || art.content || null;
              const finalPublishTarget = art.publish_target || edPublishTarget || 'both';
              const finalLanguage = art.language || (art.title_hi && !art.title ? 'hi' : 'en');

              const requestedSlug = requestedArticleSlug(art.slug, finalTitle);

              // Find the row this article should update: by id, or (re-import of the same day) the same
              // headline already in this edition. A matching slug alone is never enough to overwrite a row.
              const [idRows]: any = await conn.query('SELECT id, slug FROM current_affair_articles WHERE id = ?', [artId]);
              let existingRow = idRows[0] || null;
              let isReimport = false;
              if (!existingRow) {
                const [dayRows]: any = await conn.query(
                  'SELECT id, slug, title, title_hi, publishStatus FROM current_affair_articles WHERE editionId = ?',
                  [edId]
                );
                const match = dayRows.find((row: any) => shortenSlug(row.slug) === requestedSlug && !savedIds.has(row.id) && isSameHeadline(row, { title: finalTitle, title_hi: finalTitleHi }));
                if (match) {
                  existingRow = match;
                  isReimport = true;
                  artId = existingRow.id;
                }
              }
              savedIds.add(artId);
              // Imports arrive as drafts; importing a story again must not take the live one offline
              const publishStatus = isReimport && existingRow.publishStatus === 'PUBLISHED' ? 'PUBLISHED' : (art.publishStatus || 'DRAFT');

              // A saved article keeps its slug (links stay valid) unless a new one was asked for
              const keepSlug = existingRow && (!art.slug || isReimport || art.slug === existingRow.slug || art.slug === publicSlugs.get(artId));
              const artSlug: string = keepSlug ? existingRow.slug : await uniqueArticleSlug(requestedSlug, async (slug) => {
                for (const [id, shown] of publicSlugs) if (shown === slug && id !== artId) return true;
                const [taken]: any = await conn.query('SELECT id FROM current_affair_articles WHERE slug = ? AND id <> ? LIMIT 1', [slug, artId]);
                return taken.length > 0;
              });
              
              // 2. SEO
              let seoId = null;
              if (art.seo) {
                seoId = art.seo.id || `seo-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
                await conn.query(
                  'INSERT INTO current_affair_seo (id, canonicalUrl, seoTitle, seoDescription, seoKeywords) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE canonicalUrl = ?, seoTitle = ?, seoDescription = ?, seoKeywords = ?',
                  [seoId, art.seo.canonicalUrl ?? null, art.seo.seoTitle ?? null, art.seo.seoDescription ?? null, art.seo.seoKeywords ?? null, art.seo.canonicalUrl ?? null, art.seo.seoTitle ?? null, art.seo.seoDescription ?? null, art.seo.seoKeywords ?? null]
                );
              }
              
              // 3. Article. Plain UPDATE or INSERT: ON DUPLICATE KEY UPDATE also fires on the unique slug,
              // which silently replaced a different, older article.
              const articleFields: [string, any][] = [
                ['slug', artSlug], ['title', finalTitle], ['summary', finalSummary], ['category', art.category || 'NATIONAL'],
                ['publishStatus', publishStatus], ['publishedDate', edDate], ['readingTime', art.readingTime || '5 min read'], ['importance', art.importance || 'MEDIUM'],
                ['whyInNews', art.whyInNews ?? null], ['context', art.context ?? null], ['background', art.background ?? null],
                ['keyHighlights', art.keyHighlights ?? null], ['importantFacts', art.importantFacts ?? null], ['examRelevance', art.examRelevance ?? null],
                ['previousContext', art.previousContext ?? null], ['wayForward', art.wayForward ?? null], ['keyTakeaways', art.keyTakeaways ?? null],
                ['editionId', edId], ['seoId', seoId], ['content', finalContent], ['title_hi', finalTitleHi], ['summary_hi', finalSummaryHi],
                ['content_hi', finalContentHi], ['publish_target', finalPublishTarget], ['language', finalLanguage], ['updatedAt', timestamp]
              ];
              if (existingRow) {
                await conn.query(
                  `UPDATE current_affair_articles SET ${articleFields.map(([col]) => `${col} = ?`).join(', ')} WHERE id = ?`,
                  [...articleFields.map(([, value]) => value), artId]
                );
              } else {
                await conn.query(
                  `INSERT INTO current_affair_articles (id, createdAt, ${articleFields.map(([col]) => col).join(', ')}) VALUES (?, ?, ${articleFields.map(() => '?').join(', ')})`,
                  [artId, timestamp, ...articleFields.map(([, value]) => value)]
                );
              }
              
              // Clear joins. A re-import without tags or a cover keeps the ones already saved.
              if (!isReimport || art.subjects?.length) await conn.query('DELETE FROM current_affair_article_subjects WHERE articleId = ?', [artId]);
              if (!isReimport || art.exams?.length) await conn.query('DELETE FROM current_affair_article_exams WHERE articleId = ?', [artId]);
              if (!isReimport || art.tags?.length) await conn.query('DELETE FROM current_affair_article_tags WHERE articleId = ?', [artId]);
              if (!isReimport || art.media?.length) await conn.query('DELETE FROM current_affair_media WHERE articleId = ?', [artId]);
              
              // Re-insert subjects
              if (art.subjects) {
                for (const subName of art.subjects) {
                  const subId = `sub-${subName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
                  await conn.query('INSERT IGNORE INTO current_affair_subjects (id, name) VALUES (?, ?)', [subId, subName]);
                  await conn.query('INSERT IGNORE INTO current_affair_article_subjects (articleId, subjectId) VALUES (?, ?)', [artId, subId]);
                }
              }
              
              // Re-insert exams
              if (art.exams) {
                for (const exName of art.exams) {
                  const exId = `ex-${exName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
                  await conn.query('INSERT IGNORE INTO current_affair_exams (id, name) VALUES (?, ?)', [exId, exName]);
                  await conn.query('INSERT IGNORE INTO current_affair_article_exams (articleId, examId) VALUES (?, ?)', [artId, exId]);
                }
              }
              
              // Re-insert tags
              if (art.tags) {
                for (const tagName of art.tags) {
                  const tagId = `tag-${tagName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
                  await conn.query('INSERT IGNORE INTO current_affair_tags (id, name) VALUES (?, ?)', [tagId, tagName]);
                  await conn.query('INSERT IGNORE INTO current_affair_article_tags (articleId, tagId) VALUES (?, ?)', [artId, tagId]);
                }
              }
              
              // Re-insert media
              if (art.media) {
                for (const med of art.media) {
                  const medId = med.id || `med-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
                  await conn.query('INSERT INTO current_affair_media (id, type, url, articleId) VALUES (?, ?, ?, ?)', [medId, med.type, med.url, artId]);
                }
              }
            }
          }
          
          await conn.commit();
          try { conn.release(); } catch (_) {}
          this.editionsCache = null;
          return true;
        } catch (err: any) {
          try { await conn.rollback(); } catch (_) {}
          try { conn.release(); } catch (_) {}
          const isLockWait = err.code === 'ER_LOCK_WAIT_TIMEOUT' || err.errno === 1205 || err.errno === 1213 || err.code === 'ER_LOCK_DEADLOCK';
          // Two saves picked the same free slug at once: run again so the second one gets its own
          const isSlugRace = err.code === 'ER_DUP_ENTRY' && /slug/.test(err.sqlMessage || '');
          if (attempt < maxAttempts && (isLockWait || isSlugRace)) {
            const backoff = Math.floor(attempt * 400 + Math.random() * 300);
            await new Promise(r => setTimeout(r, backoff));
            continue;
          }
          if (!isLockWait) {
            console.error('[BackendDB] createOrUpdateDynamicCurrentAffairEdition error:', err);
          }
          return false;
        }
      }
    }
    
    // Local fallback
    if (!this.localStore.dynamicCurrentAffairEditions) this.localStore.dynamicCurrentAffairEditions = [];
    const editions = this.localStore.dynamicCurrentAffairEditions;
    
    // Date changed on an existing edition: move it, or merge its articles into that date's edition
    const ownIdx = edId ? editions.findIndex(e => e.id === edId) : -1;
    let isMerge = false;
    if (ownIdx >= 0 && editions[ownIdx].publishDate !== edDate) {
      const otherIdx = editions.findIndex(e => e.publishDate === edDate && e.id !== edId);
      if (otherIdx >= 0) {
        const moved = (editions[ownIdx].articles || []).map(a => ({ ...a, editionId: editions[otherIdx].id, publishedDate: edDate }));
        editions[otherIdx].articles = [...(editions[otherIdx].articles || []), ...moved];
        edId = editions[otherIdx].id;
        editions.splice(ownIdx, 1);
        isMerge = true;
      } else {
        editions[ownIdx].publishDate = edDate;
        editions[ownIdx].articles = (editions[ownIdx].articles || []).map(a => ({ ...a, publishedDate: edDate }));
      }
    }
    const sameIdIdx = edId ? editions.findIndex(e => e.id === edId) : -1;
    const existingEdIdx = sameIdIdx >= 0 ? sameIdIdx : editions.findIndex(e => e.publishDate === edDate);
    const isOwnEdition = sameIdIdx >= 0 && !isMerge;
    edId = (existingEdIdx >= 0 ? editions[existingEdIdx].id : '') || edId || `edition-${Date.now()}`;
    
    const savedArticles = editions.flatMap(e => (e.articles || []).map(a => ({ article: a, date: e.publishDate })));
    const publicSlugs = publicArticleSlugs(this.localArticlesOldestFirst());
    const newArticles: DynamicCurrentAffairArticle[] = [];
    for (const incoming of edition.articles || []) {
      let art = incoming;
      let artId = art.id || `art-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
      const finalTitle = (art.title || art.title_hi || 'Current Affairs Article').trim();
      const finalSummary = (art.summary || art.summary_hi || '').trim();
      const finalContent = art.content || art.content_hi || null;
      const finalTitleHi = (art.title_hi || art.title || finalTitle).trim();
      const finalSummaryHi = (art.summary_hi || art.summary || finalSummary).trim();
      const finalContentHi = art.content_hi || art.content || null;
      const finalPublishTarget = art.publish_target || edition.publish_target || 'both';
      const finalLanguage = art.language || (art.title_hi && !art.title ? 'hi' : 'en');

      const requestedSlug = requestedArticleSlug(art.slug, finalTitle);

      // Same rules as the MySQL path: match by id, or the same headline re-imported into the same day
      let existingArticle = savedArticles.find(x => x.article.id === artId)?.article;
      let isReimport = false;
      if (!existingArticle) {
        const match = savedArticles.find(x => x.date === edDate && shortenSlug(x.article.slug) === requestedSlug && isSameHeadline(x.article, { title: finalTitle, title_hi: finalTitleHi }))?.article;
        if (match && !newArticles.some(a => a.id === match.id)) {
          existingArticle = match;
          isReimport = true;
          artId = match.id;
          art = {
            ...art,
            subjects: art.subjects?.length ? art.subjects : match.subjects,
            exams: art.exams?.length ? art.exams : match.exams,
            tags: art.tags?.length ? art.tags : match.tags,
            media: art.media?.length ? art.media : match.media
          };
        }
      }
      const keepSlug = existingArticle && (!art.slug || isReimport || art.slug === existingArticle.slug || art.slug === publicSlugs.get(artId));
      const artSlug = keepSlug ? existingArticle!.slug : await uniqueArticleSlug(requestedSlug, (slug) =>
        savedArticles.some(x => (x.article.slug === slug || publicSlugs.get(x.article.id) === slug) && x.article.id !== artId) || newArticles.some(a => a.slug === slug && a.id !== artId)
      );
      newArticles.push({
        ...art,
        id: artId,
        slug: artSlug,
        title: finalTitle,
        summary: finalSummary,
        content: finalContent,
        title_hi: finalTitleHi,
        summary_hi: finalSummaryHi,
        content_hi: finalContentHi,
        category: art.category || 'NATIONAL',
        publishStatus: isReimport && existingArticle?.publishStatus === 'PUBLISHED' ? 'PUBLISHED' : (art.publishStatus || 'DRAFT'),
        readingTime: art.readingTime || '5 min read',
        importance: art.importance || 'MEDIUM',
        publish_target: finalPublishTarget,
        language: finalLanguage,
        editionId: edId,
        publishedDate: edDate,
        createdAt: existingArticle?.createdAt || art.createdAt || timestamp,
        updatedAt: timestamp
      });
    }
    
    const nextEd: DynamicCurrentAffairEdition = {
      ...edition,
      id: edId,
      publishDate: edDate,
      ...((existingEdIdx >= 0 && !isOwnEdition
        ? detailsForExistingDate(editions[existingEdIdx], edition, isMerge)
        : {
            summary: edition.summary || edition.summary_hi || null,
            title_hi: edition.title_hi || edition.title || null,
            summary_hi: edition.summary_hi || edition.summary || null,
            publish_target: edition.publish_target || 'both'
          }) as Partial<DynamicCurrentAffairEdition>),
      articles: newArticles,
      createdAt: (existingEdIdx >= 0 && editions[existingEdIdx].createdAt) || edition.createdAt || timestamp,
      updatedAt: timestamp
    };
    
    // An article saved here belongs to this edition only (it may have been moved from another date)
    const movedIds = new Set(newArticles.map(a => a.id));
    for (const ed of editions) {
      if (ed.id !== edId && ed.publishDate !== edDate && ed.articles) ed.articles = ed.articles.filter(a => !movedIds.has(a.id));
    }

    if (existingEdIdx >= 0) {
      // Keep articles that were not part of this save (same upsert rule as the MySQL path)
      const incomingIds = new Set(newArticles.map(a => a.id));
      const kept = (editions[existingEdIdx].articles || []).filter(a => !incomingIds.has(a.id));
      editions[existingEdIdx] = { ...nextEd, id: editions[existingEdIdx].id || edId, articles: [...kept, ...newArticles] };
    } else {
      editions.unshift(nextEd);
    }
    
    this.editionsCache = null;
    this.saveLocalData();
    return true;
  }

  /**
   * Changes the text of one saved article, and nothing else of it. `change` gets the text as it is in the database at
   * that moment, so an edit made in the meantime is kept; null leaves the article alone. False when nothing was changed.
   */
  public async editArticleText(id: string, change: (now: ArticleText) => Partial<ArticleText> | null): Promise<boolean> {
    if (!mysqlPool) throw new Error('The database is not connected.');
    const conn = await mysqlPool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows]: any = await conn.query(`SELECT ${ARTICLE_TEXT.join(', ')} FROM current_affair_articles WHERE id = ? FOR UPDATE`, [id]);
      const now = Object.fromEntries(ARTICLE_TEXT.map(k => [k, rows[0]?.[k] || ''])) as ArticleText;
      const next = rows.length ? change(now) : null;
      const changed = next ? ARTICLE_TEXT.filter(k => next[k] !== undefined && next[k] !== now[k]) : [];
      if (changed.length) await conn.query(`UPDATE current_affair_articles SET ${changed.map(k => `${k} = ?`).join(', ')} WHERE id = ?`, [...changed.map(k => next![k]), id]);
      await conn.commit();
      if (changed.length) this.editionsCache = null;
      return changed.length > 0;
    } catch (e) {
      await conn.rollback().catch(() => {});
      throw e;
    } finally { conn.release(); }
  }

  /** Sets the Hindi title of articles whose Hindi title has no Hindi in it. Nothing else of the article is touched. */
  public async fillHindiTitles(titles: Map<string, string>): Promise<number> {
    if (!mysqlPool) throw new Error('The database is not connected.');
    if (!titles.size) return 0;
    const [rows]: any = await mysqlPool.query('SELECT id, title_hi FROM current_affair_articles WHERE id IN (?)', [[...titles.keys()]]);
    let saved = 0;
    for (const r of rows) {
      if (/[\u0900-\u097F]/.test(r.title_hi || '')) continue;
      // Only if it is still what was just read, so a title someone types right now is not lost
      const [done]: any = await mysqlPool.query('UPDATE current_affair_articles SET title_hi = ? WHERE id = ? AND title_hi <=> ?', [titles.get(r.id), r.id, r.title_hi]);
      saved += done.affectedRows;
    }
    this.editionsCache = null;
    return saved;
  }

  public async deleteDynamicCurrentAffairArticle(id: string): Promise<boolean> {
    this.editionsCache = null;
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query('DELETE FROM current_affair_articles WHERE id = ?', [id]);
        return result.affectedRows > 0;
      } catch (err) {
        console.error('[BackendDB] deleteDynamicCurrentAffairArticle error:', err);
      }
    }
    
    const editions = this.localStore.dynamicCurrentAffairEditions || [];
    for (const ed of editions) {
      if (ed.articles) {
        const idx = ed.articles.findIndex(a => a.id === id);
        if (idx >= 0) {
          ed.articles.splice(idx, 1);
          this.saveLocalData();
          return true;
        }
      }
    }
    return false;
  }

  public async deleteDynamicCurrentAffairEdition(id: string): Promise<boolean> {
    this.editionsCache = null;
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query('DELETE FROM current_affair_editions WHERE id = ?', [id]);
        return result.affectedRows > 0;
      } catch (err) {
        console.error('[BackendDB] deleteDynamicCurrentAffairEdition error:', err);
      }
    }
    
    const editions = this.localStore.dynamicCurrentAffairEditions || [];
    const idx = editions.findIndex(e => e.id === id);
    if (idx >= 0) {
      editions.splice(idx, 1);
      this.saveLocalData();
      return true;
    }
    return false;
  }

  public async publishDynamicCurrentAffairEdition(editionIdOrDate: string): Promise<boolean> {
    this.editionsCache = null;
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query(
          "UPDATE current_affair_articles SET publishStatus = 'PUBLISHED' WHERE editionId = ? OR editionId IN (SELECT id FROM current_affair_editions WHERE id = ? OR publishDate = ?)",
          [editionIdOrDate, editionIdOrDate, editionIdOrDate]
        );
        return result.affectedRows > 0;
      } catch (err) {
        console.error('[BackendDB] publishDynamicCurrentAffairEdition error:', err);
      }
    }
    const editions = this.localStore.dynamicCurrentAffairEditions || [];
    const ed = editions.find(e => e.id === editionIdOrDate || e.publishDate === editionIdOrDate);
    if (ed && ed.articles?.length) {
      ed.articles.forEach(a => a.publishStatus = 'PUBLISHED');
      this.saveLocalData();
      return true;
    }
    return false;
  }

  public async getDynamicCurrentAffairsSearch(query: {
    keyword?: string;
    category?: string;
    subject?: string;
    exam?: string;
    month?: string;
    year?: string;
    date?: string;
    tag?: string;
  }): Promise<DynamicCurrentAffairArticle[]> {
    // A repeated query parameter (?keyword=a&keyword=b) arrives as an array
    const params: Record<string, string> = {};
    for (const [key, raw] of Object.entries(query as Record<string, unknown>)) {
      const value = Array.isArray(raw) ? raw[0] : raw;
      if (typeof value === 'string' && value.trim()) params[key] = value.trim();
    }
    const kw = (params.keyword || '').toLowerCase();
    // Tag names, class names and image URLs are not article text
    const plain = (html?: string | null) => (html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').toLowerCase();

    const editions = await this.getDynamicCurrentAffairsEditions(false);
    let allArticles: DynamicCurrentAffairArticle[] = [];
    for (const ed of editions) {
      if (ed.articles) {
        allArticles.push(...ed.articles);
      }
    }
    
    return allArticles.filter(art => {
      if (kw) {
        const fields = [art.title, art.title_hi, art.summary, art.summary_hi, art.whyInNews, art.keyHighlights, (art.tags || []).join(' '), art.content, art.content_hi];
        if (!fields.some(field => plain(field).includes(kw))) return false;
      }
      
      if (params.category && params.category !== 'All') {
        if ((art.category || '').toUpperCase() !== params.category.toUpperCase()) return false;
      }
      
      if (params.subject && params.subject !== 'All') {
        if (!art.subjects || !art.subjects.includes(params.subject)) return false;
      }
      
      if (params.exam && params.exam !== 'All') {
        if (!art.exams || !art.exams.includes(params.exam)) return false;
      }
      
      if (params.date) {
        if (art.publishedDate !== params.date) return false;
      }
      
      if (params.month) {
        const monthsMap: Record<string, string> = {
          january: '01', february: '02', march: '03', april: '04', may: '05', june: '06',
          july: '07', august: '08', september: '09', october: '10', november: '11', december: '12'
        };
        const targetMonth = monthsMap[params.month.toLowerCase()];
        if (targetMonth) {
          const parts = art.publishedDate.split('-');
          if (parts[1] !== targetMonth) return false;
        }
      }
      
      if (params.year) {
        const parts = art.publishedDate.split('-');
        if (parts[0] !== params.year) return false;
      }
      
      if (params.tag) {
        if (!art.tags || !art.tags.map(t => t.toLowerCase()).includes(params.tag.toLowerCase())) return false;
      }
      
      return true;
    });
  }

  // ── CURRENT AFFAIRS AGGREGATION & COMPILATIONS ─────────────────────────────

  private compilationTablesReady = false;

  private async initCompilationsTable() {
    if (this.compilationTablesReady) return;
    if (mysqlPool) {
      try {
        await mysqlPool.query(`
          CREATE TABLE IF NOT EXISTS current_affair_compilations (
            id VARCHAR(255) PRIMARY KEY,
            type VARCHAR(50) NOT NULL,
            periodKey VARCHAR(100) NOT NULL,
            title VARCHAR(255) NOT NULL,
            fromDate VARCHAR(20) NOT NULL,
            toDate VARCHAR(20) NOT NULL,
            articleIds JSON NOT NULL,
            articleCount INT NOT NULL,
            categoryStats JSON NOT NULL,
            availableMonths JSON,
            missingMonths JSON,
            publishStatus VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED',
            createdAt VARCHAR(50) NOT NULL,
            updatedAt VARCHAR(50) NOT NULL
          )
        `);
        // What readers see on each site: a copy taken when an admin approved it
        await mysqlPool.query(`
          CREATE TABLE IF NOT EXISTS current_affair_compilation_releases (
            compilation_id VARCHAR(191) NOT NULL,
            site           VARCHAR(8)   NOT NULL,
            status         VARCHAR(8)   NOT NULL,
            snapshot       LONGTEXT     NOT NULL,
            approved_at    DATETIME(3)  NULL,
            approved_by    VARCHAR(64)  NULL,
            PRIMARY KEY (compilation_id, site)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        // The PDF of each compilation, site and language. draft_key is private; public_url is what readers get.
        await mysqlPool.query(`
          CREATE TABLE IF NOT EXISTS current_affair_compilation_files (
            compilation_id    VARCHAR(191) NOT NULL,
            site              VARCHAR(8)   NOT NULL,
            lang              CHAR(2)      NOT NULL,
            source            VARCHAR(8)   NOT NULL,
            status            VARCHAR(12)  NOT NULL,
            job_id            VARCHAR(40)  NULL,
            file_id           VARCHAR(40)  NULL,
            file_name         VARCHAR(255) NULL,
            draft_key         VARCHAR(255) NULL,
            public_url        VARCHAR(500) NULL,
            pages             INT          NULL,
            bytes             INT          NULL,
            english_only      INT          NULL,
            source_updated_at VARCHAR(50)  NULL,
            error             TEXT         NULL,
            started_at        DATETIME(3)  NULL,
            made_at           DATETIME(3)  NULL,
            live_file_id      VARCHAR(40)  NULL,
            live_at           DATETIME(3)  NULL,
            PRIMARY KEY (compilation_id, site, lang)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        // Where an admin moved an article in the magazine, or how much of it to print. NULL means: as suggested.
        await mysqlPool.query(`
          CREATE TABLE IF NOT EXISTS current_affair_compilation_topics (
            compilation_id VARCHAR(191) NOT NULL,
            article_id     VARCHAR(191) NOT NULL,
            subject        VARCHAR(20)  NULL,
            mode           VARCHAR(8)   NULL,
            PRIMARY KEY (compilation_id, article_id)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        // PIB news in 3 to 4 lines each, the first chapter of the magazine, as the admin saved them
        await mysqlPool.query(`
          CREATE TABLE IF NOT EXISTS current_affair_compilation_facts (
            compilation_id VARCHAR(191) NOT NULL PRIMARY KEY,
            facts          LONGTEXT     NOT NULL,
            fact_count     INT          NOT NULL DEFAULT 0,
            updated_at     DATETIME(3)  NULL
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        // The places on the two maps of a monthly magazine, as the admin saved them
        await mysqlPool.query(`
          CREATE TABLE IF NOT EXISTS current_affair_compilation_maps (
            compilation_id VARCHAR(191) NOT NULL PRIMARY KEY,
            places         LONGTEXT     NOT NULL,
            place_count    INT          NOT NULL DEFAULT 0,
            updated_at     DATETIME(3)  NULL
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        this.compilationTablesReady = true;
      } catch (err) {
        console.error('[BackendDB] initCompilationsTable MySQL error:', err);
      }
    }
  }

  public async getCompilations(type?: string): Promise<CurrentAffairCompilation[]> {
    await this.initCompilationsTable();
    if (mysqlPool) {
      try {
        let query = 'SELECT * FROM current_affair_compilations';
        const params: any[] = [];
        if (type) {
          query += ' WHERE type = ?';
          params.push(type.toUpperCase());
        }
        query += ' ORDER BY fromDate DESC';
        const [rows]: any = await mysqlPool.query(query, params);
        return rows.map((r: any) => ({
          ...r,
          articleIds: typeof r.articleIds === 'string' ? JSON.parse(r.articleIds) : (r.articleIds || []),
          categoryStats: typeof r.categoryStats === 'string' ? JSON.parse(r.categoryStats) : (r.categoryStats || {}),
          availableMonths: typeof r.availableMonths === 'string' ? JSON.parse(r.availableMonths) : (r.availableMonths || []),
          missingMonths: typeof r.missingMonths === 'string' ? JSON.parse(r.missingMonths) : (r.missingMonths || [])
        }));
      } catch (err) {
        console.error('[BackendDB] getCompilations MySQL error:', err);
      }
    }
    const store: CurrentAffairCompilation[] = (this.localStore as any).dynamicCurrentAffairCompilations || [];
    if (!type) return store;
    return store.filter(c => c.type.toUpperCase() === type.toUpperCase());
  }

  public async getCompilationByKey(key: string): Promise<CurrentAffairCompilation | null> {
    const list = await this.getCompilations();
    return list.find(c => c.id === key || c.periodKey === key) || null;
  }

  public async getCompilationReleases(): Promise<CompilationRelease[]> {
    await this.initCompilationsTable();
    if (!mysqlPool) return [];
    const [rows]: any = await mysqlPool.query('SELECT * FROM current_affair_compilation_releases');
    return rows.map((r: any) => ({
      compilationId: r.compilation_id, site: r.site, status: r.status, snapshot: JSON.parse(r.snapshot),
      approvedAt: r.approved_at ? new Date(r.approved_at).toISOString() : null, approvedBy: r.approved_by || null
    }));
  }

  /**
   * The compilations readers of one site may see, as they were approved. Everything public must use this:
   * getCompilations() also holds versions still waiting for review.
   * Compilations made before reviews existed are 'PUBLISHED' with no release row, and stay visible.
   */
  public async getLiveCompilations(site: CompilationSite, type?: string): Promise<CurrentAffairCompilation[]> {
    const releases = new Map((await this.getCompilationReleases()).filter(r => r.site === site).map(r => [r.compilationId, r] as const));
    return (await this.getCompilations(type)).flatMap(c => {
      const release = releases.get(c.id);
      if (release) return release.status === 'LIVE' ? [{ ...release.snapshot, publishStatus: 'PUBLISHED' as const }] : [];
      return c.publishStatus === 'PUBLISHED' ? [c] : [];
    });
  }

  /** Sets what one site shows. Pass the connection to make it part of a transaction. */
  public async saveCompilationRelease(compilation: CurrentAffairCompilation, site: CompilationSite, status: 'LIVE' | 'DOWN', adminId: string | null, conn?: any) {
    const { articles: _articles, ...snapshot } = compilation as any;
    await (conn || mysqlPool)!.query(
      `INSERT INTO current_affair_compilation_releases (compilation_id, site, status, snapshot, approved_at, approved_by) VALUES (?, ?, ?, ?, NOW(3), ?)
       ON DUPLICATE KEY UPDATE status = VALUES(status), snapshot = VALUES(snapshot), approved_at = VALUES(approved_at), approved_by = VALUES(approved_by)`,
      [compilation.id, site, status, JSON.stringify(snapshot), adminId]);
  }

  /** A compilation with its articles. Anything deleted or unpublished since it was combined is left out. */
  public async getCompilationWithArticles(key: string): Promise<(CurrentAffairCompilation & { articles: DynamicCurrentAffairArticle[] }) | null> {
    const compilation = await this.getCompilationByKey(key);
    return compilation ? this.withArticles(compilation) : null;
  }

  public async withArticles(compilation: CurrentAffairCompilation): Promise<CurrentAffairCompilation & { articles: DynamicCurrentAffairArticle[] }> {
    const editions = await this.getDynamicCurrentAffairsEditions(false);
    const byId = new Map(editions.flatMap(ed => ed.articles || []).map(art => [art.id, art] as const));
    const articles = (compilation.articleIds || []).map(id => byId.get(id)).filter((a): a is DynamicCurrentAffairArticle => Boolean(a));
    const categoryStats: Record<string, number> = {};
    for (const art of articles) {
      const cat = (art.category || 'OTHER').toUpperCase();
      categoryStats[cat] = (categoryStats[cat] || 0) + 1;
    }
    return { ...compilation, articles, articleCount: articles.length, categoryStats };
  }

  private async getPublishedArticlesInRange(fromDate: string, toDate: string): Promise<DynamicCurrentAffairArticle[]> {
    const editions = await this.getDynamicCurrentAffairsEditions(false);
    const sortedEditions = editions
      .filter(ed => ed.publishDate >= fromDate && ed.publishDate <= toDate)
      .sort((a, b) => a.publishDate.localeCompare(b.publishDate));

    const articles: DynamicCurrentAffairArticle[] = [];
    for (const ed of sortedEditions) {
      if (ed.articles) {
        for (const art of ed.articles) {
          if (art.publishStatus === 'PUBLISHED') {
            articles.push(art);
          }
        }
      }
    }
    return articles;
  }

  /** Saves a newly combined version for review. A version readers already see is kept for them first. */
  private async saveCompilationRecord(record: CurrentAffairCompilation) {
    await this.initCompilationsTable();
    if (mysqlPool) {
      try {
        // Made before reviews existed: live with no release row, so copy it before it is overwritten
        const [old]: any = await mysqlPool.query("SELECT * FROM current_affair_compilations WHERE id = ? AND publishStatus = 'PUBLISHED'", [record.id]);
        if (old[0]) {
          const json = (v: any, empty: any) => (typeof v === 'string' ? JSON.parse(v) : (v || empty));
          const snapshot = JSON.stringify({ ...old[0], articleIds: json(old[0].articleIds, []), categoryStats: json(old[0].categoryStats, {}), availableMonths: json(old[0].availableMonths, []), missingMonths: json(old[0].missingMonths, []) });
          for (const site of COMPILATION_SITES) {
            await mysqlPool.query("INSERT IGNORE INTO current_affair_compilation_releases (compilation_id, site, status, snapshot) VALUES (?, ?, 'LIVE', ?)", [record.id, site, snapshot]);
          }
        }
        await mysqlPool.query(
          `INSERT INTO current_affair_compilations
             (id, type, periodKey, title, fromDate, toDate, articleIds, articleCount, categoryStats, availableMonths, missingMonths, publishStatus, createdAt, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             title = VALUES(title),
             fromDate = VALUES(fromDate),
             toDate = VALUES(toDate),
             articleIds = VALUES(articleIds),
             articleCount = VALUES(articleCount),
             categoryStats = VALUES(categoryStats),
             availableMonths = VALUES(availableMonths),
             missingMonths = VALUES(missingMonths),
             publishStatus = VALUES(publishStatus),
             updatedAt = VALUES(updatedAt)`,
          [
            record.id,
            record.type,
            record.periodKey,
            record.title,
            record.fromDate,
            record.toDate,
            JSON.stringify(record.articleIds),
            record.articleCount,
            JSON.stringify(record.categoryStats),
            JSON.stringify(record.availableMonths || []),
            JSON.stringify(record.missingMonths || []),
            record.publishStatus,
            record.createdAt,
            record.updatedAt
          ]
        );
        return;
      } catch (err) {
        console.error('[BackendDB] saveCompilationRecord MySQL error:', err);
        throw new Error('The compilation could not be saved in the database. Nothing was changed for readers.');
      }
    }

    if (!(this.localStore as any).dynamicCurrentAffairCompilations) {
      (this.localStore as any).dynamicCurrentAffairCompilations = [];
    }
    const store = (this.localStore as any).dynamicCurrentAffairCompilations;
    const idx = store.findIndex((c: any) => c.id === record.id);
    if (idx >= 0) {
      store[idx] = record;
    } else {
      store.push(record);
    }
    this.saveLocalData();
  }

  public async previewCombineWeekly(fromDate: string, toDate: string) {
    if (!fromDate || !toDate) throw new Error('From Date and To Date are required.');
    if (!isCalendarDate(fromDate) || !isCalendarDate(toDate)) throw new Error('Dates must be real calendar dates (YYYY-MM-DD).');
    if (fromDate > toDate) throw new Error('From Date cannot be later than To Date.');

    const articles = await this.getPublishedArticlesInRange(fromDate, toDate);
    const categoryStats: Record<string, number> = {};
    for (const art of articles) {
      const cat = (art.category || 'OTHER').toUpperCase();
      categoryStats[cat] = (categoryStats[cat] || 0) + 1;
    }

    const key = `weekly-${fromDate}-to-${toDate}`;
    const existing = await this.getCompilationByKey(key);

    return {
      type: 'WEEKLY',
      periodKey: `W-${fromDate}-to-${toDate}`,
      compilationId: key,
      fromDate,
      toDate,
      articleCount: articles.length,
      categoryStats,
      articleIds: articles.map(a => a.id),
      articlesPreview: articles.map(a => ({ id: a.id, title: a.title, category: a.category, publishedDate: a.publishedDate })),
      isUpdate: Boolean(existing),
      existingTitle: existing?.title || null
    };
  }

  public async combineWeekly(fromDate: string, toDate: string) {
    const preview = await this.previewCombineWeekly(fromDate, toDate);
    if (preview.articleCount === 0) {
      throw new Error(`No published daily articles found between ${fromDate} and ${toDate}. Cannot create an empty compilation.`);
    }

    const key = preview.compilationId;
    const title = `Weekly Current Affairs (${fromDate} – ${toDate})`;
    const timestamp = new Date().toISOString();

    const record: CurrentAffairCompilation = {
      id: key,
      type: 'WEEKLY',
      periodKey: preview.periodKey,
      title,
      fromDate,
      toDate,
      articleIds: preview.articleIds,
      articleCount: preview.articleCount,
      categoryStats: preview.categoryStats,
      publishStatus: 'DRAFT', // readers see it once an admin approves it
      createdAt: timestamp,
      updatedAt: timestamp
    };

    await this.saveCompilationRecord(record);
    return { success: true, isUpdate: preview.isUpdate, compilation: record };
  }

  public async previewCombineMonthly(year: string, month: string) {
    const mNum = String(month).padStart(2, '0');
    const yrNum = parseInt(year, 10);
    if (!/^\d{4}$/.test(String(year)) || !/^\d{2}$/.test(mNum) || parseInt(mNum, 10) < 1 || parseInt(mNum, 10) > 12) {
      throw new Error('Invalid Year or Month parameters.');
    }

    const lastDayNum = new Date(yrNum, parseInt(mNum, 10), 0).getDate();
    const fromDate = `${year}-${mNum}-01`;
    const toDate = `${year}-${mNum}-${String(lastDayNum).padStart(2, '0')}`;

    const articles = await this.getPublishedArticlesInRange(fromDate, toDate);
    const categoryStats: Record<string, number> = {};
    for (const art of articles) {
      const cat = (art.category || 'OTHER').toUpperCase();
      categoryStats[cat] = (categoryStats[cat] || 0) + 1;
    }

    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const monthName = monthNames[parseInt(mNum, 10) - 1];

    const key = `monthly-${year}-${mNum}`;
    const existing = await this.getCompilationByKey(key);

    return {
      type: 'MONTHLY',
      periodKey: `${year}-${mNum}`,
      compilationId: key,
      monthName,
      year,
      month: mNum,
      fromDate,
      toDate,
      articleCount: articles.length,
      categoryStats,
      articleIds: articles.map(a => a.id),
      articlesPreview: articles.map(a => ({ id: a.id, title: a.title, category: a.category, publishedDate: a.publishedDate })),
      isUpdate: Boolean(existing),
      existingTitle: existing?.title || null
    };
  }

  public async combineMonthly(year: string, month: string) {
    const preview = await this.previewCombineMonthly(year, month);
    if (preview.articleCount === 0) {
      throw new Error(`No published daily articles found for ${preview.monthName} ${year}. Cannot create an empty compilation.`);
    }

    const key = preview.compilationId;
    const title = `Monthly Current Affairs: ${preview.monthName} ${year}`;
    const timestamp = new Date().toISOString();

    const record: CurrentAffairCompilation = {
      id: key,
      type: 'MONTHLY',
      periodKey: preview.periodKey,
      title,
      fromDate: preview.fromDate,
      toDate: preview.toDate,
      articleIds: preview.articleIds,
      articleCount: preview.articleCount,
      categoryStats: preview.categoryStats,
      publishStatus: 'DRAFT', // readers see it once an admin approves it
      createdAt: timestamp,
      updatedAt: timestamp
    };

    await this.saveCompilationRecord(record);
    return { success: true, isUpdate: preview.isUpdate, compilation: record };
  }

  public async previewCombineYearly(year: string) {
    if (!/^\d{4}$/.test(String(year))) throw new Error('Invalid Year parameter.');

    const fromDate = `${year}-01-01`;
    const toDate = `${year}-12-31`;

    const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const availableMonths: string[] = [];
    const missingMonths: string[] = [];

    const editions = await this.getDynamicCurrentAffairsEditions(false);
    const yrEditions = editions.filter(ed => ed.publishDate.startsWith(`${year}-`));

    for (let i = 1; i <= 12; i++) {
      const mNum = String(i).padStart(2, '0');
      const mName = monthNames[i - 1];
      const hasContent = yrEditions.some(ed => ed.publishDate.split('-')[1] === mNum && (ed.articles || []).length > 0);
      if (hasContent) {
        availableMonths.push(mName);
      } else {
        missingMonths.push(mName);
      }
    }

    const articles = await this.getPublishedArticlesInRange(fromDate, toDate);
    const categoryStats: Record<string, number> = {};
    for (const art of articles) {
      const cat = (art.category || 'OTHER').toUpperCase();
      categoryStats[cat] = (categoryStats[cat] || 0) + 1;
    }

    const key = `yearly-${year}`;
    const existing = await this.getCompilationByKey(key);

    return {
      type: 'YEARLY',
      periodKey: `${year}`,
      compilationId: key,
      year,
      fromDate,
      toDate,
      availableMonths,
      missingMonths,
      availableCount: availableMonths.length,
      missingCount: missingMonths.length,
      articleCount: articles.length,
      categoryStats,
      articleIds: articles.map(a => a.id),
      isUpdate: Boolean(existing),
      existingTitle: existing?.title || null
    };
  }

  public async combineYearly(year: string, combineAvailableOnly: boolean) {
    const preview = await this.previewCombineYearly(year);
    if (preview.missingMonths.length > 0 && !combineAvailableOnly) {
      throw new Error(`Cannot combine incomplete year. Missing content for: ${preview.missingMonths.join(', ')}. Enable "Combine available months" to proceed.`);
    }

    if (preview.articleCount === 0) {
      throw new Error(`No published daily articles found for year ${year}. Cannot create an empty compilation.`);
    }

    const key = preview.compilationId;
    const title = `Yearly Current Affairs Review: ${year}`;
    const timestamp = new Date().toISOString();

    const record: CurrentAffairCompilation = {
      id: key,
      type: 'YEARLY',
      periodKey: preview.periodKey,
      title,
      fromDate: preview.fromDate,
      toDate: preview.toDate,
      articleIds: preview.articleIds,
      articleCount: preview.articleCount,
      categoryStats: preview.categoryStats,
      availableMonths: preview.availableMonths,
      missingMonths: preview.missingMonths,
      publishStatus: 'DRAFT', // readers see it once an admin approves it
      createdAt: timestamp,
      updatedAt: timestamp
    };

    await this.saveCompilationRecord(record);
    return { success: true, isUpdate: preview.isUpdate, compilation: record };
  }

  // BLOGS
  public async getBlogs(): Promise<BlogItem[]> {
    if (mysqlPool) {
      try {
        const [rows] = await mysqlPool.query('SELECT * FROM blogs ORDER BY id DESC');
        return withBlogSlugs(rows as BlogItem[]);
      } catch (err) {
        console.error('MySQL query error:', err);
      }
    }
    return withBlogSlugs([...this.localStore.blogs].reverse());
  }

  public async createBlog(item: BlogItem): Promise<BlogItem> {
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO blogs (id, title, slug, publishDate, readTime, category, content, imageUrl, excerpt, status, author_name, author_image, seoTitle, seoKeywords, seoDescription, blurb, title_hi, content_hi, blurb_hi, language, publish_target, customHtml) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            item.id, item.title, item.slug ?? null, item.publishDate, item.readTime, item.category, item.content, item.imageUrl ?? null,
            item.excerpt ?? null, item.status ?? 'published', item.author_name ?? 'Admin', item.author_image ?? (item as any).authorImage ?? null,
            item.seoTitle ?? null, item.seoKeywords ?? null, item.seoDescription ?? null, item.blurb ?? null,
            item.title_hi ?? null, item.content_hi ?? null, item.blurb_hi ?? null, item.language ?? 'en', item.publish_target ?? 'both',
            item.customHtml ?? null
          ]
        );
        return item;
      } catch (err) {
        console.error('MySQL insert error:', err);
      }
    }
    this.localStore.blogs.unshift(item);
    this.saveLocalData();
    return item;
  }

  public async updateBlog(id: string, updated: BlogItem): Promise<boolean> {
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query(
          'UPDATE blogs SET title = ?, slug = ?, publishDate = ?, readTime = ?, category = ?, content = ?, imageUrl = ?, excerpt = ?, status = ?, author_name = ?, author_image = ?, seoTitle = ?, seoKeywords = ?, seoDescription = ?, blurb = ?, title_hi = ?, content_hi = ?, blurb_hi = ?, language = ?, publish_target = ?, customHtml = ? WHERE id = ?',
          [
            updated.title, updated.slug ?? null, updated.publishDate, updated.readTime, updated.category, updated.content, updated.imageUrl ?? null,
            updated.excerpt ?? null, updated.status ?? 'published', updated.author_name ?? 'Admin', updated.author_image ?? (updated as any).authorImage ?? null,
            updated.seoTitle ?? null, updated.seoKeywords ?? null, updated.seoDescription ?? null, updated.blurb ?? null,
            updated.title_hi ?? null, updated.content_hi ?? null, updated.blurb_hi ?? null, updated.language ?? 'en', updated.publish_target ?? 'both',
            updated.customHtml ?? null, id
          ]
        );
        return result.affectedRows > 0;
      } catch (err) {
        console.error('MySQL update error:', err);
      }
    }
    const idx = this.localStore.blogs.findIndex(b => b.id === id);
    if (idx >= 0) {
      this.localStore.blogs[idx] = updated;
      this.saveLocalData();
      return true;
    }
    return false;
  }

  public async deleteBlog(id: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query('DELETE FROM blogs WHERE id = ?', [id]);
        return result.affectedRows > 0;
      } catch (err) {
        console.error('MySQL delete error:', err);
      }
    }
    const idx = this.localStore.blogs.findIndex(b => b.id === id);
    if (idx >= 0) {
      this.localStore.blogs.splice(idx, 1);
      this.saveLocalData();
      return true;
    }
    return false;
  }

  // RESOURCES
  public async getResources(): Promise<ResourceDownload[]> {
    if (mysqlPool) {
      try {
        const [rows] = await mysqlPool.query('SELECT * FROM resources ORDER BY category, subcategory, title');
        return rows as ResourceDownload[];
      } catch (err) {
        console.error('MySQL query error:', err);
      }
    }
    return this.localStore.resources;
  }

  public async createResource(item: ResourceDownload): Promise<ResourceDownload> {
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO resources (id, title, size, type, downloadCount, url, category, subcategory) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [item.id, item.title, item.size, item.type, item.downloadCount, item.url, item.category ?? null, item.subcategory ?? null]
        );
        return item;
      } catch (err) {
        console.error('MySQL insert error:', err);
      }
    }
    this.localStore.resources.push(item);
    this.saveLocalData();
    return item;
  }

  public async updateResource(id: string, updated: ResourceDownload): Promise<boolean> {
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query(
          'UPDATE resources SET title = ?, size = ?, type = ?, downloadCount = ?, url = ?, category = ?, subcategory = ? WHERE id = ?',
          [updated.title, updated.size, updated.type, updated.downloadCount, updated.url, updated.category ?? null, updated.subcategory ?? null, id]
        );
        return result.affectedRows > 0;
      } catch (err) {
        console.error('MySQL update error:', err);
      }
    }
    const idx = this.localStore.resources.findIndex(r => r.id === id);
    if (idx >= 0) {
      this.localStore.resources[idx] = updated;
      this.saveLocalData();
      return true;
    }
    return false;
  }

  public async deleteResource(id: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query('DELETE FROM resources WHERE id = ?', [id]);
        return result.affectedRows > 0;
      } catch (err) {
        console.error('MySQL delete error:', err);
      }
    }
    const idx = this.localStore.resources.findIndex(r => r.id === id);
    if (idx >= 0) {
      this.localStore.resources.splice(idx, 1);
      this.saveLocalData();
      return true;
    }
    return false;
  }

  // STUDENT PROGRESS & ATTENDANCE
  public async getStudentProgress(studentId: string) {
    if (mysqlPool) {
      try {
        const [rows] = await mysqlPool.query('SELECT * FROM course_progress WHERE studentId = ?', [studentId]);
        return rows;
      } catch (err) {
        console.error('MySQL progress query error:', err);
      }
    }
    return this.localStore.progress.filter(p => p.studentId === studentId);
  }

  public async saveStudentProgress(studentId: string, courseId: string, lessonId: string, completed: boolean) {
    const updatedAt = new Date().toISOString();
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO course_progress (studentId, courseId, lessonId, completed, updatedAt) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE completed = ?, updatedAt = ?',
          [studentId, courseId, lessonId, completed, updatedAt, completed, updatedAt]
        );
        return true;
      } catch (err) {
        console.error('MySQL progress save error:', err);
      }
    }

    const idx = this.localStore.progress.findIndex(p => p.studentId === studentId && p.lessonId === lessonId);
    if (idx >= 0) {
      this.localStore.progress[idx].completed = completed;
      this.localStore.progress[idx].updatedAt = updatedAt;
    } else {
      this.localStore.progress.push({ studentId, courseId, lessonId, completed, updatedAt });
    }
    this.saveLocalData();
    return true;
  }

  // QUERIES
  public async getQueries(): Promise<QueryMsg[]> {
    if (mysqlPool) {
      try {
        const [rows] = await mysqlPool.query('SELECT * FROM student_queries');
        return rows as QueryMsg[];
      } catch (err) {
        console.error('MySQL queries error:', err);
      }
    }
    return this.localStore.queries;
  }

  public async createQuery(studentName: string, subject: string, text: string): Promise<QueryMsg> {
    const q: QueryMsg = {
      id: `q-${Date.now()}`,
      studentName,
      subject,
      text,
      status: 'Unread'
    };

    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO student_queries (id, studentName, subject, text, status) VALUES (?, ?, ?, ?, ?)',
          [q.id, q.studentName, q.subject, q.text, q.status]
        );
        return q;
      } catch (err) {
        console.error('MySQL query insert error:', err);
      }
    }

    this.localStore.queries.unshift(q);
    this.saveLocalData();
    return q;
  }

  public async replyQuery(id: string, replyText: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query(
          'UPDATE student_queries SET status = ?, replyText = ? WHERE id = ?',
          ['Replied', replyText, id]
        );
        return result.affectedRows > 0;
      } catch (err) {
        console.error('MySQL reply query error:', err);
      }
    }

    const q = this.localStore.queries.find(item => item.id === id);
    if (q) {
      q.status = 'Replied';
      q.replyText = replyText;
      this.saveLocalData();
      return true;
    }
    return false;
  }

  // ── Custom Pages CMS Engine ────────────────────────────────────────────────
  public async getCustomPages(publishedOnly: boolean = false): Promise<CustomPage[]> {
    if (mysqlPool) {
      try {
        const query = publishedOnly
          ? 'SELECT * FROM custom_pages WHERE isPublished = 1 ORDER BY displayOrder ASC, createdAt DESC'
          : 'SELECT * FROM custom_pages ORDER BY displayOrder ASC, createdAt DESC';
        const [rows]: any = await mysqlPool.query(query);
        return rows.map((r: any) => ({
          ...r,
          bannerUrl: r.bannerUrl || '',
          logoUrl: r.logoUrl || '',
          isPublished: Boolean(r.isPublished),
          downloadItems: typeof r.downloadItems === 'string' ? JSON.parse(r.downloadItems) : (r.downloadItems || [])
        }));
      } catch (err) {
        handlePoolDegrade(err);
      }
    }
    const store = this.localStore;
    const pages = store.customPages || [];
    return publishedOnly ? pages.filter(p => p.isPublished !== false) : pages;
  }

  public async getCustomPageBySlug(slug: string): Promise<CustomPage | null> {
    const cleanSlug = slug.replace(/^\/+|\/+$/g, '');
    const altSlug = cleanSlug.startsWith('downloads/') ? cleanSlug.replace('downloads/', '') : `downloads/${cleanSlug}`;

    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          'SELECT * FROM custom_pages WHERE slug = ? OR slug = ? OR slug = ? OR slug = ? ORDER BY updatedAt DESC LIMIT 1',
          [slug, cleanSlug, altSlug, `downloads/${altSlug}`]
        );
        if (rows.length > 0) {
          return {
            ...rows[0],
            bannerUrl: rows[0].bannerUrl || '',
            logoUrl: rows[0].logoUrl || '',
            isPublished: Boolean(rows[0].isPublished),
            downloadItems: typeof rows[0].downloadItems === 'string' ? JSON.parse(rows[0].downloadItems) : (rows[0].downloadItems || [])
          };
        }
      } catch (err) {
        handlePoolDegrade(err);
      }
    }
    const store = this.localStore;
    const pages = (store.customPages || []).slice().reverse();
    const found = pages.find(p => p.slug === slug || p.slug === cleanSlug || p.slug === altSlug);
    return found ? {
      ...found,
      bannerUrl: found.bannerUrl || '',
      logoUrl: found.logoUrl || '',
      downloadItems: Array.isArray(found.downloadItems) ? found.downloadItems : []
    } : null;
  }

  public async saveCustomPage(pageData: Partial<CustomPage>): Promise<CustomPage> {
    const id = pageData.id || `page-${Date.now()}`;
    const title = pageData.title || 'Untitled Page';
    const slug = (pageData.slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-')).replace(/(^-|-$)/g, '');
    const cleanSlug = slug.replace(/^\/+|\/+$/g, '');
    const altSlug = cleanSlug.startsWith('downloads/') ? cleanSlug.replace('downloads/', '') : `downloads/${cleanSlug}`;
    const content = pageData.content || '';
    const showLocation = pageData.showLocation || 'NAVBAR';
    const displayOrder = pageData.displayOrder || 0;
    const metaTitle = pageData.metaTitle || title;
    const metaKeywords = pageData.metaKeywords || '';
    const metaDescription = pageData.metaDescription || '';
    const bannerUrl = pageData.bannerUrl || '';
    const logoUrl = pageData.logoUrl || '';
    // Each file keeps the slug of its own page from the day it is saved
    const downloadItems = withItemSlugs(pageData.downloadItems || []);
    const isPublished = pageData.isPublished !== false ? 1 : 0;
    const now = new Date().toISOString();

    let targetId = id;

    if (mysqlPool) {
      try {
        const [existing]: any = await mysqlPool.query(
          'SELECT id FROM custom_pages WHERE id = ? OR slug = ? OR slug = ? OR slug = ? ORDER BY updatedAt DESC',
          [id, slug, altSlug, cleanSlug]
        );
        if (existing && existing.length > 0) {
          targetId = existing[0].id;
          if (existing.length > 1) {
            const duplicateIds = existing.slice(1).map((r: any) => r.id);
            await mysqlPool.query('DELETE FROM custom_pages WHERE id IN (?)', [duplicateIds]);
          }
        }

        await mysqlPool.query(
          `INSERT INTO custom_pages (id, title, slug, content, showLocation, displayOrder, metaTitle, metaKeywords, metaDescription, bannerUrl, logoUrl, downloadItems, isPublished, createdAt, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             title = VALUES(title),
             slug = VALUES(slug),
             content = VALUES(content),
             showLocation = VALUES(showLocation),
             displayOrder = VALUES(displayOrder),
             metaTitle = VALUES(metaTitle),
             metaKeywords = VALUES(metaKeywords),
             metaDescription = VALUES(metaDescription),
             bannerUrl = VALUES(bannerUrl),
             logoUrl = VALUES(logoUrl),
             downloadItems = VALUES(downloadItems),
             isPublished = VALUES(isPublished),
             updatedAt = VALUES(updatedAt)`,
          [targetId, title, slug, content, showLocation, displayOrder, metaTitle, metaKeywords, metaDescription, bannerUrl, logoUrl, JSON.stringify(downloadItems), isPublished, pageData.createdAt || now, now]
        );
      } catch (err) {
        handlePoolDegrade(err);
      }
    }

    const store = this.localStore;
    if (!store.customPages) store.customPages = [];
    const updatedRecord: CustomPage = {
      id: targetId, title, slug, content, showLocation, displayOrder, metaTitle, metaKeywords, metaDescription, bannerUrl, logoUrl, downloadItems,
      isPublished: Boolean(isPublished),
      createdAt: pageData.createdAt || now,
      updatedAt: now
    };
    store.customPages = store.customPages.filter(p => p.id !== targetId && p.slug !== slug && p.slug !== altSlug && p.slug !== cleanSlug);
    store.customPages.push(updatedRecord);
    this.saveLocalData();
    return updatedRecord;
  }

  public async deleteCustomPage(id: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM custom_pages WHERE id = ?', [id]);
      } catch (err) {
        handlePoolDegrade(err);
      }
    }
    const store = this.localStore;
    if (store.customPages) {
      store.customPages = store.customPages.filter(p => p.id !== id);
      this.saveLocalData();
    }
    return true;
  }

  public async deleteExamRecord(id: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM exams WHERE id = ?', [id]);
        await mysqlPool.query('DELETE FROM exam_stages WHERE examId = ?', [id]);
      } catch (err) {
        console.error('[DB] deleteExamRecord MySQL error:', err);
      }
    }

    if ((this.localStore as any).exams) {
      (this.localStore as any).exams = (this.localStore as any).exams.filter((e: any) => e.id !== id);
      this.saveLocalData();
    }
    return true;
  }
}


// ═════════════════════════════════════════════════════════════════════════════
//  AUTH DATABASE — users, sessions, OTP verifications
// ═════════════════════════════════════════════════════════════════════════════

interface UserRecord {
  id: string;
  fullName: string;
  email: string;
  mobile?: string;
  passwordHash?: string;
  googleId?: string;
  role: 'student' | 'faculty' | 'admin' | 'evaluator' | 'content_manager' | 'counselor';
  avatarUrl?: string;
  isEmailVerified: boolean;
  isMobileVerified?: boolean;
  targetExam?: string;
  isActive: boolean;
  createdAt?: string;
  lastLoginAt?: string;
  rollNumber?: string | null;
}

/** Roll numbers start at 1001 (FA-2026-1001), never 0001. */
const ROLL_NUMBER_FLOOR = 1000;

/** Default roll-number prefix for new students: FA-<year>- (IST year), or ROLL_NUMBER_PREFIX if set. */
export function defaultRollPrefix(): string {
  const fromEnv = (process.env.ROLL_NUMBER_PREFIX || '').trim();
  if (fromEnv) return fromEnv;
  const istYear = new Date(Date.now() + 5.5 * 60 * 60 * 1000).getUTCFullYear();
  return `FA-${istYear}-`;
}

interface OTPRecord {
  id: string;
  identifier: string;
  type: 'email' | 'mobile';
  otpHash: string;
  purpose: 'login' | 'register' | 'reset' | 'verify';
  expiresAt: Date | string;
  usedAt?: Date | string | null;
  attempts: number;
}

interface SessionRecord {
  id: string;
  userId: string;
  refreshToken: string;
  expiresAt: Date | string;
}

// In-memory fallback stores for auth (hashed with Password123)
const authLocalUsers: UserRecord[] = [
  {
    id: 'student-local-fallback-id',
    fullName: 'Aarav Kumar',
    email: 'student@finalattempt.com',
    mobile: '9876543210',
    passwordHash: '$2b$10$34jXxZaMx7fRqxmuqE1b9u7b5y1g8nbm890xKxqvKOgwSdZE/MPrm', // bcrypt hash for Password123
    role: 'student',
    targetExam: 'BPSC Foundation Batch',
    isEmailVerified: true,
    isActive: true
  },
  {
    id: 'faculty-local-fallback-id',
    fullName: 'Dr. Anand Kumar',
    email: 'faculty@finalattempt.com',
    mobile: '9876543211',
    passwordHash: '$2b$10$34jXxZaMx7fRqxmuqE1b9u7b5y1g8nbm890xKxqvKOgwSdZE/MPrm',
    role: 'faculty',
    targetExam: '',
    isEmailVerified: true,
    isActive: true
  },
  {
    id: 'admin-local-fallback-id',
    fullName: 'Admin Director',
    email: 'admin@finalattempt.com',
    mobile: '9876543212',
    passwordHash: '$2b$10$34jXxZaMx7fRqxmuqE1b9u7b5y1g8nbm890xKxqvKOgwSdZE/MPrm',
    role: 'admin',
    targetExam: '',
    isEmailVerified: true,
    isActive: true
  }
];

const authLocalSessions: SessionRecord[] = [];
const authLocalOTPs: OTPRecord[] = [];


// Ensure auth/LMS tables exist in MySQL
async function initializeAuthTables(pool: mysql.Pool) {
  try {
    // Users
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id               VARCHAR(36)  PRIMARY KEY,
        fullName         VARCHAR(255) NOT NULL,
        email            VARCHAR(255) UNIQUE NOT NULL,
        mobile           VARCHAR(20)  UNIQUE,
        passwordHash     VARCHAR(255),
        googleId         VARCHAR(255) UNIQUE,
        role             ENUM('student','faculty','admin') DEFAULT 'student',
        avatarUrl        TEXT,
        isEmailVerified  TINYINT(1)   DEFAULT 0,
        isMobileVerified TINYINT(1)   DEFAULT 0,
        targetExam       VARCHAR(100),
        state            VARCHAR(100),
        district         VARCHAR(100),
        isActive         TINYINT(1)   DEFAULT 1,
        createdAt        DATETIME DEFAULT CURRENT_TIMESTAMP,
        lastLoginAt      DATETIME
      )
    `);

    // Auto-migrate state & district columns if upgrading existing DB
    try { await pool.query('ALTER TABLE users ADD COLUMN state VARCHAR(100)'); } catch (_) {}
    try { await pool.query('ALTER TABLE users ADD COLUMN district VARCHAR(100)'); } catch (_) {}
    try { await pool.query("ALTER TABLE users MODIFY COLUMN role VARCHAR(50) DEFAULT 'student'"); } catch (_) {}

    // Roll numbers: one counter row per prefix (e.g. FA-2026-) so two signups never get the same number
    try { await pool.query('ALTER TABLE users ADD COLUMN rollNumber VARCHAR(50) NULL'); } catch (_) {}
    await pool.query(`
      CREATE TABLE IF NOT EXISTS roll_number_counters (
        prefix     VARCHAR(40) PRIMARY KEY,
        lastNumber INT NOT NULL DEFAULT 0,
        updatedAt  DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);
    // Secret, unguessable token used in the ID card QR (the roll number alone is never enough to look a student up)
    try { await pool.query('ALTER TABLE users ADD COLUMN idCardToken VARCHAR(64) NULL'); } catch (_) {}
    try { await pool.query('ALTER TABLE users ADD UNIQUE INDEX uniq_users_idCardToken (idCardToken)'); } catch (_) {}
    try {
      await pool.query('ALTER TABLE users ADD UNIQUE INDEX uniq_users_rollNumber (rollNumber)');
    } catch (e: any) {
      if (!/Duplicate key name/i.test(String(e?.message))) {
        console.warn('[AuthDB] Could not make users.rollNumber unique (duplicate roll numbers already exist?):', e?.message || e);
      }
    }

    // Seed/Ensure default auth users exist in MySQL table
    for (const u of authLocalUsers) {
      await pool.query(
        `INSERT IGNORE INTO users (id, fullName, email, mobile, passwordHash, role, targetExam, isEmailVerified, isActive)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [u.id, u.fullName, u.email, u.mobile, u.passwordHash, u.role, u.targetExam, u.isEmailVerified ? 1 : 0]
      ).catch(() => {});
    }

    // User Sessions (refresh tokens)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_sessions (
        id           VARCHAR(36)  PRIMARY KEY,
        userId       VARCHAR(36)  NOT NULL,
        refreshToken TEXT         NOT NULL,
        expiresAt    DATETIME     NOT NULL,
        createdAt    DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // OTP Verifications
    await pool.query(`
      CREATE TABLE IF NOT EXISTS otp_verifications (
        id         VARCHAR(36)  PRIMARY KEY,
        identifier VARCHAR(255) NOT NULL,
        type       ENUM('email','mobile') NOT NULL,
        otpHash    VARCHAR(255) NOT NULL,
        purpose    ENUM('login','register','reset','verify') NOT NULL,
        expiresAt  DATETIME     NOT NULL,
        usedAt     DATETIME,
        attempts   INT DEFAULT 0,
        createdAt  DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // LMS Courses
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_courses (
        id            VARCHAR(100) PRIMARY KEY,
        title         VARCHAR(255) NOT NULL,
        slug          VARCHAR(255) UNIQUE NOT NULL,
        category      VARCHAR(50)  NOT NULL,
        description   TEXT,
        thumbnailUrl  TEXT,
        previewVideoUrl TEXT,
        fee           INT          NOT NULL DEFAULT 0,
        discountedFee INT,
        duration      VARCHAR(100),
        schedule      VARCHAR(255),
        enrolledCount INT DEFAULT 0,
        syllabus      JSON,
        features      JSON,
        faq           JSON,
        isPublished   TINYINT(1)   DEFAULT 1,
        isActive      TINYINT(1)   DEFAULT 1,
        createdAt     DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // LMS Sections (Chapters)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_sections (
        id          VARCHAR(100) PRIMARY KEY,
        courseId    VARCHAR(100) NOT NULL,
        title       VARCHAR(255) NOT NULL,
        description TEXT,
        orderIndex  INT          NOT NULL,
        isPublished TINYINT(1)   DEFAULT 1,
        createdAt   DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (courseId) REFERENCES lms_courses(id) ON DELETE CASCADE
      )
    `);

    // LMS Lessons (Video/PDF/Text)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_lessons (
        id            VARCHAR(100) PRIMARY KEY,
        sectionId     VARCHAR(100) NOT NULL,
        courseId      VARCHAR(100) NOT NULL,
        title         VARCHAR(255) NOT NULL,
        type          ENUM('video','pdf','text','quiz','live') DEFAULT 'video',
        videoUrl      TEXT,
        pdfUrl        TEXT,
        textContent   LONGTEXT,
        duration      VARCHAR(50),
        durationSeconds INT,
        orderIndex    INT NOT NULL,
        isFree        TINYINT(1)   DEFAULT 0,
        isPublished   TINYINT(1)   DEFAULT 1,
        createdAt     DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (sectionId) REFERENCES lms_sections(id) ON DELETE CASCADE
      )
    `);

    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN liveClassType VARCHAR(50) DEFAULT 'youtube'"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN liveScheduledAt VARCHAR(100)"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN liveMeetingUrl TEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN liveStatus VARCHAR(50) DEFAULT 'scheduled'"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN recordingUrl TEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN liveStreamKey VARCHAR(100)"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN customRtmpUrl TEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN playbackHlsUrl TEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN notesPdfUrl TEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_lessons ADD COLUMN dppPdfUrl TEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_courses ADD COLUMN courseFormat VARCHAR(50) DEFAULT 'hybrid'"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_courses ADD COLUMN syllabusPdfUrl TEXT"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_courses ADD COLUMN validityMonths INT DEFAULT 12"); } catch (_) {}
    try { await pool.query("ALTER TABLE lms_enrollments ADD COLUMN expiresAt DATETIME NULL"); } catch (_) {}

    // LMS Enrollments
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_enrollments (
        id             VARCHAR(36)  PRIMARY KEY,
        userId         VARCHAR(36)  NOT NULL,
        courseId       VARCHAR(100) NOT NULL,
        paymentOrderId VARCHAR(100),
        paymentStatus  ENUM('pending','paid','free') DEFAULT 'free',
        amountPaid     INT,
        enrolledAt     DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY unique_enrollment (userId, courseId),
        FOREIGN KEY (userId)   REFERENCES users(id)        ON DELETE CASCADE,
        FOREIGN KEY (courseId) REFERENCES lms_courses(id)  ON DELETE CASCADE
      )
    `);

    // LMS Progress (per-lesson)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_progress (
        id              VARCHAR(36) PRIMARY KEY,
        userId          VARCHAR(36) NOT NULL,
        courseId        VARCHAR(100) NOT NULL,
        lessonId        VARCHAR(100) NOT NULL,
        completed       TINYINT(1) DEFAULT 0,
        watchedSeconds  INT DEFAULT 0,
        totalSeconds    INT DEFAULT 0,
        lastPosition    INT DEFAULT 0,
        completedAt     DATETIME,
        updatedAt       DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY unique_progress (userId, lessonId),
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    // Quizzes Table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_quizzes (
        id              VARCHAR(100) PRIMARY KEY,
        courseId        VARCHAR(100) NOT NULL,
        title           VARCHAR(255) NOT NULL,
        description     TEXT,
        timeLimitMins   INT DEFAULT 60,
        passingScore    INT DEFAULT 40,
        isPublished     TINYINT(1) DEFAULT 1,
        createdAt       DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (courseId) REFERENCES lms_courses(id) ON DELETE CASCADE
      )
    `);
    try {
      await pool.query('ALTER TABLE lms_quizzes ADD COLUMN IF NOT EXISTS scheduledReleaseAt VARCHAR(100)');
      await pool.query('ALTER TABLE TestSeries ADD COLUMN IF NOT EXISTS scheduledReleaseAt VARCHAR(100)');
    } catch (_) {}

    // Quiz Questions Table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_quiz_questions (
        id              VARCHAR(36) PRIMARY KEY,
        quizId          VARCHAR(100) NOT NULL,
        questionText    TEXT NOT NULL,
        optionA         TEXT,
        optionB         TEXT,
        optionC         TEXT,
        optionD         TEXT,
        correctAnswer   ENUM('A','B','C','D') NOT NULL,
        explanation     TEXT,
        marks           FLOAT DEFAULT 1.0,
        negativeMarks   FLOAT DEFAULT 0.33,
        FOREIGN KEY (quizId) REFERENCES lms_quizzes(id) ON DELETE CASCADE
      )
    `);

    // Quiz Attempts Table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_quiz_attempts (
        id              VARCHAR(255) PRIMARY KEY,
        userId          VARCHAR(255) NOT NULL,
        quizId          VARCHAR(100) NOT NULL,
        answers         JSON,
        score           FLOAT,
        maxScore        FLOAT,
        passed          TINYINT(1),
        timeTakenSecs   INT,
        submittedAt     DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (quizId) REFERENCES lms_quizzes(id) ON DELETE CASCADE
      )
    `);

    // Ensure ID length is VARCHAR(255) on existing production tables to avoid truncation
    try { await pool.query("ALTER TABLE lms_quiz_attempts MODIFY COLUMN id VARCHAR(255)"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_quiz_attempts MODIFY COLUMN userId VARCHAR(255)"); } catch (e) {}

    // Chat Rooms Table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_chat_rooms (
        id            VARCHAR(255) PRIMARY KEY,
        courseId      VARCHAR(100) NOT NULL,
        title         VARCHAR(255) NOT NULL,
        type          ENUM('general','doubts','announcement') DEFAULT 'general',
        createdAt     DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (courseId) REFERENCES lms_courses(id) ON DELETE CASCADE
      )
    `);

    // Ensure ID length is VARCHAR(255) on existing production tables to avoid truncation of support-${uuid}
    try { await pool.query("ALTER TABLE lms_chat_rooms MODIFY COLUMN id VARCHAR(255)"); } catch (e) {}

    // Chat Messages Table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_chat_messages (
        id            VARCHAR(255) PRIMARY KEY,
        roomId        VARCHAR(255) NOT NULL,
        senderId      VARCHAR(255) NOT NULL,
        messageText   TEXT NOT NULL,
        fileUrl       TEXT,
        fileName      VARCHAR(255),
        createdAt     DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    try { await pool.query("ALTER TABLE lms_chat_messages MODIFY COLUMN id VARCHAR(255), MODIFY COLUMN roomId VARCHAR(255), MODIFY COLUMN senderId VARCHAR(255)"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_chat_messages ADD COLUMN fileUrl TEXT, ADD COLUMN fileName VARCHAR(255)"); } catch (e) {}
    // Drop foreign key constraints if they were created previously so messages from guest/synthetic IDs never fail
    try { await pool.query("ALTER TABLE lms_chat_messages DROP FOREIGN KEY lms_chat_messages_ibfk_2"); } catch (e) {}
    try { await pool.query("ALTER TABLE lms_chat_messages DROP FOREIGN KEY lms_chat_messages_ibfk_1"); } catch (e) {}

    // Course & Lesson Doubts / Q&A Community Threads
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_doubts (
        id            VARCHAR(255) PRIMARY KEY,
        courseId      VARCHAR(255) NOT NULL,
        lessonId      VARCHAR(255),
        userId        VARCHAR(255) NOT NULL,
        userName      VARCHAR(255) NOT NULL,
        userRole      VARCHAR(50) DEFAULT 'student',
        userAvatar    TEXT,
        title         VARCHAR(255) NOT NULL,
        description   TEXT NOT NULL,
        timestampSec  INT DEFAULT 0,
        upvotes       INT DEFAULT 0,
        isResolved    TINYINT(1) DEFAULT 0,
        resolvedAt    DATETIME,
        createdAt     DATETIME DEFAULT CURRENT_TIMESTAMP,
        updatedAt     DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    // Doubt Replies Table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lms_doubt_replies (
        id            VARCHAR(255) PRIMARY KEY,
        doubtId       VARCHAR(255) NOT NULL,
        userId        VARCHAR(255) NOT NULL,
        userName      VARCHAR(255) NOT NULL,
        userRole      VARCHAR(50) DEFAULT 'student',
        userAvatar    TEXT,
        replyText     TEXT NOT NULL,
        isFaculty     TINYINT(1) DEFAULT 0,
        upvotes       INT DEFAULT 0,
        createdAt     DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    console.log('Auth & LMS tables initialized.');
  } catch (err) {
    console.error('Failed to initialize auth/LMS tables:', err);
  }
}



// ─────────────────────────── AuthDB Class ────────────────────────────────────

class AuthDB {
  async getUsers(): Promise<UserRecord[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM users ORDER BY createdAt DESC');
        return rows.map((r: any) => ({ ...r, isEmailVerified: !!r.isEmailVerified, isActive: !!r.isActive }));
      } catch (err) { console.error('[AuthDB] getUsers MySQL error:', err); }
    }
    return db.localStore.users || [];
  }

  async getUsersWithEnrollments(): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [users]: any = await mysqlPool.query('SELECT id, fullName, email, mobile, rollNumber, role, targetExam, isEmailVerified, isActive, createdAt, lastLoginAt FROM users ORDER BY createdAt DESC');
        const [enrollments]: any = await mysqlPool.query(`
          SELECT e.*, c.title as courseTitle, c.category as batchCategory, c.schedule as batchSchedule
          FROM lms_enrollments e
          JOIN lms_courses c ON c.id = e.courseId
        `);

        return users.map((u: any) => {
          const userEnrs = enrollments.filter((e: any) => e.userId === u.id);
          return {
            ...u,
            isEmailVerified: !!u.isEmailVerified,
            isActive: !!u.isActive,
            enrollments: userEnrs.map((e: any) => ({
              id: e.id,
              courseId: e.courseId,
              courseTitle: e.courseTitle,
              batch: e.batchCategory || e.batchSchedule || 'Standard Batch',
              paymentOrderId: e.paymentOrderId || 'N/A',
              paymentStatus: e.paymentStatus || 'free',
              amountPaid: e.amountPaid || 0,
              enrolledAt: e.enrolledAt
            }))
          };
        });
      } catch (err) { console.error('[AuthDB] getUsersWithEnrollments MySQL error:', err); }
    }
    const localUsers = db.localStore.users || [];
    return localUsers.map(u => ({
      ...u,
      enrollments: (lmsLocalEnrollments || []).filter(e => e.userId === u.id)
    }));
  }

  async updateUserActiveStatus(userId: string, isActive: boolean): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('UPDATE users SET isActive = ? WHERE id = ?', [isActive ? 1 : 0, userId]);
        return true;
      } catch (err) { console.error('[AuthDB] updateUserActiveStatus MySQL error:', err); }
    }
    const u = (db.localStore.users || []).find(user => user.id === userId);
    if (u) { 
      u.isActive = isActive; 
      db.saveLocalData();
      return true; 
    }
    return false;
  }

  async deleteUser(userId: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM users WHERE id = ?', [userId]);
        return true;
      } catch (err) { console.error('[AuthDB] deleteUser MySQL error:', err); }
    }
    const idx = (db.localStore.users || []).findIndex(user => user.id === userId);
    if (idx >= 0) { 
      db.localStore.users!.splice(idx, 1); 
      db.saveLocalData();
      return true; 
    }
    return false;
  }

  // ── Users ──────────────────────────────────────────────────────────────────
  async createUser(user: UserRecord): Promise<UserRecord> {

    if (mysqlPool) {
      try {
        await mysqlPool.query(
          `INSERT INTO users (id, fullName, email, mobile, passwordHash, googleId, role, avatarUrl, isEmailVerified, targetExam, isActive)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
          [user.id, user.fullName, user.email, user.mobile || null, user.passwordHash || null,
           user.googleId || null, user.role, user.avatarUrl || null, user.isEmailVerified ? 1 : 0,
           user.targetExam || null]
        );
        await this.assignRollOnCreate(user);
        return user;
      } catch (err) { console.error('[AuthDB] createUser MySQL error:', err); }
    }
    if (!db.localStore.users) db.localStore.users = [];
    db.localStore.users.push(user);
    db.saveLocalData();
    await this.assignRollOnCreate(user);
    return user;
  }

  /** New students get a roll number straight away; a failure here must never block signup. */
  private async assignRollOnCreate(user: UserRecord): Promise<void> {
    if ((user.role || 'student') !== 'student') return;
    try {
      user.rollNumber = await this.assignRollNumber(user.id);
    } catch (err: any) {
      console.error('[AuthDB] Roll number allotment failed for new user (admin can auto-assign later):', err?.message || err);
    }
  }

  /** Next free number for a prefix, e.g. FA-2026-0042. Atomic in MySQL, so parallel signups get different numbers. */
  async allocateRollNumber(prefix: string = defaultRollPrefix()): Promise<string> {
    const format = (n: number) => `${prefix}${String(n).padStart(4, '0')}`;
    if (mysqlPool) {
      const conn = await mysqlPool.getConnection();
      try {
        const likePrefix = prefix.replace(/[\\%_]/g, (c) => `\\${c}`) + '%';
        // First use of a prefix: start after the highest number already given out by hand or by the old bulk tool
        await conn.query(
          `INSERT IGNORE INTO roll_number_counters (prefix, lastNumber)
           SELECT ?, COALESCE(MAX(CAST(SUBSTRING(rollNumber, ?) AS UNSIGNED)), 0) FROM users WHERE rollNumber LIKE ?`,
          [prefix, prefix.length + 1, likePrefix]
        );
        // GREATEST keeps numbering above 1000 even if the counter was seeded lower
        await conn.query(
          'UPDATE roll_number_counters SET lastNumber = LAST_INSERT_ID(GREATEST(lastNumber, ?) + 1) WHERE prefix = ?',
          [ROLL_NUMBER_FLOOR, prefix]
        );
        const [[row]]: any = await conn.query('SELECT LAST_INSERT_ID() AS n');
        return format(Number(row.n));
      } finally {
        conn.release();
      }
    }
    // Local (no MySQL) fallback: highest existing + 1
    const used = (db.localStore.users || [])
      .map((u: any) => String(u.rollNumber || ''))
      .filter(r => r.startsWith(prefix))
      .map(r => parseInt(r.slice(prefix.length), 10))
      .filter(n => !isNaN(n));
    return format(Math.max(ROLL_NUMBER_FLOOR, ...used) + 1);
  }

  /** Gives every student who has no roll number the next one in line (oldest accounts first). Safe to run again. */
  async assignMissingRollNumbers(prefix: string = defaultRollPrefix()): Promise<number> {
    let ids: string[];
    if (mysqlPool) {
      const [rows]: any = await mysqlPool.query(
        "SELECT id FROM users WHERE (role = 'student' OR role IS NULL OR role = '') AND (rollNumber IS NULL OR rollNumber = '') ORDER BY createdAt ASC"
      );
      ids = rows.map((r: any) => String(r.id));
    } else {
      ids = (db.localStore.users || [])
        .filter((u: any) => (!u.role || u.role === 'student') && !String(u.rollNumber || '').trim())
        .map((u: any) => String(u.id));
    }
    let assigned = 0;
    for (const id of ids) {
      try { await this.assignRollNumber(id, prefix); assigned++; } catch (err: any) {
        console.error(`[AuthDB] Could not give user ${id} a roll number:`, err?.message || err);
      }
    }
    if (assigned) console.log(`[AuthDB] Gave roll numbers to ${assigned} student(s) who had none.`);
    return assigned;
  }

  /**
   * Gives a student a roll number if they have none. Returns their roll number
   * (the existing one if already set). Retries if a number was taken by hand meanwhile.
   */
  async assignRollNumber(userId: string, prefix: string = defaultRollPrefix()): Promise<string> {
    if (mysqlPool) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const [[current]]: any = await mysqlPool.query('SELECT rollNumber FROM users WHERE id = ? LIMIT 1', [userId]);
        if (current?.rollNumber && String(current.rollNumber).trim()) return String(current.rollNumber);
        const roll = await this.allocateRollNumber(prefix);
        try {
          const [result]: any = await mysqlPool.query(
            "UPDATE users SET rollNumber = ? WHERE id = ? AND (rollNumber IS NULL OR rollNumber = '')",
            [roll, userId]
          );
          if (result.affectedRows > 0) return roll;
        } catch (err: any) {
          if (err?.code === 'ER_DUP_ENTRY') continue; // number already used by someone, take the next one
          throw err;
        }
      }
      throw new Error('Could not find a free roll number after 5 tries.');
    }
    const u: any = (db.localStore.users || []).find((x: any) => x.id === userId);
    if (!u) throw new Error('User not found.');
    if (u.rollNumber) return u.rollNumber;
    u.rollNumber = await this.allocateRollNumber(prefix);
    db.saveLocalData();
    return u.rollNumber;
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM users WHERE email = ? LIMIT 1', [email]);
        if (rows && rows.length > 0) return { ...rows[0], isEmailVerified: !!rows[0].isEmailVerified, isActive: !!rows[0].isActive } as UserRecord;
        return null;
      } catch (err) { console.error('[AuthDB] findUserByEmail MySQL error:', err); }
    }
    return (db.localStore.users || []).find(u => u.email === email) || null;
  }

  async findUserByMobile(mobile: string): Promise<UserRecord | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM users WHERE mobile = ? LIMIT 1', [mobile]);
        if (rows && rows.length > 0) return { ...rows[0], isEmailVerified: !!rows[0].isEmailVerified, isActive: !!rows[0].isActive } as UserRecord;
        return null;
      } catch (err) { console.error('[AuthDB] findUserByMobile MySQL error:', err); }
    }
    return (db.localStore.users || []).find(u => u.mobile === mobile) || null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM users WHERE id = ? LIMIT 1', [id]);
        if (rows && rows.length > 0) return { ...rows[0], isEmailVerified: !!rows[0].isEmailVerified, isActive: !!rows[0].isActive } as UserRecord;
        return null;
      } catch (err) { console.error('[AuthDB] findUserById MySQL error:', err); }
    }
    return (db.localStore.users || []).find(u => u.id === id) || null;
  }

  async verifyUserEmail(userId: string): Promise<void> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('UPDATE users SET isEmailVerified = 1 WHERE id = ?', [userId]);
        return;
      } catch (err) { console.error('[AuthDB] verifyUserEmail MySQL error:', err); }
    }
    const u = (db.localStore.users || []).find(u => u.id === userId);
    if (u) {
      u.isEmailVerified = true;
      db.saveLocalData();
    }
  }

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('UPDATE users SET passwordHash = ? WHERE id = ?', [passwordHash, userId]);
        return;
      } catch (err) { console.error('[AuthDB] updatePassword MySQL error:', err); }
    }
    const u = (db.localStore.users || []).find(u => u.id === userId);
    if (u) {
      u.passwordHash = passwordHash;
      db.saveLocalData();
    }
  }

  async updateProfile(userId: string, data: { fullName?: string; email?: string; mobile?: string; rollNumber?: string; state?: string; district?: string; targetExam?: string; avatarUrl?: string; role?: 'student' | 'faculty' | 'admin' }): Promise<void> {
    if (mysqlPool) {
      try {
        const setClauses: string[] = [];
        const params: any[] = [];
        if (data.fullName !== undefined) { setClauses.push('fullName = ?'); params.push(data.fullName); }
        if (data.email !== undefined) { setClauses.push('email = ?'); params.push(data.email); }
        if (data.mobile !== undefined) { setClauses.push('mobile = ?'); params.push(data.mobile); }
        if (data.rollNumber !== undefined) { setClauses.push('rollNumber = ?'); params.push(data.rollNumber); }
        if (data.state !== undefined) { setClauses.push('state = ?'); params.push(data.state); }
        if (data.district !== undefined) { setClauses.push('district = ?'); params.push(data.district); }
        if (data.targetExam !== undefined) { setClauses.push('targetExam = ?'); params.push(data.targetExam); }
        if (data.avatarUrl !== undefined) { setClauses.push('avatarUrl = ?'); params.push(data.avatarUrl); }
        if (data.role !== undefined) { setClauses.push('role = ?'); params.push(data.role); }

        if (setClauses.length > 0) {
          params.push(userId);
          await mysqlPool.query(`UPDATE users SET ${setClauses.join(', ')} WHERE id = ?`, params);
        }
        return;
      } catch (err) { console.error('[AuthDB] updateProfile MySQL error:', err); }
    }
    const u = (db.localStore.users || []).find(user => user.id === userId);
    if (u) {
      if (data.fullName !== undefined) u.fullName = data.fullName;
      if (data.email !== undefined) u.email = data.email;
      if (data.mobile !== undefined) u.mobile = data.mobile;
      if (data.rollNumber !== undefined) (u as any).rollNumber = data.rollNumber;
      if (data.state !== undefined) (u as any).state = data.state;
      if (data.district !== undefined) (u as any).district = data.district;
      if (data.targetExam !== undefined) u.targetExam = data.targetExam;
      if (data.avatarUrl !== undefined) u.avatarUrl = data.avatarUrl;
      if (data.role !== undefined) u.role = data.role;
      db.saveLocalData();
    }
  }

  async updateLastLogin(userId: string): Promise<void> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('UPDATE users SET lastLoginAt = NOW() WHERE id = ?', [userId]);
      } catch (err) { /* non-critical */ }
    }
  }

  // ── Sessions ───────────────────────────────────────────────────────────────
  async createSession(userId: string, sessionId: string, refreshToken: string, expiresAt: Date): Promise<void> {
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO user_sessions (id, userId, refreshToken, expiresAt) VALUES (?, ?, ?, ?)',
          [sessionId, userId, refreshToken, expiresAt]
        );
        return;
      } catch (err: any) {
        console.error('[AuthDB] createSession MySQL error:', err);
        if (err && (err.code === 'ER_NO_REFERENCED_ROW_2' || err.errno === 1452 || String(err.message).includes('foreign key constraint'))) {
          try {
            await mysqlPool.query(
              `INSERT IGNORE INTO users (id, fullName, email, mobile, passwordHash, role, isEmailVerified, isActive)
               VALUES (?, ?, ?, ?, ?, 'student', 1, 1)`,
              [userId, 'Student User', `${userId}@finalattempt.com`, '9876543210', '$2b$10$34jXxZaMx7fRqxmuqE1b9u7b5y1g8nbm890xKxqvKOgwSdZE/MPrm']
            );
            await mysqlPool.query(
              'INSERT INTO user_sessions (id, userId, refreshToken, expiresAt) VALUES (?, ?, ?, ?)',
              [sessionId, userId, refreshToken, expiresAt]
            );
            return;
          } catch (retryErr) {
            console.error('[AuthDB] createSession retry error:', retryErr);
          }
        }
      }
    }
    if (!db.localStore.sessions) db.localStore.sessions = [];
    db.localStore.sessions.push({ id: sessionId, userId, refreshToken, expiresAt });
    db.saveLocalData();
  }

  async findSession(userId: string, sessionId: string): Promise<SessionRecord | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          'SELECT * FROM user_sessions WHERE id = ? AND userId = ? AND expiresAt > NOW() LIMIT 1',
          [sessionId, userId]
        );
        return rows && rows.length > 0 ? rows[0] : null;
      } catch (err) { console.error('[AuthDB] findSession MySQL error:', err); }
    }
    return (db.localStore.sessions || []).find(s => s.id === sessionId && s.userId === userId) || null;
  }

  async deleteSession(sessionId: string): Promise<void> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM user_sessions WHERE id = ?', [sessionId]);
        return;
      } catch (err) {
        // ECONNRESET / MySQL dropped — degrade gracefully, do NOT throw
        // This prevents auth refresh from failing mid-rotation
        console.warn('[AuthDB] deleteSession MySQL unavailable, using local fallback:', (err as any).code || (err as any).message);
      }
    }
    // Always clean local store too
    const idx = (db.localStore.sessions || []).findIndex(s => s.id === sessionId);
    if (idx >= 0) {
      db.localStore.sessions!.splice(idx, 1);
      db.saveLocalData();
    }
  }

  async deleteAllUserSessions(userId: string): Promise<void> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM user_sessions WHERE userId = ?', [userId]);
        return;
      } catch (err) { console.error('[AuthDB] deleteAllUserSessions MySQL error:', err); }
    }
    const filtered = (db.localStore.sessions || []).filter(s => s.userId !== userId);
    db.localStore.sessions = filtered;
    db.saveLocalData();
  }

  // ── OTP ────────────────────────────────────────────────────────────────────
  async createOTP(identifier: string, type: 'email' | 'mobile', otpHash: string, purpose: 'login' | 'register' | 'reset' | 'verify', expiresAt: Date): Promise<void> {
    const { v4: uuid } = await import('uuid');
    const id = uuid();
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO otp_verifications (id, identifier, type, otpHash, purpose, expiresAt) VALUES (?, ?, ?, ?, ?, ?)',
          [id, identifier, type, otpHash, purpose, expiresAt]
        );
        return;
      } catch (err) { console.error('[AuthDB] createOTP MySQL error:', err); }
    }
    if (!db.localStore.otps) db.localStore.otps = [];
    db.localStore.otps.push({ id, identifier, type, otpHash, purpose, expiresAt, attempts: 0, usedAt: null });
    db.saveLocalData();
  }

  async getLatestOTP(identifier: string, type: 'email' | 'mobile', purpose: 'login' | 'register' | 'reset' | 'verify'): Promise<OTPRecord | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          'SELECT * FROM otp_verifications WHERE identifier = ? AND type = ? AND purpose = ? AND usedAt IS NULL ORDER BY createdAt DESC LIMIT 1',
          [identifier, type, purpose]
        );
        return rows && rows.length > 0 ? rows[0] : null;
      } catch (err) { console.error('[AuthDB] getLatestOTP MySQL error:', err); }
    }
    return (db.localStore.otps || []).filter(o => o.identifier === identifier && o.type === type && o.purpose === purpose && !o.usedAt).pop() || null;
  }

  async incrementOTPAttempts(otpId: string): Promise<void> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = ?', [otpId]);
        return;
      } catch (err) { /* non-critical */ }
    }
    const rec = (db.localStore.otps || []).find(o => o.id === otpId);
    if (rec) {
      rec.attempts++;
      db.saveLocalData();
    }
  }

  async markOTPUsed(otpId: string): Promise<void> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('UPDATE otp_verifications SET usedAt = NOW() WHERE id = ?', [otpId]);
        return;
      } catch (err) { /* non-critical */ }
    }
    const rec = (db.localStore.otps || []).find(o => o.id === otpId);
    if (rec) {
      rec.usedAt = new Date();
      db.saveLocalData();
    }
  }
}

export const db = new BackendDB();
export const authDB = new AuthDB();

// ═════════════════════════════════════════════════════════════════════════════
//  LMS DATABASE — courses, sections, lessons, enrollments, progress
// ═════════════════════════════════════════════════════════════════════════════

class LmsDB {
  // ── Courses ────────────────────────────────────────────────────────────────
  async getCourses(includeUnpublished: boolean = false): Promise<any[]> {
    if (mysqlPool) {
      try {
        const baseSelect = `
          SELECT c.*,
                 COALESCE(
                   GREATEST(
                     COALESCE(c.enrolledCount, 0),
                     COALESCE((SELECT COUNT(DISTINCT e.userId) FROM lms_enrollments e WHERE e.courseId = c.id OR e.courseId = c.slug), 0)
                   ),
                   0
                 ) AS enrolledCount
          FROM lms_courses c
        `;
        const query = includeUnpublished
          ? `${baseSelect} WHERE c.isActive = 1 AND (c.category IS NULL OR c.category != 'Test Series') AND c.id NOT LIKE 'ts-%' AND c.slug NOT LIKE '%test-series%' ORDER BY c.enrolledCount DESC`
          : `${baseSelect} WHERE c.isActive = 1 AND c.isPublished = 1 AND (c.category IS NULL OR c.category != 'Test Series') AND c.id NOT LIKE 'ts-%' AND c.slug NOT LIKE '%test-series%' ORDER BY c.enrolledCount DESC`;
        const [rows]: any = await mysqlPool.query(query);
        return rows.map((r: any) => ({
          ...r,
          isPublished: Boolean(r.isPublished),
          syllabus: typeof r.syllabus === 'string' ? JSON.parse(r.syllabus) : r.syllabus,
          features: typeof r.features === 'string' ? JSON.parse(r.features) : r.features,
          faq:      typeof r.faq      === 'string' ? JSON.parse(r.faq)      : r.faq,
          faculty:  typeof r.faculty  === 'string' ? JSON.parse(r.faculty)  : r.faculty,
          demoLectures: typeof r.demoLectures === 'string' ? JSON.parse(r.demoLectures) : r.demoLectures,
          fee: r.fee,
          originalPrice: r.originalPrice || null,
          discount: r.discount || null
        }));
      } catch (err) { 
        console.error('[LmsDB] getCourses MySQL error, serving local fallback:', err); 
        handlePoolDegrade(err);
        const courses = (db.localStore.courses || []).filter(c => c.category !== 'Test Series' && !c.id?.startsWith('ts-') && !c.slug?.includes('test-series'));
        return includeUnpublished ? courses : courses.filter(c => c.isPublished !== false);
      }
    }
    const courses = (db.localStore.courses || []).filter(c => c.category !== 'Test Series' && !c.id?.startsWith('ts-') && !c.slug?.includes('test-series'));
    return includeUnpublished ? courses : courses.filter(c => c.isPublished !== false);
  }

  async getTestSeriesById(idOrSlug: string): Promise<any | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM TestSeries WHERE id = ? OR slug = ? LIMIT 1', [idOrSlug, idOrSlug]);
        if (rows && rows.length > 0) return rows[0];
      } catch (err) {
        console.error('[LmsDB] getTestSeriesById MySQL error:', err);
      }
    }
    return null;
  }

  async getCourseById(id: string): Promise<any | null> {
    const altSlug1 = id.replace(/_/g, '-');
    const altSlug2 = id.replace(/-/g, '_');
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          'SELECT * FROM lms_courses WHERE id = ? OR slug = ? OR id = ? OR slug = ? OR id = ? OR slug = ? LIMIT 1',
          [id, id, altSlug1, altSlug1, altSlug2, altSlug2]
        );
        if (!rows || rows.length === 0) return null;
        const r = rows[0];
        return {
          ...r,
          isPublished: Boolean(r.isPublished),
          syllabus: typeof r.syllabus === 'string' ? JSON.parse(r.syllabus) : r.syllabus,
          features: typeof r.features === 'string' ? JSON.parse(r.features) : r.features,
          faq:      typeof r.faq      === 'string' ? JSON.parse(r.faq)      : r.faq,
          faculty:  typeof r.faculty  === 'string' ? JSON.parse(r.faculty)  : r.faculty,
          demoLectures: typeof r.demoLectures === 'string' ? JSON.parse(r.demoLectures) : r.demoLectures,
          fee: r.fee,
          discountedPrice: r.discountedFee ? Number(r.discountedFee) : null,  // map DB column discountedFee → discountedPrice
          originalPrice: r.originalPrice || null,
          discount: r.discount || null
        };
      } catch (err) { 
        console.error('[LmsDB] getCourseById MySQL error, serving local fallback:', err); 
        return db.localStore.courses.find(c => c.id === id || (c as any).slug === id || c.id === altSlug1 || (c as any).slug === altSlug1 || c.id === altSlug2 || (c as any).slug === altSlug2) || null;
      }
    }
    return db.localStore.courses.find(c => c.id === id || (c as any).slug === id || c.id === altSlug1 || (c as any).slug === altSlug1 || c.id === altSlug2 || (c as any).slug === altSlug2) || null;
  }

  async createCourse(data: any): Promise<any> {
    const rawSlug = (data.slug || data.title?.toLowerCase()?.replace(/[^a-z0-9]+/g, '-') || `course-${Date.now()}`)
      .replace(/(^-|-$)/g, '')
      .toLowerCase();
    let slug = rawSlug || `course-${Date.now()}`;
    data.id = data.id || slug || `course-${Date.now()}`;

    if (mysqlPool) {
      try {
        const [existing]: any = await mysqlPool.query('SELECT id FROM lms_courses WHERE slug = ? AND id != ? LIMIT 1', [slug, data.id]);
        if (existing && existing.length > 0) {
          slug = `${slug}-${Date.now().toString().slice(-4)}`;
        }
        data.slug = slug;

        await mysqlPool.query(
          `INSERT INTO lms_courses (id, title, slug, exam, category, description, overview, thumbnailUrl, bannerUrl, fee, originalPrice, discount, duration, schedule, syllabusPdfUrl, enrolledCount, syllabus, features, faq, faculty, demoLectures, isPublished)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             title = VALUES(title),
             slug = VALUES(slug),
             exam = VALUES(exam),
             category = VALUES(category),
             description = VALUES(description),
             overview = VALUES(overview),
             thumbnailUrl = VALUES(thumbnailUrl),
             bannerUrl = VALUES(bannerUrl),
             fee = VALUES(fee),
             originalPrice = VALUES(originalPrice),
             discount = VALUES(discount),
             duration = VALUES(duration),
             schedule = VALUES(schedule),
             syllabusPdfUrl = VALUES(syllabusPdfUrl),
             syllabus = VALUES(syllabus),
             features = VALUES(features),
             faq = VALUES(faq),
             faculty = VALUES(faculty),
             demoLectures = VALUES(demoLectures),
             isPublished = VALUES(isPublished)`,
          [
            data.id, data.title, slug, data.exam || 'BPSC', data.category || 'Prelims', data.description || '', data.overview || '',
            data.thumbnailUrl || null, data.bannerUrl || null,
            data.fee || 0, data.originalPrice || null, data.discount || null, data.duration || '', data.schedule || '', data.syllabusPdfUrl || null,
            JSON.stringify(data.syllabus || []),
            JSON.stringify(data.features || []),
            JSON.stringify(data.faq || []),
            JSON.stringify(data.faculty || []),
            JSON.stringify(data.demoLectures || []),
            data.isPublished ? 1 : 0
          ]
        ).catch(async () => {
          // Fallback if extra columns are missing in older MySQL schemas
          await mysqlPool.query(
            `INSERT INTO lms_courses (id, title, slug, exam, category, description, fee, duration, schedule, enrolledCount, syllabus, features, faq, isPublished)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               title = VALUES(title),
               slug = VALUES(slug),
               exam = VALUES(exam),
               category = VALUES(category),
               description = VALUES(description),
               fee = VALUES(fee),
               duration = VALUES(duration),
               schedule = VALUES(schedule),
               syllabus = VALUES(syllabus),
               features = VALUES(features),
               faq = VALUES(faq),
               isPublished = VALUES(isPublished)`,
            [
              data.id, data.title, slug, data.exam || 'BPSC', data.category || 'Prelims', data.description,
              data.fee || 0, data.duration || '', data.schedule || '',
              JSON.stringify(data.syllabus || []),
              JSON.stringify(data.features || []),
              JSON.stringify(data.faq || []),
              data.isPublished ? 1 : 0
            ]
          );
        });
        const existsLocal = db.localStore.courses.findIndex(c => c.id === data.id || c.slug === slug);
        if (existsLocal >= 0) {
          db.localStore.courses[existsLocal] = { ...db.localStore.courses[existsLocal], ...data, slug };
        } else {
          db.localStore.courses.push({ ...data, slug });
        }
        db.saveLocalData();
        return { ...data, slug };
      } catch (err) {
        console.error('[LmsDB] createCourse MySQL error:', err);
        throw err;
      }
    }

    data.slug = slug;
    if (!db.localStore.courses.some(c => c.id === data.id)) {
      db.localStore.courses.push({
        ...data,
        slug,
        thumbnailUrl: data.thumbnailUrl || '',
        bannerUrl: data.bannerUrl || '',
        syllabus: typeof data.syllabus === 'string' ? JSON.parse(data.syllabus) : data.syllabus || [],
        features: typeof data.features === 'string' ? JSON.parse(data.features) : data.features || [],
        faq: typeof data.faq === 'string' ? JSON.parse(data.faq) : data.faq || [],
        faculty: typeof data.faculty === 'string' ? JSON.parse(data.faculty) : data.faculty || [],
        demoLectures: typeof data.demoLectures === 'string' ? JSON.parse(data.demoLectures) : data.demoLectures || []
      });
      db.saveLocalData();
    }
    return { ...data, slug };
  }

  async updateCourse(id: string, updates: any): Promise<boolean> {
    if (updates.slug !== undefined) {
      const clean = updates.slug ? String(updates.slug).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/(^-|-$)/g, '') : '';
      if (clean) updates.slug = clean;
    }
    if (mysqlPool) {
      try {
        const fields: string[] = [];
        const vals: any[] = [];
        if (updates.slug !== undefined && updates.slug) { fields.push('slug = ?'); vals.push(updates.slug); }
        if (updates.title !== undefined) { fields.push('title = ?'); vals.push(updates.title); }
        if (updates.description !== undefined) { fields.push('description = ?'); vals.push(updates.description); }
        if (updates.overview !== undefined) { fields.push('overview = ?'); vals.push(updates.overview); }
        if (updates.thumbnailUrl !== undefined) { fields.push('thumbnailUrl = ?'); vals.push(updates.thumbnailUrl); }
        if (updates.bannerUrl !== undefined) { fields.push('bannerUrl = ?'); vals.push(updates.bannerUrl); }
        if (updates.exam !== undefined) { fields.push('exam = ?'); vals.push(updates.exam); }
        if (updates.category !== undefined) { fields.push('category = ?'); vals.push(updates.category); }
        if (updates.fee !== undefined) { fields.push('fee = ?'); vals.push(updates.fee); }
        if (updates.originalPrice !== undefined) { fields.push('originalPrice = ?'); vals.push(updates.originalPrice); }
        if (updates.discount !== undefined) { fields.push('discount = ?'); vals.push(updates.discount); }
        if (updates.duration !== undefined) { fields.push('duration = ?'); vals.push(updates.duration); }
        if (updates.schedule !== undefined) { fields.push('schedule = ?'); vals.push(updates.schedule); }
        if (updates.syllabusPdfUrl !== undefined) { fields.push('syllabusPdfUrl = ?'); vals.push(updates.syllabusPdfUrl); }
        if (updates.isPublished !== undefined) { fields.push('isPublished = ?'); vals.push(updates.isPublished ? 1 : 0); }
        if (updates.syllabus !== undefined) { fields.push('syllabus = ?'); vals.push(typeof updates.syllabus === 'string' ? updates.syllabus : JSON.stringify(updates.syllabus)); }
        if (updates.features !== undefined) { fields.push('features = ?'); vals.push(typeof updates.features === 'string' ? updates.features : JSON.stringify(updates.features)); }
        if (updates.faq !== undefined) { fields.push('faq = ?'); vals.push(typeof updates.faq === 'string' ? updates.faq : JSON.stringify(updates.faq)); }
        if (updates.faculty !== undefined) { fields.push('faculty = ?'); vals.push(typeof updates.faculty === 'string' ? updates.faculty : JSON.stringify(updates.faculty)); }
        if (updates.demoLectures !== undefined) { fields.push('demoLectures = ?'); vals.push(typeof updates.demoLectures === 'string' ? updates.demoLectures : JSON.stringify(updates.demoLectures)); }

        if (fields.length > 0) {
          vals.push(id, id);
          await mysqlPool.query(`UPDATE lms_courses SET ${fields.join(', ')} WHERE id = ? OR slug = ?`, vals).catch(async (e) => {
            const safeFields: string[] = [];
            const safeVals: any[] = [];
            if (updates.slug !== undefined && updates.slug) { safeFields.push('slug = ?'); safeVals.push(updates.slug); }
            if (updates.title !== undefined) { safeFields.push('title = ?'); safeVals.push(updates.title); }
            if (updates.description !== undefined) { safeFields.push('description = ?'); safeVals.push(updates.description); }
            if (updates.thumbnailUrl !== undefined) { safeFields.push('thumbnailUrl = ?'); safeVals.push(updates.thumbnailUrl); }
            if (updates.bannerUrl !== undefined) { safeFields.push('bannerUrl = ?'); safeVals.push(updates.bannerUrl); }
            if (updates.exam !== undefined) { safeFields.push('exam = ?'); safeVals.push(updates.exam); }
            if (updates.category !== undefined) { safeFields.push('category = ?'); safeVals.push(updates.category); }
            if (updates.fee !== undefined) { safeFields.push('fee = ?'); safeVals.push(updates.fee); }
            if (updates.duration !== undefined) { safeFields.push('duration = ?'); safeVals.push(updates.duration); }
            if (updates.schedule !== undefined) { safeFields.push('schedule = ?'); safeVals.push(updates.schedule); }
            if (updates.isPublished !== undefined) { safeFields.push('isPublished = ?'); safeVals.push(updates.isPublished ? 1 : 0); }
            if (safeFields.length > 0) {
              safeVals.push(id, id);
              await mysqlPool.query(`UPDATE lms_courses SET ${safeFields.join(', ')} WHERE id = ? OR slug = ?`, safeVals);
            }
          });
        }

        // Also update TestSeries table if present
        if (updates.isPublished !== undefined || updates.title !== undefined || updates.description !== undefined) {
          const tsFields: string[] = [];
          const tsVals: any[] = [];
          if (updates.isPublished !== undefined) { tsFields.push('isPublished = ?'); tsVals.push(updates.isPublished ? 1 : 0); }
          if (updates.title !== undefined) { tsFields.push('title = ?'); tsVals.push(updates.title); }
          if (updates.description !== undefined) { tsFields.push('description = ?'); tsVals.push(updates.description); }
          if (tsFields.length > 0) {
            tsVals.push(id, id);
            await mysqlPool.query(`UPDATE TestSeries SET ${tsFields.join(', ')} WHERE id = ? OR slug = ?`, tsVals).catch(() => null);
          }
        }
        const localIdx = db.localStore.courses.findIndex(c => c.id === id || c.slug === id);
        if (localIdx >= 0) {
          db.localStore.courses[localIdx] = { ...db.localStore.courses[localIdx], ...updates };
          db.saveLocalData();
        }
        return true;
      } catch (err) {
        console.error('[LmsDB] updateCourse MySQL error:', err);
        throw err;
      }
    }
    const idx = db.localStore.courses.findIndex(c => c.id === id || c.slug === id);
    if (idx >= 0) {
      db.localStore.courses[idx] = { ...db.localStore.courses[idx], ...updates };
      db.saveLocalData();
      return true;
    }
    return false;
  }

  async deleteCourse(id: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM lms_courses WHERE id = ?', [id]);
        return true;
      } catch (err) {
        console.error('[LmsDB] deleteCourse MySQL error:', err);
        throw err;
      }
    }
    const idx = db.localStore.courses.findIndex(c => c.id === id);
    if (idx >= 0) {
      db.localStore.courses.splice(idx, 1);
      db.saveLocalData();
      return true;
    }
    return false;
  }

  async createSection(data: { id: string; courseId: string; title: string; orderIndex: number }): Promise<any> {
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO lms_sections (id, courseId, title, orderIndex, isPublished) VALUES (?, ?, ?, ?, 1)',
          [data.id, data.courseId, data.title, data.orderIndex]
        );
        return data;
      } catch (err) {
        console.error('[LmsDB] createSection MySQL error, falling back to local storage:', err);
      }
    }
    db.localStore.sections.push({ ...data, isPublished: 1 });
    db.saveLocalData();
    return data;
  }

  async updateSection(id: string, title: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('UPDATE lms_sections SET title = ? WHERE id = ?', [title, id]);
        return true;
      } catch (err) {
        console.error('[LmsDB] updateSection MySQL error, falling back to local storage:', err);
      }
    }
    const idx = db.localStore.sections.findIndex(s => s.id === id);
    if (idx >= 0) {
      db.localStore.sections[idx].title = title;
      db.saveLocalData();
      return true;
    }
    return true;
  }

  async deleteSection(id: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM lms_sections WHERE id = ?', [id]);
        return true;
      } catch (err) {
        console.error('[LmsDB] deleteSection MySQL error, falling back to local storage:', err);
      }
    }
    const idx = db.localStore.sections.findIndex(s => s.id === id);
    if (idx >= 0) {
      db.localStore.sections.splice(idx, 1);
      db.saveLocalData();
    }
    return true;
  }

  async getSectionsByCourseId(courseId: string): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          'SELECT * FROM lms_sections WHERE courseId = ? AND isPublished = 1 ORDER BY orderIndex ASC', [courseId]
        );
        return rows;
      } catch (err) { console.error('[LmsDB] getSections MySQL error:', err); }
    }
    return db.localStore.sections.filter(s => s.courseId === courseId);
  }

  // ── Lessons ────────────────────────────────────────────────────────────────
  async getLessonsBySectionId(sectionId: string): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          'SELECT * FROM lms_lessons WHERE sectionId = ? AND isPublished = 1 ORDER BY orderIndex ASC', [sectionId]
        );
        return rows.map((r: any) => ({ ...r, isFree: !!r.isFree }));
      } catch (err) { console.error('[LmsDB] getLessons MySQL error:', err); }
    }
    return db.localStore.lessons.filter(l => l.sectionId === sectionId);
  }

  async getLessonById(id: string): Promise<any | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM lms_lessons WHERE id = ? LIMIT 1', [id]);
        if (rows && rows.length > 0) return { ...rows[0], isFree: !!rows[0].isFree };
      } catch (err) { console.error('[LmsDB] getLessonById MySQL error:', err); }
    }
    const found = db.localStore.lessons.find(l => l.id === id);
    return found || null;
  }

  async getLessonByStreamKey(streamKey: string): Promise<any | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          'SELECT * FROM lms_lessons WHERE liveStreamKey = ? AND isPublished = 1 LIMIT 1',
          [streamKey]
        );
        if (rows && rows.length > 0) return { ...rows[0], isFree: !!rows[0].isFree };
      } catch (err) { console.error('[LmsDB] getLessonByStreamKey MySQL error:', err); }
    }
    const found = db.localStore.lessons.find(l => l.liveStreamKey === streamKey && l.isPublished !== 0);
    return found || null;
  }

  async createLesson(data: {
    id: string;
    sectionId: string;
    courseId: string;
    title: string;
    type: string;
    videoUrl: string;
    duration: string;
    durationSeconds: number;
    orderIndex: number;
    isFree: number;
    isPublished: number;
    liveClassType?: string;
    liveScheduledAt?: string;
    liveMeetingUrl?: string;
    liveStatus?: string;
    recordingUrl?: string;
    liveStreamKey?: string;
    customRtmpUrl?: string;
    playbackHlsUrl?: string;
    notesPdfUrl?: string;
    dppPdfUrl?: string;
  }): Promise<any> {
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          `INSERT INTO lms_lessons (id, sectionId, courseId, title, type, videoUrl, duration, durationSeconds, orderIndex, isFree, isPublished, liveClassType, liveScheduledAt, liveMeetingUrl, liveStatus, recordingUrl, liveStreamKey, customRtmpUrl, playbackHlsUrl, notesPdfUrl, dppPdfUrl)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            data.id, data.sectionId, data.courseId, data.title, data.type,
            data.videoUrl, data.duration, data.durationSeconds, data.orderIndex,
            data.isFree, data.isPublished,
            data.liveClassType || (data.type === 'live' ? 'custom' : null),
            data.liveScheduledAt || null,
            data.liveMeetingUrl || null,
            data.liveStatus || (data.type === 'live' ? 'scheduled' : null),
            data.recordingUrl || null,
            data.liveStreamKey || null,
            data.customRtmpUrl || null,
            data.playbackHlsUrl || null,
            data.notesPdfUrl || null,
            data.dppPdfUrl || null
          ]
        );
        return data;
      } catch (err) {
        // Fallback insert without extra columns if legacy schema
        try {
          await mysqlPool.query(
            `INSERT INTO lms_lessons (id, sectionId, courseId, title, type, videoUrl, duration, durationSeconds, orderIndex, isFree, isPublished)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              data.id, data.sectionId, data.courseId, data.title, data.type,
              data.videoUrl, data.duration, data.durationSeconds, data.orderIndex,
              data.isFree, data.isPublished
            ]
          );
        } catch (_) {}
        console.error('[LmsDB] createLesson MySQL error, falling back to local storage:', err);
      }
    }
    db.localStore.lessons.push(data);
    db.saveLocalData();
    return data;
  }

  async deleteLesson(id: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM lms_lessons WHERE id = ?', [id]);
        return true;
      } catch (err) {
        console.error('[LmsDB] deleteLesson MySQL error, falling back to local storage:', err);
      }
    }
    const idx = db.localStore.lessons.findIndex(l => l.id === id);
    if (idx >= 0) {
      db.localStore.lessons.splice(idx, 1);
      db.saveLocalData();
    }
    return true;
  }

  async updateLesson(id: string, data: {
    title?: string;
    videoUrl?: string;
    duration?: string;
    type?: string;
    liveClassType?: string;
    liveScheduledAt?: string;
    liveMeetingUrl?: string;
    liveStatus?: string;
    recordingUrl?: string;
    liveStreamKey?: string;
    customRtmpUrl?: string;
    playbackHlsUrl?: string;
    notesPdfUrl?: string;
    dppPdfUrl?: string;
    isFree?: number | boolean;
  }): Promise<boolean> {
    if (mysqlPool) {
      try {
        const fields: string[] = [];
        const vals: any[] = [];
        if (data.title !== undefined) { fields.push('title = ?'); vals.push(data.title); }
        if (data.videoUrl !== undefined) { fields.push('videoUrl = ?'); vals.push(data.videoUrl); }
        if (data.duration !== undefined) { fields.push('duration = ?'); vals.push(data.duration); }
        if (data.type !== undefined) { fields.push('type = ?'); vals.push(data.type); }
        if (data.liveClassType !== undefined) { fields.push('liveClassType = ?'); vals.push(data.liveClassType); }
        if (data.liveScheduledAt !== undefined) { fields.push('liveScheduledAt = ?'); vals.push(data.liveScheduledAt); }
        if (data.liveMeetingUrl !== undefined) { fields.push('liveMeetingUrl = ?'); vals.push(data.liveMeetingUrl); }
        if (data.liveStatus !== undefined) { fields.push('liveStatus = ?'); vals.push(data.liveStatus); }
        if (data.recordingUrl !== undefined) { fields.push('recordingUrl = ?'); vals.push(data.recordingUrl); }
        if (data.liveStreamKey !== undefined) { fields.push('liveStreamKey = ?'); vals.push(data.liveStreamKey); }
        if (data.customRtmpUrl !== undefined) { fields.push('customRtmpUrl = ?'); vals.push(data.customRtmpUrl); }
        if (data.playbackHlsUrl !== undefined) { fields.push('playbackHlsUrl = ?'); vals.push(data.playbackHlsUrl); }
        if (data.notesPdfUrl !== undefined) { fields.push('notesPdfUrl = ?'); vals.push(data.notesPdfUrl); }
        if (data.dppPdfUrl !== undefined) { fields.push('dppPdfUrl = ?'); vals.push(data.dppPdfUrl); }
        if (data.isFree !== undefined) { fields.push('isFree = ?'); vals.push(data.isFree ? 1 : 0); }

        if (fields.length > 0) {
          vals.push(id);
          try {
            await mysqlPool.query(`UPDATE lms_lessons SET ${fields.join(', ')} WHERE id = ?`, vals);
            return true;
          } catch (updateErr: any) {
            // Auto-heal schema if missing live class columns on production MySQL
            if (updateErr && (updateErr.code === 'ER_BAD_FIELD_ERROR' || updateErr.errno === 1054)) {
              try {
                await mysqlPool.query("ALTER TABLE lms_lessons ADD COLUMN liveClassType VARCHAR(50) DEFAULT 'youtube'");
                await mysqlPool.query("ALTER TABLE lms_lessons ADD COLUMN liveScheduledAt VARCHAR(100)");
                await mysqlPool.query("ALTER TABLE lms_lessons ADD COLUMN liveMeetingUrl TEXT");
                await mysqlPool.query("ALTER TABLE lms_lessons ADD COLUMN liveStatus VARCHAR(50) DEFAULT 'scheduled'");
                await mysqlPool.query("ALTER TABLE lms_lessons ADD COLUMN recordingUrl TEXT");
                await mysqlPool.query("ALTER TABLE lms_lessons ADD COLUMN liveStreamKey VARCHAR(100)");
                await mysqlPool.query("ALTER TABLE lms_lessons ADD COLUMN customRtmpUrl TEXT");
                await mysqlPool.query("ALTER TABLE lms_lessons ADD COLUMN playbackHlsUrl TEXT");
                await mysqlPool.query("ALTER TABLE lms_lessons ADD COLUMN notesPdfUrl TEXT");
                await mysqlPool.query("ALTER TABLE lms_lessons ADD COLUMN dppPdfUrl TEXT");
                // Retry update with full fields
                await mysqlPool.query(`UPDATE lms_lessons SET ${fields.join(', ')} WHERE id = ?`, vals);
                return true;
              } catch (_) {
                // Fallback: update only safe base columns
                try {
                  const baseFields: string[] = [];
                  const baseVals: any[] = [];
                  if (data.title !== undefined) { baseFields.push('title = ?'); baseVals.push(data.title); }
                  if (data.videoUrl !== undefined) { baseFields.push('videoUrl = ?'); baseVals.push(data.videoUrl); }
                  if (data.duration !== undefined) { baseFields.push('duration = ?'); baseVals.push(data.duration); }
                  if (data.type !== undefined) { baseFields.push('type = ?'); baseVals.push(data.type); }
                  if (data.isFree !== undefined) { baseFields.push('isFree = ?'); baseVals.push(data.isFree ? 1 : 0); }
                  if (baseFields.length > 0) {
                    baseVals.push(id);
                    await mysqlPool.query(`UPDATE lms_lessons SET ${baseFields.join(', ')} WHERE id = ?`, baseVals);
                    return true;
                  }
                } catch (_) {}
              }
            }
            throw updateErr;
          }
        }
      } catch (err) {
        console.error('[LmsDB] updateLesson MySQL error, falling back to local storage:', err);
      }
    }
    const idx = db.localStore.lessons.findIndex(l => l.id === id);
    if (idx >= 0) {
      db.localStore.lessons[idx] = { ...db.localStore.lessons[idx], ...data };
      db.saveLocalData();
    }
    return true;
  }

  // ── Enrollments ────────────────────────────────────────────────────────────
  /**
   * Installment suspension: lms_enrollments.accessStatus (added by migrations/2027_01_installments.sql).
   * Checked once; until the column exists, enrollments behave as before.
   */
  private accessStatusColumn: boolean | null = null;
  async hasAccessStatusColumn(): Promise<boolean> {
    if (this.accessStatusColumn !== null || !mysqlPool) return Boolean(this.accessStatusColumn);
    try {
      const [rows]: any = await mysqlPool.query(
        `SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lms_enrollments' AND COLUMN_NAME = 'accessStatus'`);
      this.accessStatusColumn = Number(rows?.[0]?.n) === 1;
    } catch (_) {
      return false;
    }
    return this.accessStatusColumn;
  }

  /** True when the student's enrollment for this item exists but is suspended (installment overdue). */
  async isEnrollmentSuspended(userId: string, courseIds: string[]): Promise<boolean> {
    if (!mysqlPool || courseIds.length === 0 || !(await this.hasAccessStatusColumn())) return false;
    const [rows]: any = await mysqlPool.query(
      `SELECT 1 FROM lms_enrollments WHERE userId = ? AND courseId IN (?) AND accessStatus = 'suspended' LIMIT 1`, [userId, courseIds]);
    return rows.length > 0;
  }

  async isEnrolled(userId: string, courseId: string): Promise<boolean> {
    if (!courseId || courseId === 'general-mains-practice' || courseId === 'general' || courseId === 'open') {
      return true;
    }

    if (mysqlPool) {
      try {
        // Check direct enrollment by courseId or testSeriesId / slug (ensuring not expired)
        try {
          const [rows]: any = await mysqlPool.query(
            `SELECT e.id FROM lms_enrollments e
             WHERE e.userId = ? AND (
               e.courseId = ? 
               OR e.courseId = 'all'
               OR e.courseId IN (SELECT c.id FROM lms_courses c WHERE c.id = ? OR c.slug = ?)
               OR e.courseId IN (SELECT c.slug FROM lms_courses c WHERE c.id = ? OR c.slug = ?)
               OR e.courseId IN (SELECT ts.id FROM TestSeries ts WHERE ts.id = ? OR ts.slug = ?)
               OR e.courseId IN (SELECT ts.slug FROM TestSeries ts WHERE ts.id = ? OR ts.slug = ?)
             ) AND (e.expiresAt IS NULL OR e.expiresAt > NOW())${(await this.hasAccessStatusColumn()) ? " AND e.accessStatus = 'active'" : ''} LIMIT 1`,
            [userId, courseId, courseId, courseId, courseId, courseId, courseId, courseId, courseId, courseId]
          );
          if (rows && rows.length > 0) return true;
        } catch (colErr: any) {
          // If expiresAt column does not exist on legacy MySQL schemas, fallback without expiresAt condition
          if (colErr && (colErr.code === 'ER_BAD_FIELD_ERROR' || colErr.errno === 1054 || String(colErr.message).includes('expiresAt'))) {
            try {
              // Self-heal: attempt to add the column in background
              mysqlPool.query('ALTER TABLE lms_enrollments ADD COLUMN expiresAt DATETIME NULL').catch(() => {});
              const [fallbackRows]: any = await mysqlPool.query(
                `SELECT e.id FROM lms_enrollments e
                 WHERE e.userId = ? AND (
                   e.courseId = ? 
                   OR e.courseId = 'all'
                   OR e.courseId IN (SELECT c.id FROM lms_courses c WHERE c.id = ? OR c.slug = ?)
                   OR e.courseId IN (SELECT c.slug FROM lms_courses c WHERE c.id = ? OR c.slug = ?)
                   OR e.courseId IN (SELECT ts.id FROM TestSeries ts WHERE ts.id = ? OR ts.slug = ?)
                   OR e.courseId IN (SELECT ts.slug FROM TestSeries ts WHERE ts.id = ? OR ts.slug = ?)
                 ) LIMIT 1`,
                [userId, courseId, courseId, courseId, courseId, courseId, courseId, courseId, courseId, courseId]
              );
              if (fallbackRows && fallbackRows.length > 0) return true;
            } catch (innerErr) {
              console.error('[LmsDB] isEnrolled fallback error:', innerErr);
            }
          } else {
            console.error('[LmsDB] isEnrolled query error:', colErr);
          }
        }

        // Also check UserEntitlements (test series purchase plans, ensuring active & not expired)
        try {
          const [entRows]: any = await mysqlPool.query(
            `SELECT id FROM user_entitlements
             WHERE user_id = ? AND (
               series_id = ?
               OR series_id = 'all'
               OR series_id IN (SELECT ts.id FROM TestSeries ts WHERE ts.id = ? OR ts.slug = ?)
               OR series_id IN (SELECT ts.slug FROM TestSeries ts WHERE ts.id = ? OR ts.slug = ?)
             ) AND status = 'ACTIVE' AND (expires_at IS NULL OR expires_at > NOW()) LIMIT 1`,
            [userId, courseId, courseId, courseId, courseId, courseId]
          );
          if (entRows && entRows.length > 0) return true;
        } catch (entErr: any) {
          if (entErr && (entErr.code === 'ER_BAD_FIELD_ERROR' || entErr.errno === 1054)) {
            const [fallbackEnt]: any = await mysqlPool.query(
              `SELECT id FROM user_entitlements
               WHERE user_id = ? AND (
                 series_id = ?
                 OR series_id = 'all'
                 OR series_id IN (SELECT ts.id FROM TestSeries ts WHERE ts.id = ? OR ts.slug = ?)
                 OR series_id IN (SELECT ts.slug FROM TestSeries ts WHERE ts.id = ? OR ts.slug = ?)
               ) AND status = 'ACTIVE' LIMIT 1`,
              [userId, courseId, courseId, courseId, courseId, courseId]
            ).catch(() => [[]]);
            if (fallbackEnt && fallbackEnt.length > 0) return true;
          }
        }

        return false;
      } catch (err) { console.error('[LmsDB] isEnrolled MySQL error:', err); }
    }
    return lmsLocalEnrollments.some(e => e.userId === userId && (e.courseId === courseId || e.courseId === 'all'));
  }

  async createEnrollment(userId: string, courseId: string, paymentOrderId?: string, amountPaid?: number, validityMonths?: number): Promise<any> {
    const { v4: uuid } = await import('uuid');

    // Calculate expiry date if validityMonths is passed (or lookup from course)
    let expiresAt: Date | null = null;
    let months = validityMonths;
    if (!months && mysqlPool) {
      try {
        const [cRows]: any = await mysqlPool.query('SELECT validityMonths FROM lms_courses WHERE id = ? OR slug = ? LIMIT 1', [courseId, courseId]);
        if (cRows && cRows.length > 0 && cRows[0].validityMonths) {
          months = Number(cRows[0].validityMonths);
        }
      } catch (_) {}
    }
    if (months && months > 0) {
      expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + months);
    }

    const enrollment = {
      id: uuid(),
      userId,
      courseId,
      paymentOrderId: paymentOrderId || null,
      paymentStatus: amountPaid ? 'paid' : 'free',
      amountPaid: amountPaid || 0,
      enrolledAt: new Date().toISOString(),
      expiresAt: expiresAt ? expiresAt.toISOString() : null
    };
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO lms_enrollments (id, userId, courseId, paymentOrderId, paymentStatus, amountPaid, expiresAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [enrollment.id, userId, courseId, enrollment.paymentOrderId, enrollment.paymentStatus, enrollment.amountPaid, expiresAt]
        );
        // Update enrolled count on both Courses and Test Series
        await mysqlPool.query('UPDATE lms_courses SET enrolledCount = enrolledCount + 1 WHERE id = ?', [courseId]);
        await mysqlPool.query('UPDATE TestSeries SET enrolledCount = enrolledCount + 1 WHERE id = ? OR slug = ?', [courseId, courseId]);
        return enrollment;
      } catch (err: any) {
        console.error('[LmsDB] createEnrollment MySQL error:', err);
        // If Foreign Key constraint error occurs, drop FK lms_enrollments_ibfk_2 dynamically and retry insert
        if (err && (err.code === 'ER_NO_REFERENCED_ROW_2' || err.errno === 1452 || String(err.message).includes('foreign key constraint'))) {
          try {
            await mysqlPool.query('ALTER TABLE lms_enrollments DROP FOREIGN KEY lms_enrollments_ibfk_2');
            await mysqlPool.query(
              'INSERT INTO lms_enrollments (id, userId, courseId, paymentOrderId, paymentStatus, amountPaid, expiresAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
              [enrollment.id, userId, courseId, enrollment.paymentOrderId, enrollment.paymentStatus, enrollment.amountPaid, expiresAt]
            );
            await mysqlPool.query('UPDATE TestSeries SET enrolledCount = enrolledCount + 1 WHERE id = ? OR slug = ?', [courseId, courseId]);
            return enrollment;
          } catch (retryErr) {
            console.error('[LmsDB] createEnrollment retry error:', retryErr);
          }
        }
      }
    }
    lmsLocalEnrollments.push({ id: enrollment.id, userId, courseId, enrolledAt: enrollment.enrolledAt, expiresAt: enrollment.expiresAt });
    db.saveLocalData();
    return enrollment;
  }

  async deleteEnrollment(userId: string, courseId: string): Promise<boolean> {
    let removed = false;
    if (mysqlPool) {
      try {
        const [res]: any = await mysqlPool.query(
          'DELETE FROM lms_enrollments WHERE userId = ? AND courseId = ?',
          [userId, courseId]
        );
        removed = res.affectedRows > 0;
        if (removed) {
          await mysqlPool.query('UPDATE TestSeries SET enrolledCount = GREATEST(COALESCE(enrolledCount, 0) - 1, 0) WHERE id = ? OR slug = ?', [courseId, courseId]).catch(() => {});
          await mysqlPool.query('UPDATE lms_courses SET enrolledCount = GREATEST(COALESCE(enrolledCount, 0) - 1, 0) WHERE id = ?', [courseId]).catch(() => {});
        }
      } catch (err) { console.error('[LmsDB] deleteEnrollment MySQL error:', err); }
    }
    // Always purge the local mirror too, so a stale local copy can't resurrect the enrollment
    const before = lmsLocalEnrollments.length;
    for (let i = lmsLocalEnrollments.length - 1; i >= 0; i--) {
      const e = lmsLocalEnrollments[i];
      if (e.userId === userId && e.courseId === courseId) lmsLocalEnrollments.splice(i, 1);
    }
    if (lmsLocalEnrollments.length !== before) {
      db.saveLocalData();
      removed = true;
    }
    return removed;
  }

  // ---- Admin access revocations ----
  // Paid orders are financial records and are never deleted; a revocation marker hides
  // them from the enrolled-students list once an admin revokes the student's access.
  private revocationTableReady = false;
  private async ensureRevocationTable(): Promise<boolean> {
    if (!mysqlPool) return false;
    if (this.revocationTableReady) return true;
    try {
      await mysqlPool.query(`CREATE TABLE IF NOT EXISTS lms_access_revocations (
        id VARCHAR(36) NOT NULL PRIMARY KEY,
        userId VARCHAR(191) NOT NULL,
        seriesId VARCHAR(191) NOT NULL,
        revokedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_user_series (userId, seriesId)
      )`);
      this.revocationTableReady = true;
      return true;
    } catch (err) {
      console.error('[LmsDB] ensureRevocationTable error:', err);
      return false;
    }
  }

  async recordAccessRevocation(userId: string, seriesIds: string[]): Promise<void> {
    const ids = Array.from(new Set(seriesIds.filter(Boolean)));
    if (ids.length === 0) return;
    if (await this.ensureRevocationTable()) {
      const { randomUUID } = await import('crypto');
      for (const sid of ids) {
        await mysqlPool!.query(
          'INSERT INTO lms_access_revocations (id, userId, seriesId, revokedAt) VALUES (?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE revokedAt = NOW()',
          [randomUUID(), userId, sid]
        );
      }
      return;
    }
    const store: any = db.localStore as any;
    store.accessRevocations = (store.accessRevocations || []).filter((r: any) => !(r.userId === userId && ids.includes(r.seriesId)));
    ids.forEach(sid => store.accessRevocations.push({ userId, seriesId: sid, revokedAt: new Date().toISOString() }));
    db.saveLocalData();
  }

  async clearAccessRevocation(userId: string, seriesIds: string[]): Promise<void> {
    const ids = Array.from(new Set(seriesIds.filter(Boolean)));
    if (ids.length === 0) return;
    if (await this.ensureRevocationTable()) {
      const ph = ids.map(() => '?').join(', ');
      await mysqlPool!.query(`DELETE FROM lms_access_revocations WHERE userId = ? AND seriesId IN (${ph})`, [userId, ...ids]).catch(() => {});
      return;
    }
    const store: any = db.localStore as any;
    if (store.accessRevocations) {
      store.accessRevocations = store.accessRevocations.filter((r: any) => !(r.userId === userId && ids.includes(r.seriesId)));
      db.saveLocalData();
    }
  }

  /** userId -> latest revokedAt (ms) across any of the given series ids/slugs/quiz ids */
  async getAccessRevocations(seriesIds: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    const ids = Array.from(new Set(seriesIds.filter(Boolean)));
    if (ids.length === 0) return out;
    const add = (uid: string, at: any) => {
      const t = new Date(at).getTime();
      if (!uid || isNaN(t)) return;
      out.set(uid, Math.max(out.get(uid) || 0, t));
    };
    if (await this.ensureRevocationTable()) {
      try {
        const ph = ids.map(() => '?').join(', ');
        const [rows]: any = await mysqlPool!.query(`SELECT userId, revokedAt FROM lms_access_revocations WHERE seriesId IN (${ph})`, ids);
        (rows || []).forEach((r: any) => add(r.userId, r.revokedAt));
      } catch (err) { console.error('[LmsDB] getAccessRevocations error:', err); }
      return out;
    }
    ((db.localStore as any).accessRevocations || []).forEach((r: any) => { if (ids.includes(r.seriesId)) add(r.userId, r.revokedAt); });
    return out;
  }

  async getTestSeriesEnrolledStudents(testSeriesId: string): Promise<any[]> {
    try {
      const { prisma } = await import('./prisma');
      const targetIds = new Set<string>();
      if (testSeriesId) targetIds.add(testSeriesId);

      // 1. Fetch matching TestSeries IDs and Slugs
      try {
        const tsList = await prisma.testSeries.findMany({
          where: {
            OR: [
              { id: testSeriesId },
              { slug: testSeriesId },
              { id: { contains: testSeriesId } },
              { slug: { contains: testSeriesId } }
            ]
          },
          select: { id: true, slug: true }
        });
        tsList.forEach(t => {
          if (t.id) targetIds.add(t.id);
          if (t.slug) targetIds.add(t.slug);
        });
      } catch (_) {}

      // 2. Fetch lms_courses IDs and Slugs
      try {
        const cList = await prisma.lms_courses.findMany({
          where: {
            OR: [
              { id: testSeriesId },
              { slug: testSeriesId },
              { id: { contains: testSeriesId } },
              { slug: { contains: testSeriesId } }
            ]
          },
          select: { id: true, slug: true }
        });
        cList.forEach(c => {
          if (c.id) targetIds.add(c.id);
          if (c.slug) targetIds.add(c.slug);
        });
      } catch (_) {}

      // 3. Fetch lms_quizzes IDs
      try {
        const quizzes = await prisma.lms_quizzes.findMany({
          where: { courseId: { in: Array.from(targetIds) } },
          select: { id: true }
        });
        quizzes.forEach(q => targetIds.add(q.id));
      } catch (_) {}

      const idList = Array.from(targetIds).filter(Boolean);
      if (idList.length === 0) idList.push(testSeriesId);

      const formattedIds = idList.map(id => `'${id}'`).join(',');

      // 1. Fetch from lms_enrollments
      let lmsRows: any[] = [];
      try {
        lmsRows = await prisma.$queryRawUnsafe<any[]>(`
          SELECT e.id as enrollmentId, e.userId, e.paymentOrderId, e.paymentStatus, e.amountPaid, e.enrolledAt, e.expiresAt,
                 u.fullName, u.email, u.mobile, u.targetExam,
                 'Full Access' as planName,
                 (SELECT COUNT(a.id) FROM lms_quiz_attempts a JOIN lms_quizzes q ON q.id = a.quizId WHERE a.userId = e.userId AND a.status = 'SUBMITTED' AND (q.courseId IN (${formattedIds}) OR q.id IN (${formattedIds}))) as totalAttempts,
                 (SELECT a.score FROM lms_quiz_attempts a JOIN lms_quizzes q ON q.id = a.quizId WHERE a.userId = e.userId AND a.status = 'SUBMITTED' AND (q.courseId IN (${formattedIds}) OR q.id IN (${formattedIds})) ORDER BY a.submittedAt DESC LIMIT 1) as latestScore
          FROM lms_enrollments e
          JOIN users u ON u.id = e.userId
          WHERE e.courseId IN (${formattedIds}) OR e.courseId IN (SELECT id FROM lms_quizzes WHERE courseId IN (${formattedIds}))
          ORDER BY e.enrolledAt DESC
        `);
      } catch (err: any) {
        console.error('[LmsDB] getTestSeriesEnrolledStudents lms_enrollments query error:', err.message);
      }

      // 2. Fetch from user_entitlements
      let entRows: any[] = [];
      try {
        entRows = await prisma.$queryRawUnsafe<any[]>(`
          SELECT u_ent.id as entitlementId, u_ent.user_id as userId,
                 COALESCE(o.order_number, o.payment_reference_id, 'ONLINE_PAYMENT') as paymentOrderId,
                 'paid' as paymentStatus,
                 COALESCE(o.net_amount, 0) as amountPaid,
                 u_ent.granted_at as enrolledAt,
                 u_ent.expires_at as expiresAt,
                 u.fullName, u.email, u.mobile, u.targetExam,
                 u_ent.entitlement_type as entitlementType,
                 q_ent.title as quizTitle,
                 (SELECT oi.item_title FROM order_items oi WHERE oi.order_id = u_ent.source_order_id LIMIT 1) as orderItemTitle,
                 (SELECT COUNT(a.id) FROM lms_quiz_attempts a JOIN lms_quizzes q ON q.id = a.quizId WHERE a.userId = u_ent.user_id AND a.status = 'SUBMITTED' AND (q.courseId IN (${formattedIds}) OR q.id IN (${formattedIds}))) as totalAttempts,
                 (SELECT a.score FROM lms_quiz_attempts a JOIN lms_quizzes q ON q.id = a.quizId WHERE a.userId = u_ent.user_id AND a.status = 'SUBMITTED' AND (q.courseId IN (${formattedIds}) OR q.id IN (${formattedIds})) ORDER BY a.submittedAt DESC LIMIT 1) as latestScore
          FROM user_entitlements u_ent
          JOIN users u ON u.id = u_ent.user_id
          LEFT JOIN lms_quizzes q_ent ON q_ent.id = u_ent.quiz_id
          LEFT JOIN orders o ON o.id = u_ent.source_order_id OR (o.user_id = u_ent.user_id AND o.status = 'PAID')
          WHERE u_ent.status = 'ACTIVE' AND (
            u_ent.series_id IN (${formattedIds}) OR
            u_ent.quiz_id IN (${formattedIds})
          )
          ORDER BY u_ent.granted_at DESC
        `);
      } catch (err: any) {
        console.error('[LmsDB] getTestSeriesEnrolledStudents user_entitlements query error:', err.message);
      }

      // 3. Fetch from orders table directly
      let orderRows: any[] = [];
      try {
        orderRows = await prisma.$queryRawUnsafe<any[]>(`
          SELECT o.id as orderId, o.user_id as userId,
                 COALESCE(o.order_number, o.payment_reference_id, 'ONLINE_PAYMENT') as paymentOrderId,
                 'paid' as paymentStatus,
                 o.net_amount as amountPaid,
                 o.paid_at as enrolledAt,
                 u.fullName, u.email, u.mobile, u.targetExam,
                 (SELECT oi.item_title FROM order_items oi WHERE oi.order_id = o.id LIMIT 1) as orderItemTitle,
                 (SELECT COUNT(a.id) FROM lms_quiz_attempts a JOIN lms_quizzes q ON q.id = a.quizId WHERE a.userId = o.user_id AND a.status = 'SUBMITTED' AND (q.courseId IN (${formattedIds}) OR q.id IN (${formattedIds}))) as totalAttempts,
                 (SELECT a.score FROM lms_quiz_attempts a JOIN lms_quizzes q ON q.id = a.quizId WHERE a.userId = o.user_id AND a.status = 'SUBMITTED' AND (q.courseId IN (${formattedIds}) OR q.id IN (${formattedIds})) ORDER BY a.submittedAt DESC LIMIT 1) as latestScore
          FROM orders o
          JOIN users u ON u.id = o.user_id
          WHERE o.status = 'PAID' AND (
            o.series_id IN (${formattedIds}) OR 
            o.id IN (SELECT order_id FROM order_items WHERE quiz_id IN (${formattedIds}))
          )
          ORDER BY o.paid_at DESC
        `);
      } catch (err: any) {
        console.error('[LmsDB] getTestSeriesEnrolledStudents orders query error:', err.message);
      }

      const formatPlanName = (r: any): string => {
        if (r.entitlementType === 'INDIVIDUAL_TEST' || r.quizTitle) {
          return r.quizTitle ? `Single Test: ${r.quizTitle}` : (r.orderItemTitle || 'Single Test Purchase');
        }
        if (r.entitlementType === 'MINI') return 'MINI Package';
        if (r.entitlementType === 'HALF') return 'HALF Package';
        if (r.entitlementType === 'FULL') return 'FULL Package';
        if (r.entitlementType === 'COMPLETE') return 'COMPLETE Test Series';
        if (r.orderItemTitle) return r.orderItemTitle;
        if (r.paymentOrderId === 'ADMIN_MANUAL') return 'Admin Manual';
        return 'Full Access';
      };

      const normalizeRow = (r: any) => ({
        ...r,
        totalAttempts: Number(r.totalAttempts || 0),
        amountPaid: Number(r.amountPaid || 0)
      });

      // Paid orders are permanent financial records; hide the ones an admin has revoked.
      // A purchase made after the revocation shows the student again.
      const revocations = await this.getAccessRevocations(idList);
      const visibleOrderRows = orderRows.filter(r => {
        const revokedAt = revocations.get(r.userId);
        if (!revokedAt) return true;
        const paidAt = new Date(r.enrolledAt).getTime();
        return !isNaN(paidAt) && paidAt > revokedAt;
      });

      // Group and deduplicate all records strictly by student userId
      const allRecords: any[] = [];
      lmsRows.forEach(r => allRecords.push(normalizeRow(r)));
      visibleOrderRows.forEach(r => allRecords.push(normalizeRow(r)));
      entRows.forEach(r => allRecords.push(normalizeRow(r)));

      const userRecordsGroup = new Map<string, any[]>();
      allRecords.forEach(r => {
        const uId = r.userId;
        if (!uId) return;
        if (!userRecordsGroup.has(uId)) userRecordsGroup.set(uId, []);
        userRecordsGroup.get(uId)!.push(r);
      });

      const finalStudentsList: any[] = [];

      userRecordsGroup.forEach((records, uId) => {
        let bestRecord = records[0];
        let bestScore = -1;

        records.forEach(r => {
          let score = 0;
          const pName = formatPlanName(r);
          const pUpper = (pName || '').toUpperCase();

          if (pUpper.includes('COMPLETE')) score += 100;
          else if (pUpper.includes('FULL')) score += 90;
          else if (pUpper.includes('HALF')) score += 80;
          else if (pUpper.includes('MINI')) score += 70;
          else if (pUpper.includes('SINGLE') || pUpper.includes('TEST')) score += 50;

          if (r.amountPaid > 0) score += 30;
          if (r.paymentOrderId && String(r.paymentOrderId).startsWith('ORD-')) score += 20;

          if (score > bestScore) {
            bestScore = score;
            bestRecord = r;
          }
        });

        const totalAttempts = Math.max(...records.map(r => Number(r.totalAttempts || 0)));
        const amountPaid = Math.max(...records.map(r => Number(r.amountPaid || 0)));

        const dates = records.map(r => new Date(r.enrolledAt).getTime()).filter(d => !isNaN(d) && d > 0);
        const earliestEnrolledAt = dates.length > 0 ? new Date(Math.min(...dates)) : bestRecord.enrolledAt;

        const resolvedPlanName = formatPlanName(bestRecord);

        finalStudentsList.push({
          ...bestRecord,
          planName: resolvedPlanName,
          amountPaid,
          totalAttempts,
          enrolledAt: earliestEnrolledAt
        });
      });

      finalStudentsList.sort((a, b) => new Date(b.enrolledAt).getTime() - new Date(a.enrolledAt).getTime());
      if (finalStudentsList.length > 0) return finalStudentsList;
    } catch (err: any) {
      console.error('[LmsDB] getTestSeriesEnrolledStudents Prisma query error:', err.message);
    }

    // Fallback to local store if Prisma query returns empty / errors out
    const [tsRows]: any = await (mysqlPool ? mysqlPool.query('SELECT id, slug FROM TestSeries WHERE id = ? OR slug = ? LIMIT 1', [testSeriesId, testSeriesId]) : [[]]);
    const targetIds = tsRows && tsRows.length > 0 ? [tsRows[0].id, tsRows[0].slug] : [testSeriesId];

    const localEnrolled = lmsLocalEnrollments.filter(e => targetIds.includes(e.courseId));
    return localEnrolled.map((e: any) => {
      const u = (db.localStore.users || []).find(user => user.id === e.userId);
      return {
        enrollmentId: e.id,
        userId: e.userId,
        paymentOrderId: e.paymentOrderId || 'ADMIN_MANUAL',
        paymentStatus: 'paid',
        amountPaid: 0,
        enrolledAt: e.enrolledAt || new Date().toISOString(),
        fullName: u?.fullName || 'Enrolled Student',
        email: u?.email || '',
        mobile: u?.mobile || '',
        state: (u as any)?.state || '',
        district: (u as any)?.district || '',
        totalAttempts: 0,
        latestScore: null
      };
    });
  }

  async getUserEnrollments(userId: string): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          `SELECT e.*, 
                  COALESCE(c.id, ts.id, e.courseId) as canonicalCourseId,
                  COALESCE(c.title, ts.title) as title, 
                  COALESCE(c.category, ts.category, 'Test Series') as category, 
                  COALESCE(c.thumbnailUrl, ts.thumbnailUrl) as thumbnailUrl, 
                  COALESCE(c.duration, ts.duration) as duration,
                  CASE WHEN c.id IS NOT NULL THEN NULL ELSE ts.slug END as testSeriesSlug,
                  (SELECT COUNT(DISTINCT lessonId) FROM lms_progress WHERE userId = e.userId AND courseId = e.courseId AND completed = 1) as completedLessons,
                  (SELECT COUNT(l.id) FROM lms_lessons l WHERE l.courseId = e.courseId AND l.isPublished = 1) as totalLessons
           FROM lms_enrollments e
           LEFT JOIN lms_courses c ON c.id = e.courseId OR c.slug = e.courseId
           LEFT JOIN TestSeries ts ON ts.id = e.courseId OR ts.slug = e.courseId
           WHERE e.userId = ?
           ORDER BY e.enrolledAt DESC`,
          [userId]
        );

        let entRows: any[] = [];
        try {
          const [eRows]: any = await mysqlPool.query(
            `SELECT u.series_id as courseId, u.granted_at as enrolledAt, 'paid' as paymentStatus,
                    COALESCE(c.id, ts.id, u.series_id) as canonicalCourseId,
                    COALESCE(c.title, ts.title) as title,
                    COALESCE(c.category, ts.category, 'Test Series') as category,
                    COALESCE(c.thumbnailUrl, ts.thumbnailUrl) as thumbnailUrl,
                    CASE WHEN c.id IS NOT NULL THEN NULL ELSE ts.slug END as testSeriesSlug,
                    u.entitlement_type, u.plan_code, u.snapshot_max_sequence
             FROM user_entitlements u
             LEFT JOIN lms_courses c ON c.id = u.series_id OR c.slug = u.series_id
             LEFT JOIN TestSeries ts ON ts.id = u.series_id OR ts.slug = u.series_id
             WHERE u.user_id = ? AND u.status = 'ACTIVE'`,
            [userId]
          );
          entRows = eRows || [];
        } catch (_) {}

        const combinedMap = new Map<string, any>();
        const getDedupeKey = (r: any) => {
          if (r.canonicalCourseId) return `id:${r.canonicalCourseId}`;
          if (r.title && String(r.title).trim()) return `title:${String(r.title).trim().toLowerCase()}`;
          return `course:${r.courseId}`;
        };

        (rows || []).forEach((r: any) => {
          const key = getDedupeKey(r);
          if (!combinedMap.has(key)) {
            combinedMap.set(key, r);
          } else {
            const existing = combinedMap.get(key);
            if ((Number(r.totalLessons) || 0) > (Number(existing.totalLessons) || 0)) {
              combinedMap.set(key, { ...existing, ...r });
            }
          }
        });

        entRows.forEach((r: any) => {
          const key = getDedupeKey(r);
          if (!combinedMap.has(key)) {
            combinedMap.set(key, r);
          }
        });

        return Array.from(combinedMap.values()).map((r: any) => ({
          ...r,
          completedLessons: Number(r.completedLessons || 0),
          totalLessons: Number(r.totalLessons || 0),
          completionPercentage: Number(r.totalLessons) > 0 ? Math.round((Number(r.completedLessons) / Number(r.totalLessons)) * 100) : 0
        }));
      } catch (err) { console.error('[LmsDB] getUserEnrollments MySQL error:', err); }
    }
    const userEnrolled = lmsLocalEnrollments.filter(e => e.userId === userId);
    return userEnrolled.map(e => {
      const c = (db.localStore.courses || []).find((crs: any) => crs.id === e.courseId || crs.slug === e.courseId);
      const ts = ((db.localStore as any).testSeries || []).find((t: any) => t.id === e.courseId || t.slug === e.courseId);
      const lessons = (db.localStore.lessons || []).filter((l: any) => l.courseId === e.courseId);
      const totalLessons = lessons.length;
      return {
        ...e,
        canonicalCourseId: c?.id || ts?.id || e.courseId,
        title: c?.title || ts?.title || 'Enrolled Program',
        category: c?.category ? c.category : (ts ? `${ts.category || 'Prelims'} • ${ts.exam || 'BPSC'}` : 'General'),
        thumbnailUrl: c?.thumbnailUrl || ts?.thumbnailUrl || '',
        duration: c?.duration || ts?.duration || 'Active Access',
        testSeriesSlug: c ? null : (ts?.slug || null),
        completedLessons: 0,
        totalLessons,
        completionPercentage: 0
      };
    });
  }

  // ── Progress ───────────────────────────────────────────────────────────────
  async getUserProgress(userId: string, courseId: string): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          'SELECT * FROM lms_progress WHERE userId = ? AND courseId = ?', [userId, courseId]
        );
        return rows.map((r: any) => ({ ...r, completed: !!r.completed }));
      } catch (err) { console.error('[LmsDB] getUserProgress MySQL error:', err); }
    }
    return lmsLocalProgress.filter(p => p.userId === userId && p.courseId === courseId);
  }

  async saveProgress(userId: string, data: { courseId: string; lessonId: string; completed?: boolean; watchedSeconds?: number; totalSeconds?: number; lastPosition?: number }): Promise<boolean> {
    const { v4: uuid } = await import('uuid');
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          `INSERT INTO lms_progress (id, userId, courseId, lessonId, completed, watchedSeconds, totalSeconds, lastPosition, completedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             completed = IF(VALUES(completed) = 1, 1, completed),
             watchedSeconds = GREATEST(watchedSeconds, VALUES(watchedSeconds)),
             lastPosition = VALUES(lastPosition),
             completedAt = IF(VALUES(completed) = 1 AND completedAt IS NULL, NOW(), completedAt)`,
          [
            uuid(), userId, data.courseId, data.lessonId,
            data.completed ? 1 : 0,
            data.watchedSeconds || 0,
            data.totalSeconds   || 0,
            data.lastPosition   || 0,
            data.completed ? new Date() : null
          ]
        );
        return true;
      } catch (err) { console.error('[LmsDB] saveProgress MySQL error:', err); }
    }
    const idx = lmsLocalProgress.findIndex(p => p.userId === userId && p.lessonId === data.lessonId);
    const entry = {
      id: uuid(), userId,
      courseId: data.courseId,
      lessonId: data.lessonId,
      completed: data.completed || false,
      watchedSeconds: data.watchedSeconds || 0,
      lastPosition: data.lastPosition || 0,
      updatedAt: new Date().toISOString()
    };
    if (idx >= 0) { lmsLocalProgress[idx] = entry; } else { lmsLocalProgress.push(entry); }
    return true;
  }

  // ── Chat Helpers ───────────────────────────────────────────────────────────
  async getOrCreateSupportRoom(studentId: string, studentName?: string): Promise<any> {
    const roomId = `support-${studentId}`;
    const roomTitle = `Direct Chat: ${studentName || 'Student'} & Admin/Mentor`;
    if (mysqlPool) {
      try {
        const [existing]: any = await mysqlPool.query('SELECT * FROM lms_chat_rooms WHERE id = ? LIMIT 1', [roomId]);
        if (existing && existing.length > 0) return existing[0];

        // Get any valid courseId for DB foreign key constraint if required, or null
        const [courses]: any = await mysqlPool.query('SELECT id FROM lms_courses LIMIT 1');
        const courseId = courses && courses.length > 0 ? courses[0].id : 'bpsc-foundation';

        await mysqlPool.query(
          'INSERT IGNORE INTO lms_chat_rooms (id, courseId, title, type) VALUES (?, ?, ?, ?)',
          [roomId, courseId, roomTitle, 'general']
        );

        const [created]: any = await mysqlPool.query('SELECT * FROM lms_chat_rooms WHERE id = ? LIMIT 1', [roomId]);
        if (created && created.length > 0) return created[0];

        return { id: roomId, courseId, title: roomTitle, type: 'general' };
      } catch (err) { console.error('[LmsDB] getOrCreateSupportRoom MySQL error:', err); }
    }
    return { id: roomId, courseId: 'bpsc-foundation', title: roomTitle, type: 'general' };
  }

  async getAllChatRoomsForAdmin(): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          `SELECT DISTINCT 
             m.roomId as id,
             COALESCE(r.title, CONCAT('Direct Chat: ', COALESCE(u.fullName, 'Student'))) as title,
             r.type as type,
             (SELECT m2.messageText FROM lms_chat_messages m2 WHERE m2.roomId = m.roomId ORDER BY m2.createdAt DESC LIMIT 1) as lastMessageText,
             (SELECT m2.createdAt FROM lms_chat_messages m2 WHERE m2.roomId = m.roomId ORDER BY m2.createdAt DESC LIMIT 1) as lastMessageTime,
             (SELECT COALESCE(u2.fullName, 'Student') FROM lms_chat_messages m2 LEFT JOIN users u2 ON u2.id = m2.senderId WHERE m2.roomId = m.roomId AND (u2.role = 'student' OR u2.role IS NULL) ORDER BY m2.createdAt DESC LIMIT 1) as studentName
           FROM lms_chat_messages m
           LEFT JOIN lms_chat_rooms r ON r.id = m.roomId
           LEFT JOIN users u ON u.id = m.senderId
           ORDER BY lastMessageTime DESC`
        );
        if (rows && rows.length > 0) return rows;

        // Fallback: query lms_chat_rooms if no messages exist yet
        const [roomRows]: any = await mysqlPool.query('SELECT * FROM lms_chat_rooms ORDER BY createdAt DESC');
        if (roomRows && roomRows.length > 0) return roomRows;
      } catch (err) { console.error('[LmsDB] getAllChatRoomsForAdmin MySQL error:', err); }
    }
    // Local memory fallback
    if (!db.localStore.chatRooms) db.localStore.chatRooms = [];
    return db.localStore.chatRooms;
  }

  async getChatRoomsByCourseId(courseId: string): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          'SELECT * FROM lms_chat_rooms WHERE courseId = ? ORDER BY type ASC', [courseId]
        );
        return rows;
      } catch (err) { console.error('[LmsDB] getChatRoomsByCourseId MySQL error:', err); }
    }
    if (!db.localStore.chatRooms) db.localStore.chatRooms = [];
    return db.localStore.chatRooms.filter(r => r.courseId === courseId);
  }

  async getChatMessagesByRoomId(roomId: string, limit = 100): Promise<any[]> {
    let dbRows: any[] = [];
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          `SELECT m.*, COALESCE(u.fullName, 'Student') as fullName, COALESCE(u.role, 'student') as role, u.avatarUrl
           FROM lms_chat_messages m
           LEFT JOIN users u ON u.id = m.senderId
           WHERE m.roomId = ?
           ORDER BY m.createdAt ASC
           LIMIT ?`,
          [roomId, limit]
        );
        if (rows && rows.length > 0) {
          dbRows = rows;
        }
      } catch (err) { console.error('[LmsDB] getChatMessagesByRoomId MySQL error:', err); }
    }

    if (!db.localStore.chatMessages) db.localStore.chatMessages = [];
    const localMsgs = db.localStore.chatMessages.filter(m => m.roomId === roomId);

    if (dbRows.length > 0) {
      // Merge any local msgs that haven't yet reached MySQL
      const dbIds = new Set(dbRows.map((r: any) => String(r.id)));
      const extraLocal = localMsgs.filter(m => !dbIds.has(String(m.id)));
      const combined = [...dbRows, ...extraLocal];
      combined.sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());
      return combined.slice(-limit);
    }

    return localMsgs.slice(-limit);
  }

  async saveChatMessage(roomId: string, senderId: string, messageText: string, senderName?: string, senderRole?: string, fileUrl?: string, fileName?: string): Promise<any> {
    const { v4: uuid } = await import('uuid');
    const msgId = uuid();
    const msg = {
      id: msgId,
      roomId,
      senderId,
      messageText,
      fileUrl: fileUrl || null,
      fileName: fileName || null,
      createdAt: new Date().toISOString(),
      fullName: senderName || 'Student',
      role: senderRole || 'student',
      avatarUrl: null as null | string
    };

    // Always update local memory store for instant fallback availability
    if (!db.localStore.chatMessages) db.localStore.chatMessages = [];
    db.localStore.chatMessages.push(msg);

    if (!db.localStore.chatRooms) db.localStore.chatRooms = [];
    const existingLocalRoom = db.localStore.chatRooms.find(r => r.id === roomId);
    if (!existingLocalRoom) {
      db.localStore.chatRooms.unshift({
        id: roomId,
        courseId: 'bpsc-foundation',
        title: `Direct Chat: ${senderName || 'Student'}`,
        type: 'admin_support',
        lastMessageText: messageText,
        lastMessageTime: msg.createdAt,
        studentName: senderName || 'Student'
      });
    } else {
      existingLocalRoom.lastMessageText = messageText;
      existingLocalRoom.lastMessageTime = msg.createdAt;
      if (senderRole === 'student') {
        existingLocalRoom.studentName = senderName || existingLocalRoom.studentName;
      }
    }
    db.saveLocalData();

    if (mysqlPool) {
      try {
        // Ensure room exists in lms_chat_rooms table so admin queries can join if needed
        await mysqlPool.query(
          'INSERT IGNORE INTO lms_chat_rooms (id, courseId, title, type) VALUES (?, ?, ?, ?)',
          [roomId, 'bpsc-foundation', `Direct Support: ${senderName || 'Student'}`, 'admin_support']
        );

        // INSERT IGNORE: skip FK constraint failures gracefully
        try {
          await mysqlPool.query(
            'INSERT IGNORE INTO lms_chat_messages (id, roomId, senderId, messageText, fileUrl, fileName) VALUES (?, ?, ?, ?, ?, ?)',
            [msg.id, msg.roomId, msg.senderId, msg.messageText, msg.fileUrl, msg.fileName]
          );
        } catch {
          await mysqlPool.query(
            'INSERT IGNORE INTO lms_chat_messages (id, roomId, senderId, messageText) VALUES (?, ?, ?, ?)',
            [msg.id, msg.roomId, msg.senderId, msg.messageText]
          );
        }
        
        // Try to fetch sender details from DB (may not exist for unregistered senderIds)
        try {
          const [userRows]: any = await mysqlPool.query(
            'SELECT fullName, role, avatarUrl FROM users WHERE id = ? LIMIT 1', [senderId]
          );
          if (userRows && userRows.length > 0) {
            msg.fullName = userRows[0].fullName || senderName || 'Student';
            msg.role = userRows[0].role || senderRole || 'student';
            msg.avatarUrl = userRows[0].avatarUrl || null;
          }
        } catch {
          // Sender not in users table — use provided fallback info
        }

        return msg;
      } catch (err) {
        console.error('[LmsDB] saveChatMessage MySQL error:', err);
        return msg;
      }
    }
    return msg;
  }

  async getChatMessageById(messageId: string): Promise<{ id: string; roomId: string; senderId: string } | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT id, roomId, senderId FROM lms_chat_messages WHERE id = ? LIMIT 1', [messageId]);
        if (rows && rows.length > 0) return rows[0];
      } catch (err) {
        console.error('[LmsDB] getChatMessageById MySQL error:', err);
      }
    }
    return (db.localStore.chatMessages || []).find(m => m.id === messageId) || null;
  }

  async editChatMessage(messageId: string, newMessageText: string, userId?: string, isAdmin?: boolean): Promise<any> {
    if (!db.localStore.chatMessages) db.localStore.chatMessages = [];
    const localMsg = db.localStore.chatMessages.find(m => m.id === messageId);
    if (localMsg) {
      if (!isAdmin && localMsg.senderId !== userId) {
        throw new Error('Unauthorized to edit this message');
      }
      localMsg.messageText = newMessageText;
      localMsg.isEdited = true;
      localMsg.editedAt = new Date().toISOString();
      db.saveLocalData();
    }
    if (mysqlPool) {
      try {
        if (!isAdmin) {
          await mysqlPool.query(
            'UPDATE lms_chat_messages SET messageText = ? WHERE id = ? AND senderId = ?',
            [newMessageText, messageId, userId || '']
          );
        } else {
          await mysqlPool.query(
            'UPDATE lms_chat_messages SET messageText = ? WHERE id = ?',
            [newMessageText, messageId]
          );
        }
      } catch (err) {
        console.error('[LmsDB] editChatMessage MySQL error:', err);
      }
    }
    return localMsg || { id: messageId, messageText: newMessageText, isEdited: true };
  }

  async deleteChatMessage(messageId: string, userId?: string, isAdmin?: boolean): Promise<boolean> {
    let deleted = false;
    if (!db.localStore.chatMessages) db.localStore.chatMessages = [];
    const idx = db.localStore.chatMessages.findIndex(m => m.id === messageId);
    if (idx >= 0) {
      const msg = db.localStore.chatMessages[idx];
      if (!isAdmin && msg.senderId !== userId) {
        throw new Error('Unauthorized to delete this message');
      }
      db.localStore.chatMessages.splice(idx, 1);
      db.saveLocalData();
      deleted = true;
    }
    if (mysqlPool) {
      try {
        if (!isAdmin) {
          const [res]: any = await mysqlPool.query('DELETE FROM lms_chat_messages WHERE id = ? AND senderId = ?', [messageId, userId || '']);
          if (res.affectedRows > 0) deleted = true;
        } else {
          const [res]: any = await mysqlPool.query('DELETE FROM lms_chat_messages WHERE id = ?', [messageId]);
          if (res.affectedRows > 0) deleted = true;
        }
      } catch (err) {
        console.error('[LmsDB] deleteChatMessage MySQL error:', err);
      }
    }
    return deleted;
  }

  async deleteChatRoom(roomId: string): Promise<boolean> {
    if (!db.localStore.chatRooms) db.localStore.chatRooms = [];
    db.localStore.chatRooms = db.localStore.chatRooms.filter(r => r.id !== roomId);
    if (db.localStore.chatMessages) {
      db.localStore.chatMessages = db.localStore.chatMessages.filter(m => m.roomId !== roomId);
    }
    db.saveLocalData();
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM lms_chat_messages WHERE roomId = ?', [roomId]);
        await mysqlPool.query('DELETE FROM lms_chat_rooms WHERE id = ?', [roomId]);
      } catch (err) {
        console.error('[LmsDB] deleteChatRoom MySQL error:', err);
      }
    }
    return true;
  }

  async blockUser(userId: string, isBlocked: boolean): Promise<boolean> {
    if (!(db.localStore as any).blockedUsers) (db.localStore as any).blockedUsers = [];
    const blockedList: string[] = (db.localStore as any).blockedUsers;
    if (isBlocked) {
      if (!blockedList.includes(userId)) {
        blockedList.push(userId);
      }
    } else {
      (db.localStore as any).blockedUsers = blockedList.filter(id => id !== userId);
    }
    db.saveLocalData();

    if (mysqlPool) {
      try {
        await mysqlPool.query('CREATE TABLE IF NOT EXISTS blocked_users (userId VARCHAR(255) PRIMARY KEY, createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP)');
        if (isBlocked) {
          await mysqlPool.query('INSERT IGNORE INTO blocked_users (userId) VALUES (?)', [userId]);
        } else {
          await mysqlPool.query('DELETE FROM blocked_users WHERE userId = ?', [userId]);
        }
      } catch (err) {
        console.error('[LmsDB] blockUser MySQL error:', err);
      }
    }
    return true;
  }

  async isUserBlocked(userId: string): Promise<boolean> {
    const blockedList: string[] = (db.localStore as any).blockedUsers || [];
    if (blockedList.includes(userId)) return true;
    if (mysqlPool) {
      try {
        await mysqlPool.query('CREATE TABLE IF NOT EXISTS blocked_users (userId VARCHAR(255) PRIMARY KEY, createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP)');
        const [rows]: any = await mysqlPool.query('SELECT userId FROM blocked_users WHERE userId = ? LIMIT 1', [userId]);
        return rows && rows.length > 0;
      } catch (err) {
        console.error('[LmsDB] isUserBlocked MySQL error:', err);
      }
    }
    return false;
  }

  async getBlockedUsers(): Promise<string[]> {
    const list: string[] = (db.localStore as any).blockedUsers || [];
    if (mysqlPool) {
      try {
        await mysqlPool.query('CREATE TABLE IF NOT EXISTS blocked_users (userId VARCHAR(255) PRIMARY KEY, createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP)');
        const [rows]: any = await mysqlPool.query('SELECT userId FROM blocked_users');
        if (rows && rows.length > 0) {
          return rows.map((r: any) => r.userId);
        }
      } catch (err) {
        console.error('[LmsDB] getBlockedUsers MySQL error:', err);
      }
    }
    return list;
  }

  // ── Doubts & Community Discussion Methods ─────────────────────────────────
  async createDoubt(data: {
    courseId: string;
    lessonId?: string;
    userId: string;
    userName: string;
    userRole?: string;
    userAvatar?: string;
    title: string;
    description: string;
    timestampSec?: number;
  }): Promise<any> {
    const { v4: uuid } = await import('uuid');
    const id = `doubt-${uuid()}`;
    const doubt = {
      id,
      courseId: data.courseId,
      lessonId: data.lessonId || null,
      userId: data.userId,
      userName: data.userName,
      userRole: data.userRole || 'student',
      userAvatar: data.userAvatar || null,
      title: data.title,
      description: data.description,
      timestampSec: data.timestampSec || 0,
      upvotes: 0,
      isResolved: 0,
      resolvedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      replies: []
    };

    if (!(db.localStore as any).doubts) (db.localStore as any).doubts = [];
    (db.localStore as any).doubts.unshift(doubt);
    db.saveLocalData();

    if (mysqlPool) {
      try {
        await mysqlPool.query(
          `INSERT INTO lms_doubts (id, courseId, lessonId, userId, userName, userRole, userAvatar, title, description, timestampSec, upvotes, isResolved, createdAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, NOW())`,
          [id, data.courseId, data.lessonId || null, data.userId, data.userName, data.userRole || 'student', data.userAvatar || null, data.title, data.description, data.timestampSec || 0]
        );
      } catch (err) {
        console.error('[LmsDB] createDoubt MySQL error:', err);
      }
    }
    return doubt;
  }

  async getDoubtsByCourse(courseId: string, lessonId?: string): Promise<any[]> {
    let doubts: any[] = [];
    if (mysqlPool) {
      try {
        let query = `
          SELECT d.*, 
            (SELECT COUNT(*) FROM lms_doubt_replies r WHERE r.doubtId = d.id) as replyCount
          FROM lms_doubts d 
          WHERE d.courseId = ?
        `;
        const params: any[] = [courseId];
        if (lessonId) {
          query += ` AND d.lessonId = ?`;
          params.push(lessonId);
        }
        query += ` ORDER BY d.createdAt DESC`;
        const [rows]: any = await mysqlPool.query(query, params);
        if (rows && rows.length > 0) {
          doubts = rows;
        }
      } catch (err) {
        console.error('[LmsDB] getDoubtsByCourse MySQL error:', err);
      }
    }

    if (doubts.length === 0) {
      const local = ((db.localStore as any).doubts || []).filter((d: any) => {
        if (d.courseId !== courseId) return false;
        if (lessonId && d.lessonId !== lessonId) return false;
        return true;
      });
      doubts = local.map((d: any) => ({ ...d, replyCount: (d.replies || []).length }));
    }
    return doubts;
  }

  async getDoubtById(doubtId: string): Promise<any> {
    if (mysqlPool) {
      try {
        const [dRows]: any = await mysqlPool.query(`SELECT * FROM lms_doubts WHERE id = ? LIMIT 1`, [doubtId]);
        if (dRows && dRows.length > 0) {
          const doubt = dRows[0];
          const [rRows]: any = await mysqlPool.query(`SELECT * FROM lms_doubt_replies WHERE doubtId = ? ORDER BY createdAt ASC`, [doubtId]);
          doubt.replies = rRows || [];
          return doubt;
        }
      } catch (err) {
        console.error('[LmsDB] getDoubtById MySQL error:', err);
      }
    }

    const local = ((db.localStore as any).doubts || []).find((d: any) => d.id === doubtId);
    return local || null;
  }

  async addDoubtReply(doubtId: string, data: {
    userId: string;
    userName: string;
    userRole?: string;
    userAvatar?: string;
    replyText: string;
    isFaculty?: boolean;
  }): Promise<any> {
    const { v4: uuid } = await import('uuid');
    const id = `reply-${uuid()}`;
    const reply = {
      id,
      doubtId,
      userId: data.userId,
      userName: data.userName,
      userRole: data.userRole || 'student',
      userAvatar: data.userAvatar || null,
      replyText: data.replyText,
      isFaculty: data.isFaculty ? 1 : 0,
      upvotes: 0,
      createdAt: new Date().toISOString()
    };

    if (!(db.localStore as any).doubts) (db.localStore as any).doubts = [];
    const localDoubt = (db.localStore as any).doubts.find((d: any) => d.id === doubtId);
    if (localDoubt) {
      if (!localDoubt.replies) localDoubt.replies = [];
      localDoubt.replies.push(reply);
      db.saveLocalData();
    }

    if (mysqlPool) {
      try {
        await mysqlPool.query(
          `INSERT INTO lms_doubt_replies (id, doubtId, userId, userName, userRole, userAvatar, replyText, isFaculty, upvotes, createdAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NOW())`,
          [id, doubtId, data.userId, data.userName, data.userRole || 'student', data.userAvatar || null, data.replyText, data.isFaculty ? 1 : 0]
        );
      } catch (err) {
        console.error('[LmsDB] addDoubtReply MySQL error:', err);
      }
    }
    return reply;
  }

  async toggleDoubtResolved(doubtId: string, isResolved: boolean): Promise<boolean> {
    if (!(db.localStore as any).doubts) (db.localStore as any).doubts = [];
    const local = (db.localStore as any).doubts.find((d: any) => d.id === doubtId);
    if (local) {
      local.isResolved = isResolved ? 1 : 0;
      local.resolvedAt = isResolved ? new Date().toISOString() : null;
      db.saveLocalData();
    }
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          `UPDATE lms_doubts SET isResolved = ?, resolvedAt = ? WHERE id = ?`,
          [isResolved ? 1 : 0, isResolved ? new Date() : null, doubtId]
        );
      } catch (err) {
        console.error('[LmsDB] toggleDoubtResolved MySQL error:', err);
      }
    }
    return true;
  }

  async upvoteDoubt(doubtId: string): Promise<number> {
    let newCount = 1;
    if (!(db.localStore as any).doubts) (db.localStore as any).doubts = [];
    const local = (db.localStore as any).doubts.find((d: any) => d.id === doubtId);
    if (local) {
      local.upvotes = (local.upvotes || 0) + 1;
      newCount = local.upvotes;
      db.saveLocalData();
    }
    if (mysqlPool) {
      try {
        await mysqlPool.query(`UPDATE lms_doubts SET upvotes = upvotes + 1 WHERE id = ?`, [doubtId]);
        const [rows]: any = await mysqlPool.query(`SELECT upvotes FROM lms_doubts WHERE id = ?`, [doubtId]);
        if (rows && rows[0]) newCount = rows[0].upvotes;
      } catch (err) {
        console.error('[LmsDB] upvoteDoubt MySQL error:', err);
      }
    }
    return newCount;
  }

  // ── Quiz Methods ──────────────────────────────────────────────────────────
  async createQuiz(data: any): Promise<any> {
    const { v4: uuid } = await import('uuid');
    const id = data.id || `quiz-${Date.now()}`;
    // Saving an existing test: whatever the form did not send (free demo, PDFs, published) stays as it was
    const saved = data.id ? await this.getQuizById(data.id) : null;
    if (saved) {
      const sent = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
      data = { ...saved, ...sent };
    }
    const slug = data.slug || (data.title ? data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') : null);
    const quiz = {
      id,
      slug,
      courseId: data.courseId,
      lessonId: data.lessonId || null,
      title: data.title,
      description: data.description || '',
      timeLimitMins: Number(data.timeLimitMins || 30),
      passingScore: Number(data.passingScore || 40.00),
      isPublished: data.isPublished === undefined || data.isPublished ? 1 : 0,
      isFree: data.isFree ? 1 : 0,
      scheduledReleaseAt: data.scheduledReleaseAt || null,
      questionPaperUrl: cleanPdfUrl(data.questionPaperUrl),
      questionPaperUrlHi: cleanPdfUrl(data.questionPaperUrlHi),
      solutionUrl: cleanPdfUrl(data.solutionUrl),
      solutionUrlHi: cleanPdfUrl(data.solutionUrlHi),
      testNumber: cleanTestNumber(data.testNumber),
      // Empty means the site-wide setting applies
      enableProctoring: data.enableProctoring ? 1 : null,
      requireFullscreen: data.requireFullscreen ? 1 : null,
      createdAt: saved?.createdAt || new Date().toISOString()
    };

    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO lms_quizzes (id, courseId, lessonId, title, description, timeLimitMins, passingScore, isPublished, isFree, scheduledReleaseAt, questionPaperUrl, questionPaperUrlHi, solutionUrl, solutionUrlHi, testNumber, enableProctoring, requireFullscreen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE courseId = VALUES(courseId), title = VALUES(title), description = VALUES(description), timeLimitMins = VALUES(timeLimitMins), passingScore = VALUES(passingScore), isPublished = VALUES(isPublished), isFree = VALUES(isFree), scheduledReleaseAt = VALUES(scheduledReleaseAt), questionPaperUrl = VALUES(questionPaperUrl), questionPaperUrlHi = VALUES(questionPaperUrlHi), solutionUrl = VALUES(solutionUrl), solutionUrlHi = VALUES(solutionUrlHi), testNumber = VALUES(testNumber), enableProctoring = VALUES(enableProctoring), requireFullscreen = VALUES(requireFullscreen)',
          [quiz.id, quiz.courseId, quiz.lessonId, quiz.title, quiz.description, quiz.timeLimitMins, quiz.passingScore, quiz.isPublished ? 1 : 0, quiz.isFree ? 1 : 0, quiz.scheduledReleaseAt, quiz.questionPaperUrl, quiz.questionPaperUrlHi, quiz.solutionUrl, quiz.solutionUrlHi, quiz.testNumber, quiz.enableProctoring, quiz.requireFullscreen]
        );
        const idx = lmsLocalQuizzes.findIndex(q => q.id === id);
        if (idx >= 0) lmsLocalQuizzes[idx] = { ...lmsLocalQuizzes[idx], ...quiz };
        else lmsLocalQuizzes.push(quiz);
        db.saveLocalData();
        return quiz;
      } catch (err: any) {
        console.error('[LmsDB] createQuiz MySQL error:', err);
        if (err && (err.code === 'ER_NO_REFERENCED_ROW_2' || err.errno === 1452 || String(err.message).includes('foreign key constraint'))) {
          try {
            await mysqlPool.query('ALTER TABLE lms_quizzes DROP FOREIGN KEY lms_quizzes_ibfk_1');
            await mysqlPool.query(
              'INSERT INTO lms_quizzes (id, courseId, lessonId, title, description, timeLimitMins, passingScore, isPublished, isFree, scheduledReleaseAt, questionPaperUrl, questionPaperUrlHi, solutionUrl, solutionUrlHi, testNumber, enableProctoring, requireFullscreen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE courseId = VALUES(courseId), title = VALUES(title), description = VALUES(description), timeLimitMins = VALUES(timeLimitMins), passingScore = VALUES(passingScore), isPublished = VALUES(isPublished), isFree = VALUES(isFree), scheduledReleaseAt = VALUES(scheduledReleaseAt), questionPaperUrl = VALUES(questionPaperUrl), questionPaperUrlHi = VALUES(questionPaperUrlHi), solutionUrl = VALUES(solutionUrl), solutionUrlHi = VALUES(solutionUrlHi), testNumber = VALUES(testNumber), enableProctoring = VALUES(enableProctoring), requireFullscreen = VALUES(requireFullscreen)',
              [quiz.id, quiz.courseId, quiz.lessonId, quiz.title, quiz.description, quiz.timeLimitMins, quiz.passingScore, quiz.isPublished ? 1 : 0, quiz.isFree ? 1 : 0, quiz.scheduledReleaseAt, quiz.questionPaperUrl, quiz.questionPaperUrlHi, quiz.solutionUrl, quiz.solutionUrlHi, quiz.testNumber, quiz.enableProctoring, quiz.requireFullscreen]
            );
            const idx = lmsLocalQuizzes.findIndex(q => q.id === id);
            if (idx >= 0) lmsLocalQuizzes[idx] = { ...lmsLocalQuizzes[idx], ...quiz };
            else lmsLocalQuizzes.push(quiz);
            db.saveLocalData();
            return quiz;
          } catch (retryErr) {
            console.error('[LmsDB] createQuiz retry after FK drop error:', retryErr);
          }
        }
        throw err;
      }
    }
    const idx = lmsLocalQuizzes.findIndex(q => q.id === id);
    if (idx >= 0) lmsLocalQuizzes[idx] = { ...lmsLocalQuizzes[idx], ...quiz };
    else lmsLocalQuizzes.push(quiz);
    db.saveLocalData();
    return quiz;
  }

  /** Changes a saved test. Whatever is not sent stays as it was. */
  async updateQuiz(id: string, data: any): Promise<boolean> {
    const saved = await this.getQuizById(id);
    if (!saved) return false;
    await this.createQuiz({ ...data, id: saved.id, courseId: data.courseId || saved.courseId });
    return true;
  }

  async deleteQuiz(id: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM lms_quizzes WHERE id = ?', [id]);
        await mysqlPool.query('DELETE FROM lms_questions WHERE quizId = ?', [id]);
        const qIdx = lmsLocalQuizzes.findIndex(q => q.id === id);
        if (qIdx >= 0) lmsLocalQuizzes.splice(qIdx, 1);
        db.saveLocalData();
        return true;
      } catch (err) {
        console.error('[LmsDB] deleteQuiz MySQL error:', err);
        throw err;
      }
    }
    const qIdx = lmsLocalQuizzes.findIndex(q => q.id === id);
    if (qIdx >= 0) lmsLocalQuizzes.splice(qIdx, 1);
    db.saveLocalData();
    return true;
  }

  async getQuizById(idOrSlug: string): Promise<any | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM lms_quizzes WHERE id = ? LIMIT 1', [idOrSlug]);
        if (rows && rows.length > 0) return rows[0];
      } catch (err) { console.error('[LmsDB] getQuizById MySQL error:', err); }
    }
    const foundLocal = lmsLocalQuizzes.find(q => q.id === idOrSlug || q.slug === idOrSlug);
    if (foundLocal) return foundLocal;

    // Search inside testSeries localStore if stored locally
    const allTS = (db.localStore as any)?.testSeries || [];
    for (const ts of allTS) {
      if (ts.quizzes && Array.isArray(ts.quizzes)) {
        const match = ts.quizzes.find((q: any) => q.id === idOrSlug || q.slug === idOrSlug);
        if (match) return match;
      }
    }
    return null;
  }

  async getQuizzesByCourseId(courseId: string): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [tsRows]: any = await mysqlPool.query('SELECT id, slug FROM TestSeries WHERE id = ? OR slug = ? LIMIT 1', [courseId, courseId]);
        const ids = tsRows.length > 0 ? [tsRows[0].id, tsRows[0].slug] : [courseId];
        const [rows]: any = await mysqlPool.query('SELECT * FROM lms_quizzes WHERE courseId IN (?) ORDER BY createdAt ASC, id ASC', [ids]);
        return numberTests(rows);
      } catch (err) { console.error('[LmsDB] getQuizzesByCourseId MySQL error:', err); }
    }
    return numberTests(lmsLocalQuizzes.filter(q => q.courseId === courseId));
  }

  /** The number of a test in its series: what packages and free tests go by, and what the lists show. */
  async getTestSequenceNumber(quiz: any): Promise<number | null> {
    if (!quiz?.courseId) return null;
    const tests = await this.getQuizzesByCourseId(quiz.courseId);
    return tests.find(q => q.id === quiz.id)?.sequence_number ?? null;
  }

  // ── Question Methods ──────────────────────────────────────────────────────
  // ── Question Methods ──────────────────────────────────────────────────────
  async createQuestion(data: any): Promise<any> {
    const { v4: uuid } = await import('uuid');
    const id = data.id || `q-${Date.now()}`;
    // A new question goes to the end of the paper
    const orderIndex = Number(data.orderIndex)
      || Math.max(0, ...(await this.getQuestionsByQuizId(data.quizId)).map((q: any) => Number(q.orderIndex) || 0)) + 1;
    const question = {
      id,
      quizId: data.quizId,
      questionText: data.questionText,
      optionA: data.optionA,
      optionB: data.optionB,
      optionC: data.optionC,
      optionD: data.optionD,
      optionE: data.optionE || null,
      correctAnswer: data.correctAnswer,
      explanation: data.explanation || '',
      questionTextHi: data.questionTextHi || null,
      optionAHi: data.optionAHi || null,
      optionBHi: data.optionBHi || null,
      optionCHi: data.optionCHi || null,
      optionDHi: data.optionDHi || null,
      optionEHi: data.optionEHi || null,
      explanationHi: data.explanationHi || null,
      marks: Number(data.marks || 1.00),
      negativeMarks: negativeMarksOf(data.negativeMarks),
      questionImageUrl: data.questionImageUrl || data.imageUrl || null,
      orderIndex
    };

    if (mysqlPool) {
      try {
        try {
          await mysqlPool.query(
            'INSERT INTO lms_questions (id, quizId, questionText, optionA, optionB, optionC, optionD, optionE, correctAnswer, explanation, questionTextHi, optionAHi, optionBHi, optionCHi, optionDHi, optionEHi, explanationHi, marks, negativeMarks, questionImageUrl, orderIndex) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [question.id, question.quizId, question.questionText, question.optionA, question.optionB, question.optionC, question.optionD, question.optionE, question.correctAnswer, question.explanation, question.questionTextHi, question.optionAHi, question.optionBHi, question.optionCHi, question.optionDHi, question.optionEHi, question.explanationHi, question.marks, question.negativeMarks, question.questionImageUrl, question.orderIndex]
          );
        } catch (colErr) {
          // Fallback if optional Hindi or OptionE columns are not in MySQL schema
          await mysqlPool.query(
            'INSERT INTO lms_questions (id, quizId, questionText, optionA, optionB, optionC, optionD, correctAnswer, explanation, marks, negativeMarks, orderIndex) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [question.id, question.quizId, question.questionText, question.optionA, question.optionB, question.optionC, question.optionD, question.correctAnswer, question.explanation, question.marks, question.negativeMarks, question.orderIndex]
          );
        }
        const idx = lmsLocalQuestions.findIndex(q => q.id === question.id);
        if (idx >= 0) lmsLocalQuestions[idx] = question;
        else lmsLocalQuestions.push(question);
        return question;
      } catch (err) {
        console.error('[LmsDB] createQuestion MySQL error, saving to local store:', err);
      }
    }
    const idx = lmsLocalQuestions.findIndex(q => q.id === question.id);
    if (idx >= 0) lmsLocalQuestions[idx] = question;
    else lmsLocalQuestions.push(question);
    db.saveLocalData();
    return question;
  }

  async createQuestionsBatch(quizId: string, questionsData: any[]): Promise<any[]> {
    const preparedQuestions = questionsData.map((q: any, i: number) => ({
      id: q.id || `q-${quizId}-${i + 1}`,
      quizId,
      questionText: q.questionText || '',
      optionA: q.optionA || '',
      optionB: q.optionB || '',
      optionC: q.optionC || '',
      optionD: q.optionD || '',
      optionE: q.optionE || null,
      correctAnswer: q.correctAnswer || null,
      explanation: q.explanation || '',
      questionTextHi: q.questionTextHi || null,
      optionAHi: q.optionAHi || null,
      optionBHi: q.optionBHi || null,
      optionCHi: q.optionCHi || null,
      optionDHi: q.optionDHi || null,
      optionEHi: q.optionEHi || null,
      explanationHi: q.explanationHi || null,
      marks: Number(q.marks || 1.00),
      negativeMarks: negativeMarksOf(q.negativeMarks),
      questionImageUrl: q.questionImageUrl || q.imageUrl || null,
      orderIndex: i + 1
    }));

    if (mysqlPool) {
      const chunkSize = 50;
      for (let c = 0; c < preparedQuestions.length; c += chunkSize) {
        const chunk = preparedQuestions.slice(c, c + chunkSize);
        try {
          const valuePlaceholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
          const flatValues: any[] = [];
          chunk.forEach(q => {
            flatValues.push(
              q.id, q.quizId, q.questionText, q.optionA, q.optionB, q.optionC, q.optionD, q.optionE,
              q.correctAnswer, q.explanation, q.questionTextHi, q.optionAHi, q.optionBHi, q.optionCHi,
              q.optionDHi, q.optionEHi, q.explanationHi, q.marks, q.negativeMarks, q.questionImageUrl, q.orderIndex
            );
          });
          await mysqlPool.query(
            `INSERT INTO lms_questions (id, quizId, questionText, optionA, optionB, optionC, optionD, optionE, correctAnswer, explanation, questionTextHi, optionAHi, optionBHi, optionCHi, optionDHi, optionEHi, explanationHi, marks, negativeMarks, questionImageUrl, orderIndex) VALUES ${valuePlaceholders}`,
            flatValues
          );
        } catch (err) {
          console.error(`[LmsDB] createQuestionsBatch chunk ${c} MySQL notice, saving to store:`, err);
          for (const item of chunk) {
            try {
              await this.createQuestion(item);
            } catch (_) {}
          }
        }
      }
    }

    // Always sync local memory store for instant fallback & resilience
    for (const q of preparedQuestions) {
      const idx = lmsLocalQuestions.findIndex(lq => lq.id === q.id);
      if (idx >= 0) lmsLocalQuestions[idx] = q;
      else lmsLocalQuestions.push(q);
    }
    db.saveLocalData();

    return preparedQuestions;
  }

  /** False when there is no question with this id, so the caller can add it. */
  async updateQuestion(id: string, data: any): Promise<boolean> {
    if (mysqlPool) {
      try {
        const [result]: any = await mysqlPool.query(
          'UPDATE lms_questions SET questionText = ?, optionA = ?, optionB = ?, optionC = ?, optionD = ?, optionE = ?, correctAnswer = ?, explanation = ?, questionTextHi = ?, optionAHi = ?, optionBHi = ?, optionCHi = ?, optionDHi = ?, optionEHi = ?, explanationHi = ?, marks = ?, negativeMarks = ?, questionImageUrl = ? WHERE id = ?',
          [data.questionText, data.optionA, data.optionB, data.optionC, data.optionD, data.optionE || null, data.correctAnswer, data.explanation, data.questionTextHi || null, data.optionAHi || null, data.optionBHi || null, data.optionCHi || null, data.optionDHi || null, data.optionEHi || null, data.explanationHi || null, Number(data.marks || 1.00), negativeMarksOf(data.negativeMarks), data.questionImageUrl || data.imageUrl || null, id]
        );
        if (result.affectedRows === 0) return false;
        const idx = lmsLocalQuestions.findIndex(q => q.id === id);
        if (idx >= 0) lmsLocalQuestions[idx] = { ...lmsLocalQuestions[idx], ...data };
        db.saveLocalData();
        return true;
      } catch (err) { console.error('[LmsDB] updateQuestion MySQL error:', err); throw err; }
    }
    const idx = lmsLocalQuestions.findIndex(q => q.id === id);
    if (idx < 0) return false;
    lmsLocalQuestions[idx] = { ...lmsLocalQuestions[idx], ...data };
    db.saveLocalData();
    return true;
  }

  async deleteQuestion(id: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM lms_questions WHERE id = ?', [id]);
        const qIdx = lmsLocalQuestions.findIndex(q => q.id === id);
        if (qIdx >= 0) lmsLocalQuestions.splice(qIdx, 1);
        db.saveLocalData();
        return true;
      } catch (err) { console.error('[LmsDB] deleteQuestion MySQL error:', err); }
    }
    const qIdx = lmsLocalQuestions.findIndex(q => q.id === id);
    if (qIdx >= 0) lmsLocalQuestions.splice(qIdx, 1);
    db.saveLocalData();
    return true;
  }

  async getQuestionsByQuizId(quizId: string): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM lms_questions WHERE quizId = ? ORDER BY orderIndex ASC, id ASC', [quizId]);
        if (rows && rows.length > 0) return rows;
      } catch (err) { console.error('[LmsDB] getQuestionsByQuizId MySQL error:', err); }
    }
    return lmsLocalQuestions.filter(q => q.quizId === quizId).sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));
  }

  /** Which of these tests have at least one online question. */
  async getQuizIdsWithQuestions(quizIds: string[]): Promise<Set<string>> {
    if (quizIds.length === 0) return new Set();
    if (mysqlPool) {
      const [rows]: any = await mysqlPool.query('SELECT DISTINCT quizId FROM lms_questions WHERE quizId IN (?)', [quizIds]);
      return new Set(rows.map((r: any) => r.quizId));
    }
    return new Set(lmsLocalQuestions.map(q => q.quizId).filter(id => quizIds.includes(id)));
  }

  // ── Assignment Methods (Mains Tests & Submissions) ────────────────────────────────────
  async createAssignment(data: any): Promise<any> {
    const id = data.id || `assign-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const assign = {
      id,
      courseId: data.courseId || data.testSeriesId || '',
      testSeriesId: data.testSeriesId || null,
      lessonId: data.lessonId || null,
      title: data.title,
      titleHi: data.titleHi || null,
      description: data.description || '',
      descriptionHi: data.descriptionHi || '',
      questionPaperUrl: data.questionPaperUrl || '',
      questionPaperUrlHi: data.questionPaperUrlHi || '',
      answerBookletUrl: data.answerBookletUrl || '',
      answerBookletUrlHi: data.answerBookletUrlHi || '',
      modelAnswerUrl: data.modelAnswerUrl || '',
      modelAnswerUrlHi: data.modelAnswerUrlHi || '',
      discussionVideoUrl: data.discussionVideoUrl || '',
      discussionVideoUrlHi: data.discussionVideoUrlHi || '',
      syllabusPdfUrl: data.syllabusPdfUrl || '',
      syllabusPdfUrlHi: data.syllabusPdfUrlHi || '',
      syllabus: data.syllabus || '',
      syllabusHi: data.syllabusHi || '',
      medium: data.medium || 'Bilingual',
      dueDate: data.dueDate || '',
      maxMarks: Number(data.maxMarks || 100),
      submissionType: data.submissionType || 'pdf',
      isPublished: data.isPublished !== undefined ? (data.isPublished ? 1 : 0) : 1,
      isFree: data.isFree ? 1 : 0
    };

    if (mysqlPool) {
      try {
        try {
          await mysqlPool.query(
            `INSERT INTO lms_assignments 
             (id, courseId, testSeriesId, lessonId, title, titleHi, description, descriptionHi, 
              questionPaperUrl, questionPaperUrlHi, answerBookletUrl, answerBookletUrlHi, 
              modelAnswerUrl, modelAnswerUrlHi, discussionVideoUrl, discussionVideoUrlHi, 
              syllabusPdfUrl, syllabusPdfUrlHi, syllabus, syllabusHi, medium, dueDate, maxMarks, submissionType, isPublished, isFree) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              assign.id, assign.courseId, assign.testSeriesId, assign.lessonId,
              assign.title, assign.titleHi, assign.description, assign.descriptionHi,
              assign.questionPaperUrl, assign.questionPaperUrlHi,
              assign.answerBookletUrl, assign.answerBookletUrlHi,
              assign.modelAnswerUrl, assign.modelAnswerUrlHi,
              assign.discussionVideoUrl, assign.discussionVideoUrlHi,
              assign.syllabusPdfUrl, assign.syllabusPdfUrlHi,
              assign.syllabus, assign.syllabusHi,
              assign.medium, assign.dueDate, assign.maxMarks, assign.submissionType, assign.isPublished, assign.isFree
            ]
          );
        } catch (colErr: any) {
          if (colErr && (colErr.code === 'ER_BAD_FIELD_ERROR' || colErr.errno === 1054)) {
            await mysqlPool.query('ALTER TABLE lms_assignments ADD COLUMN isFree TINYINT(1) DEFAULT 0').catch(() => {});
            await mysqlPool.query(
              `INSERT INTO lms_assignments 
               (id, courseId, testSeriesId, lessonId, title, titleHi, description, descriptionHi, 
                questionPaperUrl, questionPaperUrlHi, answerBookletUrl, answerBookletUrlHi, 
                modelAnswerUrl, modelAnswerUrlHi, discussionVideoUrl, discussionVideoUrlHi, 
                syllabusPdfUrl, syllabusPdfUrlHi, syllabus, syllabusHi, medium, dueDate, maxMarks, submissionType, isPublished, isFree) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                assign.id, assign.courseId, assign.testSeriesId, assign.lessonId,
                assign.title, assign.titleHi, assign.description, assign.descriptionHi,
                assign.questionPaperUrl, assign.questionPaperUrlHi,
                assign.answerBookletUrl, assign.answerBookletUrlHi,
                assign.modelAnswerUrl, assign.modelAnswerUrlHi,
                assign.discussionVideoUrl, assign.discussionVideoUrlHi,
                assign.syllabusPdfUrl, assign.syllabusPdfUrlHi,
                assign.syllabus, assign.syllabusHi,
                assign.medium, assign.dueDate, assign.maxMarks, assign.submissionType, assign.isPublished, assign.isFree
              ]
            );
          } else {
            throw colErr;
          }
        }
        if (assign.testSeriesId) {
          await this.syncTestSeriesTestCount(assign.testSeriesId);
        }
        return assign;
      } catch (err) { console.error('[LmsDB] createAssignment MySQL error:', err); }
    }
    // Also save in local store fallback
    const store = getLocalStore();
    if (!store.lmsAssignments) store.lmsAssignments = [];
    const idx = store.lmsAssignments.findIndex((a: any) => a.id === id);
    if (idx >= 0) store.lmsAssignments[idx] = assign;
    else store.lmsAssignments.unshift(assign);
    saveLocalStore(store);
    if (assign.testSeriesId) {
      await this.syncTestSeriesTestCount(assign.testSeriesId);
    }
    return assign;
  }

  async syncTestSeriesTestCount(testSeriesId: string): Promise<void> {
    if (!testSeriesId) return;
    try {
      if (mysqlPool) {
        // Count published assignments for this test series
        const [assignRows]: any = await mysqlPool.query(
          'SELECT COUNT(*) as count FROM lms_assignments WHERE (testSeriesId = ? OR courseId = ?) AND isPublished = 1',
          [testSeriesId, testSeriesId]
        );
        const count = assignRows?.[0]?.count ? Number(assignRows[0].count) : 0;
        if (count > 0) {
          await mysqlPool.query('UPDATE TestSeries SET totalTests = ? WHERE id = ? OR slug = ?', [count, testSeriesId, testSeriesId]);
        }
      }
      // Also sync local store
      const store = getLocalStore();
      if (store.testSeries) {
        const found = store.testSeries.find((ts: any) => ts.id === testSeriesId || ts.slug === testSeriesId);
        if (found) {
          const assignments = (store.lmsAssignments || []).filter((a: any) => 
            (a.testSeriesId === testSeriesId || a.courseId === testSeriesId) && a.isPublished !== 0
          );
          if (assignments.length > 0) {
            found.totalTests = assignments.length;
            saveLocalStore(store);
          }
        }
      }
    } catch (err) {
      console.error('[LmsDB] syncTestSeriesTestCount error:', err);
    }
  }

  async updateAssignment(id: string, data: any): Promise<boolean> {
    const existing = await this.getAssignmentById(id);
    if (!existing) return false;
    const newSeriesId = data.testSeriesId !== undefined ? (data.testSeriesId || null) : (existing.testSeriesId || null);
    const newCourseId = data.courseId !== undefined ? (data.courseId || '') : (data.testSeriesId ? data.testSeriesId : (existing.courseId || ''));
    const seriesToSync = Array.from(new Set([existing.testSeriesId, existing.courseId, newSeriesId, newCourseId].filter(Boolean))) as string[];
    const mergedIsFree = data.isFree !== undefined ? (data.isFree ? 1 : 0) : (existing?.isFree ? 1 : 0);
    const mergedIsPublished = data.isPublished !== undefined ? (data.isPublished ? 1 : 0) : (existing?.isPublished !== 0 ? 1 : 0);
    if (mysqlPool) {
      try {
        try {
          await mysqlPool.query(
            `UPDATE lms_assignments SET 
              title = ?, titleHi = ?, description = ?, descriptionHi = ?, 
              questionPaperUrl = ?, questionPaperUrlHi = ?, 
              answerBookletUrl = ?, answerBookletUrlHi = ?, 
              modelAnswerUrl = ?, modelAnswerUrlHi = ?, 
              discussionVideoUrl = ?, discussionVideoUrlHi = ?, 
              syllabusPdfUrl = ?, syllabusPdfUrlHi = ?, 
              syllabus = ?, syllabusHi = ?, medium = ?, 
              dueDate = ?, maxMarks = ?, submissionType = ?, isPublished = ?, isFree = ?,
              courseId = ?, testSeriesId = ?
             WHERE id = ?`,
            [
              data.title ?? existing?.title ?? '',
              data.titleHi !== undefined ? (data.titleHi || null) : (existing?.titleHi || null),
              data.description ?? existing?.description ?? '',
              data.descriptionHi ?? existing?.descriptionHi ?? '',
              data.questionPaperUrl ?? existing?.questionPaperUrl ?? '',
              data.questionPaperUrlHi ?? existing?.questionPaperUrlHi ?? '',
              data.answerBookletUrl ?? existing?.answerBookletUrl ?? '',
              data.answerBookletUrlHi ?? existing?.answerBookletUrlHi ?? '',
              data.modelAnswerUrl ?? existing?.modelAnswerUrl ?? '',
              data.modelAnswerUrlHi ?? existing?.modelAnswerUrlHi ?? '',
              data.discussionVideoUrl ?? existing?.discussionVideoUrl ?? '',
              data.discussionVideoUrlHi ?? existing?.discussionVideoUrlHi ?? '',
              data.syllabusPdfUrl ?? existing?.syllabusPdfUrl ?? '',
              data.syllabusPdfUrlHi ?? existing?.syllabusPdfUrlHi ?? '',
              data.syllabus ?? existing?.syllabus ?? '',
              data.syllabusHi ?? existing?.syllabusHi ?? '',
              data.medium ?? existing?.medium ?? 'Bilingual',
              data.dueDate ?? existing?.dueDate ?? '',
              Number(data.maxMarks ?? existing?.maxMarks ?? 100),
              data.submissionType ?? existing?.submissionType ?? 'pdf',
              mergedIsPublished,
              mergedIsFree,
              newCourseId,
              newSeriesId,
              id
            ]
          );
        } catch (colErr: any) {
          if (colErr && (colErr.code === 'ER_BAD_FIELD_ERROR' || colErr.errno === 1054)) {
            await mysqlPool.query('ALTER TABLE lms_assignments ADD COLUMN isFree TINYINT(1) DEFAULT 0').catch(() => {});
            await mysqlPool.query(
              `UPDATE lms_assignments SET isFree = ? WHERE id = ?`,
              [mergedIsFree, id]
            ).catch(() => {});
          } else {
            throw colErr;
          }
        }
        for (const sid of seriesToSync) await this.syncTestSeriesTestCount(sid);
      } catch (err) { console.error('[LmsDB] updateAssignment MySQL error:', err); }
    }
    // Local store fallback
    const store = getLocalStore();
    if (!store.lmsAssignments) store.lmsAssignments = [];
    const found = store.lmsAssignments.find((a: any) => a.id === id);
    if (found) {
      Object.assign(found, data);
      if (data.maxMarks !== undefined) found.maxMarks = Number(data.maxMarks);
      if (data.isPublished !== undefined) found.isPublished = data.isPublished ? 1 : 0;
      if (data.isFree !== undefined) found.isFree = data.isFree ? 1 : 0;
      found.testSeriesId = newSeriesId;
      found.courseId = newCourseId;
      saveLocalStore(store);
      for (const sid of seriesToSync) await this.syncTestSeriesTestCount(sid);
    }
    return true;
  }

  async deleteAssignment(id: string): Promise<boolean> {
    const existing = await this.getAssignmentById(id);
    if (!existing) return false;
    const targetSeriesId = existing?.testSeriesId || existing?.courseId;
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM lms_assignments WHERE id = ?', [id]);
        await mysqlPool.query('DELETE FROM lms_assignment_submissions WHERE assignmentId = ?', [id]);
        if (targetSeriesId) {
          await this.syncTestSeriesTestCount(targetSeriesId);
        }
      } catch (err) { console.error('[LmsDB] deleteAssignment MySQL error:', err); }
    }
    const store = getLocalStore();
    if (store.lmsAssignments) {
      store.lmsAssignments = store.lmsAssignments.filter((a: any) => a.id !== id);
      saveLocalStore(store);
      if (targetSeriesId) {
        await this.syncTestSeriesTestCount(targetSeriesId);
      }
    }
    return true;
  }

  async getAssignmentById(id: string): Promise<any | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM lms_assignments WHERE id = ? LIMIT 1', [id]);
        if (rows && rows.length > 0) return rows[0];
      } catch (err) { console.error('[LmsDB] getAssignmentById MySQL error:', err); }
    }
    const store = (getLocalStore() as any)?.lmsAssignments || [];
    const found = store.find((a: any) => a.id === id);
    if (found) return found;

    // Default open practice test fallback so students can always submit
    const fallbackMap: Record<string, { title: string; maxMarks: number }> = {
      'general-mains-practice': {
        title: 'General Mains Answer Writing / Open Practice (GS & Optional)',
        maxMarks: 100
      },
      'bpsc-mains-gs1-test-01': {
        title: '71st BPSC Mains GS Paper I - Full Length Mock Test 01',
        maxMarks: 300
      },
      'bpsc-mains-gs2-test-02': {
        title: '71st BPSC Mains GS Paper II - Full Length Mock Test 02',
        maxMarks: 300
      },
      'apssb-combined-mains-test-01': {
        title: 'APSSB Combined Recruitment Mains Descriptive Paper 01',
        maxMarks: 100
      }
    };

    if (fallbackMap[id]) {
      return {
        id,
        title: fallbackMap[id].title,
        maxMarks: fallbackMap[id].maxMarks,
        isPublished: 1
      };
    }
    return null;
  }

  async getAssignmentsByCourseId(courseId: string): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM lms_assignments WHERE courseId = ? ORDER BY (sortOrder IS NULL), sortOrder ASC, createdAt ASC', [courseId]);
        return rows;
      } catch (err) { console.error('[LmsDB] getAssignmentsByCourseId MySQL error:', err); }
    }
    return [];
  }

  async getAssignmentsByTestSeriesId(testSeriesId: string, includeUnpublished = false): Promise<any[]> {
    if (mysqlPool) {
      try {
        const query = includeUnpublished
          ? 'SELECT * FROM lms_assignments WHERE (testSeriesId = ? OR courseId = ?) ORDER BY (sortOrder IS NULL), sortOrder ASC, createdAt ASC'
          : 'SELECT * FROM lms_assignments WHERE (testSeriesId = ? OR courseId = ?) AND isPublished = 1 ORDER BY (sortOrder IS NULL), sortOrder ASC, createdAt ASC';
        const [rows]: any = await mysqlPool.query(query, [testSeriesId, testSeriesId]);
        if (rows && rows.length > 0) return rows;
      } catch (err) { console.error('[LmsDB] getAssignmentsByTestSeriesId MySQL error:', err); }
    }
    const store = (getLocalStore() as any)?.lmsAssignments || [];
    return store.filter((a: any) => {
      const match = a.testSeriesId === testSeriesId || a.courseId === testSeriesId;
      return includeUnpublished ? match : (match && a.isPublished !== 0);
    }).sort(compareAssignmentOrder);
  }

  /** Saves the admin's paper order for one series: ids[0] is the first test. */
  async reorderAssignments(ids: string[]): Promise<boolean> {
    const clean = ids.map(String).filter(Boolean);
    if (!clean.length) return false;
    const store = (getLocalStore() as any)?.lmsAssignments;
    if (Array.isArray(store)) {
      store.forEach((a: any) => {
        const pos = clean.indexOf(String(a.id));
        if (pos >= 0) a.sortOrder = pos + 1;
      });
    }
    if (mysqlPool) {
      try {
        const params: any[] = [];
        clean.forEach((id, i) => params.push(id, i + 1));
        await mysqlPool.query(
          `UPDATE lms_assignments SET sortOrder = CASE id ${clean.map(() => 'WHEN ? THEN ?').join(' ')} ELSE sortOrder END WHERE id IN (${clean.map(() => '?').join(',')})`,
          [...params, ...clean]
        );
      } catch (err) {
        console.error('[LmsDB] reorderAssignments MySQL error:', err);
        return false;
      }
    }
    return true;
  }

  async getAllMainsAssignments(includeUnpublished = false): Promise<any[]> {
    if (mysqlPool) {
      try {
        const whereClause = includeUnpublished ? '' : 'WHERE a.isPublished = 1';
        const [rows]: any = await mysqlPool.query(
          `SELECT a.*, ts.title as testSeriesTitle, ex.name as examName
           FROM lms_assignments a
           LEFT JOIN TestSeries ts ON ts.id = a.testSeriesId
           LEFT JOIN Exam ex ON ex.id = ts.examId
           ${whereClause}
           ORDER BY (a.sortOrder IS NULL), a.sortOrder ASC, a.createdAt ASC`
        );
        if (rows && rows.length > 0) return rows;
      } catch (err) { console.error('[LmsDB] getAllMainsAssignments MySQL error:', err); }
    }
    const store = (getLocalStore() as any)?.lmsAssignments || [];
    return includeUnpublished ? store : store.filter((a: any) => a.isPublished !== 0);
  }

  async submitAssignmentResponse(userId: string, assignmentId: string, submissionUrl: string, submissionText?: string, medium = 'English'): Promise<any> {
    const { v4: uuid } = await import('uuid');
    const id = uuid();
    const sub = { 
      id, 
      userId, 
      assignmentId, 
      submissionUrl, 
      submissionText: submissionText || null, 
      medium: medium || 'English',
      submittedAt: new Date(), 
      status: 'Submitted' 
    };
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          'INSERT INTO lms_assignment_submissions (id, userId, assignmentId, submissionUrl, submissionText, medium, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [id, userId, assignmentId, submissionUrl || null, submissionText || null, sub.medium, 'Submitted']
        );
        return sub;
      } catch (err) { console.error('[LmsDB] submitAssignmentResponse MySQL error:', err); }
    }
    const store = getLocalStore();
    if (!store.lmsAssignmentSubmissions) store.lmsAssignmentSubmissions = [];
    store.lmsAssignmentSubmissions.unshift(sub);
    saveLocalStore(store);
    return sub;
  }

  async getAssignmentSubmissions(assignmentId: string): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          `SELECT s.*, u.fullName, u.email
           FROM lms_assignment_submissions s
           JOIN users u ON u.id = s.userId
           WHERE s.assignmentId = ?
           ORDER BY s.submittedAt DESC`,
          [assignmentId]
        );
        return rows;
      } catch (err) { console.error('[LmsDB] getAssignmentSubmissions MySQL error:', err); }
    }
    const store = getLocalStore();
    return (store.lmsAssignmentSubmissions || []).filter((s: any) => s.assignmentId === assignmentId);
  }

  async getStudentMainsSubmissions(userId: string): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          `SELECT s.*, a.title as testTitle, a.maxMarks, a.questionPaperUrl, a.syllabus, ts.title as testSeriesTitle, ex.name as examName
           FROM lms_assignment_submissions s
           LEFT JOIN lms_assignments a ON a.id = s.assignmentId
           LEFT JOIN TestSeries ts ON ts.id = a.testSeriesId
           LEFT JOIN Exam ex ON ex.id = ts.examId
           WHERE s.userId = ?
           ORDER BY s.submittedAt DESC`,
          [userId]
        );
        if (rows) return rows;
      } catch (err) { console.error('[LmsDB] getStudentMainsSubmissions MySQL error:', err); }
    }
    const store = getLocalStore();
    const subs = (store.lmsAssignmentSubmissions || []).filter((s: any) => s.userId === userId);
    const tests = (store.lmsAssignments || []);
    return subs.map((s: any) => {
      const match = tests.find((t: any) => t.id === s.assignmentId);
      return {
        ...s,
        testTitle: match?.title || s.assignmentId,
        maxMarks: match?.maxMarks || 100
      };
    });
  }

  async getStudentSubmissionForTest(userId: string, assignmentId: string): Promise<any | null> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          'SELECT * FROM lms_assignment_submissions WHERE userId = ? AND assignmentId = ? ORDER BY submittedAt DESC LIMIT 1',
          [userId, assignmentId]
        );
        return rows && rows.length > 0 ? rows[0] : null;
      } catch (err) { console.error('[LmsDB] getStudentSubmissionForTest MySQL error:', err); }
    }
    const store = getLocalStore();
    const subs = (store.lmsAssignmentSubmissions || []).filter((s: any) => s.userId === userId && s.assignmentId === assignmentId);
    return subs.length > 0 ? subs[0] : null;
  }

  async getAllMainsSubmissionsForAdmin(): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          `SELECT s.*, u.fullName as studentName, u.email as studentEmail, u.rollNumber as studentRollNumber, u.mobile as studentMobile,
                  COALESCE(a.title, s.assignmentId) as testTitle, a.titleHi as testTitleHi, COALESCE(a.maxMarks, 100) as maxMarks, 
                  a.questionPaperUrl, a.questionPaperUrlHi, 
                  a.answerBookletUrl, a.answerBookletUrlHi, 
                  a.modelAnswerUrl, a.modelAnswerUrlHi, 
                  a.syllabus, a.syllabusHi, a.medium as testMedium,
                  COALESCE(ts.title, 'General / Open Practice') as testSeriesTitle, ts.title as testSeriesTitleHi
           FROM lms_assignment_submissions s
           LEFT JOIN users u ON u.id = s.userId
           LEFT JOIN lms_assignments a ON a.id = s.assignmentId
           LEFT JOIN TestSeries ts ON ts.id = a.testSeriesId
           ORDER BY s.submittedAt DESC`
        );
        if (rows) return rows;
      } catch (err: any) {
        console.error('[LmsDB] getAllMainsSubmissionsForAdmin MySQL error:', err);
        // Fallback if rollNumber column is not yet migrated in production MySQL
        if (err && (err.code === 'ER_BAD_FIELD_ERROR' || err.errno === 1054 || String(err.message).includes('rollNumber'))) {
          try {
            // Attempt auto-heal migration in background
            mysqlPool.query('ALTER TABLE users ADD COLUMN rollNumber VARCHAR(50) NULL').catch(() => {});
            const [fallbackRows]: any = await mysqlPool.query(
              `SELECT s.*, u.fullName as studentName, u.email as studentEmail, '' as studentRollNumber, u.mobile as studentMobile,
                      COALESCE(a.title, s.assignmentId) as testTitle, a.titleHi as testTitleHi, COALESCE(a.maxMarks, 100) as maxMarks, 
                      a.questionPaperUrl, a.questionPaperUrlHi, 
                      a.answerBookletUrl, a.answerBookletUrlHi, 
                      a.modelAnswerUrl, a.modelAnswerUrlHi, 
                      a.syllabus, a.syllabusHi, a.medium as testMedium,
                      COALESCE(ts.title, 'General / Open Practice') as testSeriesTitle, ts.title as testSeriesTitleHi
               FROM lms_assignment_submissions s
               LEFT JOIN users u ON u.id = s.userId
               LEFT JOIN lms_assignments a ON a.id = s.assignmentId
               LEFT JOIN TestSeries ts ON ts.id = a.testSeriesId
               ORDER BY s.submittedAt DESC`
            );
            if (fallbackRows) return fallbackRows;
          } catch (innerErr) {
            console.error('[LmsDB] getAllMainsSubmissionsForAdmin fallback error:', innerErr);
          }
        }
      }
    }
    const store = getLocalStore();
    const subs = store.lmsAssignmentSubmissions || [];
    const tests = store.lmsAssignments || [];
    const users = store.users || [];
    return subs.map((s: any) => {
      const matchTest = tests.find((t: any) => t.id === s.assignmentId);
      const matchUser = users.find((u: any) => u.id === s.userId);
      return {
        ...s,
        studentName: matchUser?.fullName || 'Student',
        studentEmail: matchUser?.email || 'student@finalattempt.com',
        studentRollNumber: matchUser?.rollNumber || '',
        studentMobile: matchUser?.mobile || '',
        testTitle: matchTest?.title || s.assignmentId,
        testTitleHi: matchTest?.titleHi || '',
        maxMarks: matchTest?.maxMarks || 100,
        questionPaperUrl: matchTest?.questionPaperUrl || '',
        questionPaperUrlHi: matchTest?.questionPaperUrlHi || '',
        answerBookletUrl: matchTest?.answerBookletUrl || '',
        answerBookletUrlHi: matchTest?.answerBookletUrlHi || '',
        modelAnswerUrl: matchTest?.modelAnswerUrl || '',
        modelAnswerUrlHi: matchTest?.modelAnswerUrlHi || '',
        syllabus: matchTest?.syllabus || '',
        syllabusHi: matchTest?.syllabusHi || '',
        testMedium: matchTest?.medium || 'Bilingual'
      };
    });
  }

  async evaluateMainsSubmission(submissionId: string, data: { 
    grade?: number; 
    feedback?: string; 
    evaluatedCopyUrl?: string; 
    status?: string;
    rubricsBreakdown?: any;
    assignedToUserId?: string;
    assignedToName?: string;
    evaluationDeadline?: string;
  }): Promise<boolean> {
    const status = data.status || 'Evaluated';
    let targetUserId: string | null = null;
    let targetTestTitle = 'Mains Answer Copy';
    let foundSubmission = false;

    if (mysqlPool) {
      try {
        const [subRows]: any = await mysqlPool.query(
          `SELECT s.userId, a.title as testTitle
           FROM lms_assignment_submissions s
           LEFT JOIN lms_assignments a ON a.id = s.assignmentId
           WHERE s.id = ? LIMIT 1`,
          [submissionId]
        );
        if (subRows && subRows.length > 0) {
          targetUserId = subRows[0].userId;
          if (subRows[0].testTitle) targetTestTitle = subRows[0].testTitle;
          foundSubmission = true;
        }

        const rubricsJson = data.rubricsBreakdown ? (typeof data.rubricsBreakdown === 'string' ? data.rubricsBreakdown : JSON.stringify(data.rubricsBreakdown)) : null;

        await mysqlPool.query(
          `UPDATE lms_assignment_submissions 
           SET grade = COALESCE(?, grade), 
               feedback = CASE WHEN ? != '' THEN ? ELSE feedback END, 
               evaluatedCopyUrl = COALESCE(?, evaluatedCopyUrl), 
               status = ?, 
               evaluatedAt = CASE WHEN ? = 'Evaluated' THEN NOW() ELSE evaluatedAt END,
               rubricsBreakdown = COALESCE(?, rubricsBreakdown),
               assignedToUserId = COALESCE(?, assignedToUserId),
               assignedToName = COALESCE(?, assignedToName),
               evaluationDeadline = COALESCE(?, evaluationDeadline)
           WHERE id = ?`,
          [
            data.grade !== undefined ? data.grade : null, 
            data.feedback || '', 
            data.feedback || '', 
            data.evaluatedCopyUrl || null, 
            status,
            status,
            rubricsJson,
            data.assignedToUserId || null,
            data.assignedToName || null,
            data.evaluationDeadline || null,
            submissionId
          ]
        );
      } catch (err: any) {
        console.error('[LmsDB] evaluateMainsSubmission MySQL error:', err);
        // If MySQL failed (e.g. column missing or timeout), throw so caller knows or handle fallback
        throw err;
      }
    }

    const store = getLocalStore();
    if (store.lmsAssignmentSubmissions) {
      const idx = store.lmsAssignmentSubmissions.findIndex((s: any) => s.id === submissionId);
      if (idx >= 0) {
        store.lmsAssignmentSubmissions[idx] = {
          ...store.lmsAssignmentSubmissions[idx],
          grade: data.grade !== undefined ? data.grade : store.lmsAssignmentSubmissions[idx].grade,
          feedback: data.feedback !== undefined ? data.feedback : store.lmsAssignmentSubmissions[idx].feedback,
          evaluatedCopyUrl: data.evaluatedCopyUrl !== undefined ? data.evaluatedCopyUrl : store.lmsAssignmentSubmissions[idx].evaluatedCopyUrl,
          status,
          rubricsBreakdown: data.rubricsBreakdown !== undefined ? data.rubricsBreakdown : store.lmsAssignmentSubmissions[idx].rubricsBreakdown,
          assignedToUserId: data.assignedToUserId !== undefined ? data.assignedToUserId : store.lmsAssignmentSubmissions[idx].assignedToUserId,
          assignedToName: data.assignedToName !== undefined ? data.assignedToName : store.lmsAssignmentSubmissions[idx].assignedToName,
          evaluationDeadline: data.evaluationDeadline !== undefined ? data.evaluationDeadline : store.lmsAssignmentSubmissions[idx].evaluationDeadline,
          evaluatedAt: status === 'Evaluated' ? new Date().toISOString() : store.lmsAssignmentSubmissions[idx].evaluatedAt
        };
        targetUserId = store.lmsAssignmentSubmissions[idx].userId;
        foundSubmission = true;
        saveLocalStore(store);
      }
    }

    // NOTE: app_notifications only supports audience-wide targeting (no per-user field).
    // Broadcasting "your copy has been evaluated" to ALL users leaked one student's
    // result to everyone, so no broadcast is sent here. Students see the evaluated
    // status/score on their Mains submissions page.
    void targetUserId; void targetTestTitle;

    return foundSubmission;
  }

  async deleteMainsSubmission(submissionId: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM lms_assignment_submissions WHERE id = ?', [submissionId]);
        return true;
      } catch (err) {
        console.error('[LmsDB] deleteMainsSubmission MySQL error:', err);
      }
    }
    const store = getLocalStore();
    if (store.lmsAssignmentSubmissions) {
      store.lmsAssignmentSubmissions = store.lmsAssignmentSubmissions.filter((s: any) => s.id !== submissionId);
      saveLocalStore(store);
      return true;
    }
    return false;
  }

  async deleteMainsEvaluatedCopy(submissionId: string): Promise<boolean> {
    if (mysqlPool) {
      try {
        await mysqlPool.query(
          `UPDATE lms_assignment_submissions 
           SET evaluatedCopyUrl = NULL, grade = NULL, status = 'Submitted', evaluatedAt = NULL, feedback = '' 
           WHERE id = ?`,
          [submissionId]
        );
        return true;
      } catch (err) {
        console.error('[LmsDB] deleteMainsEvaluatedCopy MySQL error:', err);
      }
    }
    const store = getLocalStore();
    if (store.lmsAssignmentSubmissions) {
      const item = store.lmsAssignmentSubmissions.find((s: any) => s.id === submissionId);
      if (item) {
        item.evaluatedCopyUrl = null;
        item.grade = null;
        item.status = 'Submitted';
        item.evaluatedAt = null;
        item.feedback = '';
        saveLocalStore(store);
        return true;
      }
    }
    return false;
  }

  /** Opening a test is not an attempt: one exists from the moment the student presses Start. */
  async getOpenQuizAttempt(userId: string, quizId: string): Promise<any | null> {
    let row: any;
    if (mysqlPool) {
      const [rows]: any = await mysqlPool.query(
        "SELECT * FROM lms_quiz_attempts WHERE userId = ? AND quizId = ? AND status = 'IN_PROGRESS' AND isActivated = 1 ORDER BY startedAt ASC LIMIT 1",
        [userId, quizId]
      );
      row = rows[0];
    } else {
      row = lmsLocalAttempts.find(a => a.userId === userId && a.quizId === quizId && a.status === 'IN_PROGRESS' && a.isActivated);
    }
    if (!row) return null;
    return { ...row, answers: typeof row.answers === 'string' ? JSON.parse(row.answers || '{}') : (row.answers || {}) };
  }

  /** Starts the clock, or returns the attempt that is already running with the time it has left. */
  async beginQuizAttempt(userId: string, quizId: string, durationMins: number): Promise<any> {
    const open = await this.getOpenQuizAttempt(userId, quizId);
    if (open) return open;

    const { v4: uuid } = await import('uuid');
    const startedAt = new Date();
    const attempt = {
      id: uuid(),
      userId,
      quizId,
      setCode: 'SET-A',
      status: 'IN_PROGRESS',
      isActivated: 1,
      answers: {},
      startedAt,
      expiresAt: new Date(startedAt.getTime() + (durationMins > 0 ? durationMins : 60) * 60 * 1000)
    };
    await this.insertQuizAttempt(attempt);
    return attempt;
  }

  private async insertQuizAttempt(attempt: any): Promise<void> {
    if (!mysqlPool) {
      lmsLocalAttempts.push(attempt);
      db.saveLocalData();
      return;
    }
    const pool = mysqlPool;
    const row = { ...attempt, answers: JSON.stringify(attempt.answers) };
    try {
      await pool.query('INSERT INTO lms_quiz_attempts SET ?', [row]);
    } catch (err: any) {
      const missingUser = err?.code === 'ER_NO_REFERENCED_ROW_2' || err?.errno === 1452;
      if (!missingUser) throw err;
      // A student who is not in the users table yet
      await pool.query(
        `INSERT IGNORE INTO users (id, fullName, email, mobile, passwordHash, role, isEmailVerified, isActive)
         VALUES (?, ?, ?, ?, ?, 'student', 1, 1)`,
        [attempt.userId, 'Student User', `${attempt.userId}@finalattempt.com`, '9876543210', '$2b$10$34jXxZaMx7fRqxmuqE1b9u7b5y1g8nbm890xKxqvKOgwSdZE/MPrm']
      );
      await pool.query('INSERT INTO lms_quiz_attempts SET ?', [row]);
    }
  }

  /** Saves one answer of a running attempt. No answer removes the saved one. False when the attempt is over. */
  async saveQuizAnswer(userId: string, attemptId: string, questionId: string, answer: string | null): Promise<boolean> {
    const now = new Date();
    if (mysqlPool) {
      // Changes only this answer, so two saves at the same moment cannot undo each other
      const path = `$.${JSON.stringify(questionId)}`;
      const [result]: any = await mysqlPool.query(
        `UPDATE lms_quiz_attempts
         SET answers = ${answer ? "JSON_SET(COALESCE(answers, '{}'), ?, ?)" : "JSON_REMOVE(COALESCE(answers, '{}'), ?)"}
         WHERE id = ? AND userId = ? AND status = 'IN_PROGRESS' AND expiresAt > ?`,
        [path, ...(answer ? [answer] : []), attemptId, userId, now]
      );
      return result.affectedRows > 0;
    }
    const attempt = lmsLocalAttempts.find(a => a.id === attemptId && a.userId === userId && a.status === 'IN_PROGRESS');
    if (!attempt || new Date(attempt.expiresAt) <= now) return false;
    if (answer) attempt.answers[questionId] = answer;
    else delete attempt.answers[questionId];
    db.saveLocalData();
    return true;
  }

  /** Stores the result of a test. Null when this attempt was already submitted. */
  async submitQuizAttempt(
    userId: string,
    quizId: string,
    answers: Record<string, string>,
    result: { score: number; maxScore: number; passed: boolean },
    timeTakenSecs: number,
    attemptId?: string,
    submittedAt: Date = new Date()
  ): Promise<{ id: string } | null> {
    const fields = {
      score: result.score,
      maxScore: result.maxScore,
      passed: result.passed ? 1 : 0,
      timeTakenSecs: Math.max(0, Math.round(timeTakenSecs)),
      status: 'SUBMITTED',
      submittedAt
    };
    if (!attemptId) {
      const { v4: uuid } = await import('uuid');
      const attempt = { id: uuid(), userId, quizId, setCode: 'SET-A', answers, ...fields };
      await this.insertQuizAttempt(attempt);
      return { id: attempt.id };
    }
    if (mysqlPool) {
      const [update]: any = await mysqlPool.query(
        "UPDATE lms_quiz_attempts SET ? WHERE id = ? AND userId = ? AND status = 'IN_PROGRESS'",
        [{ ...fields, answers: JSON.stringify(answers) }, attemptId, userId]
      );
      return update.affectedRows > 0 ? { id: attemptId } : null;
    }
    const attempt = lmsLocalAttempts.find(a => a.id === attemptId && a.userId === userId && a.status === 'IN_PROGRESS');
    if (!attempt) return null;
    Object.assign(attempt, fields, { answers });
    db.saveLocalData();
    return { id: attemptId };
  }

  /**
   * Submits attempts whose time ran out, with the answers saved until then. The grace period leaves room
   * for the submit the student's own page sends when its clock reaches zero.
   */
  async finishOverdueQuizAttempts(filter: { userId?: string; quizId?: string }, graceMs = QUIZ_SUBMIT_GRACE_MS): Promise<void> {
    const deadline = new Date(Date.now() - graceMs);
    let overdue: any[];
    if (mysqlPool) {
      const where = ["status = 'IN_PROGRESS'", 'isActivated = 1', 'expiresAt < ?'];
      const params: any[] = [deadline];
      if (filter.userId) { where.push('userId = ?'); params.push(filter.userId); }
      if (filter.quizId) { where.push('quizId = ?'); params.push(filter.quizId); }
      const [rows]: any = await mysqlPool.query(`SELECT * FROM lms_quiz_attempts WHERE ${where.join(' AND ')}`, params);
      overdue = rows;
    } else {
      overdue = lmsLocalAttempts.filter(a => a.status === 'IN_PROGRESS' && a.isActivated && new Date(a.expiresAt) < deadline
        && (!filter.userId || a.userId === filter.userId) && (!filter.quizId || a.quizId === filter.quizId));
    }
    for (const attempt of overdue) {
      const quiz = await this.getQuizById(attempt.quizId);
      if (!quiz) continue;
      const startedAt = new Date(attempt.startedAt);
      const expiresAt = new Date(attempt.expiresAt);
      const submitted = (await this.getQuizAttempts(attempt.userId, attempt.quizId)).filter(a => a.status === 'SUBMITTED');
      if (submitted.some(a => new Date(a.submittedAt) >= startedAt)) {
        // The same sitting was already submitted from another tab
        if (mysqlPool) await mysqlPool.query("UPDATE lms_quiz_attempts SET status = 'EXPIRED' WHERE id = ?", [attempt.id]);
        else attempt.status = 'EXPIRED';
        continue;
      }
      const questions = await this.getQuestionsByQuizId(attempt.quizId);
      const saved = typeof attempt.answers === 'string' ? JSON.parse(attempt.answers || '{}') : attempt.answers;
      const answers = cleanAnswers(questions, saved);
      const result = scoreQuiz(questions, answers, quiz.passingScore);
      await this.submitQuizAttempt(attempt.userId, attempt.quizId, answers, result, (expiresAt.getTime() - startedAt.getTime()) / 1000, attempt.id, expiresAt);
    }
  }

  async getQuizAttempts(userId: string, quizId: string): Promise<any[]> {
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          'SELECT * FROM lms_quiz_attempts WHERE userId = ? AND quizId = ? ORDER BY submittedAt DESC', [userId, quizId]
        );
        return rows.map((r: any) => ({ ...r, passed: !!r.passed, answers: typeof r.answers === 'string' ? JSON.parse(r.answers) : r.answers }));
      } catch (err) { console.error('[LmsDB] getQuizAttempts MySQL error:', err); }
    }
    return lmsLocalAttempts.filter(a => a.userId === userId && a.quizId === quizId);
  }

  /** The tests a student has submitted. One that is only open, or was abandoned, is not an attempt. */
  async getAllStudentQuizAttempts(userId: string): Promise<any[]> {
    await this.finishOverdueQuizAttempts({ userId });
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          `SELECT a.*, q.title as quizTitle, q.passingScore, q.timeLimitMins, ts.title as testSeriesTitle, ex.name as examName
           FROM lms_quiz_attempts a
           JOIN lms_quizzes q ON q.id = a.quizId
           LEFT JOIN TestSeries ts ON ts.id = q.courseId
           LEFT JOIN Exam ex ON ex.id = ts.examId
           WHERE a.userId = ? AND a.status = 'SUBMITTED'
           ORDER BY a.submittedAt DESC`,
          [userId]
        );
        if (Array.isArray(rows)) {
          // The table stores only score / maxScore. Work out the percentages the admin view shows:
          //   scorePercentage = marks scored out of total marks
          //   accuracy        = correct answers out of questions attempted
          const quizIds = [...new Set(rows.map((r: any) => r.quizId).filter(Boolean))];
          const keyByQuiz = new Map<string, Map<string, string>>();
          if (quizIds.length) {
            try {
              const [qs]: any = await mysqlPool.query('SELECT id, quizId, correctAnswer FROM lms_questions WHERE quizId IN (?)', [quizIds]);
              for (const q of qs || []) {
                if (!keyByQuiz.has(q.quizId)) keyByQuiz.set(q.quizId, new Map());
                keyByQuiz.get(q.quizId)!.set(String(q.id), String(q.correctAnswer || ''));
              }
            } catch (e) { console.error('[LmsDB] attempt answer key lookup failed:', e); }
          }
          return rows.map((r: any) => {
            let answers: any = r.answers;
            try { answers = typeof r.answers === 'string' ? JSON.parse(r.answers) : (r.answers || {}); } catch (_) { answers = {}; }
            const score = Number(r.score) || 0;
            const maxScore = Number(r.maxScore) || 0;
            const key = keyByQuiz.get(r.quizId);
            let attempted = 0;
            let correct = 0;
            if (answers && typeof answers === 'object') {
              for (const [qid, ans] of Object.entries(answers)) {
                if (!ans) continue;
                attempted++;
                if (key && key.get(String(qid)) === String(ans)) correct++;
              }
            }
            const round1 = (n: number) => Math.round(n * 10) / 10;
            return {
              ...r,
              score,
              maxScore,
              passed: !!r.passed,
              answers,
              scorePercentage: maxScore > 0 ? round1(Math.max(0, (score / maxScore) * 100)) : 0,
              totalQuestions: key ? key.size : null,
              attemptedCount: attempted,
              correctCount: key ? correct : null,
              incorrectCount: key ? attempted - correct : null,
              accuracy: key && attempted > 0 ? round1((correct / attempted) * 100) : null,
            };
          });
        }
      } catch (err) { console.error('[LmsDB] getAllStudentQuizAttempts MySQL error:', err); }
    }

    const userAttempts = lmsLocalAttempts.filter(a => a.userId === userId && a.status === 'SUBMITTED');
    return userAttempts.map(att => {
      const q = lmsLocalQuizzes.find(item => item.id === att.quizId);
      return {
        ...att,
        quizTitle: q?.title || 'Prelims Mock Test',
        passingScore: q?.passingScore || 40,
        timeLimitMins: q?.timeLimitMins || 60,
        testSeriesTitle: 'Prelims Test Series',
        examName: 'Prelims Exam'
      };
    });
  }

  /** The ranking of a test: everyone who submitted it, each student once with their best result. */
  async getLeaderboard(quizId: string): Promise<any[]> {
    await this.finishOverdueQuizAttempts({ quizId });
    let rows: any[];
    if (mysqlPool) {
      [rows] = await mysqlPool.query(
        `SELECT a.userId, a.score, a.maxScore, a.timeTakenSecs, a.setCode, a.submittedAt, u.fullName
         FROM lms_quiz_attempts a
         JOIN users u ON u.id = a.userId
         WHERE a.quizId = ? AND a.status = 'SUBMITTED'
         ORDER BY a.score DESC, a.timeTakenSecs ASC, a.submittedAt ASC`,
        [quizId]
      ) as any;
    } else {
      const users: any[] = (db.localStore as any).users || [];
      rows = lmsLocalAttempts
        .filter(a => a.quizId === quizId && a.status === 'SUBMITTED')
        .map(a => ({ ...a, fullName: users.find(u => u.id === a.userId)?.fullName || 'Student' }))
        .sort((a, b) => b.score - a.score || a.timeTakenSecs - b.timeTakenSecs);
    }
    const seen = new Set<string>();
    const best = rows.filter(r => !seen.has(r.userId) && seen.add(r.userId));
    return best.map((r, index) => ({
      userId: r.userId,
      fullName: r.fullName,
      score: r.score,
      maxScore: r.maxScore,
      timeTakenSecs: r.timeTakenSecs,
      submittedAt: r.submittedAt,
      rank: index + 1,
      totalParticipants: best.length
    }));
  }

  // ── Analytics & Performance Metrics ────────────────────────────────────────
  async getStudentProgressMetrics(userId: string): Promise<any> {
    try {
      // 1. Get course completions from user enrollments
      const enrollments = await this.getUserEnrollments(userId);
      const courseCompletion = enrollments.map((e: any) => ({
        courseId: e.courseId,
        title: e.title,
        completedLessons: Number(e.completedLessons || 0),
        totalLessons: Number(e.totalLessons || 0),
        completionPercentage: Number(e.completionPercentage || 0)
      }));

      // 2. Get quiz analytics if quiz_attempts table exists
      let quizAnalytics: any[] = [];
      if (mysqlPool) {
        try {
          const [quizRows]: any = await mysqlPool.query(
            `SELECT quizId,
                    AVG(score) as averageScore,
                    MAX(score) as maxScore,
                    COUNT(id) as attemptsCount,
                    SUM(passed) as passesCount
             FROM lms_quiz_attempts
             WHERE userId = ? AND status = 'SUBMITTED'
             GROUP BY quizId`,
            [userId]
          );
          if (Array.isArray(quizRows)) {
            quizAnalytics = quizRows.map((q: any) => ({
              quizId: q.quizId,
              averageScore: Number(q.averageScore || 0),
              maxScore: Number(q.maxScore || 0),
              attemptsCount: Number(q.attemptsCount || 0),
              passesCount: Number(q.passesCount || 0)
            }));
          }
        } catch (quizErr) {
          // Table doesn't exist yet or query failed — return empty list
        }
      }

      return {
        courseCompletion,
        quizAnalytics
      };
    } catch (err) {
      console.error('[LmsDB] getStudentProgressMetrics error:', err);
      return { courseCompletion: [], quizAnalytics: [] };
    }
  }

  // ── DAILY QUIZ CMS & PERSISTENCE METHODS ────────────────────────────────────

  private dailyQuizTablesReady = false;

  private async initDailyQuizTables() {
    if (this.dailyQuizTablesReady) return;
    if (mysqlPool) {
      try {
        await mysqlPool.query(`
          CREATE TABLE IF NOT EXISTS daily_quizzes (
            id VARCHAR(100) PRIMARY KEY,
            title VARCHAR(255) NOT NULL,
            slug VARCHAR(255),
            description TEXT,
            publishDate VARCHAR(20) NOT NULL,
            timeLimitMins INT DEFAULT 10,
            totalQuestions INT DEFAULT 10,
            difficulty VARCHAR(50) DEFAULT 'MEDIUM',
            category VARCHAR(100) DEFAULT 'Daily Practice',
            attemptsCount INT DEFAULT 0,
            passingScore INT DEFAULT 40,
            isFree TINYINT(1) DEFAULT 1,
            title_hi TEXT,
            description_hi TEXT,
            createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
            updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
          )
        `);

        // Alter daily_quizzes table columns individually so one failure does not abort the rest
        const quizColsToAdd = [
          'ADD COLUMN slug VARCHAR(255)',
          'ADD COLUMN title_hi TEXT',
          'ADD COLUMN description_hi TEXT',
          'ADD COLUMN customHtml LONGTEXT',
          'ADD COLUMN isPublished TINYINT(1) DEFAULT 1',
          'ADD COLUMN source VARCHAR(50)',
          'ADD INDEX idx_daily_quizzes_slug (slug)'
        ];
        for (const col of quizColsToAdd) {
          try {
            await mysqlPool.query(`ALTER TABLE daily_quizzes ${col}`);
          } catch (_) {}
        }

        await mysqlPool.query(`
          CREATE TABLE IF NOT EXISTS daily_quiz_questions (
            id VARCHAR(100) PRIMARY KEY,
            quizId VARCHAR(100) NOT NULL,
            questionText TEXT NOT NULL,
            optionA TEXT NOT NULL,
            optionB TEXT NOT NULL,
            optionC TEXT NOT NULL,
            optionD TEXT NOT NULL,
            optionE TEXT,
            correctAnswer VARCHAR(10) NOT NULL,
            explanation TEXT,
            questionTextHi TEXT,
            optionAHi TEXT,
            optionBHi TEXT,
            optionCHi TEXT,
            optionDHi TEXT,
            optionEHi TEXT,
            questionImageUrl TEXT,
            explanationHi TEXT,
            marks FLOAT DEFAULT 1.0,
            negativeMarks FLOAT DEFAULT 0.33,
            createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (quizId) REFERENCES daily_quizzes(id) ON DELETE CASCADE
          )
        `);

        // Ensure all columns exist individually (MySQL fails the whole ALTER if one column fails or syntax varies)
        const colsToAdd = [
          'ADD COLUMN optionE TEXT',
          'ADD COLUMN optionEHi TEXT',
          'ADD COLUMN questionImageUrl TEXT',
          'ADD COLUMN questionTextHi TEXT',
          'ADD COLUMN optionAHi TEXT',
          'ADD COLUMN optionBHi TEXT',
          'ADD COLUMN optionCHi TEXT',
          'ADD COLUMN optionDHi TEXT',
          'ADD COLUMN explanationHi TEXT',
          'ADD COLUMN marks FLOAT DEFAULT 1.0',
          'ADD COLUMN negativeMarks FLOAT DEFAULT 0.33'
        ];
        for (const col of colsToAdd) {
          try {
            await mysqlPool.query(`ALTER TABLE daily_quiz_questions ${col}`);
          } catch (_) {}
        }

        // No seed row here: it used to re-create "daily-quiz-today" on every call, so it could never be deleted.
        this.dailyQuizTablesReady = true;
      } catch (err) {
        console.error('[LmsDB] initDailyQuizTables MySQL error:', err);
      }
    }
  }

  /** The quizzes on single articles, without their questions. Drafts included. */
  public async getTopicQuizzes(): Promise<{ id: string; articleId: string; title: string; title_hi: string | null; publishDate: string; isPublished: boolean; totalQuestions: number; createdAt: Date }[]> {
    await this.initDailyQuizTables();
    if (!mysqlPool) return [];
    const [rows]: any = await mysqlPool.query(
      `SELECT q.id, q.slug, q.title, q.title_hi, q.description, q.description_hi, q.publishDate, q.isPublished, q.timeLimitMins, q.difficulty, q.category, q.passingScore, q.source, q.createdAt,
         (SELECT COUNT(*) FROM daily_quiz_questions x WHERE x.quizId = q.id) AS totalQuestions
       FROM daily_quizzes q WHERE q.source = ? ORDER BY q.publishDate DESC, q.createdAt DESC`, [TOPIC_SOURCE]);
    return rows.map((r: any) => ({
      ...r, articleId: String(r.id).slice(topicQuizId('').length), publishDate: normalizeDailyQuizDate(r.publishDate),
      isPublished: r.isPublished === null ? true : Boolean(r.isPublished), totalQuestions: Number(r.totalQuestions),
    }));
  }

  /** Saves a topic quiz with all its questions, or nothing. False when the article already has one. */
  public async createTopicQuiz(articleId: string, quiz: { title: string; title_hi: string; description: string; description_hi: string; publishDate: string }, questions: any[]): Promise<boolean> {
    await this.initDailyQuizTables();
    if (!mysqlPool) throw new Error('The database is not connected.');
    const id = topicQuizId(articleId), now = Date.now();
    const conn = await mysqlPool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query('INSERT INTO daily_quizzes SET ?', [{
        id, slug: id, ...quiz, timeLimitMins: questions.length, totalQuestions: questions.length, difficulty: 'MEDIUM', category: 'Current Affairs Topic',
        attemptsCount: 0, passingScore: 40, isFree: 1, isPublished: 1, source: TOPIC_SOURCE, createdAt: new Date(now),
      }]);
      for (const [i, x] of questions.entries()) {
        await conn.query('INSERT INTO daily_quiz_questions SET ?', [{
          id: `${id}-q${i + 1}`, quizId: id, questionText: x.questionText, optionA: x.optionA, optionB: x.optionB, optionC: x.optionC, optionD: x.optionD,
          correctAnswer: x.correctAnswer, explanation: x.explanation || '', questionTextHi: x.questionTextHi || null, optionAHi: x.optionAHi || null, optionBHi: x.optionBHi || null,
          optionCHi: x.optionCHi || null, optionDHi: x.optionDHi || null, explanationHi: x.explanationHi || null, marks: 1, negativeMarks: 0.33,
          createdAt: new Date(now + i * 1000), // questions are read back in this order
        }]);
      }
      await conn.commit();
      return true;
    } catch (err: any) {
      await conn.rollback().catch(() => {});
      if (err?.code === 'ER_DUP_ENTRY') return false;
      throw err;
    } finally { conn.release(); }
  }

  public async getAllDailyQuizzes(): Promise<any[]> {
    await this.initDailyQuizTables();
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query("SELECT * FROM daily_quizzes WHERE source IS NULL OR source <> 'topic' ORDER BY publishDate DESC, createdAt DESC");
        if (Array.isArray(rows) && rows.length > 0) {
          return rows.map((r: any) => {
            const { customHtml, ...rest } = r;
            return {
              ...rest,
              isFree: Boolean(r.isFree),
              isPublished: r.isPublished === undefined || r.isPublished === null ? true : Boolean(r.isPublished),
              publishDate: normalizeDailyQuizDate(r.publishDate),
              slug: dailyQuizSlug(r, normalizeDailyQuizDate(r.publishDate)),
              hasCustomHtml: Boolean(customHtml)
            };
          });
        }
      } catch (err) {
        console.error('[LmsDB] getAllDailyQuizzes MySQL error:', err);
      }
    }

    const store = ((db.localStore as any).dynamicDailyQuizzes || []).filter((q: any) => q.source !== TOPIC_SOURCE);
    return store.map((q: any) => ({ ...q, slug: dailyQuizSlug(q, normalizeDailyQuizDate(q.publishDate)) }));
  }

  public async getDailyQuizById(idOrSlug: string): Promise<any | null> {
    await this.initDailyQuizTables();
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query(
          'SELECT * FROM daily_quizzes WHERE id = ? OR slug = ? LIMIT 1',
          [idOrSlug, idOrSlug]
        );
        if (Array.isArray(rows) && rows.length > 0) {
          return {
            ...rows[0],
            isFree: Boolean(rows[0].isFree),
            isPublished: rows[0].isPublished === undefined || rows[0].isPublished === null ? true : Boolean(rows[0].isPublished),
            publishDate: normalizeDailyQuizDate(rows[0].publishDate),
            slug: dailyQuizSlug(rows[0], normalizeDailyQuizDate(rows[0].publishDate)),
            hasCustomHtml: Boolean(rows[0].customHtml)
          };
        }
      } catch (err: any) {
        // Fallback for older MySQL schemas if slug column doesn't exist yet
        if (err?.code === 'ER_BAD_FIELD_ERROR') {
          try {
            const [fallbackRows]: any = await mysqlPool.query(
              'SELECT * FROM daily_quizzes WHERE id = ? LIMIT 1',
              [idOrSlug]
            );
            if (Array.isArray(fallbackRows) && fallbackRows.length > 0) {
              return {
                ...fallbackRows[0],
                isFree: Boolean(fallbackRows[0].isFree)
              };
            }
          } catch (_) {}
        }
        console.error('[LmsDB] getDailyQuizById MySQL error:', err);
      }
    }

    const list = await this.getAllDailyQuizzes();
    return list.find((q: any) => q.id === idOrSlug || q.slug === idOrSlug) || null;
  }

  public async saveDailyQuiz(quiz: any): Promise<any> {
    await this.initDailyQuizTables();
    const id = quiz.id || `dq-${Date.now()}`;
    const cleanTitle = (quiz.title || 'daily-quiz')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const existingQuiz = quiz.id ? await this.getDailyQuizById(quiz.id).catch(() => null) : null;
    const datePart = normalizeDailyQuizDate(quiz.publishDate || existingQuiz?.publishDate || istTodayDateString());

    let generatedSlug = (quiz.slug && quiz.slug.trim())
      ? quiz.slug.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
      : `${cleanTitle || 'daily-quiz'}-${datePart}`.replace(/--+/g, '-');

    if (!generatedSlug || generatedSlug === '-' || generatedSlug === 'daily-quiz') {
      generatedSlug = `daily-quiz-${datePart}`;
    }

    const resolvedCustomHtml = quiz.customHtml !== undefined
      ? (quiz.customHtml || null)
      : (existingQuiz?.customHtml || null);

    const record = {
      id,
      slug: generatedSlug,
      title: quiz.title || 'Daily Practice Quiz',
      description: quiz.description || '',
      publishDate: datePart,
      timeLimitMins: Number(quiz.timeLimitMins || 10),
      totalQuestions: Number(quiz.totalQuestions || 10),
      difficulty: quiz.difficulty || 'MEDIUM',
      category: quiz.category || 'Daily Practice',
      attemptsCount: Number(quiz.attemptsCount ?? existingQuiz?.attemptsCount ?? 0),
      passingScore: Number(quiz.passingScore || 40),
      isFree: 1,
      // Keep the stored publish state when the payload does not say (e.g. totalQuestions refresh after a bulk import).
      isPublished: (quiz.isPublished !== undefined ? Boolean(quiz.isPublished) : (existingQuiz ? existingQuiz.isPublished !== false : true)) ? 1 : 0,
      source: quiz.source || existingQuiz?.source || 'manual',
      title_hi: quiz.title_hi || null,
      description_hi: quiz.description_hi || null,
      customHtml: resolvedCustomHtml
    };

    if (mysqlPool) {
      try {
        await mysqlPool.query(
          `INSERT INTO daily_quizzes (id, slug, title, description, publishDate, timeLimitMins, totalQuestions, difficulty, category, attemptsCount, passingScore, isFree, isPublished, source, title_hi, description_hi, customHtml)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             slug = VALUES(slug),
             title = VALUES(title),
             description = VALUES(description),
             publishDate = VALUES(publishDate),
             timeLimitMins = VALUES(timeLimitMins),
             totalQuestions = VALUES(totalQuestions),
             difficulty = VALUES(difficulty),
             category = VALUES(category),
             attemptsCount = VALUES(attemptsCount),
             passingScore = VALUES(passingScore),
             isFree = VALUES(isFree),
             isPublished = VALUES(isPublished),
             source = VALUES(source),
             title_hi = VALUES(title_hi),
             description_hi = VALUES(description_hi),
             customHtml = VALUES(customHtml)`,
          [record.id, record.slug, record.title, record.description, record.publishDate, record.timeLimitMins, record.totalQuestions, record.difficulty, record.category, record.attemptsCount, record.passingScore, record.isFree, record.isPublished, record.source, record.title_hi, record.description_hi, record.customHtml]
        );
      } catch (err) {
        console.error('[LmsDB] saveDailyQuiz MySQL error:', err);
        // Do not report success when the live DB rejected the write: the public page reads MySQL, not the local store.
        throw err;
      }
    }

    if (!(db.localStore as any).dynamicDailyQuizzes) {
      (db.localStore as any).dynamicDailyQuizzes = [];
    }
    const store = (db.localStore as any).dynamicDailyQuizzes;
    const idx = store.findIndex((q: any) => q.id === record.id);
    const stored = { ...record, isFree: true, isPublished: Boolean(record.isPublished) };
    if (idx >= 0) {
      store[idx] = stored;
    } else {
      store.unshift(stored);
    }
    db.saveLocalData();
    return stored;
  }

  public async deleteDailyQuiz(id: string): Promise<boolean> {
    await this.initDailyQuizTables();
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM daily_quizzes WHERE id = ?', [id]);
      } catch (err) {
        console.error('[LmsDB] deleteDailyQuiz MySQL error:', err);
      }
    }

    if ((db.localStore as any).dynamicDailyQuizzes) {
      (db.localStore as any).dynamicDailyQuizzes = (db.localStore as any).dynamicDailyQuizzes.filter((q: any) => q.id !== id);
      db.saveLocalData();
    }
    return true;
  }

  public async getDailyQuizQuestions(quizId: string): Promise<any[]> {
    await this.initDailyQuizTables();
    if (mysqlPool) {
      try {
        const [rows]: any = await mysqlPool.query('SELECT * FROM daily_quiz_questions WHERE quizId = ? ORDER BY createdAt ASC', [quizId]);
        if (Array.isArray(rows) && rows.length > 0) {
          return rows;
        }
      } catch (err) {
        console.error('[LmsDB] getDailyQuizQuestions MySQL error:', err);
      }
    }

    const store = (db.localStore as any).dynamicDailyQuestions || {};
    return store[quizId] || [];
  }

  public async saveDailyQuizQuestion(quizId: string, q: any): Promise<any> {
    await this.initDailyQuizTables();
    const id = q.id || `q-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const question = {
      id,
      quizId,
      questionText: q.questionText || '',
      optionA: q.optionA || '',
      optionB: q.optionB || '',
      optionC: q.optionC || '',
      optionD: q.optionD || '',
      optionE: q.optionE || null,
      correctAnswer: q.correctAnswer || 'A',
      explanation: q.explanation || '',
      questionTextHi: q.questionTextHi || null,
      optionAHi: q.optionAHi || null,
      optionBHi: q.optionBHi || null,
      optionCHi: q.optionCHi || null,
      optionDHi: q.optionDHi || null,
      optionEHi: q.optionEHi || null,
      questionImageUrl: q.questionImageUrl || q.imageUrl || null,
      explanationHi: q.explanationHi || null,
      marks: Number(q.marks || 1.0),
      negativeMarks: Number(q.negativeMarks || 0.33)
    };

    if (mysqlPool) {
      try {
        // Ensure the parent quiz exists in daily_quizzes to satisfy FOREIGN KEY (quizId) REFERENCES daily_quizzes(id)
        await mysqlPool.query(
          `INSERT IGNORE INTO daily_quizzes (id, slug, title, description, publishDate, timeLimitMins, totalQuestions, difficulty, category, attemptsCount, passingScore, isFree)
           VALUES (?, ?, ?, ?, ?, 10, 10, 'MEDIUM', 'Daily Practice', 0, 40, 1)`,
          [
            quizId,
            quizId === 'daily-quiz-today' ? 'daily-current-affairs-bihar-gs-practice' : quizId,
            quizId === 'daily-quiz-today' ? 'Daily Current Affairs & Bihar GS Practice' : `Daily Quiz (${quizId})`,
            'Daily Practice Quiz',
            istTodayDateString()
          ]
        );

        await mysqlPool.query(
          `INSERT INTO daily_quiz_questions (id, quizId, questionText, optionA, optionB, optionC, optionD, optionE, correctAnswer, explanation, questionTextHi, optionAHi, optionBHi, optionCHi, optionDHi, optionEHi, questionImageUrl, explanationHi, marks, negativeMarks)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             questionText = VALUES(questionText),
             optionA = VALUES(optionA),
             optionB = VALUES(optionB),
             optionC = VALUES(optionC),
             optionD = VALUES(optionD),
             optionE = VALUES(optionE),
             correctAnswer = VALUES(correctAnswer),
             explanation = VALUES(explanation),
             questionTextHi = VALUES(questionTextHi),
             optionAHi = VALUES(optionAHi),
             optionBHi = VALUES(optionBHi),
             optionCHi = VALUES(optionCHi),
             optionDHi = VALUES(optionDHi),
             optionEHi = VALUES(optionEHi),
             questionImageUrl = VALUES(questionImageUrl),
             explanationHi = VALUES(explanationHi),
             marks = VALUES(marks),
             negativeMarks = VALUES(negativeMarks)`,
          [
            question.id, question.quizId, question.questionText, question.optionA, question.optionB,
            question.optionC, question.optionD, question.optionE, question.correctAnswer, question.explanation,
            question.questionTextHi, question.optionAHi, question.optionBHi, question.optionCHi, question.optionDHi,
            question.optionEHi, question.questionImageUrl, question.explanationHi, question.marks, question.negativeMarks
          ]
        );
      } catch (err) {
        console.error('[LmsDB] saveDailyQuizQuestion MySQL error:', err);
        throw err;
      }
    }

    if (!(db.localStore as any).dynamicDailyQuestions) {
      (db.localStore as any).dynamicDailyQuestions = {};
    }
    const store = (db.localStore as any).dynamicDailyQuestions;
    if (!store[quizId]) store[quizId] = [];
    const idx = store[quizId].findIndex((item: any) => item.id === question.id);
    if (idx >= 0) {
      store[quizId][idx] = question;
    } else {
      store[quizId].push(question);
    }
    db.saveLocalData();
    return question;
  }

  public async saveDailyQuizQuestionsBulk(quizId: string, questions: any[]): Promise<any[]> {
    await this.initDailyQuizTables();
    const savedList: any[] = [];
    for (const q of questions) {
      const saved = await this.saveDailyQuizQuestion(quizId, q);
      savedList.push(saved);
    }

    // Update totalQuestions count on the quiz if needed
    try {
      const allQs = await this.getDailyQuizQuestions(quizId);
      const quiz = await this.getDailyQuizById(quizId);
      if (quiz && allQs.length > 0) {
        await this.saveDailyQuiz({ ...quiz, totalQuestions: allQs.length });
      }
    } catch (_) {}

    return savedList;
  }

  public async deleteDailyQuizQuestion(quizId: string, qId: string): Promise<boolean> {
    await this.initDailyQuizTables();
    if (mysqlPool) {
      try {
        await mysqlPool.query('DELETE FROM daily_quiz_questions WHERE id = ?', [qId]);
      } catch (err) {
        console.error('[LmsDB] deleteDailyQuizQuestion MySQL error:', err);
      }
    }

    if ((db.localStore as any).dynamicDailyQuestions && (db.localStore as any).dynamicDailyQuestions[quizId]) {
      (db.localStore as any).dynamicDailyQuestions[quizId] = (db.localStore as any).dynamicDailyQuestions[quizId].filter((item: any) => item.id !== qId);
      db.saveLocalData();
    }
    return true;
  }

  public async exportBackup(): Promise<any> {
    return db.exportBackup();
  }

  public async importBackup(data: any): Promise<boolean> {
    return db.importBackup(data);
  }
}

export const lmsDB = new LmsDB();


