/**
 * Review and approval of weekly, monthly and yearly compilations, separately for Final Attempt and Orbit360.
 *
 * Combining makes a version that waits for review. Each site has its own PDF per language: made here, or uploaded
 * by an admin. Both get the site's watermark and stay private until an admin approves that site. Approving copies
 * the PDFs to public storage and freezes what the site shows (a release snapshot in db.ts), so combining again
 * later changes nothing for readers until the new version is approved too.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { db, mysqlPool, PERSISTENT_DIR, COMPILATION_SITES, CompilationSite, CurrentAffairCompilation, DynamicCurrentAffairArticle } from '../db';
import { ContentLocalizer } from './contentLocalizer';
import { minioStorage } from './minioStorage';
import { memoryCache } from './cacheService';
import { sectionOf, gsPaperOf, isStateCategory } from './orbitShape';
import { PdfLang, PDF_LANGS, Story, bookHtml, renderPdf, printableHtml, plain, esc } from './compilationPdfRender';
import { compilationDocx } from './compilationWord';
import { PdfReadError, watermarkPdf } from './pdfWatermark';

export class ReviewError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

type FileRow = {
  compilation_id: string; site: CompilationSite; lang: PdfLang; source: 'SYSTEM' | 'UPLOAD'; status: 'GENERATING' | 'READY' | 'FAILED';
  job_id: string | null; file_id: string | null; file_name: string | null; draft_key: string | null; public_url: string | null;
  pages: number | null; bytes: number | null; english_only: number | null; source_updated_at: string | null; error: string | null;
  started_at: Date | null; made_at: Date | null; live_file_id: string | null; live_at: Date | null;
};
export type PdfLinks = Partial<Record<PdfLang, string>>;

async function q<T = any>(sql: string, params: any[] = []): Promise<T> {
  if (!mysqlPool) throw new ReviewError('The database is not connected.', 503);
  const [rows] = await mysqlPool.query(sql, params);
  return rows as T;
}

const getFile = async (id: string, site: CompilationSite, lang: PdfLang) =>
  (await q<FileRow[]>('SELECT * FROM current_affair_compilation_files WHERE compilation_id = ? AND site = ? AND lang = ?', [id, site, lang]))[0];

async function getCompilation(id: string): Promise<CurrentAffairCompilation> {
  const c = (await db.getCompilations()).find(x => x.id === id);
  if (!c) throw new ReviewError('Compilation not found.', 404);
  return c;
}

/** Approved PDF links of one site, by compilation id. */
export async function livePdfLinks(site: CompilationSite): Promise<Map<string, PdfLinks>> {
  const map = new Map<string, PdfLinks>();
  if (!mysqlPool) return map;
  await db.getCompilationReleases(); // makes the tables on a server that does not have them yet
  const rows = await q<FileRow[]>('SELECT compilation_id, lang, public_url FROM current_affair_compilation_files WHERE site = ? AND public_url IS NOT NULL', [site]);
  for (const r of rows) map.set(r.compilation_id, { ...map.get(r.compilation_id), [r.lang]: r.public_url! });
  return map;
}

// ─────────────────────────── File storage ────────────────────────────────────
// MinIO when it is on; otherwise this server's own persistent disk. Drafts are never in a public place.

const DRAFT_DIR = path.join(PERSISTENT_DIR, 'compilation-drafts');
const PUBLIC_DIR = path.join(PERSISTENT_DIR, 'uploads'); // served by GET /api/files/:filename
const DISK = 'disk:';

async function saveDraft(name: string, buffer: Buffer): Promise<string> {
  if (minioStorage.isEnabled()) return (await minioStorage.uploadBuffer(`compilations/drafts/${name}`, buffer, 'application/pdf', true)).key;
  await fs.promises.mkdir(DRAFT_DIR, { recursive: true });
  await fs.promises.writeFile(path.join(DRAFT_DIR, name), buffer);
  return DISK + name;
}

async function readDraft(key: string): Promise<Buffer> {
  if (key.startsWith(DISK)) return fs.promises.readFile(path.join(DRAFT_DIR, path.basename(key.slice(DISK.length))));
  const chunks: Buffer[] = [];
  for await (const c of await minioStorage.getObject(key, true) as any) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  return Buffer.concat(chunks);
}

/** Best effort: a draft nobody uses any more is only wasted space. */
function dropDraft(key: string | null | undefined) {
  if (!key) return;
  const job = key.startsWith(DISK) ? fs.promises.unlink(path.join(DRAFT_DIR, path.basename(key.slice(DISK.length)))) : minioStorage.deleteObject(key, true);
  Promise.resolve(job).catch(() => {});
}

async function savePublic(name: string, buffer: Buffer): Promise<string> {
  if (minioStorage.isEnabled()) return (await minioStorage.uploadBuffer(`compilations/${name}`, buffer, 'application/pdf', false)).url;
  await fs.promises.mkdir(PUBLIC_DIR, { recursive: true });
  await fs.promises.writeFile(path.join(PUBLIC_DIR, name), buffer);
  return `${(process.env.BACKEND_URL || 'https://finalattemptias.com').replace(/\/+$/, '')}/api/files/${name}`;
}

const fileBase = (c: { type: string; periodKey: string }, site: CompilationSite, lang: PdfLang) =>
  `${site === 'FA' ? 'final-attempt' : 'orbit360'}-${c.type}-${c.periodKey}-${lang}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-');

// ─────────────────────────── Making files ────────────────────────────────────

const HINDI = /[\u0900-\u097F]/;

/** Stories of a compilation in the book's language. Hindi uses the Hindi text the team wrote; no machine translation. */
async function storiesFor(lang: PdfLang, articles: DynamicCurrentAffairArticle[]): Promise<Story[]> {
  const dateOf = new Map<string, string>();
  for (const ed of await db.getDynamicCurrentAffairsEditions(false)) for (const a of ed.articles || []) dateOf.set(a.id, String(ed.publishDate).slice(0, 10));
  const localized = await ContentLocalizer.localizeEntityList('current_affair_article', articles, ['title', 'summary', 'content'], lang, ['summary', 'content']);
  return localized.map((a: any) => {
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
      // A story saved without Hindi has its English text copied into the Hindi fields, so look at the script
      englishOnly: lang === 'hi' && !(HINDI.test(a.title) && HINDI.test(content)),
    };
  });
}

export async function wordFile(id: string, site: CompilationSite, lang: PdfLang): Promise<{ buffer: Buffer; name: string }> {
  const c = await db.withArticles(await getCompilation(id));
  return { buffer: await compilationDocx(site, lang, c, await storiesFor(lang, c.articles)), name: `${fileBase(c, site, lang)}.docx` };
}

let busy: Promise<unknown> = Promise.resolve();
/** One book at a time on this server: a yearly book is heavy. */
function serially<T>(job: () => Promise<T>): Promise<T> {
  const next = busy.then(job, job);
  busy = next.catch(() => {});
  return next;
}

/** A job that has run for over an hour died with its server. */
const stuck = (r: FileRow) => r.status === 'GENERATING' && (!r.started_at || Date.now() - new Date(r.started_at).getTime() > 3600_000);

/** Starts making the PDF and returns at once: a yearly book takes minutes. Any live PDF stays live. */
export async function startPdf(id: string, site: CompilationSite, lang: PdfLang): Promise<void> {
  await getCompilation(id);
  const row = await getFile(id, site, lang);
  if (row?.status === 'GENERATING' && !stuck(row)) throw new ReviewError('This PDF is already being made. Wait for it to finish.', 409);
  // The job owns the row only while its id is on it: an upload or a newer job takes it over
  const job = crypto.randomUUID();
  await q(
    `INSERT INTO current_affair_compilation_files (compilation_id, site, lang, source, status, job_id, started_at) VALUES (?, ?, ?, 'SYSTEM', 'GENERATING', ?, NOW(3))
     ON DUPLICATE KEY UPDATE status = 'GENERATING', job_id = VALUES(job_id), error = NULL, started_at = NOW(3)`, [id, site, lang, job]);
  serially(() => makePdf(id, site, lang, job)).catch(async e => {
    console.error(`[Compilations] PDF ${id}/${site}/${lang} failed:`, e?.message || e);
    await q("UPDATE current_affair_compilation_files SET status = 'FAILED', error = ? WHERE compilation_id = ? AND site = ? AND lang = ? AND job_id = ?",
      [String(e?.message || e).slice(0, 1000), id, site, lang, job]).catch(() => {});
  });
}

async function makePdf(id: string, site: CompilationSite, lang: PdfLang, job: string): Promise<void> {
  if ((await getFile(id, site, lang))?.job_id !== job) return; // replaced while it waited
  const c = await db.withArticles(await getCompilation(id));
  const stories = await storiesFor(lang, c.articles);
  if (!stories.length) throw new Error('None of the articles in this compilation are published any more.');
  const { buffer, pages } = await watermarkPdf(await renderPdf(bookHtml(site, lang, c, stories), site), site);
  await storeDraft(c, site, lang, buffer, pages, { source: 'SYSTEM', fileName: null, englishOnly: stories.filter(s => s.englishOnly).length, job });
}

async function storeDraft(c: CurrentAffairCompilation, site: CompilationSite, lang: PdfLang, buffer: Buffer, pages: number,
  meta: { source: 'SYSTEM' | 'UPLOAD'; fileName: string | null; englishOnly: number | null; job: string }) {
  const fileId = crypto.randomUUID();
  const key = await saveDraft(`${fileBase(c, site, lang)}-${fileId}.pdf`, buffer);
  const old = await getFile(c.id, site, lang);
  const done: any = await q(
    `UPDATE current_affair_compilation_files SET status = 'READY', source = ?, job_id = NULL, file_id = ?, file_name = ?, draft_key = ?, pages = ?, bytes = ?,
       english_only = ?, source_updated_at = ?, error = NULL, made_at = NOW(3)
     WHERE compilation_id = ? AND site = ? AND lang = ? AND job_id = ?`,
    [meta.source, fileId, meta.fileName, key, pages, buffer.length, meta.englishOnly, c.updatedAt, c.id, site, lang, meta.job]);
  dropDraft(done.affectedRows ? old?.draft_key : key);
}

/** An admin's own PDF for one site and language. It gets the watermark and waits for approval like any other. */
export async function uploadPdf(id: string, site: CompilationSite, lang: PdfLang, input: Buffer, fileName: string): Promise<void> {
  const c = await getCompilation(id);
  let marked: { buffer: Buffer; pages: number };
  try { marked = await watermarkPdf(input, site); } catch (e) {
    if (e instanceof PdfReadError) throw new ReviewError(e.message);
    throw e;
  }
  const job = crypto.randomUUID();
  await q(
    `INSERT INTO current_affair_compilation_files (compilation_id, site, lang, source, status, job_id, started_at) VALUES (?, ?, ?, 'UPLOAD', 'GENERATING', ?, NOW(3))
     ON DUPLICATE KEY UPDATE status = 'GENERATING', job_id = VALUES(job_id), error = NULL, started_at = NOW(3)`, [id, site, lang, job]);
  try {
    await storeDraft(c, site, lang, marked.buffer, marked.pages, { source: 'UPLOAD', fileName: fileName.slice(0, 250), englishOnly: null, job });
  } catch (e: any) {
    await q("UPDATE current_affair_compilation_files SET status = 'FAILED', error = 'The uploaded file could not be stored. Upload it again.' WHERE compilation_id = ? AND site = ? AND lang = ? AND job_id = ?", [id, site, lang, job]).catch(() => {});
    throw e;
  }
}

/** After a compilation is combined: makes its PDFs for review. A PDF an admin uploaded is left alone. */
export function makeFilesAfterCombine(id: string): void {
  (async () => {
    for (const site of COMPILATION_SITES) for (const lang of PDF_LANGS) {
      if ((await getFile(id, site, lang))?.source === 'UPLOAD') continue;
      await startPdf(id, site, lang).catch(e => { if (!(e instanceof ReviewError && e.status === 409)) throw e; });
    }
  })().catch(e => console.error(`[Compilations] files after combine ${id}:`, e?.message || e));
}

export async function draftPdf(id: string, site: CompilationSite, lang: PdfLang): Promise<Buffer> {
  const row = await getFile(id, site, lang);
  if (!row?.draft_key) throw new ReviewError('There is no PDF here yet.', 404);
  return readDraft(row.draft_key);
}

// ─────────────────────────── Review list, approval ───────────────────────────

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

export async function reviewList() {
  const releases = new Map((await db.getCompilationReleases()).map(r => [`${r.compilationId}:${r.site}`, r] as const));
  const files = new Map((await q<FileRow[]>('SELECT * FROM current_affair_compilation_files')).map(r => [`${r.compilation_id}:${r.site}:${r.lang}`, r] as const));
  return (await db.getCompilations()).map(c => ({
    id: c.id, type: c.type, title: c.title, fromDate: c.fromDate, toDate: c.toDate, articleCount: c.articleCount, version: c.updatedAt,
    sites: Object.fromEntries(COMPILATION_SITES.map(site => {
      const release = releases.get(`${c.id}:${site}`);
      const live = release ? release.status === 'LIVE' : c.publishStatus === 'PUBLISHED';
      return [site, {
        live,
        // Readers of this site see an older version than the one combined last
        newVersion: live && Boolean(release) && release!.snapshot.updatedAt !== c.updatedAt,
        approvedAt: release?.status === 'LIVE' ? release.approvedAt : null,
        files: Object.fromEntries(PDF_LANGS.map(lang => {
          const f = files.get(`${c.id}:${site}:${lang}`);
          return [lang, f ? {
            fileId: f.file_id, status: stuck(f) ? 'FAILED' : f.status, source: f.source, fileName: f.file_name, pages: f.pages, bytes: f.bytes, englishOnly: f.english_only,
            error: stuck(f) ? 'The server restarted while this PDF was being made. Make it again.' : f.error,
            madeAt: iso(f.made_at), hasDraft: Boolean(f.draft_key), outdated: Boolean(f.file_id) && f.source_updated_at !== c.updatedAt,
            publicUrl: f.public_url, isLive: Boolean(f.public_url) && f.live_file_id === f.file_id,
          } : null];
        })),
      }];
    })),
  }));
}

/**
 * Makes the reviewed version live on one site. `version` and `files` name exactly what the admin was looking at,
 * so something that changed since then is never approved by accident. Languages left out get no PDF on the site.
 */
export async function approve(id: string, site: CompilationSite, version: string, files: Partial<Record<PdfLang, string>>, adminId: string): Promise<void> {
  const c = await getCompilation(id);
  if (c.updatedAt !== version) throw new ReviewError('This compilation was combined again after you opened it. Refresh and check the new version.', 409);
  const langs = PDF_LANGS.filter(l => files[l]);
  if (!langs.length) throw new ReviewError('At least one PDF must be ready before you approve.', 409);

  const urls: PdfLinks = {};
  for (const lang of langs) {
    const row = await getFile(id, site, lang);
    if (!row || row.status !== 'READY' || row.file_id !== files[lang]) throw new ReviewError('A PDF changed after you opened it. Refresh and check it again.', 409);
    if (row.source === 'SYSTEM' && row.source_updated_at !== c.updatedAt) throw new ReviewError('A PDF was made from an older version. Make it again first.', 409);
    // Already live: keep its address. Otherwise a new name, so a cached older copy is never served in its place.
    urls[lang] = row.public_url && row.live_file_id === row.file_id ? row.public_url
      : await savePublic(`${fileBase(c, site, lang)}-${row.file_id!.slice(0, 8)}.pdf`, await readDraft(row.draft_key!));
  }

  const conn = await mysqlPool!.getConnection();
  try {
    await conn.beginTransaction();
    const [[now]]: any = await conn.query('SELECT updatedAt FROM current_affair_compilations WHERE id = ? FOR UPDATE', [id]);
    if (now?.updatedAt !== version) throw new ReviewError('This compilation was combined again just now. Refresh and check the new version.', 409);
    for (const lang of PDF_LANGS) {
      if (urls[lang]) {
        await conn.query('UPDATE current_affair_compilation_files SET live_at = IF(live_file_id <=> ? AND public_url IS NOT NULL, live_at, NOW(3)), public_url = ?, live_file_id = ? WHERE compilation_id = ? AND site = ? AND lang = ?',
          [files[lang], urls[lang], files[lang], id, site, lang]);
      } else {
        await conn.query('UPDATE current_affair_compilation_files SET public_url = NULL, live_file_id = NULL, live_at = NULL WHERE compilation_id = ? AND site = ? AND lang = ?', [id, site, lang]);
      }
    }
    await db.saveCompilationRelease(c, site, 'LIVE', adminId, conn);
    await conn.commit();
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
  memoryCache.invalidateTag('current_affairs');
}

/** Hides a compilation and its PDFs from one site. The files stay here, so it can be approved again. */
export async function takeDown(id: string, site: CompilationSite, adminId: string): Promise<void> {
  const c = await getCompilation(id);
  await db.saveCompilationRelease(c, site, 'DOWN', adminId);
  await q('UPDATE current_affair_compilation_files SET public_url = NULL, live_file_id = NULL, live_at = NULL WHERE compilation_id = ? AND site = ?', [id, site]);
  memoryCache.invalidateTag('current_affairs');
}
