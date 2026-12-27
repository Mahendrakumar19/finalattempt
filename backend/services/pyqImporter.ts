// PYQ importer: turns a Prelims question paper PDF from the site's own PYQ downloads (and its official answer key)
// into questions for PYQ Samagra. The papers are scanned, so each page is rendered to an image and read by Gemini.
// English and Hindi versions are joined by question number, the answer of the booklet's series is filled in, and
// the result is kept as a draft that an admin checks before it is saved as a hidden quiz and sent for topic tagging.

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { PDFParse } from 'pdf-parse';
import { PERSISTENT_DIR, lmsDB } from '../db';
import { autoNewsAgent } from './autoNewsAgent';
import { detectExam } from '../data/exams';

export class ImportError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const LETTERS = ['A', 'B', 'C', 'D'] as const;
export type Letter = typeof LETTERS[number];

/** One question as read from one page, in one language. */
export interface PageQuestion {
  number: number;
  lang: 'en' | 'hi';
  text: string;
  options: Partial<Record<Letter, string>>;
  hasFigure?: boolean;
}

export interface DraftQuestion {
  number: number;
  questionText: string;
  questionTextHi: string;
  options: Record<Letter, string>;
  optionsHi: Record<Letter, string>;
  correctAnswer: Letter | null;
  hasFigure: boolean;
  include: boolean;
  problems: string[];
}

export interface ImportDraft {
  pyqId: string;
  paperName: string;
  exam: string | null;
  year: number;
  quizTitle: string;
  series: string | null;
  keySeries: string[];
  /** The answer key of every series, so the admin can switch series without reading the key again. */
  keys?: Record<string, Record<number, string>>;
  status: 'RUNNING' | 'READY' | 'FAILED' | 'SAVED';
  progress: { done: number; total: number; step: string };
  error: string | null;
  pageErrors: number[];
  questions: DraftQuestion[];
  savedQuizId: string | null;
  updatedAt: string;
}

// ── Gemini ────────────────────────────────────────────────────────────────

const VISION_MODELS = ['gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-pro-preview'];

/** Sends a prompt with page images and returns the parsed JSON reply. Tries every key and model before giving up. */
export async function geminiVision(prompt: string, images: Buffer[], maxOutputTokens = 12000, timeoutMs = 120000): Promise<any> {
  const keys = autoNewsAgent.getApiKeys();
  if (!keys.length) throw new ImportError(503, 'No Gemini API key is set on the server (GEMINI_API_KEY or GEMINI_API_KEYS).');
  const parts = [
    { text: prompt },
    ...images.map(b => ({ inline_data: { mime_type: 'image/jpeg', data: b.toString('base64') } })),
  ];
  const errors: string[] = [];
  for (const model of VISION_MODELS) {
    for (const key of keys) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { temperature: 0, maxOutputTokens, responseMimeType: 'application/json' },
          }),
          signal: ctrl.signal,
        });
        if (!resp.ok) {
          errors.push(`${model} HTTP ${resp.status}`);
          if (resp.status !== 429) console.warn(`[PyqImporter] ${model} HTTP ${resp.status}`);
          continue;
        }
        const data: any = await resp.json();
        const text = data.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || '';
        if (!text) { errors.push(`${model}: empty reply`); continue; }
        const raw = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
        try { return JSON.parse(raw); } catch { /* repaired below */ }
        try { return autoNewsAgent.parseJsonObject(raw.startsWith('[') ? `{"items":${raw}}` : raw); } catch { errors.push(`${model}: broken JSON`); }
      } catch (err: any) {
        errors.push(`${model}: ${err?.name === 'AbortError' ? 'timed out' : err?.message}`);
      } finally {
        clearTimeout(timer);
      }
    }
  }
  throw new ImportError(502, `Gemini could not read the page (${errors.slice(-4).join('; ')}).`);
}

// ── PDF pages ─────────────────────────────────────────────────────────────

export async function pageCount(pdf: Buffer): Promise<number> {
  const p = new PDFParse({ data: new Uint8Array(pdf) });
  try { return (await p.getInfo()).total; } finally { await p.destroy().catch(() => {}); }
}

/** Renders the given pages (1-based) as JPEG images small enough to send, large enough to read Devanagari. */
export async function renderPages(pdf: Buffer, pages: number[], scale = 1.6): Promise<Buffer[]> {
  const p = new PDFParse({ data: new Uint8Array(pdf) });
  try {
    const shot = await p.getScreenshot({ partial: pages, scale, imageBuffer: true, imageDataUrl: false });
    const out: Buffer[] = [];
    for (const s of shot.pages) {
      out.push(await sharp(Buffer.from(s.data)).grayscale().jpeg({ quality: 78 }).toBuffer());
    }
    return out;
  } finally {
    await p.destroy().catch(() => {});
  }
}

// ── Reading pages ─────────────────────────────────────────────────────────

export const PAGE_PROMPT = `You are reading scanned pages of an Indian civil services Prelims question booklet. Pages may be in English or Hindi.
Transcribe every multiple-choice question that STARTS on these pages, exactly as printed. Do not translate, correct, answer or summarise.
Return JSON: {"series": "<booklet series letter printed on the page such as A, B, C or D, or null>", "questions": [{"number": 1, "lang": "en" or "hi", "text": "...", "options": {"A": "...", "B": "...", "C": "...", "D": "..."}, "hasFigure": false}]}
Rules:
- "text" is the full question stem: keep numbered statements, list items, "Statement I/II", match-the-following columns and the closing line ("Which of the statements given above is/are correct?"), each on its own line with \\n.
- A table: write one row per line with cells separated by " | ", the header row first.
- Options are printed as (a) (b) (c) (d) in English and also as (a)-(d) in Hindi: map them to A, B, C, D. Option text without the marker.
- hasFigure is true only when the question needs a map, diagram, chart or picture that cannot be written as text.
- If a question continues from the previous page, skip it. If it continues onto the next page, give what is visible.
- Ignore instructions, page numbers, booklet codes, "Space for rough work" and other non-question text.
- Hindi must stay in Devanagari exactly as printed.`;

function cleanText(s: unknown): string {
  return String(s ?? '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function parsePageReply(reply: any): { series: string | null; questions: PageQuestion[] } {
  const list: any[] = Array.isArray(reply) ? reply : Array.isArray(reply?.questions) ? reply.questions : Array.isArray(reply?.items) ? reply.items : [];
  const questions: PageQuestion[] = [];
  for (const q of list) {
    const number = Math.round(Number(q?.number));
    if (!(number >= 1 && number <= 200)) continue;
    const text = cleanText(q?.text);
    const lang: 'en' | 'hi' = q?.lang === 'hi' || /[\u0900-\u097F]/.test(text) && !/[a-z]{4}/i.test(text.replace(/\b(I|II|III|IV|V|VI)\b/g, '')) ? 'hi' : 'en';
    const options: Partial<Record<Letter, string>> = {};
    const raw = q?.options || {};
    for (const l of LETTERS) {
      const v = raw[l] ?? raw[l.toLowerCase()];
      if (v != null && cleanText(v)) options[l] = cleanText(v).replace(/^\(?[a-dA-D]\)\s*/, '');
    }
    if (!text) continue;
    questions.push({ number, lang, text, options, hasFigure: !!q?.hasFigure });
  }
  const s = String(reply?.series ?? '').trim().toUpperCase();
  return { series: /^[A-D]$/.test(s) ? s : null, questions };
}

export const KEY_PROMPT = `These are scanned pages of an official answer key for an Indian civil services Prelims paper.
Each page or table may belong to a different booklet series (A, B, C, D). Read every question number and its key.
Return JSON: {"series": {"A": {"1": "B", "2": "A"}, "B": {...}}}
Rules: keys are single letters A, B, C or D; a dropped question or one with more than one answer gets "X". If no series is printed, use "A".`;

export function parseKeyReply(reply: any): Record<string, Record<number, string>> {
  const out: Record<string, Record<number, string>> = {};
  const src = reply?.series && typeof reply.series === 'object' ? reply.series : {};
  for (const [series, map] of Object.entries<any>(src)) {
    const s = String(series).trim().toUpperCase();
    if (!/^[A-D]$/.test(s) || !map || typeof map !== 'object') continue;
    out[s] = out[s] || {};
    for (const [n, v] of Object.entries<any>(map)) {
      const num = Math.round(Number(n));
      const letter = String(v ?? '').trim().toUpperCase().replace(/[^A-DX]/g, '').slice(0, 1);
      if (num >= 1 && num <= 200 && letter) out[s][num] = letter;
    }
  }
  return out;
}

/** Joins the English and Hindi versions of each question number and checks what an admin needs to look at. */
export function mergeQuestions(found: PageQuestion[], key: Record<number, string> | null): DraftQuestion[] {
  const byNo = new Map<number, { en?: PageQuestion; hi?: PageQuestion }>();
  for (const q of found) {
    const slot = byNo.get(q.number) || {};
    const prev = slot[q.lang];
    // The same question read twice (it crossed a page break): keep the longer reading.
    if (!prev || q.text.length + Object.keys(q.options).length * 20 > prev.text.length + Object.keys(prev.options).length * 20) slot[q.lang] = q;
    byNo.set(q.number, slot);
  }
  const numbers = [...byNo.keys()].sort((a, b) => a - b);
  return numbers.map(number => {
    const { en, hi } = byNo.get(number)!;
    const main = en || hi!;
    const opts = (q?: PageQuestion) => Object.fromEntries(LETTERS.map(l => [l, q?.options[l] || ''])) as Record<Letter, string>;
    const k = key?.[number];
    const q: DraftQuestion = {
      number, questionText: main.text, questionTextHi: hi ? hi.text : '', options: opts(main), optionsHi: opts(hi),
      correctAnswer: k && (LETTERS as readonly string[]).includes(k) ? k as Letter : null,
      hasFigure: !!(en?.hasFigure || hi?.hasFigure), include: false, problems: [],
    };
    q.problems = problemsOf(q, { hasEnglish: !!en, keyMark: key ? (k ?? '') : null });
    q.include = !!q.correctAnswer && !q.hasFigure && LETTERS.every(l => q.options[l]) && !!q.questionText;
    return q;
  });
}

/** What an admin should look at before saving a question. */
export function problemsOf(q: DraftQuestion, ctx: { hasEnglish?: boolean; keyMark?: string | null } = {}): string[] {
  const p: string[] = [];
  if (ctx.hasEnglish === false) p.push('No English version found');
  if (!q.questionTextHi) p.push('No Hindi version found');
  if (!q.questionText) p.push('The question text is missing');
  if (LETTERS.some(l => !q.options[l])) p.push('An option is missing');
  if (q.questionTextHi && LETTERS.some(l => !q.optionsHi[l])) p.push('A Hindi option is missing');
  if (ctx.keyMark === null) p.push('No answer key');
  else if (ctx.keyMark === 'X' && !q.correctAnswer) p.push('Dropped or more than one answer in the official key');
  else if (!q.correctAnswer) p.push('No answer chosen');
  if (q.hasFigure) p.push('Needs a figure: add an image or leave it out');
  return p;
}

// ── Papers and files ──────────────────────────────────────────────────────

export interface PaperInfo {
  id: string; paperName: string; year: number; stage: string; examCode: string | null; examName: string;
  questionPaper: { path: string; name: string; size: number } | null;
  answerKey: { path: string; name: string; size: number } | null;
}

async function prismaClient(): Promise<any> {
  const mod = await import('../prisma');
  return (mod as any).prisma;
}

/** Prelims papers with a question paper PDF: the only ones with multiple-choice questions. */
export async function listPapers(): Promise<PaperInfo[]> {
  const prisma = await prismaClient();
  const rows = await prisma.pYQ.findMany({
    where: { stage: 'PRELIMS', questionPaperMediaId: { not: null } },
    include: { exam: true, questionPaper: true, answerKey: true },
    orderBy: [{ year: 'desc' }, { paperName: 'asc' }],
  });
  return rows.map((r: any) => ({
    id: r.id, paperName: r.paperName, year: r.year, stage: r.stage,
    examCode: detectExam(`${r.exam?.code || ''} ${r.exam?.name || ''}`) || detectExam(r.paperName),
    examName: r.exam?.name || '',
    questionPaper: r.questionPaper ? { path: r.questionPaper.storagePath, name: r.questionPaper.originalName || r.questionPaper.fileName, size: r.questionPaper.size } : null,
    answerKey: r.answerKey ? { path: r.answerKey.storagePath, name: r.answerKey.originalName || r.answerKey.fileName, size: r.answerKey.size } : null,
  }));
}

/** Reads an uploaded PDF from the server's upload folders. Only paths inside them are allowed. */
export function readUpload(storagePath: string): Buffer {
  const rel = path.normalize(String(storagePath || '')).replace(/^([/\\])+/, '');
  for (const base of [PERSISTENT_DIR, process.cwd()]) {
    const full = path.resolve(base, rel);
    if (!full.startsWith(path.resolve(base, 'uploads'))) continue;
    if (fs.existsSync(full)) return fs.readFileSync(full);
  }
  throw new ImportError(404, `The file ${path.basename(rel)} was not found on the server.`);
}

// ── Drafts ────────────────────────────────────────────────────────────────

const DRAFT_DIR = path.join(PERSISTENT_DIR, 'pyq-imports');
const running = new Set<string>();

function draftFile(pyqId: string): string {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(pyqId)) throw new ImportError(400, 'Unknown paper.');
  return path.join(DRAFT_DIR, `${pyqId}.json`);
}

export function getDraft(pyqId: string): ImportDraft | null {
  const f = draftFile(pyqId);
  if (!fs.existsSync(f)) return null;
  const d: ImportDraft = JSON.parse(fs.readFileSync(f, 'utf8'));
  // A server restart stops a running import; say so instead of showing it as running forever.
  if (d.status === 'RUNNING' && !running.has(pyqId)) { d.status = 'FAILED'; d.error = 'The import stopped (the server restarted). Start it again.'; }
  return d;
}

function saveDraft(d: ImportDraft): void {
  fs.mkdirSync(DRAFT_DIR, { recursive: true });
  d.updatedAt = new Date().toISOString();
  fs.writeFileSync(draftFile(d.pyqId), JSON.stringify(d, null, 1));
}

export function draftSummaries(): Record<string, { status: string; questions: number; included: number; savedQuizId: string | null }> {
  const out: Record<string, any> = {};
  if (!fs.existsSync(DRAFT_DIR)) return out;
  for (const f of fs.readdirSync(DRAFT_DIR)) {
    if (!f.endsWith('.json')) continue;
    try {
      const d = getDraft(f.slice(0, -5));
      if (d) out[d.pyqId] = { status: d.status, questions: d.questions.length, included: d.questions.filter(q => q.include).length, savedQuizId: d.savedQuizId };
    } catch { /* skip a broken file */ }
  }
  return out;
}

export function quizTitleFor(exam: string | null, year: number, paperName: string): string {
  const paper = /CSAT|paper[\s-]*(ii|2)\b|GS[\s-]*(ll|II|2)\b/i.test(paperName) ? 'Paper II (CSAT)' : 'GS Paper I';
  return `${exam || 'PSC'} Prelims ${year} ${paper} PYQ`;
}

const PAGES_PER_CALL = 2;

/** Starts reading a paper in the background. The draft is saved after every page so progress can be shown. */
export async function startImport(pyqId: string, opts: { series?: string | null } = {}): Promise<ImportDraft> {
  if (running.has(pyqId)) throw new ImportError(409, 'This paper is already being read.');
  const prev = getDraft(pyqId);
  if (prev?.status === 'SAVED') throw new ImportError(409, 'This paper is already saved to the question bank.');
  const paper = (await listPapers()).find(p => p.id === pyqId);
  if (!paper) throw new ImportError(404, 'Paper not found, or it is not a Prelims paper.');
  if (!paper.questionPaper) throw new ImportError(400, 'This paper has no question paper PDF.');
  const qp = readUpload(paper.questionPaper.path);
  const ak = paper.answerKey ? readUpload(paper.answerKey.path) : null;
  const total = await pageCount(qp);

  const draft: ImportDraft = {
    pyqId, paperName: paper.paperName, exam: paper.examCode, year: paper.year,
    quizTitle: quizTitleFor(paper.examCode, paper.year, paper.paperName),
    series: opts.series && /^[A-D]$/.test(opts.series) ? opts.series : null, keySeries: [],
    status: 'RUNNING', progress: { done: 0, total: total + (ak ? 1 : 0), step: 'Reading the answer key' },
    error: null, pageErrors: [], questions: [], savedQuizId: null, updatedAt: '',
  };
  saveDraft(draft);
  running.add(pyqId);

  (async () => {
    try {
      let keys: Record<string, Record<number, string>> = {};
      if (ak) {
        const akPages = Math.min(await pageCount(ak), 8);
        const imgs = await renderPages(ak, Array.from({ length: akPages }, (_, i) => i + 1), 1.4);
        keys = parseKeyReply(await geminiVision(KEY_PROMPT, imgs, 8000));
        draft.keySeries = Object.keys(keys).sort();
        draft.progress.done++;
        saveDraft(draft);
      }
      const found: PageQuestion[] = [];
      const seriesSeen: string[] = [];
      const chunks: number[][] = [];
      for (let start = 1; start <= total; start += PAGES_PER_CALL) {
        chunks.push(Array.from({ length: Math.min(PAGES_PER_CALL, total - start + 1) }, (_, i) => start + i));
      }
      // Two calls at a time: a 48-page booklet takes about ten minutes instead of twenty.
      let next = 0;
      const worker = async () => {
        while (next < chunks.length) {
          const pages = chunks[next++];
          try {
            const imgs = await renderPages(qp, pages);
            const r = parsePageReply(await geminiVision(PAGE_PROMPT, imgs));
            if (r.series) seriesSeen.push(r.series);
            found.push(...r.questions);
          } catch (err: any) {
            console.warn(`[PyqImporter] ${paper.paperName} pages ${pages.join(',')}:`, err?.message || err);
            draft.pageErrors.push(...pages);
          }
          draft.progress.done += pages.length;
          draft.progress.step = `Read ${draft.progress.done - (ak ? 1 : 0)} of ${total} pages`;
          saveDraft(draft);
        }
      };
      await Promise.all([worker(), worker()]);
      draft.pageErrors.sort((a, b) => a - b);
      const series = draft.series || mostCommon(seriesSeen) || (draft.keySeries.length === 1 ? draft.keySeries[0] : 'A');
      draft.series = series;
      draft.questions = mergeQuestions(found, keys[series] || null);
      draft.keys = keys;
      draft.status = 'READY';
      draft.progress.step = 'Ready for review';
    } catch (err: any) {
      draft.status = 'FAILED';
      draft.error = String(err?.message || err);
    } finally {
      running.delete(pyqId);
      saveDraft(draft);
    }
  })();
  return draft;
}

function mostCommon(list: string[]): string | null {
  const n = new Map<string, number>();
  for (const s of list) n.set(s, (n.get(s) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export interface QuestionPatch {
  number: number;
  questionText?: string; questionTextHi?: string;
  options?: Partial<Record<Letter, string>>; optionsHi?: Partial<Record<Letter, string>>;
  correctAnswer?: Letter | null; include?: boolean;
}

/** Admin edits: change the series (re-fills answers from the stored key), or fix single questions. */
export function updateDraft(pyqId: string, patch: { quizTitle?: string; series?: string; questions?: QuestionPatch[] }): ImportDraft {
  const d = getDraft(pyqId);
  if (!d) throw new ImportError(404, 'No import for this paper yet.');
  if (d.status !== 'READY') throw new ImportError(409, d.status === 'SAVED' ? 'This paper is already saved.' : 'The paper is still being read.');
  if (patch.quizTitle && patch.quizTitle.trim()) d.quizTitle = patch.quizTitle.trim().slice(0, 200);
  if (patch.series && patch.series !== d.series && d.keys?.[patch.series]) {
    d.series = patch.series;
    const key = d.keys[patch.series];
    for (const q of d.questions) {
      const k = key[q.number];
      q.correctAnswer = k && (LETTERS as readonly string[]).includes(k) ? k as Letter : null;
    }
  }
  for (const p of patch.questions || []) {
    const q = d.questions.find(x => x.number === p.number);
    if (!q) continue;
    if (typeof p.questionText === 'string') q.questionText = cleanText(p.questionText);
    if (typeof p.questionTextHi === 'string') q.questionTextHi = cleanText(p.questionTextHi);
    for (const field of ['options', 'optionsHi'] as const) {
      const o = p[field];
      if (o) for (const l of LETTERS) if (typeof o[l] === 'string') q[field][l] = cleanText(o[l]);
    }
    if (p.correctAnswer === null || (p.correctAnswer && (LETTERS as readonly string[]).includes(p.correctAnswer))) q.correctAnswer = p.correctAnswer ?? null;
    if (typeof p.include === 'boolean') q.include = p.include;
  }
  // Problems that an edit fixed go away; "no English version" stays as a note.
  for (const q of d.questions) {
    const noEnglish = q.problems.includes('No English version found');
    q.problems = problemsOf(q, { hasEnglish: !noEnglish, keyMark: d.keys && Object.keys(d.keys).length ? '' : null });
  }
  saveDraft(d);
  return d;
}

function newId(prefix: string): string { return `${prefix}${crypto.randomBytes(8).toString('hex')}`; }

/**
 * Saves the included questions as one hidden quiz (not in any course) whose title carries the exam, year and "PYQ",
 * so the topic tagger marks them as PYQs of that year. Returns the quiz id and how many questions were saved.
 */
export async function saveDraftToBank(pyqId: string): Promise<{ quizId: string; saved: number }> {
  const d = getDraft(pyqId);
  if (!d) throw new ImportError(404, 'No import for this paper yet.');
  if (d.status === 'SAVED') throw new ImportError(409, 'This paper is already saved.');
  if (d.status !== 'READY') throw new ImportError(409, 'The paper is still being read.');
  const chosen = d.questions.filter(q => q.include);
  const bad = chosen.filter(q => !q.correctAnswer || LETTERS.some(l => !q.options[l]) || !q.questionText);
  if (bad.length) throw new ImportError(400, `Questions ${bad.map(q => q.number).join(', ')} need an answer, four options and the question text, or must be left out.`);
  if (!chosen.length) throw new ImportError(400, 'No questions are chosen.');

  const quizId = newId('qz-pyq-');
  const csat = /CSAT/i.test(d.quizTitle);
  const [marks, negativeMarks] = d.exam === 'UPSC' ? (csat ? [2.5, 0.83] : [2, 0.66]) : [1, 0.33];
  const description = `${d.paperName}: previous year questions for PYQ Samagra (series ${d.series || 'A'} answer key).`;
  const rows = chosen.map((q, i) => ({
    id: newId('q-pyq-'), quizId, questionText: q.questionText,
    optionA: q.options.A, optionB: q.options.B, optionC: q.options.C, optionD: q.options.D, correctAnswer: q.correctAnswer,
    questionTextHi: q.questionTextHi || null, optionAHi: q.optionsHi.A || null, optionBHi: q.optionsHi.B || null,
    optionCHi: q.optionsHi.C || null, optionDHi: q.optionsHi.D || null, marks, negativeMarks, orderIndex: i,
  }));
  // The same calls the Test Series admin uses: they cope with the older and newer shapes of lms_quizzes.
  // The quiz is unpublished and belongs to no real course, so it never shows up as a test of its own.
  await lmsDB.createQuiz({ id: quizId, courseId: 'pyq-samagra', lessonId: null, title: d.quizTitle, description, timeLimitMins: 120, passingScore: 0, isPublished: false, isFree: false });
  await lmsDB.createQuestionsBatch(quizId, rows);
  d.status = 'SAVED';
  d.savedQuizId = quizId;
  saveDraft(d);
  return { quizId, saved: rows.length };
}

export function deleteDraft(pyqId: string): void {
  if (running.has(pyqId)) throw new ImportError(409, 'This paper is still being read.');
  const f = draftFile(pyqId);
  const d = getDraft(pyqId);
  if (d?.status === 'SAVED') throw new ImportError(409, 'A saved paper cannot be discarded here; its questions are in the question bank.');
  if (fs.existsSync(f)) fs.unlinkSync(f);
}
