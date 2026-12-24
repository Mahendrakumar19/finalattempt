/**
 * Orbit360 compilation PDFs: drafts, publishing and the automatic draft job.
 * A new file is a draft in the private bucket until an admin publishes it.
 */
import crypto from 'crypto';
import { db, mysqlPool, DynamicCurrentAffairArticle } from '../db';
import { ContentLocalizer } from './contentLocalizer';
import { minioStorage } from './minioStorage';
import { memoryCache } from './cacheService';
import { sectionOf, gsPaperOf, isStateCategory } from './orbitShape';
import { PdfLang, PDF_LANGS, Story, bookHtml, renderPdf, printableHtml, plain, esc } from './orbitPdfRender';

export { PDF_LANGS };
export type { PdfLang };

/** Stories of a compilation in the book's language. Hindi uses the authored Hindi text; no machine translation. */
async function storiesFor(lang: PdfLang, articles: DynamicCurrentAffairArticle[], dateOf: Map<string, string>): Promise<Story[]> {
  const localized = await ContentLocalizer.localizeEntityList('current_affair_article', articles, ['title', 'summary', 'content'], lang, ['summary', 'content']);
  return localized.map((a: any, i: number) => {
    const src = articles[i] as any;
    const englishOnly = lang === 'hi' && !String(src.title_hi || '').trim();
    const content = a.content || a.keyHighlights || '';
    return {
      id: String(a.id),
      title: plain(a.title),
      summary: plain(a.summary),
      body: printableHtml(/<[a-z]/i.test(content) ? content : `<p>${esc(content).replace(/\n+/g, '</p><p>')}</p>`),
      section: sectionOf(a),
      state: isStateCategory(a.category) ? String(a.category).toUpperCase() : '',
      gs: gsPaperOf(a),
      date: dateOf.get(a.id) || String(a.publishedDate || '').slice(0, 10),
      englishOnly,
    };
  });
}

let busy: Promise<unknown> = Promise.resolve();
/** One book at a time on this server: a yearly book is heavy. */
function serially<T>(job: () => Promise<T>): Promise<T> {
  const next = busy.then(job, job);
  busy = next.catch(() => {});
  return next;
}

// ─────────────────────────── Drafts, publishing ──────────────────────────────

export class PdfError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

async function q(sql: string, params: any[] = []): Promise<any[]> {
  if (!mysqlPool) throw new PdfError('The database is not connected.', 503);
  try {
    const [rows] = await mysqlPool.query(sql, params);
    return rows as any[];
  } catch (e: any) {
    if (e?.code === 'ER_NO_SUCH_TABLE') throw new PdfError('Run the Orbit360 migration first (table orbit_compilation_pdfs is missing).', 503);
    throw e;
  }
}

function needStorage() {
  if (!minioStorage.isEnabled()) throw new PdfError('File storage (MinIO) is switched off on this server, so PDFs cannot be saved.', 503);
}

export async function listPdfRows(): Promise<any[]> {
  return q('SELECT * FROM orbit_compilation_pdfs');
}

/** Published PDF links by compilation id, for the public pages. Missing table means no PDFs yet. */
export async function publishedPdfUrls(): Promise<Map<string, { en?: string; hi?: string }>> {
  const map = new Map<string, { en?: string; hi?: string }>();
  if (!mysqlPool) return map;
  try {
    const [rows]: any = await mysqlPool.query('SELECT compilation_id, lang, public_url FROM orbit_compilation_pdfs WHERE public_url IS NOT NULL');
    for (const r of rows) map.set(r.compilation_id, { ...(map.get(r.compilation_id) || {}), [r.lang]: r.public_url });
  } catch (e: any) {
    if (e?.code !== 'ER_NO_SUCH_TABLE') console.error('[OrbitPdf] publishedPdfUrls:', e?.message || e);
  }
  return map;
}

const slugPart = (s: string) => String(s).toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 40);

/**
 * Makes a new draft for one compilation and language. The live PDF, if any, stays live until the draft is published.
 * The checks run before this returns; with wait false the book itself is made in the background
 * (a yearly book takes minutes, longer than a proxy keeps a request open).
 */
export async function generateDraft(compilationId: string, lang: PdfLang, wait = true): Promise<void> {
  needStorage();
  const full = await db.getCompilationWithArticles(compilationId);
  if (!full || (full as any).publishStatus !== 'PUBLISHED') throw new PdfError('Only a published compilation can get a PDF.', 404);
  const [current] = await q('SELECT status, generated_at FROM orbit_compilation_pdfs WHERE compilation_id = ? AND lang = ?', [full.id, lang]);
  if (current?.status === 'GENERATING' && !stuck(current)) throw new PdfError('This PDF is already being made. Wait for it to finish.', 409);
  await q(
    `INSERT INTO orbit_compilation_pdfs (compilation_id, lang, status, error, generated_at) VALUES (?, ?, 'GENERATING', NULL, NOW(3))
     ON DUPLICATE KEY UPDATE status = 'GENERATING', error = NULL, generated_at = NOW(3)`, [full.id, lang]);
  const job = make(full, lang);
  if (wait) return job;
  job.catch(e => console.error(`[OrbitPdf] draft ${full.periodKey}/${lang} failed:`, e?.message || e));
}

/** A job that has run for over an hour died with its server. */
const stuck = (r: any) => r?.status === 'GENERATING' && (!r.generated_at || Date.now() - new Date(r.generated_at).getTime() > 3600 * 1000);

async function make(full: any, lang: PdfLang): Promise<void> {
  try {
    await serially(async () => {
      const editions = await db.getDynamicCurrentAffairsEditions(false);
      const dateOf = new Map<string, string>();
      for (const ed of editions) for (const a of ed.articles || []) dateOf.set(a.id, String(ed.publishDate).slice(0, 10));
      const stories = await storiesFor(lang, full.articles, dateOf);
      const { buffer, pages } = await renderPdf(bookHtml(lang, full as any, stories), lang);
      const key = `orbit360/pdf-drafts/${slugPart(full.type)}-${slugPart(full.periodKey)}-${lang}-${Date.now()}.pdf`;
      await minioStorage.uploadBuffer(key, buffer, 'application/pdf', true);
      const [old] = await q('SELECT draft_key FROM orbit_compilation_pdfs WHERE compilation_id = ? AND lang = ?', [full.id, lang]);
      await q(
        `UPDATE orbit_compilation_pdfs SET status = 'DRAFT', draft_key = ?, pages = ?, bytes = ?, article_count = ?, english_only = ?, source_updated_at = ?, generated_at = NOW(3), error = NULL
         WHERE compilation_id = ? AND lang = ?`,
        [key, pages, buffer.length, stories.length, stories.filter(x => x.englishOnly).length, String((full as any).updatedAt || ''), full.id, lang]);
      if (old?.draft_key && old.draft_key !== key) minioStorage.deleteObject(old.draft_key, true).catch(() => {});
    });
  } catch (e: any) {
    await q(`UPDATE orbit_compilation_pdfs SET status = 'FAILED', error = ? WHERE compilation_id = ? AND lang = ?`,
      [String(e?.message || e).slice(0, 1000), full.id, lang]).catch(() => {});
    throw e;
  }
}

async function streamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of stream as any) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  return Buffer.concat(chunks);
}

export async function draftFile(compilationId: string, lang: PdfLang): Promise<Buffer> {
  needStorage();
  const [row] = await q('SELECT draft_key FROM orbit_compilation_pdfs WHERE compilation_id = ? AND lang = ?', [compilationId, lang]);
  if (!row?.draft_key) throw new PdfError('There is no draft for this PDF yet.', 404);
  return streamToBuffer(await minioStorage.getObject(row.draft_key, true));
}

/** Copies the reviewed draft to the public bucket under a new name (so old copies in caches are not mistaken for it). */
export async function publishDraft(compilationId: string, lang: PdfLang, adminId: string): Promise<string> {
  needStorage();
  const [row] = await q('SELECT * FROM orbit_compilation_pdfs WHERE compilation_id = ? AND lang = ?', [compilationId, lang]);
  if (!row?.draft_key || !['DRAFT', 'PUBLISHED'].includes(row.status)) throw new PdfError('Make a draft first, and check it, before publishing.', 409);
  const comp = await db.getCompilationByKey(compilationId);
  if (!comp) throw new PdfError('Compilation not found.', 404);
  const buffer = await streamToBuffer(await minioStorage.getObject(row.draft_key, true));
  const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 10);
  const key = `orbit360/pdfs/orbit360-${slugPart(comp.type)}-${slugPart(comp.periodKey)}-${lang}-${hash}.pdf`;
  const { url } = await minioStorage.uploadBuffer(key, buffer, 'application/pdf', false);
  await q(`UPDATE orbit_compilation_pdfs SET status = 'PUBLISHED', public_url = ?, published_at = NOW(3), published_by = ? WHERE compilation_id = ? AND lang = ?`,
    [url, adminId, compilationId, lang]);
  memoryCache.invalidateTag('current_affairs');
  return url;
}

export async function unpublish(compilationId: string, lang: PdfLang): Promise<void> {
  await q(`UPDATE orbit_compilation_pdfs SET public_url = NULL, status = IF(draft_key IS NULL, 'FAILED', 'DRAFT') WHERE compilation_id = ? AND lang = ?`, [compilationId, lang]);
  memoryCache.invalidateTag('current_affairs');
}

// ─────────────────────────── Automatic drafts ────────────────────────────────

/** New or changed published compilations get a fresh draft. Publishing stays a person's decision. */
export async function makeMissingDrafts(): Promise<number> {
  if (!minioStorage.isEnabled() || !mysqlPool) return 0;
  const rows = await listPdfRows().catch(() => null);
  if (!rows) return 0;
  const byKey = new Map<string, any>(rows.map(r => [`${r.compilation_id}:${r.lang}`, r]));
  const comps = (await db.getCompilations()).filter((c: any) => c.publishStatus === 'PUBLISHED');
  let made = 0;
  for (const c of comps) {
    for (const lang of PDF_LANGS) {
      const r = byKey.get(`${c.id}:${lang}`);
      const stale = !r || stuck(r) || (r.status !== 'GENERATING' && r.source_updated_at !== String(c.updatedAt || ''));
      const failedRecently = r?.status === 'FAILED' && r.generated_at && Date.now() - new Date(r.generated_at).getTime() < 24 * 3600 * 1000;
      if (!stale || failedRecently) continue;
      try { await generateDraft(c.id, lang); made++; } catch (e: any) { console.error(`[OrbitPdf] draft ${c.periodKey}/${lang} failed:`, e?.message || e); }
    }
  }
  return made;
}

export function startOrbitPdfCron() {
  if (String(process.env.ORBIT_PDF_CRON || '').toLowerCase() !== 'on') {
    console.log('[OrbitPdf] automatic drafts off (set ORBIT_PDF_CRON=on on the server to enable)');
    return;
  }
  const run = async () => {
    if (!mysqlPool) return;
    // One server at a time across processes
    const conn = await mysqlPool.getConnection();
    try {
      const [[lock]]: any = await conn.query("SELECT GET_LOCK('orbit_pdf_cron', 0) AS got");
      if (!lock?.got) return;
      try {
        const n = await makeMissingDrafts();
        if (n) console.log(`[OrbitPdf] made ${n} new draft PDF(s) for review`);
      } finally {
        await conn.query("SELECT RELEASE_LOCK('orbit_pdf_cron')");
      }
    } catch (e: any) {
      console.error('[OrbitPdf] cron error:', e?.message || e);
    } finally {
      conn.release();
    }
  };
  setTimeout(run, 5 * 60 * 1000);
  setInterval(run, 6 * 60 * 60 * 1000);
  console.log('[OrbitPdf] automatic drafts on: checks every 6 hours');
}
