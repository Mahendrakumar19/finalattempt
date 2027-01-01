/** /api/admin/compilations: review and approval of current-affairs compilations for Final Attempt and Orbit360. */
import { Router, Response, NextFunction } from 'express';
import multer from 'multer';
import { authenticate, AuthRequest } from '../middleware/auth';
import { requireAdmin, requireContentManager } from '../middleware/role';
import { COMPILATION_SITES, CompilationSite } from '../db';
import { PDF_LANGS, PdfLang } from '../services/compilationPdfRender';
import { ReviewError, approve, draftPdf, listTopics, makeQuizzes, reviewList, saveTopics, startPdf, takeDown, uploadPdf, wordFile } from '../services/compilationReview';
import { listMissingChallenges, saveChallenges, suggestChallenges } from '../services/articleChallenges';
import { listWrongLetters, saveWrongLetters, suggestWrongLetters } from '../services/wrongLetters';
import { listMissingLabels, saveLabels, suggestLabels } from '../services/pointLabels';
import { listWithoutPibPictures, savePibPictures, suggestPibPictures } from '../services/articlePibPictures';
import { listWithoutNotes, saveNotes, suggestNotes } from '../services/articleNotes';
import { listWithoutDiagrams, saveDiagrams, suggestDiagrams } from '../services/articleDiagrams';
import { openMonthMap, previewMonthMap, saveMonthMap, suggestMapPlaces } from '../services/compilationMaps';
import { openPibFacts, savePibFacts, suggestPibFacts } from '../services/pibFacts';
import { saveHindiTitles, suggestHindiTitles } from '../services/hindiTitles';

const router = Router();
const MAX_MB = 80;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 } }).single('file');

/** Runs a handler with the checked site and language, and turns errors into answers. */
const handle = (fn: (req: AuthRequest, res: Response, at: { id: string; site: CompilationSite; lang: PdfLang }) => Promise<unknown>) =>
  async (req: AuthRequest, res: Response) => {
    const site = String(req.params.site || 'FA').toUpperCase() as CompilationSite, lang = String(req.params.lang || 'en') as PdfLang;
    if (!COMPILATION_SITES.includes(site)) return res.status(400).json({ success: false, error: 'Site is FA or ORBIT.' });
    if (!PDF_LANGS.includes(lang)) return res.status(400).json({ success: false, error: 'Language is en or hi.' });
    try {
      await fn(req, res, { id: String(req.params.id || ''), site, lang });
    } catch (err: any) {
      if (err instanceof ReviewError) return res.status(err.status).json({ success: false, error: err.message });
      console.error('[Compilations]', err?.message || err);
      res.status(500).json({ success: false, error: 'That could not be done. Details are in the server log.' });
    }
  };

const receivePdf = (req: AuthRequest, res: Response, next: NextFunction) => upload(req as any, res as any, (err: any) => {
  if (err) return res.status(400).json({ success: false, error: err.code === 'LIMIT_FILE_SIZE' ? `The PDF is larger than ${MAX_MB} MB.` : 'The file could not be uploaded.' });
  next();
});

const sendFile = (res: Response, buffer: Buffer, mime: string, disposition: string) => {
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Disposition', disposition);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(buffer);
};

router.use(authenticate, requireContentManager);

router.get('/', handle(async (_req, res) => { res.json({ success: true, data: await reviewList() }); }));

// Letters of another script inside words of published articles: AI suggests the right word, the admin checks and saves
router.get('/wrong-letters', handle(async (_req, res) => { res.json({ success: true, data: { count: (await listWrongLetters()).length } }); }));
router.post('/wrong-letters/suggest', handle(async (_req, res) => { res.json({ success: true, data: await suggestWrongLetters() }); }));
router.post('/wrong-letters', handle(async (req, res) => { res.json({ success: true, data: { saved: await saveWrongLetters(req.body?.fixes) } }); }));

// Chapter and length of each article. Changes only what waits for review, never what readers already see.
router.get('/:id/topics', handle(async (_req, res, { id }) => { res.json({ success: true, data: await listTopics(id) }); }));

router.post('/:id/topics', handle(async (req, res, { id }) => {
  await saveTopics(id, String(req.body?.version || ''), req.body?.changes);
  res.json({ success: true });
}));

// Topic quizzes this compilation still lacks; they are written in the background, a few minutes for ten topics
router.post('/:id/quizzes', handle(async (_req, res, { id }) => { res.json({ success: true, data: { missing: await makeQuizzes(id) } }); }));

// Articles without a Hindi title: AI suggestions to read, then the ones the admin saves
router.post('/:id/hindi-titles/suggest', handle(async (_req, res, { id }) => { res.json({ success: true, data: await suggestHindiTitles(id) }); }));
router.post('/:id/hindi-titles', handle(async (req, res, { id }) => { res.json({ success: true, data: { saved: await saveHindiTitles(id, req.body?.titles) } }); }));

// Articles with a Way Forward but no challenges: AI drafts one article at a time, the admin corrects and saves it
router.get('/:id/challenges', handle(async (_req, res, { id }) => { res.json({ success: true, data: await listMissingChallenges(id) }); }));
router.post('/:id/challenges/suggest', handle(async (req, res, { id }) => { res.json({ success: true, data: await suggestChallenges(id, String(req.body?.articleId || '')) }); }));
router.post('/:id/challenges', handle(async (req, res, { id }) => { await saveChallenges(id, String(req.body?.articleId || ''), req.body?.en, req.body?.hi); res.json({ success: true }); }));

// Articles about a PIB release without its infographics: AI picks them for one article at a time, the admin chooses and saves
router.get('/:id/pib-pictures', handle(async (_req, res, { id }) => { res.json({ success: true, data: await listWithoutPibPictures(id) }); }));
router.post('/:id/pib-pictures/suggest', handle(async (req, res, { id }) => { res.json({ success: true, data: await suggestPibPictures(id, String(req.body?.articleId || '')) }); }));
router.post('/:id/pib-pictures', handle(async (req, res, { id }) => { await savePibPictures(id, String(req.body?.articleId || ''), req.body?.pictures); res.json({ success: true }); }));

// The key line and the glossary of the articles printed in full: AI drafts a few articles at a time, the admin corrects and saves each
router.get('/:id/notes', handle(async (_req, res, { id }) => { res.json({ success: true, data: await listWithoutNotes(id) }); }));
router.post('/:id/notes/suggest', handle(async (req, res, { id }) => { res.json({ success: true, data: await suggestNotes(id, req.body?.articleIds) }); }));
router.post('/:id/notes', handle(async (req, res, { id }) => { await saveNotes(id, String(req.body?.articleId || ''), req.body?.note); res.json({ success: true }); }));

// Flowcharts, tables and timelines for the articles printed in full without one: AI drafts a few articles at a time, the admin corrects and saves each
router.get('/:id/diagrams', handle(async (_req, res, { id }) => { res.json({ success: true, data: await listWithoutDiagrams(id) }); }));
router.post('/:id/diagrams/suggest', handle(async (req, res, { id }) => { res.json({ success: true, data: await suggestDiagrams(id, req.body?.articleIds) }); }));
router.post('/:id/diagrams', handle(async (req, res, { id }) => { await saveDiagrams(id, String(req.body?.articleId || ''), req.body?.diagrams); res.json({ success: true }); }));

// The Map of the Month of a monthly magazine: AI picks the places, the admin checks them on the maps and saves
router.get('/:id/map', handle(async (_req, res, { id }) => { res.json({ success: true, data: await openMonthMap(id) }); }));
router.post('/:id/map/suggest', handle(async (_req, res, { id }) => { res.json({ success: true, data: await suggestMapPlaces(id) }); }));
router.post('/:id/map/preview', handle(async (req, res, { id }) => { res.json({ success: true, data: await previewMonthMap(id, req.body?.places) }); }));
router.post('/:id/map', handle(async (req, res, { id }) => { await saveMonthMap(id, String(req.body?.version || ''), req.body?.places); res.json({ success: true }); }));

// The PIB chapter at the front of the magazine: AI drafts it from one group of PIB articles at a time
router.get('/:id/pib-facts', handle(async (_req, res, { id }) => { res.json({ success: true, data: await openPibFacts(id) }); }));
router.post('/:id/pib-facts/suggest', handle(async (req, res, { id }) => { res.json({ success: true, data: await suggestPibFacts(id, Number(req.body?.part)) }); }));
router.post('/:id/pib-facts', handle(async (req, res, { id }) => { await savePibFacts(id, String(req.body?.version || ''), req.body?.facts); res.json({ success: true }); }));

// Articles whose points have no bold subheads: AI suggests them for one article at a time, the admin corrects and saves
router.get('/:id/subheads', handle(async (_req, res, { id }) => { res.json({ success: true, data: await listMissingLabels(id) }); }));
router.post('/:id/subheads/suggest', handle(async (req, res, { id }) => { res.json({ success: true, data: await suggestLabels(id, String(req.body?.articleId || '')) }); }));
router.post('/:id/subheads', handle(async (req, res, { id }) => { await saveLabels(id, String(req.body?.articleId || ''), req.body); res.json({ success: true }); }));

router.get('/:id/:site/:lang/word', handle(async (_req, res, { id, site, lang }) => {
  const { buffer, name } = await wordFile(id, site, lang);
  sendFile(res, buffer, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', `attachment; filename="${name}"`);
}));

router.get('/:id/:site/:lang/pdf', handle(async (_req, res, { id, site, lang }) => {
  sendFile(res, await draftPdf(id, site, lang), 'application/pdf', 'inline; filename="review.pdf"');
}));

router.post('/:id/:site/:lang/make', handle(async (_req, res, { id, site, lang }) => {
  await startPdf(id, site, lang);
  res.status(202).json({ success: true });
}));

router.post('/:id/:site/:lang/upload', receivePdf, handle(async (req, res, { id, site, lang }) => {
  const file = (req as any).file;
  if (!file) throw new ReviewError('Choose a PDF to upload.');
  // The name and type come from the browser; the first bytes say what the file is
  if (!file.buffer.subarray(0, 1024).includes('%PDF-')) throw new ReviewError('Only a PDF can be uploaded here. In Word, use File > Save As > PDF first.');
  // Browsers send the name as UTF-8, multer reads it as Latin-1
  await uploadPdf(id, site, lang, file.buffer, Buffer.from(String(file.originalname), 'latin1').toString('utf8'));
  res.json({ success: true });
}));

// Only a full admin decides what readers see
router.post('/:id/:site/approve', requireAdmin, handle(async (req, res, { id, site }) => {
  const files = req.body?.files || {};
  await approve(id, site, String(req.body?.version || ''), { en: files.en ? String(files.en) : undefined, hi: files.hi ? String(files.hi) : undefined }, String(req.user?.userId || ''));
  res.json({ success: true });
}));

router.post('/:id/:site/take-down', requireAdmin, handle(async (req, res, { id, site }) => {
  await takeDown(id, site, String(req.user?.userId || ''));
  res.json({ success: true });
}));

export default router;
