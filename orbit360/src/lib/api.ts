import 'server-only';
import type { Exam, Lang } from './i18n';

// Server-to-server only: the browser never talks to the backend directly.
const API = (process.env.ORBIT_API_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
export const SITE_URL = (process.env.ORBIT_SITE_URL || 'https://orbit360.in').replace(/\/+$/, '');

export type Card = {
  id: string; slug: string; title: string; summary: string; category: string; section: string;
  gsPaper: string | null; importance?: string; readingTime?: string; publishedDate?: string;
  editionId?: string; imageUrl: string | null;
};
export type Day = {
  date: string; title?: string; summary?: string; previousDate: string | null; nextDate: string | null;
  count: number; articles: Card[];
};
export type Home = {
  today: Day | null;
  recentDays: { date: string; count: number }[];
  stateCounts: Record<string, number>;
  latestMonthly: { periodKey: string; title: string; articleCount: number; fromDate?: string; toDate?: string } | null;
};
export type Article = Record<string, any> & {
  id: string; slug: string; title: string; summary: string; content: string; category: string;
  section: string; gsPaper: string | null; editionDate: string | null; title_hi?: string;
};
export type NewsPage = { article: Article; previous: Card | null; next: Card | null; related: Card[]; topicQuiz?: { id: string; totalQuestions: number } | null };

export class NotFound extends Error {}

async function get<T>(path: string, lang: Lang, exam?: Exam, extra: Record<string, string> = {}, init?: { cache: 'no-store'; headers?: Record<string, string> }): Promise<T> {
  const qs = new URLSearchParams({ lang, ...extra });
  if (exam) qs.set('exam', exam);
  const res = await fetch(`${API}/api/orbit/v1${path}?${qs}`, {
    headers: { 'x-locale': lang, accept: 'application/json', ...(init?.headers || {}) },
    ...(init?.cache ? { cache: init.cache } : { next: { revalidate: 300, tags: ['orbit'] } }),
  });
  if (res.status === 404) throw new NotFound(path);
  if (res.status === 429) throw new RateLimited(path);
  if (!res.ok) throw new Error(`Orbit API ${res.status} for ${path}`);
  const body = await res.json();
  if (!body?.success) throw new Error(`Orbit API error for ${path}`);
  return body.data as T;
}

export const getHome = (lang: Lang, exam?: Exam) => get<Home>('/home', lang, exam);
export const getDay = (date: string, lang: Lang, exam?: Exam) => get<Day>(`/day/${encodeURIComponent(date)}`, lang, exam);
export const getNews = (slug: string, lang: Lang) => get<NewsPage>(`/news/${encodeURIComponent(slug)}`, lang);

export type Paged = { items: Card[]; page: number; limit: number; total: number; q?: string };
export type Compilation = { type: string; periodKey: string; title: string; fromDate: string; toDate: string; articleCount: number; pdfUrl: string | null; pdfOtherLang?: { lang: 'en' | 'hi'; url: string } | null };
export type CompilationFull = Compilation & { articles: Card[] };

export class RateLimited extends Error {}

export const getEditions = (month: string, lang: Lang) => get<{ date: string; count: number }[]>(`/editions`, lang, undefined, { month });
export const getList = (lang: Lang, filters: Record<string, string>, exam?: Exam) => get<Paged>('/list', lang, exam, filters);
export const getCompilations = (lang: Lang, type?: string) => get<Compilation[]>('/compilations', lang, undefined, type ? { type } : {});
export type OrbitDocument = { id: string; title: string; kind: 'MAGAZINE' | 'PRACTICE' | 'NOTES' | 'OTHER'; lang: 'en' | 'hi' | 'both'; date: string; pages: number; bytes: number; url: string };
/** PDFs added by hand. The archive still opens when they cannot be loaded. */
export const getDocuments = (lang: Lang) => get<OrbitDocument[]>('/documents', lang).catch(() => [] as OrbitDocument[]);
export const getCompilation = (type: string, period: string, lang: Lang) =>
  get<CompilationFull>(`/compilations/${encodeURIComponent(type)}/${encodeURIComponent(period)}`, lang);
/** Search is limited per visitor, so the visitor's address goes along with the shared secret. */
export const search = (q: string, page: number, lang: Lang, exam: Exam | undefined, clientIp: string) => {
  const secret = process.env.ORBIT360_EXCHANGE_SECRET || '';
  const headers: Record<string, string> = secret && clientIp ? { 'x-orbit-secret': secret, 'x-orbit-client-ip': clientIp } : {};
  return get<Paged>('/search', lang, exam, { q, page: String(page) }, { cache: 'no-store', headers });
};

/** Counts one read of a story for this visitor and returns the total (null while counting is switched off). */
export async function addView(slug: string, clientIp: string): Promise<number | null> {
  const secret = process.env.ORBIT360_EXCHANGE_SECRET || '';
  const headers: Record<string, string> = { accept: 'application/json', ...(secret && clientIp ? { 'x-orbit-secret': secret, 'x-orbit-client-ip': clientIp } : {}) };
  const res = await fetch(`${API}/api/orbit/v1/news/${encodeURIComponent(slug)}/view`, { method: 'POST', headers, cache: 'no-store' });
  if (!res.ok) return null;
  const body = await res.json().catch(() => null);
  const n = body?.data?.views;
  return typeof n === 'number' ? n : null;
}

// Existing Final Attempt endpoints (outside /api/orbit/v1)
export type Video = { youtubeVideoId: string; title: string; description?: string; thumbnail?: string; duration?: string; publishedAt: string };
export async function getVideos(page: number): Promise<{ videos: Video[]; total: number }> {
  const res = await fetch(`${API}/api/youtube/videos?limit=12&page=${page}`, { next: { revalidate: 900 } });
  if (!res.ok) throw new Error(`Videos ${res.status}`);
  const body = await res.json();
  return { videos: Array.isArray(body?.videos) ? body.videos : [], total: Number(body?.total) || 0 };
}

export type Quiz = {
  id: string; slug?: string; title: string; description?: string; publishDate?: string; timeLimitMins?: number;
  totalQuestions?: number; customHtml?: string | null; category?: string;
};

/** The monthly mega quiz is a daily quiz whose category (set in the FA admin) says "mega". */
export const isMegaQuiz = (q: Pick<Quiz, 'category' | 'title'>) => /\bmega\b/i.test(String(q.category || ''));
export const quizForDate = (list: Quiz[] | null | undefined, date: string | null | undefined) =>
  date ? (list || []).find(q => !isMegaQuiz(q) && String(q.publishDate || '').slice(0, 10) === date) || null : null;
export type QuizQuestion = { id: string; questionText: string; questionImageUrl?: string | null; optionA: string; optionB: string; optionC: string; optionD: string; optionE?: string | null };

async function quizGet<T>(path: string, lang: Lang, revalidate: number): Promise<T> {
  const res = await fetch(`${API}/api/quizzes/daily${path}${path.includes('?') ? '&' : '?'}lang=${lang}`, {
    headers: { 'x-locale': lang, accept: 'application/json' }, next: { revalidate },
  });
  if (res.status === 404) throw new NotFound(path);
  if (!res.ok) throw new Error(`Quiz API ${res.status} for ${path}`);
  const body = await res.json();
  return body?.data as T;
}
export const getTodayQuiz = (lang: Lang) => quizGet<Quiz | null>('/today', lang, 120);
export const getQuizList = (lang: Lang) => quizGet<Quiz[]>('/list', lang, 300);
export const startQuiz = (idOrSlug: string, lang: Lang) =>
  quizGet<{ quiz: Quiz; questions: QuizQuestion[]; customHtml?: string }>(`/${encodeURIComponent(idOrSlug)}/start`, lang, 300);

/** Sends answers on to the backend and returns its result (used by the quiz route handler). */
export async function submitQuiz(idOrSlug: string, lang: Lang, answers: Record<string, string>, timeTakenSecs: number, accessToken?: string) {
  const res = await fetch(`${API}/api/quizzes/daily/${encodeURIComponent(idOrSlug)}/submit?lang=${lang}`, {
    method: 'POST', cache: 'no-store',
    headers: { 'content-type': 'application/json', 'x-locale': lang, ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) },
    body: JSON.stringify({ answers, timeTakenSecs }),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

/** Public address of the Final Attempt site, for things that must open there (full-screen HTML papers). */
export const FA_PUBLIC_URL = (process.env.FA_PUBLIC_URL || 'https://finalattemptias.com').replace(/\/+$/, '');

export type SitemapData = {
  days: { date: string; updatedAt: string | null }[];
  articles: { slug: string; date: string; updatedAt: string | null; hasHindi: boolean; title?: string; titleHi?: string | null }[];
  compilations: { type: string; periodKey: string; updatedAt: string | null }[];
};
export const getSitemap = () => get<SitemapData>('/sitemap', 'en');

export type Standing = { takers: number; betterThan: number } | null;
export const quizStanding = async (slug: string, score: number): Promise<Standing> => {
  const res = await fetch(`${API}/api/orbit/v1/quiz-standing/${encodeURIComponent(slug)}?score=${encodeURIComponent(String(score))}`, { cache: 'no-store', signal: AbortSignal.timeout(3000) });
  if (!res.ok) return null;
  return (await res.json())?.data ?? null;
};

export type SitePage = 'all' | 'home' | 'daily' | 'news' | 'quiz' | 'videos' | 'archive' | 'places';
export type SiteBanner = { id: string; on: boolean; pages: SitePage[]; tone: 'info' | 'sun' | 'alert'; text: string; textHi: string; link: string; linkLabel: string; linkLabelHi: string; until: string };
export type SiteVideo = { id: string; title: string; titleHi: string; url: string; date: string; lang: 'both' | 'en' | 'hi' };
export type Site = {
  banners: SiteBanner[]; featuredSlug: string;
  promo: { on: boolean; imageUrl: string; link: string; alt: string; altHi: string };
  socials: Partial<Record<'instagram' | 'youtube' | 'telegram' | 'whatsapp' | 'x' | 'facebook', string>>;
  videos: SiteVideo[];
};
const EMPTY_SITE: Site = { banners: [], featuredSlug: '', promo: { on: false, imageUrl: '', link: '', alt: '', altHi: '' }, socials: {}, videos: [] };

/** What the FA admin set in "Orbit360 Site". Never throws: without it the site simply shows no extras. */
export async function getSite(): Promise<Site> {
  try {
    const res = await fetch(`${API}/api/orbit/v1/site`, { next: { revalidate: 60, tags: ['orbit-site'] }, signal: AbortSignal.timeout(4000) });
    if (!res.ok) return EMPTY_SITE;
    const d = (await res.json())?.data;
    return d && typeof d === 'object' ? { ...EMPTY_SITE, ...d } : EMPTY_SITE;
  } catch {
    return EMPTY_SITE;
  }
}

/** A picture path the FA backend serves (/api/files/…) becomes a full address on the FA site. */
export const mediaUrl = (u: string) => (u.startsWith('/') ? `${FA_PUBLIC_URL}${u}` : u);
