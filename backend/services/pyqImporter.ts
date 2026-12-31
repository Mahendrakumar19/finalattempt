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
import { detectExam, isExamCode } from '../data/exams';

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
  /** The comprehension passage the question is based on, when there is one. */
  passage?: string;
  /** The question is based on a passage, whether or not the passage was read. */
  passageBased?: boolean;
  /** The image (1-based, in the call) on which the question starts. */
  image?: number;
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
  /** Set when a saved paper is read again: saving the new reading replaces this quiz and its questions. */
  replacesQuizId?: string | null;
  updatedAt: string;
}

// ── Gemini ────────────────────────────────────────────────────────────────

const VISION_MODELS = ['gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-pro-preview'];

/** Sends a prompt with page images and returns the parsed JSON reply. Tries every key and model before giving up. */
export async function geminiVision(prompt: string, images: Buffer[], maxOutputTokens = 12000, timeoutMs = 120000, models = VISION_MODELS): Promise<any> {
  const keys = autoNewsAgent.getApiKeys();
  if (!keys.length) throw new ImportError(503, 'No Gemini API key is set on the server (GEMINI_API_KEY or GEMINI_API_KEYS).');
  const parts = [
    { text: prompt },
    ...images.map(b => ({ inline_data: { mime_type: 'image/jpeg', data: b.toString('base64') } })),
  ];
  const errors: string[] = [];
  for (const model of models) {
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
Return JSON: {"series": "<booklet series letter printed on the page such as A, B, C or D, or null>", "passages": [{"lang": "en" or "hi", "questions": [11, 12], "text": "..."}], "questions": [{"number": 1, "image": 1, "lang": "en" or "hi", "passageBased": false, "passage": "", "text": "...", "options": {"A": "...", "B": "...", "C": "...", "D": "..."}, "hasFigure": false}]}
Rules:
- "image" is the position (1, 2, 3 ...) of the image on which the question starts.
- "text" is the full question stem without its question number and without the options: keep numbered statements, list items, "Question", "Statement I/II", match-the-following columns and the closing line ("Which of the statements given above is/are correct?"), each on its own line with \\n.
- Comprehension: list every passage in "passages" with the numbers of ALL the questions that follow it (the directions say how many, such as "the following 2 (two) items"; they run until the next passage or the next directions), and the WHOLE passage word for word in "text", without the directions line. A passage often starts on an earlier page or column than its questions: join all of it. If part of it is not on any image, give what you can see. On each of those questions set "passageBased": true; "passage" may stay empty.
- Write mathematics as plain text with Unicode: x², x³, √x, ≤, ≥, ≠, ×, ÷, π, ½, fractions as (a+b)/c. Never use LaTeX, "$" or backslash commands.
- A table: write one row per line with cells separated by " | ", the header row first.
- Options are printed as (a) (b) (c) (d) in English and also as (a)-(d) in Hindi: map them to A, B, C, D. Option text without the marker.
- hasFigure is true only when the question needs a map, diagram, chart or picture that cannot be written as text.
- If a question continues from the previous page, skip it. If it continues onto the next page, give what is visible.
- Ignore instructions, page numbers, booklet codes, "Space for rough work" and other non-question text.
- Hindi must stay in Devanagari exactly as printed.`;

/** Added when the first images are earlier pages: they are only there to complete passages. */
export function contextNote(n: number): string {
  return `
The first ${n === 1 ? 'image is the previous page' : `${n} images are the previous pages`}, given only as context so that a passage starting there can be read in full (English and Hindi pages may alternate, so a passage can start two pages back). Do not return questions that start on ${n === 1 ? 'that image' : 'those images'}.`;
}

function cleanText(s: unknown): string {
  return String(s ?? '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const SUPERSCRIPT: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', n: 'ⁿ', '-': '⁻', '+': '⁺' };
const LATEX_SYMBOLS: Record<string, string> = {
  times: '×', div: '÷', cdot: '·', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', pi: 'π', theta: 'θ',
  alpha: 'α', beta: 'β', gamma: 'γ', infty: '∞', pm: '±', circ: '°', degree: '°', rightarrow: '→', to: '→',
  left: '', right: '', quad: ' ', qquad: ' ', text: '', mathrm: '', mathbf: '', ldots: '…', dots: '…', cdots: '…', percent: '%',
};

/** Turns LaTeX maths that slipped through (such as $x^2 < \\sqrt{y}$) into plain Unicode text. A lone "$" (dollars) stays. */
export function plainMaths(input: string): string {
  if (!/\\[a-zA-Z]|\$[^$\n]+\$/.test(input)) return input;
  const convert = (m: string): string => {
    let s = m;
    for (let i = 0; i < 3; i++) {
      s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a, b) => `${/^[\w.]+$/.test(a) ? a : `(${a})`}/${/^[\w.]+$/.test(b) ? b : `(${b})`}`)
        .replace(/\\sqrt\s*\{([^{}]*)\}/g, (_, a) => `√${/^[\w.]+$/.test(a) ? a : `(${a})`}`)
        .replace(/\\(?:text|mathrm|mathbf|operatorname)\s*\{([^{}]*)\}/g, '$1');
    }
    return s.replace(/\^\{([0-9n+-]+)\}|\^([0-9n])/g, (_, a, b) => [...String(a ?? b)].map(c => SUPERSCRIPT[c] ?? c).join(''))
      .replace(/_\{([^{}]*)\}/g, '$1')
      .replace(/\\([a-zA-Z]+)/g, (_, w) => (w in LATEX_SYMBOLS ? LATEX_SYMBOLS[w] : w))
      .replace(/\\[,;! ]/g, ' ')
      .replace(/\\%/g, '%')
      .replace(/[{}]/g, '');
  };
  // Only a pair that holds maths: "$x^2 < y$" or "$m$", not the text between two dollar amounts ("$ 100 and $ 200").
  const looksLikeMaths = (m: string) => /\\[a-zA-Z]/.test(m) || !/(^|[^a-zA-Z])[a-zA-Z]{3,}/.test(m);
  return input.replace(/\$([^$\n]+)\$/g, (whole, m) => (looksLikeMaths(m) ? convert(m) : whole))
    .replace(/\\(?:[dt]?frac|sqrt|times|div|le|leq|ge|geq|ne|neq|pi|cdot|pm|infty|theta|alpha|beta|gamma)\b[^\s,;.]*/g, m => convert(m))
    .replace(/[ \t]{2,}/g, ' ');
}

/** Drops options the model copied into the stem: a closing block of (a) ... (b) ... (c) ... (d) ... lines. */
export function withoutOptions(text: string): string {
  const m = text.match(/\n\s*\(a\)[^\n]*(\n[^\n]*){0,12}?\n\s*\(d\)[^\n]*\s*$/i);
  return m && m.index ? text.slice(0, m.index).trim() : text;
}

/** A question as stored: plain maths, no leading question number. */
export function stemText(s: unknown): string {
  return plainMaths(cleanText(s)).replace(/^\(?\d{1,3}\s*[.)]\s+(?!\d)/, '').trim();
}

function langOf(text: string, label?: unknown): 'en' | 'hi' {
  const deva = (text.match(/[\u0900-\u097F]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  return deva > latin * 0.5 ? 'hi' : deva === 0 && latin > 0 ? 'en' : label === 'hi' ? 'hi' : 'en';
}

export function parsePageReply(reply: any): { series: string | null; questions: PageQuestion[] } {
  const list: any[] = Array.isArray(reply) ? reply : Array.isArray(reply?.questions) ? reply.questions : Array.isArray(reply?.items) ? reply.items : [];
  const questions: PageQuestion[] = [];
  for (const q of list) {
    const number = Math.round(Number(q?.number));
    if (!(number >= 1 && number <= 200)) continue;
    const text = withoutOptions(stemText(q?.text));
    // The language comes from the text itself, not from the model's label, which is sometimes wrong.
    const lang = langOf(text, q?.lang);
    const options: Partial<Record<Letter, string>> = {};
    const raw = q?.options || {};
    for (const l of LETTERS) {
      const v = raw[l] ?? raw[l.toLowerCase()];
      if (v != null && cleanText(v)) options[l] = plainMaths(cleanText(v)).replace(/^\(?[a-dA-D]\)\s*/, '');
    }
    if (!text) continue;
    const passage = plainMaths(cleanText(q?.passage));
    const image = Math.round(Number(q?.image)) || undefined;
    questions.push({ number, lang, text, options, hasFigure: !!q?.hasFigure, passage: passage || undefined, passageBased: !!q?.passageBased || !!passage, image });
  }
  // Passages listed on their own: give each to every question it names, in the same language.
  for (const p of Array.isArray(reply?.passages) ? reply.passages : []) {
    const text = plainMaths(cleanText(p?.text));
    if (!text) continue;
    const lang = langOf(text, p?.lang);
    const nums = new Set((Array.isArray(p?.questions) ? p.questions : []).map((n: unknown) => Math.round(Number(n))));
    for (const q of questions) {
      if (q.lang === lang && nums.has(q.number)) {
        q.passageBased = true;
        if (!q.passage || q.passage.length < text.length) q.passage = text;
      }
    }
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
    const score = (x: PageQuestion) => x.text.length + (x.passage?.length || 0) + Object.keys(x.options).length * 20;
    if (!prev || score(q) > score(prev)) slot[q.lang] = q;
    byNo.set(q.number, slot);
  }
  const numbers = [...byNo.keys()].sort((a, b) => a - b);
  return numbers.map(number => {
    const { en, hi } = byNo.get(number)!;
    const main = en || hi!;
    const opts = (q?: PageQuestion) => Object.fromEntries(LETTERS.map(l => [l, q?.options[l] || ''])) as Record<Letter, string>;
    const k = key?.[number];
    const passageBased = !!(en?.passageBased || hi?.passageBased);
    const missingPassage = passageBased && (!main.passage || (!!hi && !hi.passage));
    const q: DraftQuestion = {
      number, questionText: withPassage(main), questionTextHi: hi ? withPassage(hi) : '', options: opts(main), optionsHi: opts(hi),
      correctAnswer: k && (LETTERS as readonly string[]).includes(k) ? k as Letter : null,
      hasFigure: !!(en?.hasFigure || hi?.hasFigure), include: false, problems: [],
    };
    q.problems = problemsOf(q, { hasEnglish: !!en, keyMark: key ? (k ?? '') : null });
    if (missingPassage) q.problems.push(PASSAGE_PROBLEM);
    // Without an English version the English text would be Hindi: leave it for the admin to fill in.
    q.include = !!en && !!q.correctAnswer && !q.hasFigure && !missingPassage && LETTERS.every(l => q.options[l]) && !!q.questionText;
    return q;
  });
}

export const PASSAGE_PROBLEM = 'Based on a passage, but the passage was not read in full: add it to the question text';

/** The passage, a blank line, then the question: how a comprehension question is stored and shown. */
function withPassage(q: PageQuestion): string {
  if (!q.passage) return q.text;
  return `${q.lang === 'hi' ? 'गद्यांश' : 'Passage'}:\n${q.passage}\n\n${q.text}`;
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
  /** Uploaded in the importer itself, not under Downloads. */
  uploaded?: boolean;
}

async function prismaClient(): Promise<any> {
  const mod = await import('../prisma');
  return (mod as any).prisma;
}

// ── Papers uploaded in the importer itself (not shown under Downloads) ──
// Kept in <data>/uploads/pyq-import/<id>/ as paper.pdf, key.pdf and meta.json.

const OWN_DIR = path.join(PERSISTENT_DIR, 'uploads', 'pyq-import');
const OWN_PREFIX = 'up-';
export const OWN_MAX_BYTES = 60 * 1024 * 1024;

interface OwnMeta { id: string; paperName: string; year: number; examCode: string | null; createdAt: string; paperFile: string; keyFile: string | null }

const isPdf = (b: Buffer) => b.length > 4 && b.subarray(0, 5).toString('latin1') === '%PDF-';

function ownPapers(): PaperInfo[] {
  if (!fs.existsSync(OWN_DIR)) return [];
  const out: PaperInfo[] = [];
  for (const id of fs.readdirSync(OWN_DIR)) {
    try {
      const dir = path.join(OWN_DIR, id);
      const m: OwnMeta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
      const file = (name: string, label: string) => {
        const full = path.join(dir, name);
        return fs.existsSync(full) ? { path: `uploads/pyq-import/${id}/${name}`, name: label, size: fs.statSync(full).size } : null;
      };
      out.push({
        id: m.id, paperName: m.paperName, year: m.year, stage: 'PRELIMS', examCode: m.examCode, examName: m.examCode || '',
        questionPaper: file('paper.pdf', m.paperFile), answerKey: m.keyFile ? file('key.pdf', m.keyFile) : null, uploaded: true,
      });
    } catch { /* skip a broken folder */ }
  }
  return out;
}

/** Saves a paper PDF (and its answer key, if given) for import. Returns the new paper. */
export function addOwnPaper(input: { paperName: string; year: number; examCode: string | null; paper: { buffer: Buffer; name: string }; key?: { buffer: Buffer; name: string } | null }): PaperInfo {
  const paperName = input.paperName.replace(/\s+/g, ' ').trim().slice(0, 150);
  if (!paperName) throw new ImportError(400, 'Give the paper a name, for example "UPSC Prelims 2025 GS Paper I".');
  if (!(input.year >= 1979 && input.year <= 2100)) throw new ImportError(400, 'Give the year of the paper.');
  if (input.examCode && !isExamCode(input.examCode)) throw new ImportError(400, 'Unknown exam.');
  if (!isPdf(input.paper.buffer)) throw new ImportError(400, 'The question paper must be a PDF file.');
  if (input.key && !isPdf(input.key.buffer)) throw new ImportError(400, 'The answer key must be a PDF file.');
  const id = `${OWN_PREFIX}${crypto.randomBytes(6).toString('hex')}`;
  const dir = path.join(OWN_DIR, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'paper.pdf'), input.paper.buffer);
  if (input.key) fs.writeFileSync(path.join(dir, 'key.pdf'), input.key.buffer);
  const meta: OwnMeta = {
    id, paperName, year: input.year, examCode: input.examCode, createdAt: new Date().toISOString(),
    paperFile: path.basename(input.paper.name || 'paper.pdf').slice(0, 120), keyFile: input.key ? path.basename(input.key.name || 'key.pdf').slice(0, 120) : null,
  };
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 1));
  return ownPapers().find(p => p.id === id)!;
}

/** Removes an uploaded paper and its draft. A paper saved to the question bank stays (its questions are in use). */
export function removeOwnPaper(id: string): void {
  if (!id.startsWith(OWN_PREFIX) || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new ImportError(400, 'Only papers uploaded here can be removed here.');
  if (running.has(id)) throw new ImportError(409, 'This paper is still being read.');
  const d = getDraft(id);
  if (d?.status === 'SAVED') throw new ImportError(409, 'This paper is saved to the question bank, so it cannot be removed.');
  const f = draftFile(id);
  if (fs.existsSync(f)) fs.unlinkSync(f);
  fs.rmSync(path.join(OWN_DIR, id), { recursive: true, force: true });
}

/** Prelims papers with a question paper PDF: the only ones with multiple-choice questions. */
export async function listPapers(): Promise<PaperInfo[]> {
  const own = ownPapers();
  const prisma = await prismaClient();
  const rows: PaperInfo[] = (await prisma.pYQ.findMany({
    where: { stage: 'PRELIMS', questionPaperMediaId: { not: null } },
    include: { exam: true, questionPaper: true, answerKey: true },
    orderBy: [{ year: 'desc' }, { paperName: 'asc' }],
  })).map((r: any) => ({
    id: r.id, paperName: r.paperName, year: r.year, stage: r.stage,
    examCode: detectExam(`${r.exam?.code || ''} ${r.exam?.name || ''}`) || detectExam(r.paperName),
    examName: r.exam?.name || '',
    questionPaper: r.questionPaper ? { path: r.questionPaper.storagePath, name: r.questionPaper.originalName || r.questionPaper.fileName, size: r.questionPaper.size } : null,
    answerKey: r.answerKey ? { path: r.answerKey.storagePath, name: r.answerKey.originalName || r.answerKey.fileName, size: r.answerKey.size } : null,
  }));
  return [...own, ...rows].sort((a: PaperInfo, b: PaperInfo) => b.year - a.year || a.paperName.localeCompare(b.paperName));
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
/** The background reading of each paper, so the queue can wait for one to finish. */
const runs = new Map<string, Promise<void>>();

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
/** Earlier pages sent with each call so a passage that starts there is read in full. */
const CONTEXT_PAGES = 2;

/** Starts reading a paper in the background. The draft is saved after every page so progress can be shown. */
export async function startImport(pyqId: string, opts: { series?: string | null; replace?: boolean } = {}): Promise<ImportDraft> {
  if (running.has(pyqId)) throw new ImportError(409, 'This paper is already being read.');
  const prev = getDraft(pyqId);
  if (prev?.status === 'SAVED' && !opts.replace) throw new ImportError(409, 'This paper is already saved to the question bank. Read it again to replace those questions.');
  // A paper read again keeps pointing at the quiz it will replace, also when the new reading is started over.
  const replacesQuizId = prev?.status === 'SAVED' ? prev.savedQuizId : prev?.replacesQuizId ?? null;
  const paper = ownPapers().find(p => p.id === pyqId) || (await listPapers()).find(p => p.id === pyqId);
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
    error: null, pageErrors: [], questions: [], savedQuizId: null, replacesQuizId, updatedAt: '',
  };
  saveDraft(draft);
  running.add(pyqId);

  const job = (async () => {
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
      // A passage often starts on the page before its questions, so each call also gets that page as context.
      // Two calls at a time: a 48-page booklet takes about ten minutes instead of twenty.
      let next = 0;
      const worker = async () => {
        while (next < chunks.length) {
          const pages = chunks[next++];
          try {
            const before = Array.from({ length: Math.min(CONTEXT_PAGES, pages[0] - 1) }, (_, i) => pages[0] - Math.min(CONTEXT_PAGES, pages[0] - 1) + i);
            const imgs = await renderPages(qp, [...before, ...pages]);
            const r = parsePageReply(await geminiVision(before.length ? PAGE_PROMPT + contextNote(before.length) : PAGE_PROMPT, imgs, 16000));
            // Questions that start on a context page are read by the call for that page.
            r.questions = r.questions.filter(q => !q.image || q.image > before.length);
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
  runs.set(pyqId, job);
  job.finally(() => runs.delete(pyqId));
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
    // The passage note goes once the admin has put a passage into the question.
    const noPassage = q.problems.includes(PASSAGE_PROBLEM) && !/^(Passage|गद्यांश):/.test(q.questionText);
    q.problems = problemsOf(q, { hasEnglish: !noEnglish, keyMark: d.keys && Object.keys(d.keys).length ? '' : null });
    if (noPassage) q.problems.push(PASSAGE_PROBLEM);
  }
  saveDraft(d);
  return d;
}

function newId(prefix: string): string { return `${prefix}${crypto.randomBytes(8).toString('hex')}`; }

/**
 * Saves the included questions as one hidden quiz (not in any course) whose title carries the exam, year and "PYQ",
 * so the topic tagger marks them as PYQs of that year. Returns the quiz id and how many questions were saved.
 */
export async function saveDraftToBank(pyqId: string): Promise<{ quizId: string; saved: number; replaced: number }> {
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
  // A paper read again: the new questions are in, so the earlier ones go.
  let replaced = 0;
  if (d.replacesQuizId && d.replacesQuizId !== quizId) {
    replaced = (await lmsDB.getQuestionsByQuizId(d.replacesQuizId).catch(() => [])).length;
    await lmsDB.deleteQuiz(d.replacesQuizId);
  }
  d.status = 'SAVED';
  d.savedQuizId = quizId;
  d.replacesQuizId = null;
  saveDraft(d);
  return { quizId, saved: rows.length, replaced };
}

export function deleteDraft(pyqId: string): void {
  if (running.has(pyqId)) throw new ImportError(409, 'This paper is still being read.');
  const f = draftFile(pyqId);
  const d = getDraft(pyqId);
  if (d?.status === 'SAVED') throw new ImportError(409, 'A saved paper cannot be discarded here; its questions are in the question bank.');
  if (fs.existsSync(f)) fs.unlinkSync(f);
}

// ── Reading many papers one after another ──
// Kept in memory: a server restart empties the queue (the paper being read then shows as stopped).

const queue: string[] = [];
let queueRunning = false;
/** Why a queued paper could not start (it never got a draft), until it is queued or started again. */
const queueErrors = new Map<string, string>();
export const queueErrorOf = (id: string) => queueErrors.get(id) || null;

/** Papers waiting in the queue, in order. */
export const queuedPapers = () => [...queue];

/** Adds papers to the queue; papers already read, saved, queued or being read are left out. Returns how many were added. */
export function queueImports(ids: string[]): number {
  let added = 0;
  for (const id of ids) {
    draftFile(id); // checks the id
    const d = getDraft(id);
    if (queue.includes(id) || running.has(id) || (d && d.status !== 'FAILED')) continue;
    queue.push(id);
    queueErrors.delete(id);
    added++;
  }
  void runQueue();
  return added;
}

/** Takes a paper out of the queue before its turn. */
export function unqueue(id: string): boolean {
  const i = queue.indexOf(id);
  if (i < 0) return false;
  queue.splice(i, 1);
  return true;
}

async function runQueue(): Promise<void> {
  if (queueRunning) return;
  queueRunning = true;
  try {
    while (queue.length) {
      // One paper at a time: each already reads two pages at once, and Gemini limits how fast it answers.
      if (running.size) { await Promise.race([...runs.values()]).catch(() => {}); continue; }
      const id = queue.shift()!;
      try {
        await startImport(id);
        await runs.get(id)?.catch(() => {});
      } catch (err: any) {
        console.warn(`[PyqImporter] queued paper ${id} could not start:`, err?.message || err);
        queueErrors.set(id, String(err?.message || err).slice(0, 200));
      }
    }
  } finally {
    queueRunning = false;
  }
}
