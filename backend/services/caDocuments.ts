/**
 * PDFs an admin adds to Current Affairs by hand: magazines, practice sets, notes and other documents.
 *
 * The uploaded file is stored privately and unchanged. Publishing on a site makes a copy with that site's watermark
 * in public storage; hiding it there deletes that copy.
 */
import crypto from 'crypto';
import { mysqlPool, CompilationSite } from '../db';
import { memoryCache } from './cacheService';
import { ReviewError, dropDraft, readDraft, removePublic, saveDraft, savePublic } from './compilationReview';
import { PdfReadError, watermarkPdf } from './pdfWatermark';

export const DOC_KINDS = ['MAGAZINE', 'PRACTICE', 'NOTES', 'OTHER'] as const;
export const DOC_LANGS = ['en', 'hi', 'both'] as const;

type DocRow = {
  id: string; title: string; kind: string; lang: string; doc_date: string; file_name: string; draft_key: string;
  pages: number; bytes: number; fa_url: string | null; orbit_url: string | null; cover_url: string | null; created_at: Date;
};
const URL_COLUMN: Record<CompilationSite, 'fa_url' | 'orbit_url'> = { FA: 'fa_url', ORBIT: 'orbit_url' };

let table: Promise<unknown> | null = null;
async function q<T = any>(sql: string, params: any[] = []): Promise<T> {
  if (!mysqlPool) throw new ReviewError('The database is not connected.', 503);
  table ??= mysqlPool.query(`
    CREATE TABLE IF NOT EXISTS current_affair_documents (
      id         VARCHAR(40)  PRIMARY KEY,
      title      VARCHAR(200) NOT NULL,
      kind       VARCHAR(12)  NOT NULL,
      lang       VARCHAR(4)   NOT NULL,
      doc_date   CHAR(10)     NOT NULL,
      file_name  VARCHAR(255) NOT NULL,
      draft_key  VARCHAR(255) NOT NULL,
      pages      INT          NOT NULL,
      bytes      INT          NOT NULL,
      fa_url     VARCHAR(500) NULL,
      orbit_url  VARCHAR(500) NULL,
      cover_url  VARCHAR(500) NULL,
      created_by VARCHAR(64)  NULL,
      created_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `).then(async () => {
    // Tables made before covers existed; backend/migrations/2027_11_ca_document_covers.sql does the same
    const [cols]: any = await mysqlPool!.query("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'current_affair_documents' AND COLUMN_NAME = 'cover_url'");
    if (!cols.length) await mysqlPool!.query('ALTER TABLE current_affair_documents ADD COLUMN cover_url VARCHAR(500) NULL AFTER orbit_url');
  }).catch(e => { table = null; throw e; });
  await table;
  const [rows] = await mysqlPool.query(sql, params);
  return rows as T;
}

async function getRow(id: string): Promise<DocRow> {
  const row = (await q<DocRow[]>('SELECT * FROM current_affair_documents WHERE id = ?', [id]))[0];
  if (!row) throw new ReviewError('This document is not here any more. Refresh the list.', 404);
  return row;
}

/** Checked title, type, language and date of a document. */
function details(input: any) {
  const title = String(input?.title || '').replace(/\s+/g, ' ').trim();
  const kind = String(input?.kind || ''), lang = String(input?.lang || ''), date = String(input?.date || '');
  if (!title || title.length > 200) throw new ReviewError('Give a title of up to 200 characters.');
  if (!(DOC_KINDS as readonly string[]).includes(kind)) throw new ReviewError('Choose the type of document.');
  if (!(DOC_LANGS as readonly string[]).includes(lang)) throw new ReviewError('Choose the language.');
  const d = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) throw new ReviewError('Choose a valid date.');
  return { title, kind, lang, date };
}

async function mark(file: Buffer, site: CompilationSite) {
  try { return await watermarkPdf(file, site); } catch (e) {
    if (e instanceof PdfReadError) throw new ReviewError(e.message);
    throw e;
  }
}

export async function listDocuments() {
  const rows = await q<DocRow[]>('SELECT * FROM current_affair_documents ORDER BY doc_date DESC, created_at DESC');
  return rows.map(r => ({
    id: r.id, title: r.title, kind: r.kind, lang: r.lang, date: r.doc_date, fileName: r.file_name, pages: r.pages, bytes: r.bytes,
    live: { FA: r.fa_url, ORBIT: r.orbit_url }, cover: r.cover_url,
  }));
}

/** What readers of one site see. */
export async function liveDocuments(site: CompilationSite) {
  if (!mysqlPool) return [];
  const col = URL_COLUMN[site];
  const rows = await q<DocRow[]>(`SELECT * FROM current_affair_documents WHERE ${col} IS NOT NULL ORDER BY doc_date DESC, created_at DESC`);
  return rows.map(r => ({ id: r.id, title: r.title, kind: r.kind, lang: r.lang, date: r.doc_date, pages: r.pages, bytes: r.bytes, url: r[col]!, cover: r.cover_url }));
}

export async function addDocument(input: any, file: Buffer, fileName: string, adminId: string): Promise<string> {
  const d = details(input);
  // Tried here so that a locked or broken file is refused now, not when it is published
  const { pages } = await mark(file, 'FA');
  const id = crypto.randomUUID();
  const key = await saveDraft(`document-${id}.pdf`, file);
  try {
    await q('INSERT INTO current_affair_documents (id, title, kind, lang, doc_date, file_name, draft_key, pages, bytes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, d.title, d.kind, d.lang, d.date, fileName.slice(0, 250), key, pages, file.length, adminId.slice(0, 64)]);
  } catch (e) { dropDraft(key); throw e; }
  return id;
}

export async function updateDocument(id: string, input: any): Promise<void> {
  await getRow(id);
  const d = details(input);
  await q('UPDATE current_affair_documents SET title = ?, kind = ?, lang = ?, doc_date = ? WHERE id = ?', [d.title, d.kind, d.lang, d.date, id]);
  memoryCache.invalidateTag('current_affairs');
}

/** The file as readers of this site would get it. */
export async function previewDocument(id: string, site: CompilationSite): Promise<Buffer> {
  return (await mark(await readDraft((await getRow(id)).draft_key), site)).buffer;
}

export async function publishDocument(id: string, site: CompilationSite): Promise<void> {
  const row = await getRow(id), col = URL_COLUMN[site];
  if (row[col]) return;
  const { buffer } = await mark(await readDraft(row.draft_key), site);
  const words = row.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  // A new address every time, so a cached older copy is never served in its place
  const url = await savePublic(`${site === 'FA' ? 'final-attempt' : 'orbit360'}-${words || row.kind.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}.pdf`, buffer);
  const done: any = await q(`UPDATE current_affair_documents SET ${col} = ? WHERE id = ? AND ${col} IS NULL`, [url, id]);
  if (!done.affectedRows) removePublic(url); // published or deleted by someone else meanwhile
  memoryCache.invalidateTag('current_affairs');
}

export async function hideDocument(id: string, site: CompilationSite): Promise<void> {
  const row = await getRow(id), col = URL_COLUMN[site];
  await q(`UPDATE current_affair_documents SET ${col} = NULL WHERE id = ?`, [id]);
  removePublic(row[col]);
  memoryCache.invalidateTag('current_affairs');
}

/** JPG, PNG or WebP, told apart by their first bytes. */
export function imageType(file: Buffer): { ext: string; mime: string } | null {
  if (file.length > 3 && file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (file.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (file.subarray(0, 4).toString('latin1') === 'RIFF' && file.subarray(8, 12).toString('latin1') === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  return null;
}

/** Puts a cover image on a document, in place of any it had. Readers see it on every site the document is live on. */
export async function setCover(id: string, file: Buffer): Promise<string> {
  const type = imageType(file);
  if (!type) throw new ReviewError('Only a JPG, PNG or WebP image can be a cover.');
  const row = await getRow(id);
  // A new address every time, so a cached older cover is never shown in its place
  const url = await savePublic(`cover-${id}-${crypto.randomUUID().slice(0, 8)}.${type.ext}`, file, type.mime);
  const done: any = await q('UPDATE current_affair_documents SET cover_url = ? WHERE id = ?', [url, id]);
  if (!done.affectedRows) { removePublic(url); throw new ReviewError('This document is not here any more. Refresh the list.', 404); }
  removePublic(row.cover_url);
  memoryCache.invalidateTag('current_affairs');
  return url;
}

export async function removeCover(id: string): Promise<void> {
  const row = await getRow(id);
  await q('UPDATE current_affair_documents SET cover_url = NULL WHERE id = ?', [id]);
  removePublic(row.cover_url);
  memoryCache.invalidateTag('current_affairs');
}

export async function deleteDocument(id: string): Promise<void> {
  const row = await getRow(id);
  if (row.fa_url || row.orbit_url) throw new ReviewError('Hide this document from both sites first, then delete it.', 409);
  const done: any = await q('DELETE FROM current_affair_documents WHERE id = ? AND fa_url IS NULL AND orbit_url IS NULL', [id]);
  if (!done.affectedRows) throw new ReviewError('This document was published just now. Refresh the list.', 409);
  dropDraft(row.draft_key);
  removePublic(row.cover_url);
}
