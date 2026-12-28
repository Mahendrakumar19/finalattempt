/**
 * Orbit360 (orbit360.in) API: /api/orbit/v1
 *
 * Read-only views of the existing current-affairs data, shaped for the Orbit360 site, plus
 * "Login with Final Attempt" (one-time code) and a signed-in user's bookmarks and reading streak.
 * Nothing here writes current-affairs content.
 */
import { Router, Response } from 'express';
import crypto from 'crypto';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { db, authDB, mysqlPool, istTodayDateString, isCalendarDate, DynamicCurrentAffairArticle, DynamicCurrentAffairEdition } from '../db';
import { ContentLocalizer, getTargetLang } from '../services/contentLocalizer';
import { memoryCache } from '../services/cacheService';
import { authenticate, AuthRequest } from '../middleware/auth';
import { signAccessToken, signRefreshToken, generateSessionId, refreshTokenExpiry } from '../services/jwt';
import { requireContentManager } from '../middleware/role';
import { renderCardPng } from '../services/orbitPdfRender';
import { PDF_LANGS, PdfLang, PdfError, listPdfRows, publishedPdfUrls, generateDraft, draftFile, publishDraft, unpublish } from '../services/orbitPdf';
import { readSite, saveSite, ORBIT_PAGES } from '../services/orbitSettings';
import { Exam, examParam, articleForExam, sectionOf, gsPaperOf, streakFrom, upper, hasTag } from '../services/orbitShape';

const router = Router();
const CACHE_TAG = 'current_affairs'; // admin saves already clear this tag
const TTL = 300;

// ─────────────────────────── Shaping helpers ─────────────────────────────────

function langOf(req: any): 'en' | 'hi' {
  return getTargetLang(req) === 'hi' ? 'hi' : 'en';
}

function firstImage(html: unknown): string {
  return String(html || '').match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ?? '';
}

/** A story as a feed card: no body text, so a day or a page of results stays small. */
function toCard(a: any, lang: 'en' | 'hi') {
  const img = a.media?.[0]?.url || (lang === 'hi' ? firstImage(a.content_hi) : '') || firstImage(a.content);
  return {
    id: a.id,
    slug: a.slug,
    title: a.title,
    summary: a.summary,
    category: a.category,
    section: sectionOf(a),
    gsPaper: gsPaperOf(a),
    importance: a.importance,
    readingTime: a.readingTime,
    publishedDate: a.publishedDate,
    editionId: a.editionId,
    imageUrl: img && !/^data:/i.test(img) ? img : null,
  };
}

async function cards(list: DynamicCurrentAffairArticle[], lang: 'en' | 'hi') {
  const localized = await ContentLocalizer.localizeEntityList('current_affair_article', list, ['title', 'summary'], lang, ['summary']);
  return localized.map(a => toCard(a, lang));
}

const dateOf = (ed: DynamicCurrentAffairEdition) => String(ed.publishDate || '').slice(0, 10);

async function publishedEditions() {
  return db.getDynamicCurrentAffairsEditions(false);
}

async function cached<T>(key: string, make: () => Promise<T>): Promise<T> {
  const hit = memoryCache.get<T>(key);
  if (hit !== undefined) return hit;
  const value = await make();
  // "Not found" is not kept, and odd long keys are not either: visitors choose slugs and filters,
  // so caching every miss would let anyone fill the server's memory
  if (value !== null && key.length <= 200) memoryCache.set(key, value, TTL, CACHE_TAG);
  return value;
}

function fail(res: Response, err: any) {
  console.error('[Orbit360]', err);
  res.status(500).json({ success: false, error: 'Something went wrong. Please try again.' });
}

async function dayView(editions: DynamicCurrentAffairEdition[], index: number, lang: 'en' | 'hi', exam?: Exam) {
  const ed = editions[index];
  const arts = (ed.articles || []).filter(a => articleForExam(a, exam));
  const localizedEd = lang === 'hi'
    ? { title: (ed as any).title_hi || ed.title, summary: (ed as any).summary_hi || ed.summary }
    : { title: ed.title, summary: ed.summary };
  return {
    date: dateOf(ed),
    ...localizedEd,
    // editions are newest first
    previousDate: editions[index + 1] ? dateOf(editions[index + 1]) : null,
    nextDate: index > 0 ? dateOf(editions[index - 1]) : null,
    count: arts.length,
    articles: await cards(arts, lang),
  };
}

// ─────────────────────────── Public read routes ──────────────────────────────

router.get('/home', async (req, res) => {
  try {
    const lang = langOf(req), exam = examParam(req.query.exam);
    const data = await cached(`orbit:home:${lang}:${exam || 'all'}`, async () => {
      const editions = await publishedEditions();
      const today = editions.length ? await dayView(editions, 0, lang, exam) : null;
      const latest = editions[0]?.articles || [];
      const stateCounts = { BIHAR: 0, UP: 0, ARUNACHAL: 0 } as Record<string, number>;
      for (const a of latest) if (upper(a.category) in stateCounts) stateCounts[upper(a.category)]++;
      const recentDays = editions.slice(0, 7).map(ed => ({ date: dateOf(ed), count: (ed.articles || []).filter(a => articleForExam(a, exam)).length }));
      const monthly = (await db.getCompilations('MONTHLY')).filter((c: any) => c.publishStatus === 'PUBLISHED');
      const m: any = monthly.sort((a: any, b: any) => String(b.periodKey).localeCompare(String(a.periodKey)))[0];
      return {
        today,
        recentDays,
        stateCounts,
        latestMonthly: m ? { periodKey: m.periodKey, title: lang === 'hi' ? (m.title_hi || m.title) : m.title, articleCount: m.articleCount, fromDate: m.fromDate, toDate: m.toDate } : null,
      };
    });
    res.json({ success: true, data });
  } catch (err) { fail(res, err); }
});

router.get('/day/:date', async (req, res) => {
  try {
    const lang = langOf(req), exam = examParam(req.query.exam);
    const want = String(req.params.date);
    if (want !== 'latest' && !isCalendarDate(want)) return res.status(400).json({ success: false, error: 'Use a date like 2026-12-24, or "latest".' });
    const data = await cached(`orbit:day:${want}:${lang}:${exam || 'all'}`, async () => {
      const editions = await publishedEditions();
      const index = want === 'latest' ? (editions.length ? 0 : -1) : editions.findIndex(ed => dateOf(ed) === want);
      return index < 0 ? null : dayView(editions, index, lang, exam);
    });
    if (!data) return res.status(404).json({ success: false, error: 'No edition was published on this date.' });
    res.json({ success: true, data });
  } catch (err) { fail(res, err); }
});

router.get('/editions', async (req, res) => {
  try {
    const month = String(req.query.month || '');
    if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return res.status(400).json({ success: false, error: 'Use a month like 2026-12.' });
    const data = await cached(`orbit:editions:${month || 'recent'}`, async () => {
      const editions = await publishedEditions();
      const list = month ? editions.filter(ed => dateOf(ed).startsWith(month)) : editions.slice(0, 60);
      return list.map(ed => ({ date: dateOf(ed), count: (ed.articles || []).length }));
    });
    res.json({ success: true, data });
  } catch (err) { fail(res, err); }
});

router.get('/news/:slug', async (req, res) => {
  try {
    const lang = langOf(req);
    const slug = String(req.params.slug);
    const data = await cached(`orbit:news:${slug}:${lang}`, async () => {
      const article = await db.getDynamicCurrentAffairArticle(slug, false);
      if (!article) return null;
      const editions = await publishedEditions();
      const ed = editions.find(e => e.id === article.editionId);
      const siblings = ed?.articles || [];
      const at = siblings.findIndex(a => a.id === article.id);
      const section = sectionOf(article);
      const related = editions
        .flatMap(e => e.articles || [])
        .filter(a => a.id !== article.id && sectionOf(a) === section && (section !== 'STATE' || upper(a.category) === upper(article.category)))
        .slice(0, 4);
      const full = await ContentLocalizer.localizeEntity(
        'current_affair_article', article,
        ['title', 'summary', 'content', 'whyInNews', 'context', 'background', 'keyHighlights', 'importantFacts', 'examRelevance', 'previousContext', 'wayForward', 'keyTakeaways'],
        lang,
        ['content', 'summary', 'whyInNews', 'context', 'background', 'keyHighlights', 'importantFacts', 'examRelevance', 'previousContext', 'wayForward', 'keyTakeaways']
      );
      const near = [siblings[at - 1], siblings[at + 1]].map(a => a || null);
      const [prev, next] = await Promise.all(near.map(async a => (a ? (await cards([a], lang))[0] : null)));
      return {
        article: { ...full, section, gsPaper: gsPaperOf(article), editionDate: ed ? dateOf(ed) : null },
        previous: prev,
        next,
        related: await cards(related, lang),
      };
    });
    if (!data) return res.status(404).json({ success: false, error: 'Article not found.' });
    res.json({ success: true, data });
  } catch (err) { fail(res, err); }
});

router.get('/list', async (req, res) => {
  try {
    const lang = langOf(req), exam = examParam(req.query.exam);
    const one = (k: string) => { const v = req.query[k]; return String(Array.isArray(v) ? v[0] : v || '').trim(); };
    const section = one('section').toUpperCase(), category = one('category').toUpperCase();
    const subject = one('subject').toLowerCase(), tag = one('tag').toLowerCase();
    const limit = Math.min(50, Math.max(1, parseInt(one('limit'), 10) || 20));
    const page = Math.max(1, parseInt(one('page'), 10) || 1);
    const key = `orbit:list:${lang}:${exam || ''}:${section}:${category}:${subject}:${tag}:${limit}:${page}`;
    const data = await cached(key, async () => {
      const all = (await publishedEditions()).flatMap(ed => ed.articles || []).filter(a =>
        articleForExam(a, exam) &&
        (!section || sectionOf(a) === section) &&
        (!category || upper(a.category) === category) &&
        (!subject || (a.subjects || []).some(s => String(s).toLowerCase() === subject)) &&
        (!tag || hasTag(a, tag)));
      const items = await cards(all.slice((page - 1) * limit, page * limit), lang);
      return { items, page, limit, total: all.length };
    });
    res.json({ success: true, data });
  } catch (err) { fail(res, err); }
});

const COMPILATION_TYPES = ['WEEKLY', 'MONTHLY', 'YEARLY'];
type PdfLinks = Map<string, { en?: string; hi?: string }>;
// The PDF in the reader's language, plus the other language's when only that one is published
const compilationSummary = (c: any, lang: 'en' | 'hi', pdfs: PdfLinks) => {
  const p = pdfs.get(c.id) || {};
  return {
    type: c.type, periodKey: c.periodKey, title: lang === 'hi' ? (c.title_hi || c.title) : c.title,
    fromDate: c.fromDate, toDate: c.toDate, articleCount: c.articleCount,
    pdfUrl: p[lang] || null,
    pdfOtherLang: p[lang] ? null : (p[lang === 'hi' ? 'en' : 'hi'] ? { lang: lang === 'hi' ? 'en' : 'hi', url: p[lang === 'hi' ? 'en' : 'hi'] } : null),
  };
};

router.get('/compilations', async (req, res) => {
  try {
    const lang = langOf(req);
    const type = String(req.query.type || '').toUpperCase();
    if (type && !COMPILATION_TYPES.includes(type)) return res.status(400).json({ success: false, error: 'Type is weekly, monthly or yearly.' });
    const data = await cached(`orbit:compilations:${type || 'all'}:${lang}`, async () => {
      const list = (await db.getCompilations(type || undefined)).filter((c: any) => c.publishStatus === 'PUBLISHED');
      const pdfs = await publishedPdfUrls();
      return list.sort((a: any, b: any) => String(b.fromDate).localeCompare(String(a.fromDate))).map((c: any) => compilationSummary(c, lang, pdfs));
    });
    res.json({ success: true, data });
  } catch (err) { fail(res, err); }
});

router.get('/compilations/:type/:periodKey', async (req, res) => {
  try {
    const lang = langOf(req);
    const type = String(req.params.type).toUpperCase();
    const periodKey = String(req.params.periodKey);
    if (!COMPILATION_TYPES.includes(type) || !/^[0-9A-Za-z-]{4,12}$/.test(periodKey)) return res.status(404).json({ success: false, error: 'Compilation not found.' });
    const data = await cached(`orbit:compilation:${type}:${periodKey}:${lang}`, async () => {
      const match = (await db.getCompilations(type)).find((c: any) => c.periodKey === periodKey && c.publishStatus === 'PUBLISHED');
      if (!match) return null;
      const full = await db.getCompilationWithArticles(match.id);
      if (!full) return null;
      return { ...compilationSummary(full, lang, await publishedPdfUrls()), articleCount: full.articles.length, articles: await cards(full.articles, lang) };
    });
    if (!data) return res.status(404).json({ success: false, error: 'Compilation not found.' });
    res.json({ success: true, data });
  } catch (err) { fail(res, err); }
});

// Search reads every published article, so it has its own limit and its answers are not cached
// The Orbit360 server calls on behalf of every visitor; with the shared secret it may name the visitor's address
const searchLimiter = rateLimit({
  windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req: any) => {
    const client = String(req.headers['x-orbit-client-ip'] || '');
    const ip = client && /^[0-9a-fA-F:.]{3,45}$/.test(client) && secretMatches(req.headers['x-orbit-secret']) ? client : String(req.ip || '');
    return ipKeyGenerator(ip);
  },
});
const plainText = (html: unknown) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').toLowerCase();

router.get('/search', searchLimiter, async (req, res) => {
  try {
    const lang = langOf(req), exam = examParam(req.query.exam);
    const q = String(Array.isArray(req.query.q) ? req.query.q[0] : req.query.q || '').trim().toLowerCase().slice(0, 80);
    const page = Math.max(1, parseInt(String(req.query.page || ''), 10) || 1);
    const limit = 20;
    if (q.length < 2) return res.json({ success: true, data: { items: [], page, limit, total: 0, q } });
    const words = q.split(/\s+/).filter(Boolean).slice(0, 6);
    const scored: { a: DynamicCurrentAffairArticle; score: number }[] = [];
    for (const a of (await publishedEditions()).flatMap(ed => ed.articles || [])) {
      if (!articleForExam(a, exam)) continue;
      const head = plainText([a.title, a.title_hi, (a.tags || []).join(' ')].join(' '));
      const rest = plainText([a.summary, a.summary_hi, a.whyInNews, a.keyHighlights, a.content, a.content_hi].join(' '));
      if (!words.every(w => head.includes(w) || rest.includes(w))) continue;
      scored.push({ a, score: words.reduce((n, w) => n + (head.includes(w) ? 3 : 1), 0) });
    }
    // Best matches first; newer first among equals (editions are newest first already)
    const sorted = scored.map((x, i) => ({ ...x, i })).sort((x, y) => y.score - x.score || x.i - y.i).map(x => x.a);
    const items = await cards(sorted.slice((page - 1) * limit, page * limit), lang);
    res.json({ success: true, data: { items, page, limit, total: sorted.length, q } });
  } catch (err) { fail(res, err); }
});

// ─────────────────────────── Story views ─────────────────────────────────────
// The Orbit360 server reports one read per visitor; with the shared secret it names the visitor's address.
// A visitor who opens the same story again within six hours is not counted twice.

const VIEW_WINDOW_MS = 6 * 60 * 60 * 1000;
const seenViews = new Map<string, number>();
const knownSlugs = new Set<string>();
const localViews = new Map<string, number>(); // without MySQL (local runs only)
let viewsTableMissing = false;

function visitorOf(req: any): string {
  const client = String(req.headers['x-orbit-client-ip'] || '');
  return client && /^[0-9a-fA-F:.]{3,45}$/.test(client) && secretMatches(req.headers['x-orbit-secret']) ? client : String(req.ip || '');
}

/** Counts a read (unless this visitor was just counted) and returns the total, or null when counting is not switched on. */
async function addView(slug: string, visitor: string): Promise<number | null> {
  const now = Date.now();
  const key = `${visitor}|${slug}`;
  const fresh = !(seenViews.get(key)! > now - VIEW_WINDOW_MS);
  if (fresh) {
    seenViews.set(key, now);
    // Old entries go once the map gets big, so it cannot fill the server's memory
    if (seenViews.size > 50_000) for (const [k, t] of seenViews) if (t <= now - VIEW_WINDOW_MS || seenViews.size > 40_000) seenViews.delete(k);
  }
  if (!mysqlPool) {
    if (fresh) localViews.set(slug, (localViews.get(slug) || 0) + 1);
    return localViews.get(slug) || 0;
  }
  if (viewsTableMissing) return null;
  try {
    if (fresh) await mysqlPool.query('INSERT INTO orbit_article_views (slug, views) VALUES (?, 1) ON DUPLICATE KEY UPDATE views = views + 1', [slug]);
    const [rows]: any = await mysqlPool.query('SELECT views FROM orbit_article_views WHERE slug = ?', [slug]);
    return Number(rows?.[0]?.views) || 0;
  } catch (err: any) {
    if (err?.errno === 1146) { viewsTableMissing = true; console.warn('[Orbit360] Table orbit_article_views is missing: run migrations/2027_08_orbit_article_views.sql. Views are not counted until then.'); return null; }
    throw err;
  }
}

const viewLimiter = rateLimit({
  windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req: any) => ipKeyGenerator(visitorOf(req)),
});

router.post('/news/:slug/view', viewLimiter, async (req, res) => {
  try {
    const slug = String(req.params.slug);
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(slug)) return res.status(404).json({ success: false, error: 'Article not found.' });
    // Only real stories get a row
    if (!knownSlugs.has(slug)) {
      if (!(await db.getDynamicCurrentAffairArticle(slug, false))) return res.status(404).json({ success: false, error: 'Article not found.' });
      if (knownSlugs.size > 20_000) knownSlugs.clear();
      knownSlugs.add(slug);
    }
    res.json({ success: true, data: { views: await addView(slug, visitorOf(req)) } });
  } catch (err) { fail(res, err); }
});

router.get('/sitemap', async (_req, res) => {
  try {
    const data = await cached('orbit:sitemap', async () => {
      const editions = await publishedEditions();
      const compilations = (await db.getCompilations()).filter((c: any) => c.publishStatus === 'PUBLISHED');
      return {
        days: editions.map(ed => ({ date: dateOf(ed), updatedAt: ed.updatedAt || null })),
        articles: editions.flatMap(ed => (ed.articles || []).map(a => ({
          slug: a.slug, date: dateOf(ed), updatedAt: a.updatedAt || null, hasHindi: Boolean(a.title_hi && a.title_hi !== a.title),
          // Titles are for the Google News sitemap, which lists only the last two days
          title: a.title, titleHi: a.title_hi && a.title_hi !== a.title ? a.title_hi : null,
        }))),
        compilations: compilations.map((c: any) => ({ type: c.type, periodKey: c.periodKey, updatedAt: c.updatedAt || null })),
      };
    });
    res.json({ success: true, data });
  } catch (err) { fail(res, err); }
});

// ─────────────────────────── Login with Final Attempt ────────────────────────
//
// 1. orbit360.in sends the visitor to finalattemptias.com/connect/orbit360?redirect_uri=…&state=…
// 2. That page (signed in on Final Attempt) calls POST /auth/code and sends the browser to
//    redirect_uri?code=…&state=…
// 3. The Orbit360 server calls POST /auth/exchange with the shared secret and gets a session.
// The code lives 60 seconds, works once, and only for the redirect URI it was made for.

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 40, standardHeaders: true, legacyHeaders: false });
const CODE_TTL_MS = 60 * 1000;

function allowedRedirects(): string[] {
  const fromEnv = String(process.env.ORBIT360_REDIRECT_URIS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (fromEnv.length) return fromEnv;
  const list = ['https://orbit360.in/api/auth/callback', 'https://www.orbit360.in/api/auth/callback', 'https://staging.orbit360.in/api/auth/callback'];
  if (process.env.NODE_ENV !== 'production') list.push('http://localhost:3100/api/auth/callback');
  return list;
}

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

function secretMatches(given: unknown): boolean {
  const secret = process.env.ORBIT360_EXCHANGE_SECRET || '';
  if (!secret || typeof given !== 'string' || !given) return false;
  return crypto.timingSafeEqual(Buffer.from(sha256(given), 'hex'), Buffer.from(sha256(secret), 'hex'));
}

function noTables(res: Response) {
  res.status(503).json({ success: false, error: 'Orbit360 accounts are not switched on yet.' });
}

router.post('/auth/code', authLimiter, authenticate, async (req: AuthRequest, res) => {
  try {
    if (!mysqlPool) return noTables(res);
    if (!process.env.ORBIT360_EXCHANGE_SECRET) return noTables(res);
    const redirectUri = String(req.body?.redirectUri || '');
    const state = String(req.body?.state || '');
    if (!allowedRedirects().includes(redirectUri)) return res.status(400).json({ success: false, error: 'This return address is not allowed.' });
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(state)) return res.status(400).json({ success: false, error: 'The sign-in request is not valid. Please start again from Orbit360.' });
    const userId = req.user!.userId;
    if (userId === 'admin-super' || userId === 'admin-master') return res.status(403).json({ success: false, error: 'Built-in admin accounts cannot sign in to Orbit360.' });

    const code = crypto.randomBytes(32).toString('base64url');
    await mysqlPool.query(
      'INSERT INTO orbit_login_codes (code_hash, user_id, redirect_uri, expires_at) VALUES (?, ?, ?, ?)',
      [sha256(code), userId, redirectUri, new Date(Date.now() + CODE_TTL_MS)]
    );
    // Old codes are useless; keep the table small
    mysqlPool.query('DELETE FROM orbit_login_codes WHERE expires_at < NOW() - INTERVAL 1 DAY').catch(() => {});
    res.json({ success: true, data: { code, state, redirectUri } });
  } catch (err: any) {
    if (err?.code === 'ER_NO_SUCH_TABLE') return noTables(res);
    fail(res, err);
  }
});

router.post('/auth/exchange', authLimiter, async (req, res) => {
  try {
    if (!secretMatches(req.headers['x-orbit-secret'])) return res.status(401).json({ success: false, error: 'Not allowed.' });
    if (!mysqlPool) return noTables(res);
    const code = String(req.body?.code || '');
    const redirectUri = String(req.body?.redirectUri || '');
    if (!code || !redirectUri) return res.status(400).json({ success: false, error: 'Code and redirect URI are required.' });

    const hash = sha256(code);
    // Mark used first: a code can only ever win once, even if two requests race
    const [upd]: any = await mysqlPool.query(
      'UPDATE orbit_login_codes SET used_at = NOW(3) WHERE code_hash = ? AND redirect_uri = ? AND used_at IS NULL AND expires_at > NOW()',
      [hash, redirectUri]
    );
    if (!upd?.affectedRows) return res.status(400).json({ success: false, error: 'This sign-in link has expired. Please sign in again.' });
    const [rows]: any = await mysqlPool.query('SELECT user_id FROM orbit_login_codes WHERE code_hash = ?', [hash]);
    const user = rows?.[0] ? await authDB.findUserById(rows[0].user_id) : null;
    if (!user || !user.isActive) return res.status(403).json({ success: false, error: 'This account cannot sign in.' });

    // Same rule as a Final Attempt login: with single-device sessions on, this sign-in ends the others
    try {
      const settings: any = await db.getSettings();
      if (settings?.featureFlags?.singleDeviceSession === true) await authDB.deleteAllUserSessions(user.id);
    } catch (_) {}

    const sessionId = generateSessionId();
    const payload = { userId: user.id, email: user.email, role: user.role, sessionId };
    const accessToken = signAccessToken(payload);
    const refreshToken = signRefreshToken(payload);
    await authDB.createSession(user.id, sessionId, refreshToken, refreshTokenExpiry());

    res.json({
      success: true,
      data: {
        accessToken,
        refreshToken,
        user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role, avatarUrl: user.avatarUrl || null, targetExam: user.targetExam || null },
      },
    });
  } catch (err: any) {
    if (err?.code === 'ER_NO_SUCH_TABLE') return noTables(res);
    fail(res, err);
  }
});

// ─────────────────────────── Signed-in reader ────────────────────────────────

function meRoute(handler: (req: AuthRequest, res: Response) => Promise<any>) {
  return async (req: AuthRequest, res: Response) => {
    if (!mysqlPool) return noTables(res);
    try { await handler(req, res); } catch (err: any) {
      if (err?.code === 'ER_NO_SUCH_TABLE') return noTables(res);
      fail(res, err);
    }
  };
}

router.get('/me/bookmarks', authenticate, meRoute(async (req, res) => {
  const [rows]: any = await mysqlPool!.query('SELECT article_id FROM orbit_bookmarks WHERE user_id = ? ORDER BY created_at DESC LIMIT 500', [req.user!.userId]);
  const byId = new Map((await publishedEditions()).flatMap(ed => ed.articles || []).map(a => [a.id, a]));
  const list = (rows as any[]).map(r => byId.get(r.article_id)).filter(Boolean) as DynamicCurrentAffairArticle[];
  res.json({ success: true, data: await cards(list, langOf(req)) });
}));

router.put('/me/bookmarks/:articleId', authenticate, meRoute(async (req, res) => {
  const id = String(req.params.articleId);
  const exists = (await publishedEditions()).some(ed => (ed.articles || []).some(a => a.id === id));
  if (!exists) return res.status(404).json({ success: false, error: 'Article not found.' });
  await mysqlPool!.query('INSERT IGNORE INTO orbit_bookmarks (user_id, article_id) VALUES (?, ?)', [req.user!.userId, id]);
  res.json({ success: true });
}));

router.delete('/me/bookmarks/:articleId', authenticate, meRoute(async (req, res) => {
  await mysqlPool!.query('DELETE FROM orbit_bookmarks WHERE user_id = ? AND article_id = ?', [req.user!.userId, String(req.params.articleId)]);
  res.json({ success: true });
}));

router.post('/me/reading', authenticate, meRoute(async (req, res) => {
  await mysqlPool!.query('INSERT IGNORE INTO orbit_reading_days (user_id, day) VALUES (?, ?)', [req.user!.userId, istTodayDateString()]);
  res.json({ success: true });
}));

router.get('/me/stats', authenticate, meRoute(async (req, res) => {
  const userId = req.user!.userId;
  const [days]: any = await mysqlPool!.query(
    "SELECT DATE_FORMAT(day, '%Y-%m-%d') AS d FROM orbit_reading_days WHERE user_id = ? ORDER BY day DESC LIMIT 400", [userId]);
  const [[bm]]: any = await mysqlPool!.query('SELECT COUNT(*) AS n FROM orbit_bookmarks WHERE user_id = ?', [userId]);
  const list = (days as any[]).map(r => String(r.d));
  res.json({ success: true, data: { streak: streakFrom(list, istTodayDateString()), readingDays: list.length, bookmarks: Number(bm?.n || 0) } });
}));

// Quiz history and standing. Daily quiz attempts are saved by the FA quiz routes (signed-in takers only),
// in lms_quiz_attempts; these read them.
router.get('/me/quizzes', authenticate, meRoute(async (req, res) => {
  const lang = langOf(req);
  const [rows]: any = await mysqlPool!.query(
    `SELECT q.id, q.slug, q.title, q.title_hi, q.publishDate, MAX(a.score) AS best, MAX(a.maxScore) AS maxScore,
            COUNT(*) AS attempts, MAX(a.submittedAt) AS lastAt
       FROM lms_quiz_attempts a JOIN daily_quizzes q ON q.id = a.quizId
      WHERE a.userId = ?
      GROUP BY q.id, q.slug, q.title, q.title_hi, q.publishDate
      ORDER BY lastAt DESC LIMIT 30`, [req.user!.userId]);
  res.json({ success: true, data: (rows as any[]).map(r => ({
    id: r.id, slug: r.slug || r.id, title: lang === 'hi' && r.title_hi ? r.title_hi : r.title,
    date: String(r.publishDate || '').slice(0, 10), best: Number(r.best) || 0, maxScore: Number(r.maxScore) || 0, attempts: Number(r.attempts) || 0,
  })) });
}));

// Share of signed-in takers (best attempt each) who scored lower. Shown only with enough takers to mean something.
const MIN_TAKERS = 10;
router.get('/quiz-standing/:quiz', async (req, res) => {
  const score = Number(req.query.score);
  const key = String(req.params.quiz);
  if (!mysqlPool || !Number.isFinite(score) || !/^[A-Za-z0-9_-]{1,160}$/.test(key)) return res.json({ success: true, data: null });
  try {
    const [[row]]: any = await mysqlPool.query(
      `SELECT COUNT(*) AS takers, SUM(best < ?) AS lower FROM (
         SELECT a.userId, MAX(a.score) AS best FROM lms_quiz_attempts a
           JOIN daily_quizzes q ON q.id = a.quizId WHERE q.id = ? OR q.slug = ? GROUP BY a.userId) t`, [score, key, key]);
    const takers = Number(row?.takers || 0);
    if (takers < MIN_TAKERS) return res.json({ success: true, data: null });
    res.json({ success: true, data: { takers, betterThan: Math.round((Number(row.lower || 0) / takers) * 100) } });
  } catch (err: any) {
    if (err?.code === 'ER_NO_SUCH_TABLE') return res.json({ success: true, data: null });
    fail(res, err);
  }
});

// ─────────────────────────── Hindi share cards ───────────────────────────────
// Only the Orbit360 server calls this (shared secret): each call starts work in Chrome.
const cardCache = new Map<string, Buffer>();
const cardText = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001F]/g, ' ').trim().slice(0, max);

router.post('/share-card', async (req, res) => {
  if (!secretMatches(req.headers['x-orbit-secret'])) return res.status(403).json({ success: false, error: 'Not allowed.' });
  const layout = req.body?.layout === 'post' ? 'post' : 'card';
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 5).map((x: unknown) => cardText(x, 200)).filter(Boolean) : undefined;
  const c = { kicker: cardText(req.body?.kicker, 120), title: cardText(req.body?.title, 300), footer: cardText(req.body?.footer, 160), items };
  if (!c.title) return res.status(400).json({ success: false, error: 'A title is needed.' });
  const key = crypto.createHash('sha256').update(JSON.stringify([layout, c])).digest('hex');
  try {
    let png = cardCache.get(key);
    if (!png) {
      const made = await renderCardPng(c, layout);
      if (!made) return res.status(503).set('Retry-After', '5').json({ success: false, error: 'Busy, try again.' });
      png = made;
      if (cardCache.size >= 200) cardCache.delete(cardCache.keys().next().value as string);
      cardCache.set(key, png);
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.send(png);
  } catch (err: any) {
    console.error('[Orbit360] share card:', err?.message || err);
    res.status(500).json({ success: false, error: 'The card could not be drawn.' });
  }
});

// ─────────────────────────── Admin: compilation PDFs ─────────────────────────
// New PDFs are drafts in private storage; a person checks one and publishes it.

const pdfLang = (v: unknown): PdfLang | null => (PDF_LANGS as string[]).includes(String(v)) ? (v as PdfLang) : null;
const pdfFail = (res: Response, err: any) => {
  if (err instanceof PdfError) return res.status(err.status).json({ success: false, error: err.message });
  console.error('[Orbit360 PDF]', err?.message || err);
  res.status(500).json({ success: false, error: 'The PDF could not be made. Details are in the server log.' });
};

// ─────────────────────────── Site settings ────────────────────────────────────
// Banners, the pinned story, the sidebar promo, social links and the videos list, set in the FA admin.
router.get('/site', async (_req, res) => {
  try {
    const site = await readSite();
    res.set('cache-control', 'public, max-age=60');
    res.json({ success: true, data: { ...site, updatedBy: undefined } });
  } catch (err) { fail(res, err); }
});

router.get('/admin/site', authenticate, requireContentManager, async (_req, res) => {
  try { res.json({ success: true, data: await readSite(), pages: ORBIT_PAGES }); } catch (err) { fail(res, err); }
});

router.put('/admin/site', authenticate, requireContentManager, async (req: AuthRequest, res) => {
  if (!req.body || typeof req.body !== 'object') return res.status(400).json({ success: false, error: 'Send the settings as JSON.' });
  try { res.json({ success: true, data: await saveSite(req.body, String(req.user?.userId || '')) }); } catch (err) { fail(res, err); }
});

router.get('/admin/pdfs', authenticate, requireContentManager, async (_req, res) => {
  try {
    const rows = await listPdfRows();
    const byKey = new Map(rows.map((r: any) => [`${r.compilation_id}:${r.lang}`, r]));
    const comps = (await db.getCompilations()).filter((c: any) => c.publishStatus === 'PUBLISHED')
      .sort((a: any, b: any) => String(b.fromDate).localeCompare(String(a.fromDate)));
    res.json({ success: true, data: comps.map((c: any) => ({
      id: c.id, type: c.type, periodKey: c.periodKey, title: c.title, fromDate: c.fromDate, toDate: c.toDate, articleCount: c.articleCount,
      pdfs: Object.fromEntries(PDF_LANGS.map(l => {
        const r: any = byKey.get(`${c.id}:${l}`);
        return [l, r ? {
          status: r.status, publicUrl: r.public_url, pages: r.pages, bytes: r.bytes, articleCount: r.article_count, englishOnly: r.english_only,
          error: r.error, generatedAt: r.generated_at, publishedAt: r.published_at,
          outdated: r.source_updated_at !== String(c.updatedAt || ''),
        } : null];
      })),
    })) });
  } catch (err) { pdfFail(res, err); }
});

router.post('/admin/pdfs/:id/:lang/generate', authenticate, requireContentManager, async (req, res) => {
  const lang = pdfLang(req.params.lang);
  if (!lang) return res.status(400).json({ success: false, error: 'Language is en or hi.' });
  try { await generateDraft(String(req.params.id), lang, false); res.status(202).json({ success: true }); } catch (err) { pdfFail(res, err); }
});

router.get('/admin/pdfs/:id/:lang/draft', authenticate, requireContentManager, async (req, res) => {
  const lang = pdfLang(req.params.lang);
  if (!lang) return res.status(400).json({ success: false, error: 'Language is en or hi.' });
  try {
    const file = await draftFile(String(req.params.id), lang);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="orbit360-draft-${lang}.pdf"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(file);
  } catch (err) { pdfFail(res, err); }
});

router.post('/admin/pdfs/:id/:lang/publish', authenticate, requireContentManager, async (req: AuthRequest, res) => {
  const lang = pdfLang(req.params.lang);
  if (!lang) return res.status(400).json({ success: false, error: 'Language is en or hi.' });
  try { res.json({ success: true, data: { url: await publishDraft(String(req.params.id), lang, String(req.user?.userId || '')) } }); } catch (err) { pdfFail(res, err); }
});

router.post('/admin/pdfs/:id/:lang/unpublish', authenticate, requireContentManager, async (req, res) => {
  const lang = pdfLang(req.params.lang);
  if (!lang) return res.status(400).json({ success: false, error: 'Language is en or hi.' });
  try { await unpublish(String(req.params.id), lang); res.json({ success: true }); } catch (err) { pdfFail(res, err); }
});

export default router;
