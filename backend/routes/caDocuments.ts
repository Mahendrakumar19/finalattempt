/** /api/admin/current-affairs-documents: magazines, practice sets and other PDFs added by hand. */
import { Router, Response, NextFunction } from 'express';
import multer from 'multer';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireAdmin, requireContentManager } from '../middleware/role';
import { COMPILATION_SITES, CompilationSite } from '../db';
import { ReviewError } from '../services/compilationReview';
import { addDocument, deleteDocument, hideDocument, listDocuments, previewDocument, publishDocument, removeCover, setCover, updateDocument } from '../services/caDocuments';

const router = Router();
const MAX_MB = 80;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 } }).single('file');
const COVER_MB = 5;
const coverUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: COVER_MB * 1024 * 1024, files: 1 } }).single('file');

const handle = (fn: (req: AuthRequest, res: Response, id: string, site: CompilationSite) => Promise<unknown>) => async (req: AuthRequest, res: Response) => {
  const site = String(req.params.site || 'FA').toUpperCase() as CompilationSite;
  if (!COMPILATION_SITES.includes(site)) return res.status(400).json({ success: false, error: 'Site is FA or ORBIT.' });
  try {
    await fn(req, res, String(req.params.id || ''), site);
    if (!res.headersSent) res.json({ success: true });
  } catch (err: any) {
    if (err instanceof ReviewError) return res.status(err.status).json({ success: false, error: err.message });
    console.error('[CurrentAffairsDocuments]', err?.message || err);
    res.status(500).json({ success: false, error: 'That could not be done. Details are in the server log.' });
  }
};

const receivePdf = (req: AuthRequest, res: Response, next: NextFunction) => upload(req as any, res as any, (err: any) => {
  if (err) return res.status(400).json({ success: false, error: err.code === 'LIMIT_FILE_SIZE' ? `The PDF is larger than ${MAX_MB} MB.` : 'The file could not be uploaded.' });
  next();
});

const receiveCover = (req: AuthRequest, res: Response, next: NextFunction) => coverUpload(req as any, res as any, (err: any) => {
  if (err) return res.status(400).json({ success: false, error: err.code === 'LIMIT_FILE_SIZE' ? `The image is larger than ${COVER_MB} MB.` : 'The image could not be uploaded.' });
  next();
});

router.use(authenticate, requireContentManager);

router.get('/', handle(async (_req, res) => { res.json({ success: true, data: await listDocuments() }); }));

router.post('/', receivePdf, handle(async (req, res) => {
  const file = (req as any).file;
  if (!file) throw new ReviewError('Choose a PDF to upload.');
  // The name and type come from the browser; the first bytes say what the file is
  if (!file.buffer.subarray(0, 1024).includes('%PDF-')) throw new ReviewError('Only a PDF can be uploaded here.');
  // Browsers send the name as UTF-8, multer reads it as Latin-1
  const id = await addDocument(req.body, file.buffer, Buffer.from(String(file.originalname), 'latin1').toString('utf8'), String(req.user?.userId || ''));
  res.json({ success: true, data: { id } });
}));

router.put('/:id', handle((req, _res, id) => updateDocument(id, req.body)));

router.put('/:id/cover', receiveCover, handle(async (req, res, id) => {
  const file = (req as any).file;
  if (!file) throw new ReviewError('Choose an image for the cover.');
  res.json({ success: true, data: { cover: await setCover(id, file.buffer) } });
}));
router.delete('/:id/cover', handle((_req, _res, id) => removeCover(id)));

router.get('/:id/:site/pdf', handle(async (_req, res, id, site) => {
  const pdf = await previewDocument(id, site);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'inline; filename="review.pdf"');
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(pdf);
}));

// Only a full admin decides what readers see
router.post('/:id/:site/publish', requireAdmin, handle((_req, _res, id, site) => publishDocument(id, site)));
router.post('/:id/:site/hide', requireAdmin, handle((_req, _res, id, site) => hideDocument(id, site)));
router.delete('/:id', requireAdmin, handle((_req, _res, id) => deleteDocument(id)));

export default router;
