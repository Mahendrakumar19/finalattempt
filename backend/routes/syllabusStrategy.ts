import { Router, Request, Response } from 'express';
import { prisma } from '../prisma';
import { ExamStage, CompanyValueType } from '@prisma/client';
import { authenticate, isStaffRequest } from '../middleware/auth';
import { requireContentManager } from '../middleware/role';
import { ContentLocalizer, getTargetLang } from '../services/contentLocalizer';
import { removeHiddenMentions } from '../services/hiddenSources';

const router = Router();

// ─── Exam Endpoints ──────────────────────────────────────────────────────────
router.get('/exams', async (req: Request, res: Response) => {
  try {
    const targetLang = getTargetLang(req);
    const exams = await prisma.exam.findMany({
      include: { logo: true }
    });
    exams.sort((a, b) => {
      const isABpsc = (a.code || '').toUpperCase().includes('BPSC') || (a.name || '').toUpperCase().includes('BPSC');
      const isBBpsc = (b.code || '').toUpperCase().includes('BPSC') || (b.name || '').toUpperCase().includes('BPSC');
      if (isABpsc) return -1;
      if (isBBpsc) return 1;
      return (a.code || '').localeCompare(b.code || '', undefined, { numeric: true, sensitivity: 'base' });
    });
    const localized = await ContentLocalizer.localizeEntityList(
      'exam',
      exams,
      ['name', 'description'],
      targetLang,
      ['description']
    );
    res.json({ success: true, data: localized });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/exams', authenticate, requireContentManager, async (req: Request, res: Response) => {
  try {
    const { name, code, slug, description, displayOrder, isActive, logoMediaId, logoUrl } = req.body;
    const exam = await prisma.exam.create({
      data: {
        name,
        code,
        slug,
        description,
        displayOrder: parseInt(displayOrder || '0', 10),
        isActive: isActive !== false,
        logoMediaId: logoMediaId || null,
        logoUrl: logoUrl || null
      },
      include: { logo: true }
    });
    res.status(201).json({ success: true, data: exam });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/exams/:id', authenticate, requireContentManager, async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id || typeof id !== 'string') {
      res.status(400).json({ success: false, error: 'Invalid ID parameter.' });
      return;
    }
    const { name, code, slug, description, displayOrder, isActive, logoMediaId, logoUrl } = req.body;
    const exam = await prisma.exam.update({
      where: { id },
      data: {
        name,
        code,
        slug,
        description,
        displayOrder: parseInt(displayOrder || '0', 10),
        isActive: isActive !== false,
        logoMediaId: logoMediaId || null,
        logoUrl: logoUrl !== undefined ? (logoUrl || null) : undefined
      },
      include: { logo: true }
    });
    res.json({ success: true, data: exam });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/exams/:id', authenticate, requireContentManager, async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id || typeof id !== 'string') {
      res.status(400).json({ success: false, error: 'Invalid ID parameter.' });
      return;
    }
    await prisma.exam.delete({ where: { id } });
    res.json({ success: true, message: 'Exam deleted successfully.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/exam/:id', authenticate, requireContentManager, async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id || typeof id !== 'string') {
      res.status(400).json({ success: false, error: 'Invalid ID parameter.' });
      return;
    }
    await prisma.exam.delete({ where: { id } });
    res.json({ success: true, message: 'Exam deleted successfully.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Syllabus Endpoints ──────────────────────────────────────────────────────
router.get('/syllabus', async (req: Request, res: Response) => {
  try {
    const targetLang = getTargetLang(req);
    const isAdmin = req.query.includeDrafts === 'true' && isStaffRequest(req);
    let list = await prisma.syllabus.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        exam: true,
        fileMedia: true
      }
    });

    if (!isAdmin && Array.isArray(list)) {
      list = list.filter((s: any) => {
        const target = s.publish_target || 'both';
        if (target === 'both') return true;
        if (target === 'english' && targetLang === 'en') return true;
        if (target === 'hindi' && targetLang === 'hi') return true;
        return false;
      });
    }

    const localized = await ContentLocalizer.localizeEntityList(
      'syllabus',
      list,
      ['description'],
      targetLang,
      ['description']
    );
    res.json({ success: true, data: localized });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/syllabus', authenticate, requireContentManager, async (req: Request, res: Response) => {
  try {
    const { examId, stage, version, mediaId, lastUpdated, description, isPublished, sortOrder, publish_target, language } = req.body;
    const item = await prisma.syllabus.create({
      data: {
        examId,
        stage: stage as ExamStage,
        version: version || '1.0',
        mediaId,
        lastUpdated: lastUpdated || new Date().toLocaleDateString('en-IN'),
        description,
        isPublished: isPublished !== false,
        sortOrder: parseInt(sortOrder || '0', 10),
        publish_target: publish_target || 'both',
        language: language || 'en'
      },
      include: {
        exam: true,
        fileMedia: true
      }
    });
    res.status(201).json({ success: true, data: item });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/syllabus/:id', authenticate, requireContentManager, async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id || typeof id !== 'string') {
      res.status(400).json({ success: false, error: 'Invalid ID parameter.' });
      return;
    }
    const { examId, stage, version, mediaId, lastUpdated, description, isPublished, sortOrder, publish_target, language } = req.body;
    const item = await prisma.syllabus.update({
      where: { id },
      data: {
        examId,
        stage: stage as ExamStage,
        version: version || '1.0',
        mediaId,
        lastUpdated: lastUpdated || new Date().toLocaleDateString('en-IN'),
        description,
        isPublished: isPublished !== false,
        sortOrder: parseInt(sortOrder || '0', 10),
        publish_target: publish_target || 'both',
        language: language || 'en'
      },
      include: {
        exam: true,
        fileMedia: true
      }
    });
    res.json({ success: true, data: item });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/syllabus/:id', authenticate, requireContentManager, async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id || typeof id !== 'string') {
      res.status(400).json({ success: false, error: 'Invalid ID parameter.' });
      return;
    }
    await prisma.syllabus.delete({ where: { id } });
    res.json({ success: true, message: 'Syllabus deleted successfully.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Strategy Blocks Endpoints ───────────────────────────────────────────────
router.get('/strategy', async (req: Request, res: Response) => {
  try {
    const targetLang = getTargetLang(req);
    const isAdmin = req.query.includeDrafts === 'true' && isStaffRequest(req);
    let list = await prisma.strategyBlock.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        featuredImage: true,
        attachment: true
      }
    });

    if (!isAdmin && Array.isArray(list)) {
      list = list.filter((st: any) => {
        const target = st.publish_target || 'both';
        if (target === 'both') return true;
        if (target === 'english' && targetLang === 'en') return true;
        if (target === 'hindi' && targetLang === 'hi') return true;
        return false;
      });
    }

    // Coaching brands are never named on the site
    list = (list as any[]).map((st: any) => ({ ...st, title: removeHiddenMentions(st.title), content: removeHiddenMentions(st.content), ctaText: removeHiddenMentions(st.ctaText) }));

    const localized = await ContentLocalizer.localizeEntityList(
      'strategy_block',
      list,
      ['title', 'content', 'ctaText'],
      targetLang,
      ['content']
    );
    res.json({ success: true, data: localized });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/strategy', authenticate, requireContentManager, async (req: Request, res: Response) => {
  try {
    const { title, slug, content, category, featuredImageMediaId, attachmentMediaId, videoUrl, ctaText, ctaUrl, sortOrder, isPublished, publish_target, language } = req.body;
    const block = await prisma.strategyBlock.create({
      data: {
        title,
        slug,
        content,
        category,
        featuredImageMediaId: featuredImageMediaId || null,
        attachmentMediaId: attachmentMediaId || null,
        videoUrl: videoUrl || null,
        ctaText: ctaText || null,
        ctaUrl: ctaUrl || null,
        sortOrder: parseInt(sortOrder || '0', 10),
        isPublished: isPublished !== false,
        publish_target: publish_target || 'both',
        language: language || 'en'
      },
      include: {
        featuredImage: true,
        attachment: true
      }
    });
    res.status(201).json({ success: true, data: block });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/strategy/:id', authenticate, requireContentManager, async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id || typeof id !== 'string') {
      res.status(400).json({ success: false, error: 'Invalid ID parameter.' });
      return;
    }
    const { title, slug, content, category, featuredImageMediaId, attachmentMediaId, videoUrl, ctaText, ctaUrl, sortOrder, isPublished, publish_target, language } = req.body;
    const block = await prisma.strategyBlock.update({
      where: { id },
      data: {
        title,
        slug,
        content,
        category,
        featuredImageMediaId: featuredImageMediaId || null,
        attachmentMediaId: attachmentMediaId || null,
        videoUrl: videoUrl || null,
        ctaText: ctaText || null,
        ctaUrl: ctaUrl || null,
        sortOrder: parseInt(sortOrder || '0', 10),
        isPublished: isPublished !== false,
        publish_target: publish_target || 'both',
        language: language || 'en'
      },
      include: {
        featuredImage: true,
        attachment: true
      }
    });
    res.json({ success: true, data: block });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.delete('/strategy/:id', authenticate, requireContentManager, async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!id || typeof id !== 'string') {
      res.status(400).json({ success: false, error: 'Invalid ID parameter.' });
      return;
    }
    await prisma.strategyBlock.delete({ where: { id } });
    res.json({ success: true, message: 'Strategy block deleted.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Company Values Endpoints ────────────────────────────────────────────────
router.get('/company-values', async (req: Request, res: Response) => {
  try {
    const targetLang = getTargetLang(req);
    let values = await prisma.companyValue.findMany();

    const localized = await ContentLocalizer.localizeEntityList(
      'company_value',
      values,
      ['title', 'content'],
      targetLang,
      ['content']
    );

    res.json({ success: true, data: localized });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.put('/company-values', authenticate, requireContentManager, async (req: Request, res: Response) => {
  try {
    const { type, title, content } = req.body;
    const updated = await prisma.companyValue.upsert({
      where: { type: type as CompanyValueType },
      update: { title, content },
      create: { type: type as CompanyValueType, title, content }
    });
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
