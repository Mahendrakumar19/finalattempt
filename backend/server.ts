import './bootstrap';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import path from 'path';
import { db, PERSISTENT_DIR, mysqlPool, isCalendarDate } from './db';

import { createServer } from 'http';
import { Server } from 'socket.io';
import chatsRouter from './routes/chats';
import { lmsDB } from './db';

// Import new LMS route modules
import authRouter from './routes/auth';
import lmsRouter from './routes/lms';
import paymentsRouter from './routes/payments';
import quizzesRouter from './routes/quizzes';
import facultiesRouter from './routes/faculties';
import uploadsRouter from './routes/uploads';
import youtubeRouter, { syncYouTubeChannel } from './routes/youtube';
import mediaRouter from './media/media.routes';
import syllabusStrategyRouter from './routes/syllabusStrategy';
import pyqsRouter from './routes/pyqs';
import bpscScraperRouter from './routes/bpscScraper';
import ncertRouter from './routes/ncert';
import ncertBooksRouter from './routes/ncertBooks';
import documentImportsRouter from './routes/documentImports';
import testSeriesPurchaseRouter from './routes/testSeriesPurchase';
import installmentsRouter from './routes/installments';
import progressRouter from './routes/progress';
import orbitRouter from './routes/orbit';
import questionTagsRouter from './routes/questionTags';
import practiceRouter from './routes/practice';
import pyqImportsRouter from './routes/pyqImports';
import { startInstallmentCron } from './jobs/installmentCron';
import compilationReviewRouter from './routes/compilationReview';
import caDocumentsRouter from './routes/caDocuments';
import caFeedbackRouter from './routes/caFeedback';
import { adminForms, publicForms } from './routes/surveyForms';
import { compressText } from './middleware/compressText';
import { liveDocuments } from './services/caDocuments';
import { livePdfLinks, makeFilesAfterCombine } from './services/compilationReview';
import { verifyEmailConnection } from './services/email';
import { ContentLocalizer, getTargetLang } from './services/contentLocalizer';
import { memoryCache } from './services/cacheService';
import { withItemSlugs } from './services/slug';
import { authenticate, isStaffRequest, AuthRequest } from './middleware/auth';
import { EntitlementService } from './services/entitlementService';
import { requireAdmin, requireContentManager, requireCounselor } from './middleware/role';
import { verifyAccessToken, TokenPayload } from './services/jwt';
import { ADMIN_WATCHERS_ROOM, canUseRoom, deleteMessage, editMessage, isChatAdmin, sendMessage } from './services/chatAccess';
import { autoNewsAgent } from './services/autoNewsAgent';
import { ArticleCoverService, coverImageHtml } from './services/articleCoverService';
import { getIdCardData, renderIdCardPng, renderIdCardPortraitPng, verifyByToken } from './services/idCardService';
import { listReceiptsForUser, getReceiptForUser, getReceiptByNumber, receiptView, renderReceiptPng, pngToPdf, resendReceiptEmail, listReceiptsForAdmin } from './services/receiptService';
import { dailyQuizAgent } from './services/dailyQuizAgent';
import { topicQuizAgent } from './services/topicQuizAgent';
const app = express();
const PORT = process.env.PORT || 5000;

// Real client IP behind the proxies. On the VPS a request can pass nginx and then the
// Next.js /api rewrite (both on this machine), so trusting only 1 hop made every visitor
// look like 127.0.0.1 and all users shared one rate-limit bucket. 'loopback' trusts every
// local hop and stops at the first outside address, which is the visitor.
// Override with TRUST_PROXY (e.g. "1", "2", "loopback, 10.0.0.0/8") if the setup changes.
const TRUST_PROXY = (process.env.TRUST_PROXY || 'loopback').trim();
app.set('trust proxy', /^\d+$/.test(TRUST_PROXY) ? Number(TRUST_PROXY) : TRUST_PROXY);


// ─── Security middleware ───────────────────────────────────────────────────
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }, // Allow CDN resources
  contentSecurityPolicy: false // Disable inline CSP — Next.js handles this
}));

app.use(compressText);

const ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3000',
  'http://38.242.244.225',
  'https://38.242.244.225',
  'http://38.242.244.225:3000',
  'https://38.242.244.225:3000',
  'https://finalattemptias.com',
  'https://www.finalattemptias.com',
  'http://finalattemptias.com',
  'http://www.finalattemptias.com',
  'https://finalattempt-tau.vercel.app',
  'https://finalattempt-vawt.onrender.com'
];

// Extra origins can be added without a code change: CORS_ORIGINS=https://a.com,https://b.com
const EXTRA_ORIGINS = [process.env.FRONTEND_URL, ...(process.env.CORS_ORIGINS || '').split(',')]
  .map((o) => (o || '').trim().replace(/\/$/, ''))
  .filter(Boolean);

// Exact matching only: substring checks like includes('vercel.app') let any attacker-owned
// subdomain (evil.vercel.app, finalattemptias.com.evil.io) make credentialed requests.
function isOriginAllowed(origin: string): boolean {
  const cleanOrigin = origin.replace(/\/$/, '');
  if (ALLOWED_ORIGINS.includes(cleanOrigin) || EXTRA_ORIGINS.includes(cleanOrigin)) return true;
  let url: URL;
  try { url = new URL(cleanOrigin); } catch { return false; }
  // Our own domain and its subdomains, matched on the parsed hostname.
  if (url.protocol === 'https:' && (url.hostname === 'finalattemptias.com' || url.hostname.endsWith('.finalattemptias.com'))) return true;
  // Any local dev port, outside production only.
  if (process.env.NODE_ENV !== 'production' && url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) return true;
  return false;
}

app.use(cors({
  origin: (origin, callback) => {
    // No Origin header: same-origin, server-to-server, curl, or the mobile app.
    if (!origin) return callback(null, true);
    if (isOriginAllowed(origin)) return callback(null, true);
    console.warn(`[CORS Blocked] Origin: ${origin}`);
    callback(null, false); // Omit CORS headers so the browser blocks the response
  },
  credentials: true
}));


app.use(cookieParser());
// Route-specific raw body parser for Razorpay Webhooks (signature verification requires raw Buffer payload)
app.use(['/api/test-series-purchase/webhooks/razorpay', '/api/test-series/purchase/webhooks/razorpay', '/api/webhooks/razorpay', '/api/payments/webhook'], express.raw({ type: 'application/json' }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// General API rate limit (not on auth routes — those have their own limiter)
const generalLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 300, // Increased to 300 req/min for modern SPAs loading multiple assets simultaneously
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    if (process.env.NODE_ENV === 'production') return false;
    const ip = req.ip || req.socket.remoteAddress || '';
    return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1' || ip.includes('127.0.0.1') || ip === 'localhost';
  },
  message: { success: false, error: 'Too many requests. Please slow down.', code: 'RATE_LIMIT' }
});
app.use('/api/', generalLimiter);

// Structured Request Logger & Request-ID Middleware
app.use((req, res, next) => {
  const start = Date.now();
  const incomingId = req.headers['x-request-id'];
  const requestId = (typeof incomingId === 'string' && incomingId.trim()) ? incomingId.trim() : crypto.randomUUID();
  (req as any).requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  res.on('finish', () => {
    const durationMs = Date.now() - start;
    if (process.env.NODE_ENV === 'production') {
      console.log(JSON.stringify({
        ts: new Date().toISOString(),
        requestId,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs
      }));
    } else {
      console.log(`[Backend API] [${requestId.slice(0, 8)}] ${req.method} ${req.originalUrl} - ${res.statusCode} (${durationMs}ms)`);
    }
  });
  next();
});


// ─── Route mounts ──────────────────────────────────────────────────────────
app.use('/api/auth', authRouter);
app.use('/api/lms/quizzes', quizzesRouter);
app.use('/api/lms', lmsRouter);
app.use('/api/payments', paymentsRouter);
app.use('/api', paymentsRouter);
app.use('/api/quizzes', quizzesRouter);
app.use('/api/chats', chatsRouter);
app.use('/api/faculty', facultiesRouter);
app.use('/api', uploadsRouter); // file upload + serve
app.use('/api/youtube', youtubeRouter);
app.use('/api/media', mediaRouter);
app.use('/api/syllabus-strategy', syllabusStrategyRouter);
app.use('/api/pyqs', pyqsRouter);
app.use('/api/bpsc', bpscScraperRouter);
app.use('/api/ncert', ncertRouter);
app.use('/api/ncert-books', ncertBooksRouter);
app.use('/api/document-imports', documentImportsRouter);
app.use('/api/test-series-purchase', testSeriesPurchaseRouter);
app.use('/api/test-series/purchase', testSeriesPurchaseRouter);
app.use('/api/installments', installmentsRouter);
app.use('/api/progress', progressRouter);
app.use('/api/orbit/v1', orbitRouter); // Orbit360 (orbit360.in)
app.use('/api/admin/compilations', compilationReviewRouter); // review and approval for both sites
app.use('/api/admin/current-affairs-documents', caDocumentsRouter); // magazines and other PDFs added by hand
app.use('/api/forms', publicForms); // forms made in the admin panel, answered by students
app.use('/api/admin/forms', adminForms);
app.use('/api/current-affairs-feedback', caFeedbackRouter); // feedback form for students, and its results
app.use('/api/question-tags', questionTagsRouter); // question bank tags (Practice Lab)
app.use('/api/practice', practiceRouter); // practice tests built from PYQs (Practice Lab)
app.use('/api/admin/pyq-imports', pyqImportsRouter); // admin: PYQ papers (PDF) to PYQ Samagra questions

// Health, status & scanner fallbacks
app.get('/favicon.ico', (_req, res) => { res.status(204).end(); });
app.get(['/api/status', '/api/health'], (_req, res) => { res.json({ success: true, status: 'ONLINE', timestamp: new Date().toISOString() }); });
app.get('/api/config', (_req, res) => { res.json({ success: true, version: '1.0.0' }); });

// ─── Public Mock Test Leaderboard (for standalone bilingual HTML mock tests) ──
const mockLeaderboardFallback: Array<{
  id: string; test: string; name: string; phone: string;
  score: number; correct: number; wrong: number; skipped: number; time: number; ts: number;
}> = [];
let mockLeaderboardTableReady = false;
async function ensureMockLeaderboardTable() {
  if (mockLeaderboardTableReady || !mysqlPool) return;
  await mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS mock_leaderboard (
      id VARCHAR(64) PRIMARY KEY,
      test_id VARCHAR(120) NOT NULL,
      name VARCHAR(100) NOT NULL,
      phone VARCHAR(20) NOT NULL,
      score DECIMAL(8,2) NOT NULL,
      correct_count INT NOT NULL,
      wrong_count INT NOT NULL,
      skipped_count INT NOT NULL,
      time_taken INT NOT NULL,
      ts BIGINT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_mock_lb_test (test_id)
    )
  `);
  mockLeaderboardTableReady = true;
}

app.post('/api/public/mock-leaderboard', express.text({ type: 'text/plain', limit: '64kb' }), async (req, res) => {
  try {
    const raw = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const id = String(raw.id || '').trim().slice(0, 64);
    const testId = String(raw.test || '').trim().slice(0, 120);
    if (!id || !testId) {
      res.status(400).json({ success: false, error: 'id and test are required.' });
      return;
    }
    const name = String(raw.name || '').trim().slice(0, 100);
    const phone = String(raw.phone || '').trim().slice(0, 20);
    const score = Number(raw.score) || 0;
    const correct = Math.max(0, parseInt(raw.correct, 10) || 0);
    const wrong = Math.max(0, parseInt(raw.wrong, 10) || 0);
    const skipped = Math.max(0, parseInt(raw.skipped, 10) || 0);
    const time = Math.max(0, parseInt(raw.time, 10) || 0);
    const ts = Number(raw.ts) || Date.now();

    if (mysqlPool) {
      await ensureMockLeaderboardTable();
      await mysqlPool.query(
        `INSERT IGNORE INTO mock_leaderboard (id, test_id, name, phone, score, correct_count, wrong_count, skipped_count, time_taken, ts)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, testId, name, phone, score, correct, wrong, skipped, time, ts]
      );
    } else if (!mockLeaderboardFallback.some(r => r.id === id)) {
      mockLeaderboardFallback.push({ id, test: testId, name, phone, score, correct, wrong, skipped, time, ts });
    }
    res.type('text/plain').send('ok');
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message || 'Invalid leaderboard payload.' });
  }
});

app.get('/api/public/mock-leaderboard', async (req, res) => {
  try {
    const testId = String(req.query.test || '').trim();
    if (!testId) {
      res.json([]);
      return;
    }
    if (mysqlPool) {
      await ensureMockLeaderboardTable();
      const [rows]: any = await mysqlPool.query(
        `SELECT id, score, correct_count AS correct, wrong_count AS wrong, skipped_count AS skipped, time_taken AS time, ts
         FROM mock_leaderboard WHERE test_id = ?`,
        [testId]
      );
      res.json((rows || []).map((r: any) => ({
        id: r.id,
        score: Number(r.score),
        correct: Number(r.correct),
        wrong: Number(r.wrong),
        skipped: Number(r.skipped),
        time: Number(r.time),
        ts: Number(r.ts)
      })));
      return;
    }
    res.json(
      mockLeaderboardFallback
        .filter(r => r.test === testId)
        .map(({ id, score, correct, wrong, skipped, time, ts }) => ({ id, score, correct, wrong, skipped, time, ts }))
    );
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed loading leaderboard.' });
  }
});

// Admin endpoint: full student attempts (name, phone, score, stats) for standalone HTML papers
app.get('/api/admin/mock-leaderboard', authenticate, requireAdmin, async (req, res) => {
  try {
    const testId = String(req.query.test || '').trim();
    if (mysqlPool) {
      await ensureMockLeaderboardTable();
      const sql = testId
        ? `SELECT id, test_id AS testId, name, phone, score, correct_count AS correct, wrong_count AS wrong, skipped_count AS skipped, time_taken AS time, ts, created_at AS createdAt
           FROM mock_leaderboard WHERE test_id = ? ORDER BY score DESC, time_taken ASC, ts ASC`
        : `SELECT id, test_id AS testId, name, phone, score, correct_count AS correct, wrong_count AS wrong, skipped_count AS skipped, time_taken AS time, ts, created_at AS createdAt
           FROM mock_leaderboard ORDER BY score DESC, time_taken ASC, ts ASC`;
      const [rows]: any = await mysqlPool.query(sql, testId ? [testId] : []);
      res.json({
        success: true,
        data: (rows || []).map((r: any) => ({
          id: r.id,
          testId: r.testId,
          name: r.name,
          phone: r.phone,
          score: Number(r.score),
          correct: Number(r.correct),
          wrong: Number(r.wrong),
          skipped: Number(r.skipped),
          time: Number(r.time),
          ts: Number(r.ts),
          createdAt: r.createdAt
        }))
      });
      return;
    }
    const list = mockLeaderboardFallback
      .filter(r => !testId || r.test === testId)
      .sort((a, b) => (b.score - a.score) || (a.time - b.time) || (a.ts - b.ts))
      .map(r => ({
        id: r.id,
        testId: r.test,
        name: r.name,
        phone: r.phone,
        score: r.score,
        correct: r.correct,
        wrong: r.wrong,
        skipped: r.skipped,
        time: r.time,
        ts: r.ts
      }));
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed loading admin leaderboard.' });
  }
});

app.delete('/api/admin/mock-leaderboard/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ success: false, error: 'Entry id is required.' });
      return;
    }
    if (mysqlPool) {
      await ensureMockLeaderboardTable();
      await mysqlPool.query('DELETE FROM mock_leaderboard WHERE id = ?', [id]);
    } else {
      const idx = mockLeaderboardFallback.findIndex(r => r.id === id);
      if (idx >= 0) mockLeaderboardFallback.splice(idx, 1);
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed deleting entry.' });
  }
});
const staticUploadOptions = {
  setHeaders: (res: any, filePath: string) => {
    const ext = path.extname(filePath).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.pdf':  'application/pdf',
      '.doc':  'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xls':  'application/vnd.ms-excel',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '.ppt':  'application/vnd.ms-powerpoint',
      '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      '.zip':  'application/zip',
    };
    if (mimeMap[ext]) {
      res.setHeader('Content-Type', mimeMap[ext]);
    }
    const inlineExts = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.gif', '.webp', '.mp4', '.webm', '.txt', '.svg']);
    const cleanFileName = path.basename(filePath).replace(/^\d+[_-]/, '');
    const disposition = inlineExts.has(ext) ? 'inline' : 'attachment';
    res.setHeader('Content-Disposition', `${disposition}; filename="${encodeURIComponent(cleanFileName)}"; filename*=UTF-8''${encodeURIComponent(cleanFileName)}`);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
};

app.use('/uploads', express.static(path.join(PERSISTENT_DIR, 'uploads'), staticUploadOptions));
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads'), staticUploadOptions));

// Swagger UI 
import swaggerUi from "swagger-ui-express";
import swaggerSpec from "./swagger";

app.use(
  "/api-docs",
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec)
);

// API healthcheck
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', serverTime: new Date().toISOString() });
});

// SETTINGS
app.get('/api/settings', async (req, res) => {
  try {
    const cacheKey = 'site:settings';
    const cached = memoryCache.get(cacheKey);
    if (cached) {
      return res.json(cached);
    }
    const settings = await db.getSettings();
    memoryCache.set(cacheKey, settings, 600, 'settings'); // 10 mins cache
    res.json(settings);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/settings', authenticate, requireAdmin, async (req, res) => {
  try {
    const ok = await db.updateSettings(req.body);
    memoryCache.invalidateTag('settings'); // Instant invalidation on update
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// CUSTOM PAGES CMS
app.get('/api/custom-pages', async (req, res) => {
  try {
    const publishedOnly = req.query.publishedOnly === 'true';
    const cacheKey = `custom_pages:list:${publishedOnly}`;
    const cached = memoryCache.get(cacheKey);
    if (cached) {
      return res.json({ success: true, data: cached });
    }
    // Files saved before they had slugs get one here, the same one their next save keeps
    const pages = (await db.getCustomPages(publishedOnly)).map(p => ({ ...p, downloadItems: withItemSlugs(p.downloadItems || []) }));
    memoryCache.set(cacheKey, pages, 600, 'custom_pages');
    res.json({ success: true, data: pages });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get(['/api/custom-pages/:slug(*)', '/api/custom-pages/*'], async (req, res) => {
  try {
    const slug = (req.params as any).slug || (req.params as any)[0] || '';
    const cacheKey = `custom_pages:slug:${slug}`;
    const cached = memoryCache.get(cacheKey);
    if (cached) {
      return res.json({ success: true, data: cached });
    }
    const found = await db.getCustomPageBySlug(slug);
    if (!found) {
      return res.status(404).json({ success: false, error: 'Page not found' });
    }
    const page = { ...found, downloadItems: withItemSlugs(found.downloadItems || []) };
    memoryCache.set(cacheKey, page, 600, 'custom_pages');
    res.json({ success: true, data: page });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/custom-pages', authenticate, requireContentManager, async (req, res) => {
  try {
    const saved = await db.saveCustomPage(req.body);
    memoryCache.invalidateTag('custom_pages');
    res.json({ success: true, data: saved });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/custom-pages/:id', authenticate, requireContentManager, async (req, res) => {
  try {
    const ok = await db.deleteCustomPage(String(req.params.id));
    memoryCache.invalidateTag('custom_pages');
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── PUSH NOTIFICATIONS & ALERTS API ──────────────────────────────────────────
app.get('/api/notifications', async (req, res) => {
  try {
    const audience = req.query.audience as string | undefined;
    const list = await db.getNotifications(audience);
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/notifications', authenticate, requireCounselor, async (req, res) => {
  try {
    const item = await db.createNotification(req.body);
    res.json({ success: true, data: item });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/notifications/:id', authenticate, requireCounselor, async (req, res) => {
  try {
    const ok = await db.deleteNotification(String(req.params.id));
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── OFFERS, PROMO CODES & DISCOUNTS API ──────────────────────────────────────
app.get('/api/offers', async (req, res) => {
  try {
    const activeOnly = req.query.activeOnly === 'true';
    const list = await db.getOffers(activeOnly);
    res.json({ success: true, data: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/offers', authenticate, requireCounselor, async (req, res) => {
  try {
    const item = await db.createOffer(req.body);
    res.json({ success: true, data: item });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/offers/:id', authenticate, requireCounselor, async (req, res) => {
  try {
    const ok = await db.updateOffer(String(req.params.id), req.body);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/offers/:id', authenticate, requireCounselor, async (req, res) => {
  try {
    const ok = await db.deleteOffer(String(req.params.id));
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/offers/validate-coupon', async (req, res) => {
  try {
    const { code, cartAmount, itemType, itemId } = req.body;
    const result = await db.validateCouponCode(code, Number(cartAmount || 0), itemType, itemId);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ valid: false, error: err.message });
  }
});

// TEST SERIES & EXAM HIERARCHY API ROUTES
app.get('/api/test-series/hierarchy', async (req, res) => {
  try {
    const targetLang = getTargetLang(req);
    const includeUnpublished = req.query.includeUnpublished === 'true' && isStaffRequest(req);
    const list = await db.getExamsHierarchy(includeUnpublished);

    // Dynamically localize exam names and descriptions if targetLang === 'hi'
    const localized = await ContentLocalizer.localizeEntityList(
      'exam_category',
      list,
      ['name', 'description'],
      targetLang
    );

    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.json({ success: true, data: localized });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/test-series', async (req, res) => {
  try {
    const targetLang = getTargetLang(req);
    const includeUnpublished = req.query.includeUnpublished === 'true' && isStaffRequest(req);
    const exams = await db.getExamsHierarchy(includeUnpublished);
    const allSeries: any[] = [];
    exams.forEach((ex: any) => {
      if (ex.testSeries && Array.isArray(ex.testSeries)) {
        allSeries.push(...ex.testSeries);
      }
    });
    // One order across all exams: admin position first, then oldest created first
    const createdTime = (s: any) => new Date(s.createdAt || 0).getTime() || 0;
    allSeries.sort((a, b) =>
      (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0) || createdTime(a) - createdTime(b)
    );

    // Dynamically localize test series titles, descriptions, and program details if targetLang === 'hi'
    const localized = await ContentLocalizer.localizeEntityList(
      'test_series',
      allSeries,
      ['title', 'description', 'programDetails', 'category', 'exam', 'medium'],
      targetLang
    );

    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.json({ success: true, data: localized });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// The PDFs of a series. A student who may not open one sees that it exists, without its link.
app.get('/api/test-series/:seriesId/materials', authenticate, async (req: AuthRequest, res) => {
  try {
    const series = await db.getTestSeriesBySlugOrId(String(req.params.seriesId));
    if (!series || (!series.isPublished && !isStaffRequest(req))) {
      return res.status(404).json({ success: false, error: 'Test series not found.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const materials = await db.getTestSeriesMaterials(series.id);
    const flags = (await db.getSettings())?.featureFlags || {};
    const allowed = materials.length === 0 || isStaffRequest(req) || flags.prelimsRequireEnrollment === false
      || await EntitlementService.hasSeriesAccess(req.user!.userId, series);
    res.json({
      success: true,
      data: materials.map(({ url, ...material }) => (allowed || material.isFree ? { ...material, url } : { ...material, locked: true }))
    });
  } catch (err) {
    console.error('[Test series materials] List failed:', err);
    res.status(500).json({ success: false, error: 'Could not load study materials.' });
  }
});

app.post('/api/admin/test-series/:seriesId/materials', authenticate, requireAdmin, async (req, res) => {
  try {
    const { kind, language, url } = req.body ?? {};
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const pdfUrl = typeof url === 'string' && /^https?:\/\//i.test(url) ? URL.canParse(url) && new URL(url) : null;
    if (!title || title.length > 200 || (kind !== 'question-paper' && kind !== 'explanation')
      || (language !== 'en' && language !== 'hi') || !pdfUrl || !/\.pdf$/i.test(pdfUrl.pathname)) {
      return res.status(400).json({ success: false, error: 'Choose a PDF, document type, language and title.' });
    }
    const series = await db.getTestSeriesBySlugOrId(String(req.params.seriesId));
    if (!series || series.category?.toLowerCase().includes('mains')) {
      return res.status(404).json({ success: false, error: 'Prelims test series not found.' });
    }
    const material = { id: crypto.randomUUID(), seriesId: series.id, title, kind, language, url: pdfUrl.href, isFree: req.body.isFree === true };
    await db.addTestSeriesMaterial(material);
    res.status(201).json({ success: true, data: material });
  } catch (err) {
    console.error('[Test series materials] Save failed:', err);
    res.status(500).json({ success: false, error: 'Could not save the study material.' });
  }
});

app.delete('/api/admin/test-series/:seriesId/materials/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    await db.removeTestSeriesMaterial(String(req.params.seriesId), String(req.params.id));
    res.json({ success: true });
  } catch (err) {
    console.error('[Test series materials] Remove failed:', err);
    res.status(500).json({ success: false, error: 'Could not remove the study material.' });
  }
});

app.get('/api/test-series/:slug', async (req, res) => {
  try {
    const targetLang = getTargetLang(req);
    const slug = req.params.slug;
    const item = await db.getTestSeriesByLink(slug);
    if (!item) {
      return res.status(404).json({ success: false, error: 'Test Series not found' });
    }

    const localized = await ContentLocalizer.localizeEntity(
      'test_series',
      item,
      ['title', 'description', 'programDetails', 'category', 'exam', 'medium'],
      targetLang
    );

    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.json({ success: true, data: localized });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/test-series', authenticate, requireAdmin, async (req, res) => {
  try {
    const body = req.body;
    if (!body || !body.title || !body.examId) {
      return res.status(400).json({ success: false, error: 'title and examId are required' });
    }
    const saved = await db.saveTestSeriesRecord(body);
    ContentLocalizer.clearCache('test_series');
    res.json({ success: true, data: saved });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/test-series/reorder', authenticate, requireAdmin, async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    if (!ids.length) return res.status(400).json({ success: false, error: 'ids array is required' });
    const ok = await db.reorderTestSeries(ids);
    ContentLocalizer.clearCache('test_series');
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/test-series/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const ok = await db.deleteTestSeriesRecord(String(req.params.id));
    ContentLocalizer.clearCache('test_series');
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/exams', authenticate, requireAdmin, async (req, res) => {
  try {
    const body = req.body;
    if (!body || !body.id) {
      return res.status(400).json({ success: false, error: 'id is required' });
    }
    const saved = await db.saveExamRecord(body);
    res.json({ success: true, data: saved });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/exams/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const ok = await db.deleteExamRecord(String(req.params.id));
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});


app.post('/api/visitors/increment', async (req, res) => {
  try {
    const count = await db.getAndIncrementVisitorCount();
    res.json({ success: true, visitorsCount: count });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// LEADS
app.get('/api/leads', authenticate, requireAdmin, async (req, res) => {
  try {
    const leads = await db.getLeads();
    res.json(leads);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/leads', async (req, res) => {
  const { fullName, mobile, targetExam, email } = req.body;
  if (!fullName || !mobile) {
    return res.status(400).json({ error: 'fullName and mobile are required.' });
  }
  try {
    const lead = await db.createLead(fullName, mobile, targetExam, email);
    // Instant Telegram / Webhook Alert to Counselor Team
    try {
      const { alertService } = await import('./services/alertService');
      alertService.notifyNewLead({ fullName, mobile, email, targetExam }).catch(() => {});
    } catch (_) {}
    res.json(lead);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/leads/:id', authenticate, requireAdmin, async (req, res) => {
  const id = String(req.params.id);
  const { status } = req.body;
  try {
    const ok = await db.updateLeadStatus(id, status);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// FACULTY
app.get('/api/faculty', async (req, res) => {
  try {
    const targetLang = getTargetLang(req);
    const list = await db.getFaculty();
    const localized = await ContentLocalizer.localizeEntityList(
      'faculty',
      list,
      ['name', 'role', 'experience', 'bio'],
      targetLang,
      ['bio']
    );
    res.json(localized);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/faculty', authenticate, requireAdmin, async (req, res) => {
  try {
    const member = await db.createFaculty(req.body);
    res.json(member);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/faculty/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const ok = await db.updateFaculty(String(req.params.id), req.body);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/faculty/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const ok = await db.deleteFaculty(String(req.params.id));
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// RESULTS
app.get('/api/results', async (req, res) => {
  try {
    const list = await db.getResults();
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/results', authenticate, requireAdmin, async (req, res) => {
  try {
    const item = await db.createResult(req.body);
    res.json(item);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/results/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const ok = await db.updateResult(String(req.params.id), req.body);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/results/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const ok = await db.deleteResult(String(req.params.id));
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DYNAMIC CURRENT AFFAIRS PUBLIC READ ENDPOINTS
// ?includeDrafts=true also returns unpublished articles, so it needs an admin login
const requireAdminForDrafts = (req: Request<any>, res: Response, next: NextFunction) => {
  if (req.query.includeDrafts !== 'true') return next();
  authenticate(req, res, () => requireAdmin(req, res, next));
};

app.get('/api/current-affairs', requireAdminForDrafts, async (req, res) => {
  try {
    const includeDrafts = req.query.includeDrafts === 'true';
    // The admin edits what it receives: localising here put Hindi text into the English fields
    const targetLang = includeDrafts ? 'en' : getTargetLang(req);
    const cacheKey = `ca:all:${targetLang}:${includeDrafts}`;

    if (!includeDrafts) {
      const cached = memoryCache.get(cacheKey);
      if (cached) return res.json({ success: true, data: cached });
    }

    const editions = await db.getDynamicCurrentAffairsEditions(includeDrafts);

    const localized = await Promise.all(editions.map(async (ed) => {
      if (Array.isArray(ed.articles) && ed.articles.length > 0) {
        const locArticles = await ContentLocalizer.localizeEntityList(
          'current_affair_article',
          ed.articles,
          ['title', 'summary'],
          targetLang,
          ['summary']
        );
        return { ...ed, articles: locArticles };
      }
      return ed;
    }));

    if (!includeDrafts) {
      memoryCache.set(cacheKey, localized, 300, 'current_affairs');
    }

    res.json({ success: true, data: localized });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/dynamic-current-affairs/editions', requireAdminForDrafts, async (req, res) => {
  try {
    const includeDrafts = req.query.includeDrafts === 'true';
    // The admin edits what it receives: localising here put Hindi text into the English fields
    const targetLang = includeDrafts ? 'en' : getTargetLang(req);
    const targetFilter = req.query.target === 'hindi' || req.query.target === 'english' ? req.query.target : undefined;
    // ?lite=1: only what a calendar / list needs (no article bodies). The full list is several MB.
    const lite = req.query.lite === '1' || req.query.lite === 'true';
    const cacheKey = `ca:editions:${targetLang}:${includeDrafts}:${targetFilter || 'all'}${lite ? ':lite' : ''}`;
    // ?limit=N: only the N newest editions (the home page's What's New needs a handful, not the whole archive)
    const limit = Math.min(Math.max(parseInt(String(req.query.limit || ''), 10) || 0, 0), 100);
    const send = (list: any[]) => res.json({
      success: true,
      data: limit ? [...list].sort((a, b) => String(b.publishDate || '').localeCompare(String(a.publishDate || ''))).slice(0, limit) : list,
    });

    if (!includeDrafts) {
      const cached = memoryCache.get(cacheKey);
      if (cached) return send(cached as any[]);
    }

    const editions = await db.getDynamicCurrentAffairsEditions(includeDrafts);

    const filteredEditions = editions.filter(ed => {
      const edTarget = ed.publish_target || 'both';
      if (includeDrafts) return true;
      if (targetFilter) {
        if (targetFilter === 'hindi') return edTarget === 'hindi' || edTarget === 'both';
        if (targetFilter === 'english') return edTarget === 'english' || edTarget === 'both';
      }
      return true;
    });

    const localized = await Promise.all(filteredEditions.map(async (ed) => {
      if (Array.isArray(ed.articles) && ed.articles.length > 0) {
        // Filter articles inside edition based on target if query specifies
        let arts = ed.articles;
        if (!includeDrafts && targetFilter) {
          arts = arts.filter(a => {
            const aTarget = a.publish_target || 'both';
            if (targetFilter === 'hindi') return aTarget === 'hindi' || aTarget === 'both';
            if (targetFilter === 'english') return aTarget === 'english' || aTarget === 'both';
            return true;
          });
        }

        const locArticles = await ContentLocalizer.localizeEntityList(
          'current_affair_article',
          arts,
          ['title', 'summary'],
          targetLang,
          ['summary']
        );
        return { ...ed, articles: locArticles };
      }
      return ed;
    }));

    const LITE_ARTICLE_KEYS = ['id', 'slug', 'title', 'title_hi', 'summary', 'summary_hi', 'category', 'publishStatus',
      'publishedDate', 'readingTime', 'importance', 'publish_target', 'language', 'editionId'];
    const result = lite
      ? localized.map((ed: any) => ({
          id: ed.id, publishDate: ed.publishDate, title: ed.title, title_hi: ed.title_hi,
          summary: ed.summary, summary_hi: ed.summary_hi, publish_target: ed.publish_target,
          createdAt: ed.createdAt, updatedAt: ed.updatedAt,
          articles: (ed.articles || []).map((a: any) => {
            const o: any = {};
            for (const k of LITE_ARTICLE_KEYS) if (a[k] !== undefined) o[k] = a[k];
            // cards (Highlights, home page) need the cover picture: its URL only, not the article body
            const html = String(a.content || a.content_en || a.content_hi || '');
            const img = a.media?.[0]?.url || a.imageUrl || a.coverImage || a.thumbnail || (html.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ?? '');
            if (img && !/^data:/i.test(img)) o.imageUrl = img;
            const imgHi = String(a.content_hi || '').match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ?? '';
            if (imgHi && imgHi !== img && !/^data:/i.test(imgHi)) o.imageUrl_hi = imgHi; // cover with the Hindi title
            return o;
          }),
        }))
      : localized;

    if (!includeDrafts) {
      memoryCache.set(cacheKey, result, 300, 'current_affairs');
    }

    send(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/dynamic-current-affairs/daily/:date', requireAdminForDrafts, async (req, res) => {
  try {
    const date = req.params.date;
    const includeDrafts = req.query.includeDrafts === 'true';
    const targetLang = includeDrafts ? 'en' : getTargetLang(req);
    const edition = await db.getDynamicCurrentAffairsEditionByDate(date, includeDrafts);

    if (!edition) {
      return res.status(404).json({ success: false, error: 'Edition not found for date' });
    }

    if (Array.isArray(edition.articles) && edition.articles.length > 0) {
      const locArticles = await ContentLocalizer.localizeEntityList(
        'current_affair_article',
        edition.articles,
        ['title', 'summary'],
        targetLang,
        ['summary']
      );
      return res.json({ success: true, data: { ...edition, articles: locArticles } });
    }

    res.json({ success: true, data: edition });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/dynamic-current-affairs/article/:slug', requireAdminForDrafts, async (req, res) => {
  try {
    const slug = req.params.slug;
    const includeDrafts = req.query.includeDrafts === 'true';
    const targetLang = includeDrafts ? 'en' : getTargetLang(req);
    const article = await db.getDynamicCurrentAffairArticle(slug, includeDrafts);

    if (!article) {
      return res.status(404).json({ success: false, error: 'Article not found' });
    }

    const localized = await ContentLocalizer.localizeEntity(
      'current_affair_article',
      article,
      ['title', 'summary', 'content', 'whyInNews', 'context', 'background', 'keyHighlights', 'importantFacts', 'examRelevance', 'previousContext', 'wayForward', 'keyTakeaways'],
      targetLang,
      ['content', 'summary', 'whyInNews', 'context', 'background', 'keyHighlights', 'importantFacts', 'examRelevance', 'previousContext', 'wayForward', 'keyTakeaways']
    );

    res.json({ success: true, data: localized });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/dynamic-current-affairs/search', async (req, res) => {
  try {
    const targetLang = getTargetLang(req);
    const articles = await db.getDynamicCurrentAffairsSearch(req.query as Record<string, string>);

    const localized = await ContentLocalizer.localizeEntityList(
      'current_affair_article',
      articles,
      ['title', 'summary'],
      targetLang,
      ['summary']
    );

    res.json({ success: true, data: localized });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/** Why an edition cannot be saved, in words the admin can act on. Null when it is fine. */
function currentAffairsEditionError(edition: any): string | null {
  if (!edition || typeof edition !== 'object' || Array.isArray(edition)) return 'No edition was sent.';
  if (!isCalendarDate(edition.publishDate)) return 'The edition needs a real publish date (YYYY-MM-DD).';
  const isTarget = (t: unknown) => t === undefined || t === null || t === '' || t === 'both' || t === 'english' || t === 'hindi';
  if (!isTarget(edition.publish_target)) return 'Publish target must be both, english or hindi.';
  if (edition.articles === undefined || edition.articles === null) return null;
  if (!Array.isArray(edition.articles)) return 'Articles must be a list.';
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  for (const [i, art] of edition.articles.entries()) {
    if (!art || typeof art !== 'object') return `Article ${i + 1} is not valid.`;
    const title = text(art.title) || text(art.title_hi);
    const label = `Article ${i + 1}${title ? ` ("${title.slice(0, 60)}")` : ''}`;
    if (!title) return `${label} needs a title in English or Hindi.`;
    if (title.length > 255) return `${label}: the title is ${title.length} characters long, the limit is 255.`;
    if (text(art.slug).length > 255) return `${label}: the URL slug is longer than 255 characters.`;
    if (art.category && !/^[\p{L}\p{M}\p{N} _&-]{1,100}$/u.test(String(art.category))) return `${label}: the category can only contain letters, numbers, spaces and hyphens.`;
    if (art.publishStatus && art.publishStatus !== 'DRAFT' && art.publishStatus !== 'PUBLISHED') return `${label}: status must be DRAFT or PUBLISHED.`;
    if (!isTarget(art.publish_target)) return `${label}: publish target must be both, english or hindi.`;
    for (const list of ['subjects', 'exams', 'tags']) {
      if (art[list] && (!Array.isArray(art[list]) || art[list].some((v: unknown) => typeof v !== 'string'))) return `${label}: ${list} must be a list of words.`;
    }
    if (art.media && !Array.isArray(art.media)) return `${label}: media must be a list.`;
  }
  return null;
}

app.post('/api/admin/dynamic-current-affairs/edition', authenticate, requireAdmin, async (req, res) => {
  try {
    const problem = currentAffairsEditionError(req.body);
    if (problem) return res.status(400).json({ success: false, error: problem });
    const ok = await db.createOrUpdateDynamicCurrentAffairEdition(req.body);
    memoryCache.invalidateTag('current_affairs');
    if (!ok) return res.status(500).json({ success: false, error: 'The database refused the save. Nothing was changed; please try again.' });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/dynamic-current-affairs/edition/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const ok = await db.deleteDynamicCurrentAffairEdition(String(req.params.id));
    memoryCache.invalidateTag('current_affairs');
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/admin/dynamic-current-affairs/article/:id', authenticate, requireAdmin, async (req, res) => {
  try {
    const ok = await db.deleteDynamicCurrentAffairArticle(String(req.params.id));
    memoryCache.invalidateTag('current_affairs');
    if (!ok) return res.status(404).json({ success: false, error: 'This article is no longer on the server. Please refresh the page.' });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── AI AUTO-NEWS GENERATION & HUMAN APPROVAL ──────────────────────────────────
// 16:9 Final Attempt cover image for one article (admin "Generate Cover" button)
app.post('/api/admin/dynamic-current-affairs/cover', authenticate, requireAdmin, async (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ success: false, error: 'Article title is required to design a cover.' });
    const title_hi = req.body?.title_hi ? String(req.body.title_hi).trim() : undefined;

    // Ask Gemini (text) what the background should show; fall back to the title itself
    let imageSearch = '';
    // An admin-written background idea wins over the AI suggestion
    const customIdea = String(req.body?.imagePrompt || '').trim().slice(0, 400);
    let imagePrompt = '';
    try {
      const hint = autoNewsAgent.parseJsonObject(await autoNewsAgent.generateGeminiText(
        `For a news cover image about "${title}"${customIdea ? ` (the editor wants the background to show: ${customIdea})` : ''}, return ONLY JSON: {"imageSearch": "2-4 plain English words to find a real photo of the subject", "imagePrompt": "one sentence describing a realistic background photo with no text"}`,
        300, 20000
      ));
      imageSearch = String(hint?.imageSearch || '');
      imagePrompt = String(hint?.imagePrompt || '');
    } catch (_) {}

    const cover = await new ArticleCoverService(() => autoNewsAgent.getApiKeys()).createCover({
      title,
      title_hi,
      category: req.body?.category,
      date: req.body?.date,
      slug: req.body?.slug,
      imageSearch: customIdea && !imageSearch ? customIdea : imageSearch,
      imagePrompt: customIdea || imagePrompt,
    });
    res.json({
      success: true,
      ...cover,
      html: coverImageHtml(cover.url, title),
      html_hi: coverImageHtml(cover.url_hi || cover.url, title_hi || title),
    });
  } catch (err: any) {
    console.error('[ArticleCover] Error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// A run takes 1–3 minutes (rate-limited Gemini calls + cover images), longer than a typical
// proxy timeout, so it runs as a background job and the admin page polls its status.
let autoNewsJob: { id: string; status: 'running' | 'done' | 'error'; date?: string; startedAt: string; finishedAt?: string; data?: any; error?: string } | null = null;

app.post('/api/admin/dynamic-current-affairs/auto-generate', authenticate, requireAdmin, async (req, res) => {
  // One run at a time: a double click used to create two sets of drafts
  if (autoNewsJob?.status === 'running') {
    return res.status(409).json({ success: false, error: 'An auto-draft is already running. Please wait for it to finish.', job: autoNewsJob });
  }
  const targetDate = req.body?.targetDate;
  const asDraft = req.body?.asDraft !== false; // default true for human review
  const job: NonNullable<typeof autoNewsJob> = { id: `job-${Date.now()}`, status: 'running', date: targetDate, startedAt: new Date().toISOString() };
  autoNewsJob = job;
  res.status(202).json({ success: true, jobId: job.id, status: 'running' });

  try {
    job.data = await autoNewsAgent.generateDailyEdition(targetDate, asDraft);
    job.status = 'done';
    memoryCache.invalidateTag('current_affairs');
  } catch (err: any) {
    console.error('[AutoNews] Generation error:', err);
    job.status = 'error';
    job.error = err.message;
  } finally {
    job.finishedAt = new Date().toISOString();
  }
});

app.get('/api/admin/dynamic-current-affairs/auto-generate/status', authenticate, requireAdmin, (req, res) => {
  const jobId = String(req.query.jobId || '');
  if (!autoNewsJob || (jobId && autoNewsJob.id !== jobId)) {
    return res.status(404).json({ success: false, error: 'No such auto-draft job (the server may have restarted).' });
  }
  res.json({ success: true, job: autoNewsJob });
});

app.put('/api/admin/dynamic-current-affairs/edition/:id/publish', authenticate, requireAdmin, async (req, res) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : String(req.params.id);
    const ok = await db.publishDynamicCurrentAffairEdition(id);
    memoryCache.invalidateTag('current_affairs');
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Magazines, practice sets and other PDFs added by hand and published on this site
app.get('/api/current-affairs-documents', async (_req, res) => {
  try {
    res.json({ success: true, data: await liveDocuments('FA') });
  } catch (err: any) {
    console.error('[CurrentAffairsDocuments]', err?.message || err);
    res.status(500).json({ success: false, error: 'The documents could not be loaded.' });
  }
});

// AGGREGATION & COMPILATIONS ENDPOINTS
app.get('/api/dynamic-current-affairs/compilations', async (req, res) => {
  try {
    const targetLang = getTargetLang(req);
    const type = req.query.type as string | undefined;
    const pdfs = await livePdfLinks('FA');
    const list = (await db.getLiveCompilations('FA', type)).map(c => ({ ...c, pdfs: pdfs.get(c.id) || {} }));
    const localized = await ContentLocalizer.localizeEntityList(
      'current_affairs_compilation',
      list,
      ['title', 'summary'],
      targetLang,
      ['summary']
    );
    res.json({ success: true, data: localized });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/dynamic-current-affairs/compilations/:key', async (req, res) => {
  try {
    const targetLang = getTargetLang(req);
    // Only what an admin has approved for Final Attempt: a version waiting for review answers 404 here
    const live = (await db.getLiveCompilations('FA')).find(c => c.id === req.params.key || c.periodKey === req.params.key);
    if (!live) {
      res.status(404).json({ success: false, error: 'Compilation not found.' });
      return;
    }
    const compilation: any = { ...await db.withArticles(live), pdfs: (await livePdfLinks('FA')).get(live.id) || {} };
    // Article bodies stay out: a year of them is tens of megabytes. Each article links to its own page.
    const digest = compilation.articles.map(({ content, content_hi, ...art }: any) => art);
    compilation.articles = await ContentLocalizer.localizeEntityList(
      'current_affair_article',
      digest,
      ['title', 'summary'],
      targetLang,
      ['summary']
    );
    res.json({ success: true, data: compilation });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/dynamic-current-affairs/combine/weekly/preview', authenticate, requireAdmin, async (req, res) => {
  try {
    const { fromDate, toDate } = req.body;
    const preview = await db.previewCombineWeekly(fromDate, toDate);
    res.json({ success: true, data: preview });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/dynamic-current-affairs/combine/weekly', authenticate, requireAdmin, async (req, res) => {
  try {
    const { fromDate, toDate } = req.body;
    const result = await db.combineWeekly(fromDate, toDate);
    makeFilesAfterCombine(result.compilation.id);
    res.json({ success: true, message: 'Weekly Current Affairs combined. It is waiting for approval.', data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/dynamic-current-affairs/combine/monthly/preview', authenticate, requireAdmin, async (req, res) => {
  try {
    const { year, month } = req.body;
    const preview = await db.previewCombineMonthly(year, month);
    res.json({ success: true, data: preview });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/dynamic-current-affairs/combine/monthly', authenticate, requireAdmin, async (req, res) => {
  try {
    const { year, month } = req.body;
    const result = await db.combineMonthly(year, month);
    makeFilesAfterCombine(result.compilation.id);
    res.json({ success: true, message: 'Monthly Current Affairs combined. It is waiting for approval.', data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/dynamic-current-affairs/combine/yearly/preview', authenticate, requireAdmin, async (req, res) => {
  try {
    const { year } = req.body;
    const preview = await db.previewCombineYearly(year);
    res.json({ success: true, data: preview });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/dynamic-current-affairs/combine/yearly', authenticate, requireAdmin, async (req, res) => {
  try {
    const { year, combineAvailableOnly } = req.body;
    const result = await db.combineYearly(year, Boolean(combineAvailableOnly));
    makeFilesAfterCombine(result.compilation.id);
    res.json({ success: true, message: 'Yearly Current Affairs combined. It is waiting for approval.', data: result });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// BLOGS
// ── Digital Student ID Card ─────────────────────────────────────────────────
// Card details for the logged-in student (eligible once they have a paid program)
app.get('/api/id-card/me', authenticate, async (req: AuthRequest, res) => {
  try {
    const data = await getIdCardData(req.user!.userId);
    if (!data) return res.status(404).json({ success: false, error: 'User not found.' });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// The card itself as a PNG (Design 2)
app.get('/api/id-card/me.png', authenticate, async (req: AuthRequest, res) => {
  try {
    const data = await getIdCardData(req.user!.userId);
    if (!data) return res.status(404).json({ success: false, error: 'User not found.' });
    if (!data.eligible) return res.status(403).json({ success: false, error: 'ID card is issued after your first paid enrollment.' });
    const theme = req.query.theme === 'light' ? 'light' : 'dark';
    // Vertical card by default; ?layout=landscape still gives the horizontal one
    const png = req.query.layout === 'landscape' ? await renderIdCardPng(data, theme) : await renderIdCardPortraitPng(data, theme);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `inline; filename="FinalAttempt-ID-${data.rollNumber || 'card'}.png"`);
    res.send(png);
  } catch (err: any) {
    console.error('[IdCard] render failed:', err?.message || err);
    res.status(500).json({ success: false, error: 'Could not create the ID card.' });
  }
});

// ── Payment receipts ────────────────────────────────────────────────────────
app.get('/api/receipts/my', authenticate, async (req: AuthRequest, res) => {
  try {
    const list = await listReceiptsForUser(req.user!.userId);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data: list.map(r => ({ receiptNumber: r.receiptNumber, orderId: r.orderId, itemId: r.itemId, itemTitle: r.itemTitle, amountPaise: r.amountPaise, paidAt: r.paidAt, kind: r.kind, status: r.status, method: r.method, installmentNos: r.meta?.installmentNos || [] })) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Own receipt only, as PDF or PNG
app.get('/api/receipts/:receiptNumber.:ext(pdf|png)', authenticate, async (req: AuthRequest, res) => {
  try {
    const r = await getReceiptForUser(req.user!.userId, String(req.params.receiptNumber));
    if (!r) return res.status(404).json({ success: false, error: 'Receipt not found.' });
    const png = await renderReceiptPng(await receiptView(r));
    const isPdf = req.params.ext === 'pdf';
    res.setHeader('Content-Type', isPdf ? 'application/pdf' : 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${r.receiptNumber}.${isPdf ? 'pdf' : 'png'}"`);
    res.send(isPdf ? await pngToPdf(png) : png);
  } catch (err: any) {
    console.error('[Receipt] download failed:', err?.message || err);
    res.status(500).json({ success: false, error: 'Could not create the receipt.' });
  }
});

// Admin: list / search receipts
app.get('/api/admin/receipts', authenticate, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const data = await listReceiptsForAdmin(String(req.query.q || ''), Number(req.query.limit) || 100, String(req.query.kind || ''));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: open / download any receipt
app.get('/api/admin/receipts/:receiptNumber.:ext(pdf|png)', authenticate, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const r = await getReceiptByNumber(String(req.params.receiptNumber));
    if (!r) return res.status(404).json({ success: false, error: 'Receipt not found.' });
    const png = await renderReceiptPng(await receiptView(r));
    const isPdf = req.params.ext === 'pdf';
    res.setHeader('Content-Type', isPdf ? 'application/pdf' : 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `${req.query.download ? 'attachment' : 'inline'}; filename="${r.receiptNumber}.${isPdf ? 'pdf' : 'png'}"`);
    res.send(isPdf ? await pngToPdf(png) : png);
  } catch (err: any) {
    console.error('[Receipt] admin download failed:', err?.message || err);
    res.status(500).json({ success: false, error: 'Could not create the receipt.' });
  }
});

// Admin: send a receipt email again
app.post('/api/admin/receipts/:receiptNumber/resend', authenticate, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const result = await resendReceiptEmail(String(req.params.receiptNumber));
    if (result === 'not_found') return res.status(404).json({ success: false, error: 'Receipt not found.' });
    if (result !== 'sent') return res.status(502).json({ success: false, error: result });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// What the QR opens. Looked up by the card's secret token only — a roll number is not enough,
// so nobody can walk through students by guessing sequential roll numbers.
app.get('/api/id-card/verify/:token', async (req, res) => {
  try {
    const result = await verifyByToken(String(req.params.token || ''));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (!result) return res.status(404).json({ success: false, error: 'This ID card could not be verified.' });
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/blogs', async (req, res) => {
  try {
    const targetLang = getTargetLang(req);
    // Only an explicit request from a logged-in team member lists drafts and every language, so a
    // public page opened by an admin never caches the admin's version
    const isAdmin = req.query.includeDrafts === 'true' && isStaffRequest(req);
    const targetFilter = req.query.target === 'hindi' || req.query.target === 'english' ? req.query.target : undefined;
    const cacheKey = `blogs:list:${targetLang}:${targetFilter || 'all'}`;
    // ?lite=1: cards only, without the article bodies (the full list is most of a megabyte); a short blurb
    // stands in where a post has none
    const lite = !isAdmin && (req.query.lite === '1' || req.query.lite === 'true');
    const BODY_KEYS = ['content', 'content_hi', 'content_en'];
    const textOf = (html: unknown) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    const shape = (list: any) => !lite || !Array.isArray(list) ? list : list.map((b: any) => {
      const o: any = {};
      for (const [k, v] of Object.entries(b || {})) if (!BODY_KEYS.includes(k)) o[k] = v;
      if (!o.blurb) o.blurb = textOf(b.content).slice(0, 280);
      if (!o.blurb_hi && b.content_hi) o.blurb_hi = textOf(b.content_hi).slice(0, 280);
      return o;
    });
    
    if (!isAdmin) {
      const cached = memoryCache.get(cacheKey);
      if (cached) {
        res.setHeader('Vary', 'Accept-Language, x-locale, Cookie');
        res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
        return res.json(shape(cached));
      }
    }

    let list = await db.getBlogs();
    if (isAdmin) {
      res.setHeader('Cache-Control', 'no-store');
      return res.json(list);
    }

    if (!isAdmin && Array.isArray(list)) {
      list = list.filter((b: any) => {
        if (String(b.status || 'published').toLowerCase() === 'draft') return false;
        const target = b.publish_target || b.publishTarget || 'both';
        if (targetFilter) {
          if (targetFilter === 'hindi') return target === 'hindi' || target === 'both';
          if (targetFilter === 'english') return target === 'english' || target === 'both';
        }
        if (target === 'both') return true;
        if (target === 'english' && targetLang === 'en') return true;
        if (target === 'hindi' && targetLang === 'hi') return true;
        return false;
      });
    }

    res.setHeader('Vary', 'Accept-Language, x-locale, Cookie');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');

    if (targetLang === 'hi' && Array.isArray(list) && list.length > 0) {
      const localized = await ContentLocalizer.localizeEntityList(
        'blog',
        list,
        ['title', 'blurb', 'excerpt', 'category', 'content'],
        targetLang,
        ['content']
      );
      if (!isAdmin) memoryCache.set(cacheKey, localized, 300, 'blogs');
      return res.json(shape(localized));
    }

    if (!isAdmin) memoryCache.set(cacheKey, list, 300, 'blogs');
    res.json(shape(list));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/blogs/:id', async (req, res) => {
  try {
    const idOrSlug = req.params.id;
    const targetLang = getTargetLang(req);
    const cacheKey = `blogs:detail:${idOrSlug}:${targetLang}`;
    const cached = memoryCache.get(cacheKey);
    if (cached) {
      res.setHeader('Vary', 'Accept-Language, x-locale, Cookie');
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
      return res.json(cached);
    }

    const list = await db.getBlogs();
    const item = list.find((b: any) => String(b.id) === idOrSlug || b.slug === idOrSlug);
    if (!item || String(item.status || 'published').toLowerCase() === 'draft') {
      return res.status(404).json({ error: 'Blog post not found' });
    }
    res.setHeader('Vary', 'Accept-Language, x-locale, Cookie');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');

    if (targetLang === 'hi') {
      const localized = await ContentLocalizer.localizeEntity(
        'blog',
        item,
        ['title', 'blurb', 'excerpt', 'category', 'content'],
        targetLang,
        ['content']
      );
      memoryCache.set(cacheKey, localized, 300, 'blogs');
      return res.json(localized);
    }
    memoryCache.set(cacheKey, item, 300, 'blogs');
    res.json(item);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/blogs', authenticate, requireContentManager, async (req, res) => {
  try {
    const item = await db.createBlog(req.body);
    memoryCache.invalidateTag('blogs');
    ContentLocalizer.clearCache('blog');
    res.json(item);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/blogs/:id', authenticate, requireContentManager, async (req, res) => {
  try {
    const ok = await db.updateBlog(String(req.params.id), req.body);
    memoryCache.invalidateTag('blogs');
    ContentLocalizer.clearCache('blog');
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/blogs/:id', authenticate, requireContentManager, async (req, res) => {
  try {
    const ok = await db.deleteBlog(String(req.params.id));
    memoryCache.invalidateTag('blogs');
    ContentLocalizer.clearCache('blog');
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// RESOURCES
app.get('/api/resources', async (req, res) => {
  try {
    const list = await db.getResources();
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/resources', authenticate, requireContentManager, async (req, res) => {
  try {
    const item = await db.createResource(req.body);
    res.json(item);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/resources/:id', authenticate, requireContentManager, async (req, res) => {
  try {
    const ok = await db.updateResource(String(req.params.id), req.body);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/resources/:id', authenticate, requireContentManager, async (req, res) => {
  try {
    const ok = await db.deleteResource(String(req.params.id));
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// STUDENT PROGRESS
app.get('/api/student/progress/:studentId', async (req, res) => {
  try {
    const list = await db.getStudentProgress(req.params.studentId);
    res.json(list);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/student/progress', async (req, res) => {
  const { studentId, courseId, lessonId, completed } = req.body;
  try {
    const ok = await db.saveStudentProgress(studentId, courseId, lessonId, completed);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// (Custom pages CMS handlers consolidated above)






// Create HTTP and Socket.io Servers
const httpServer = createServer(app);
const io = new Server(httpServer, {
  transports: ['websocket', 'polling'],
  cors: {
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        console.warn(`[Socket CORS Blocked] Origin: ${origin}`);
        callback(null, false);
      }
    },
    credentials: true
  }
});

app.set('io', io); // the chat REST routes announce their changes on it

// Chat needs a login. The token decides who is speaking: ids, names and roles sent by the browser do not count.
io.use((socket, next) => {
  try {
    socket.data.user = verifyAccessToken(String(socket.handshake.auth?.token || ''));
    next();
  } catch {
    next(new Error('AUTH_REQUIRED'));
  }
});

io.on('connection', (socket) => {
  const user: TokenPayload = socket.data.user;
  console.log(`[Socket] Client connected: ${socket.id}`);

  /** Runs a chat action; a failure is logged and never takes the server down. */
  const handle = (event: string, action: (data: any) => unknown) => {
    socket.on(event, async (data: any) => {
      try {
        await action(data);
      } catch (err) {
        console.error(`[Socket] ${event} failed:`, err);
      }
    });
  };

  handle('join_room', (roomId) => {
    if (canUseRoom(user, roomId)) return socket.join(roomId);
  });

  // Admins receive the messages of every room
  handle('admin_join_all', () => {
    if (isChatAdmin(user)) return socket.join(ADMIN_WATCHERS_ROOM);
  });

  handle('send_message', async (data) => {
    const result = await sendMessage(io, user, data);
    if (result.ok) return;
    if (result.status === 423) socket.emit('user_blocked_error', { message: result.error });
    else socket.emit('chat_error', { message: result.error });
  });

  // The website edits and deletes over REST; the mobile app uses these
  handle('edit_message', (data) => editMessage(io, user, data?.messageId, data?.newMessageText));
  handle('delete_message', (data) => deleteMessage(io, user, data?.messageId));

  socket.on('disconnect', () => {
    console.log(`[Socket] Client disconnected: ${socket.id}`);
  });
});

httpServer.listen(PORT, () => {
  console.log(`Unified Backend Server listening on port ${PORT}`);
  console.log(`Auth routes: POST /api/auth/register | /api/auth/login | /api/auth/refresh`);
  console.log(`LMS  routes: GET  /api/lms/courses   | /api/lms/enrollments/me`);
  console.log(`Real-Time Mentorship Socket.io Server active.`);

  // Verify Zoho SMTP email connection at startup
  verifyEmailConnection();

  // Installment reminders + suspension (INSTALLMENT_CRON=on on the server only)
  startInstallmentCron();

  const THIRTY_MINUTES_MS = 30 * 60 * 1000;
  setInterval(async () => {
    console.log('[YouTube Scheduler] Running automatic background channel sync...');
    try {
      await syncYouTubeChannel();
    } catch (e: any) {
      console.error('[YouTube Scheduler] Background sync error:', e.message);
    }
  }, THIRTY_MINUTES_MS);

  // Run initial sync 5 seconds after startup to ensure fresh data
  setTimeout(async () => {
    console.log('[YouTube Scheduler] Initial background channel sync trigger...');
    try {
      await syncYouTubeChannel();
    } catch (e: any) {
      console.error('[YouTube Scheduler] Initial sync error:', e.message);
    }
  }, 5000);

  // ── Automatic Daily Quiz ──────────────────────────────────────────────────
  // Every 30 minutes, make sure today's (IST) daily quiz exists; it is built from that day's
  // published current affairs. Idempotent: skips dates that already have a quiz.
  // Set DAILY_QUIZ_AUTOGEN=off to disable (e.g. a local backend pointed at the live database).
  if (String(process.env.DAILY_QUIZ_AUTOGEN || '').toLowerCase() !== 'off') {
    const runDailyQuizAutogen = async () => {
      try {
        const result = await dailyQuizAgent.ensureDailyQuiz();
        if (result.status !== 'exists') console.log('[DailyQuiz Scheduler]', JSON.stringify(result));
      } catch (e: any) {
        console.error('[DailyQuiz Scheduler] error:', e?.message || e);
      }
    };
    setTimeout(runDailyQuizAutogen, 60 * 1000);
    setInterval(runDailyQuizAutogen, THIRTY_MINUTES_MS);
  }

  // ── Topic quizzes ─────────────────────────────────────────────────────────
  // Every 30 minutes, write a quiz for the newest current-affairs articles that have none, then a few older ones.
  // Set TOPIC_QUIZ_AUTOGEN=off to disable (e.g. a local backend pointed at the live database).
  if (String(process.env.TOPIC_QUIZ_AUTOGEN || '').toLowerCase() !== 'off') {
    setTimeout(() => topicQuizAgent.kick(), 5 * 60 * 1000);
    setInterval(() => topicQuizAgent.kick(), THIRTY_MINUTES_MS);
  }

  // ── Daily "Places in News" ────────────────────────────────────────────────
  // Every 30 minutes from 9 am IST: once today's edition has articles, add one "Place in News" DRAFT
  // (physical map + Wikipedia-checked facts) if it has none. Admin reviews and publishes it.
  // Set PLACE_IN_NEWS_AUTOGEN=off to disable (e.g. a local backend pointed at the live database).
  if (String(process.env.PLACE_IN_NEWS_AUTOGEN || '').toLowerCase() !== 'off') {
    const runPlaceInNews = async () => {
      const hourIst = Number(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }));
      if (hourIst < 9) return;
      try {
        const result = await autoNewsAgent.ensureDailyPlaceInNews();
        if (result.status === 'created') memoryCache.invalidateTag('current_affairs');
        if (!['exists', 'no-edition'].includes(result.status)) console.log('[PlacesInNews Scheduler]', JSON.stringify(result));
      } catch (e: any) {
        console.error('[PlacesInNews Scheduler] error:', e?.message || e);
      }
    };
    setTimeout(runPlaceInNews, 3 * 60 * 1000);
    setInterval(runPlaceInNews, THIRTY_MINUTES_MS);
  }

  // ── Hindi Translation Warm-Up Engine ──────────────────────────────────────
  // Pre-translates all dynamic current affairs articles and blogs into Hindi
  // in the background so first-user requests get instant cached responses.
  async function warmUpHindiTranslations() {
    console.log('[TranslationWarmUp] Starting Hindi pre-translation warm-up...');
    try {
      // 1. Warm up dynamic current affairs editions & articles
      const editions = await db.getDynamicCurrentAffairsEditions(false);
      if (Array.isArray(editions) && editions.length > 0) {
        let totalArticles = 0;
        for (const ed of editions) {
          if (Array.isArray(ed.articles) && ed.articles.length > 0) {
            totalArticles += ed.articles.length;
            // Warm article list metadata (title, summary)
            await ContentLocalizer.localizeEntityList(
              'current_affair_article',
              ed.articles,
              ['title', 'summary'],
              'hi',
              ['summary']
            );
            // Warm full article content
            for (const art of ed.articles) {
              if (art.slug) {
                try {
                  const fullArt = await db.getDynamicCurrentAffairArticle(art.slug, false);
                  if (fullArt) {
                    await ContentLocalizer.localizeEntity(
                      'current_affair_article',
                      fullArt,
                      ['title', 'summary', 'content', 'whyInNews', 'context', 'background', 'keyHighlights', 'importantFacts', 'examRelevance', 'previousContext', 'wayForward', 'keyTakeaways'],
                      'hi',
                      ['content', 'summary', 'whyInNews', 'context', 'background', 'keyHighlights', 'importantFacts', 'examRelevance', 'previousContext', 'wayForward', 'keyTakeaways']
                    );
                  }
                } catch (_) {}
              }
            }
          }
        }
        console.log(`[TranslationWarmUp] Successfully warmed ${editions.length} editions (${totalArticles} articles) in Hindi.`);
      }
    } catch (err: any) {
      console.error('[TranslationWarmUp] Warm-up error:', err.message || err);
    }

    try {
      // 2. Warm up weekly/monthly/yearly compilations
      const compilations = await db.getCompilations();
      if (Array.isArray(compilations) && compilations.length > 0) {
        let compilationArticlesCount = 0;
        await ContentLocalizer.localizeEntityList(
          'current_affairs_compilation',
          compilations,
          ['title', 'summary'],
          'hi',
          ['summary']
        );
        // Pre-translate compilation articles
        await Promise.all(compilations.map(async (c: any) => {
          if (c && c.key) {
            const compDetail: any = await db.getCompilationByKey(c.key);
            if (compDetail && Array.isArray(compDetail.articles) && compDetail.articles.length > 0) {
              compilationArticlesCount += compDetail.articles.length;
              await ContentLocalizer.localizeEntityList(
                'current_affair_article',
                compDetail.articles,
                ['title', 'summary', 'content', 'whyInNews', 'context', 'background', 'keyHighlights', 'importantFacts', 'examRelevance', 'previousContext', 'wayForward', 'keyTakeaways'],
                'hi',
                ['content', 'summary', 'whyInNews', 'context', 'background', 'keyHighlights', 'importantFacts', 'examRelevance', 'previousContext', 'wayForward', 'keyTakeaways']
              );
            }
          }
        }));
        console.log(`[TranslationWarmUp] Successfully warmed ${compilations.length} compilations (${compilationArticlesCount} compilation articles) in Hindi.`);
      } else {
        console.log(`[TranslationWarmUp] 0 compilations found to warm.`);
      }
    } catch (err: any) {
      console.error('[TranslationWarmUp] Compilations warm-up error:', err.message || err);
    }

    try {
      // 3. Warm up blogs
      const blogs = await db.getBlogs();
      if (Array.isArray(blogs) && blogs.length > 0) {
        await ContentLocalizer.localizeEntityList(
          'blog',
          blogs,
          ['title', 'blurb', 'excerpt', 'category'],
          'hi',
          []
        );
        // Warm full blog content in parallel
        await Promise.all(blogs.map(async (blog) => {
          try {
            await ContentLocalizer.localizeEntityList(
              'blog',
              [blog],
              ['content'],
              'hi',
              ['content']
            );
          } catch (_) {}
        }));
        console.log(`[TranslationWarmUp] Successfully warmed ${blogs.length} blogs in Hindi.`);
      }
    } catch (err: any) {
      console.error('[TranslationWarmUp] Blog warm-up error:', err.message || err);
    }

    try {
      // 4. Warm up courses
      const courses = await lmsDB.getCourses();
      if (Array.isArray(courses) && courses.length > 0) {
        await ContentLocalizer.localizeEntityList(
          'course',
          courses,
          ['title', 'description', 'duration', 'fee'],
          'hi',
          ['description']
        );
        console.log(`[TranslationWarmUp] Successfully warmed ${courses.length} courses in Hindi.`);
      }
    } catch (err: any) {
      console.error('[TranslationWarmUp] Courses warm-up error:', err.message || err);
    }

    try {
      // 5. Warm up test series and exam hierarchy
      const exams = await db.getExamsHierarchy(true);
      if (Array.isArray(exams) && exams.length > 0) {
        await ContentLocalizer.localizeEntityList(
          'exam',
          exams,
          ['name', 'description'],
          'hi',
          ['description']
        );
        const allSeries: any[] = [];
        exams.forEach((ex: any) => {
          if (Array.isArray(ex.testSeries)) {
            allSeries.push(...ex.testSeries);
          }
        });
        if (allSeries.length > 0) {
          await ContentLocalizer.localizeEntityList(
            'test_series',
            allSeries,
            ['title', 'description', 'category', 'duration'],
            'hi',
            ['description']
          );
        }
        console.log(`[TranslationWarmUp] Successfully warmed ${exams.length} exams & ${allSeries.length} test series in Hindi.`);
      }
    } catch (err: any) {
      console.error('[TranslationWarmUp] Test Series warm-up error:', err.message || err);
    }

    try {
      // 6. Warm up resources & downloads
      const resources = await db.getResources();
      if (Array.isArray(resources) && resources.length > 0) {
        await ContentLocalizer.localizeEntityList(
          'resource',
          resources,
          ['title', 'category', 'subcategory'],
          'hi',
          []
        );
        console.log(`[TranslationWarmUp] Successfully warmed ${resources.length} resources in Hindi.`);
      }
    } catch (err: any) {
      console.error('[TranslationWarmUp] Resource warm-up error:', err.message || err);
    }

    try {
      // 7. Warm up faculty & mentors
      const faculty = await db.getFaculty();
      if (Array.isArray(faculty) && faculty.length > 0) {
        await ContentLocalizer.localizeEntityList(
          'faculty',
          faculty,
          ['name', 'role', 'bio', 'experience'],
          'hi',
          ['bio']
        );
        console.log(`[TranslationWarmUp] Successfully warmed ${faculty.length} faculty profiles in Hindi.`);
      }
    } catch (err: any) {
      console.error('[TranslationWarmUp] Faculty warm-up error:', err.message || err);
    }

    try {
      // 8. Warm up custom landing pages
      const customPages = await db.getCustomPages();
      if (Array.isArray(customPages) && customPages.length > 0) {
        await ContentLocalizer.localizeEntityList(
          'custom_page',
          customPages,
          ['title', 'content', 'metaTitle', 'metaDescription'],
          'hi',
          ['content']
        );
        console.log(`[TranslationWarmUp] Successfully warmed ${customPages.length} custom pages in Hindi.`);
      }
    } catch (err: any) {
      console.error('[TranslationWarmUp] Custom Pages warm-up error:', err.message || err);
    }
  }

  // Translation warm-up engine disabled as translations for Current Affairs, Test Series, and Blogs are authored manually.
  console.log('[TranslationWarmUp] Automatic machine translation engine disabled (Manual Translation Mode active).');
});
