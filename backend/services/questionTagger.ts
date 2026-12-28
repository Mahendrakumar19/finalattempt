// Question bank tags (Practice Lab, phase 1).
// Every question in lms_questions gets one tag row: exam, subject → topic → micro-topic, source, PYQ year,
// difficulty and skill. An AI pass fills them in; tags it is not sure of wait for an admin to review.
// MySQL: tables from migrations/2027_04_question_tags.sql. Local JSON mode: db.localStore.questionTags.

import { db, mysqlPool, lmsLocalQuestions, lmsLocalQuizzes } from '../db';
import { autoNewsAgent } from './autoNewsAgent';
import { TAXONOMY, TAXONOMY_BY_ID, lineage, TaxNode, nodeFitsExam } from '../data/questionTaxonomy';
import { EXAM_CODES, detectExam, isExamCode } from '../data/exams';

export const SOURCE_TYPES = ['FA_TEST', 'PYQ', 'NCERT', 'CA', 'DAILY_QUIZ'] as const;
export const SKILLS = ['FACT', 'CONCEPT', 'APPLICATION'] as const;
export const STATUSES = ['AUTO', 'NEEDS_REVIEW', 'REVIEWED', 'FAILED'] as const;
/** How a question is asked; PYQ Samagra tells a student which kind they slip on most. */
export const QTYPES = ['DIRECT', 'STATEMENT', 'ASSERTION_REASON', 'MATCH', 'CHRONOLOGY', 'NUMERICAL', 'MAP'] as const;
/** Exam codes a tag may carry (see data/exams.ts). */
export const EXAMS = EXAM_CODES;

export type SourceType = typeof SOURCE_TYPES[number];
export type TagStatus = typeof STATUSES[number];

/** Below this confidence a tag is saved as NEEDS_REVIEW instead of AUTO. */
export const REVIEW_BELOW = 0.75;

export interface QuestionTag {
  questionId: string;
  exam: string | null;
  subjectId: string | null;
  topicId: string | null;
  microTopicId: string | null;
  sourceType: SourceType;
  pyqYear: number | null;
  caYear: number | null;
  caMonth: number | null;
  difficulty: number | null;
  skill: string | null;
  /** One of QTYPES, or null when not known. */
  qtype: string | null;
  /** The answer was worked out by AI, not taken from an official answer key. */
  aiAnswer: boolean;
  confidence: number | null;
  status: TagStatus;
  taggedBy: string | null;
  note: string | null;
  updatedAt: string;
}

export class TagError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// ── Storage ────────────────────────────────────────────────────────────────

const NO_TABLES = 'Question tags are not switched on yet. Run backend/migrations/2027_04_question_tags.sql first.';

function missingTable(err: any): boolean {
  return err?.code === 'ER_NO_SUCH_TABLE';
}

export function localTags(): QuestionTag[] {
  const store: any = db.localStore;
  if (!Array.isArray(store.questionTags)) store.questionTags = [];
  return store.questionTags;
}

export function rowToTag(r: any): QuestionTag {
  return {
    questionId: r.question_id,
    exam: r.exam ?? null,
    subjectId: r.subject_id ?? null,
    topicId: r.topic_id ?? null,
    microTopicId: r.micro_topic_id ?? null,
    sourceType: r.source_type || 'FA_TEST',
    pyqYear: r.pyq_year ?? null,
    caYear: r.ca_year ?? null,
    caMonth: r.ca_month ?? null,
    difficulty: r.difficulty ?? null,
    skill: r.skill ?? null,
    qtype: r.question_type ?? null,
    aiAnswer: !!Number(r.ai_answer || 0),
    confidence: r.confidence == null ? null : Number(r.confidence),
    status: r.status || 'AUTO',
    taggedBy: r.tagged_by ?? null,
    note: r.note ?? null,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : '',
  };
}

let taxonomySeeded = false;

/** Copy the topic tree from the code file into question_taxonomy (MySQL only). */
async function ensureTaxonomyRows(): Promise<void> {
  if (!mysqlPool || taxonomySeeded) return;
  try {
    const values = TAXONOMY.map(n => [n.id, n.parentId, n.level, n.en, n.hi, n.exams.join(','), n.sort]);
    for (let i = 0; i < values.length; i += 200) {
      await mysqlPool.query(
        `INSERT INTO question_taxonomy (id, parent_id, level, name_en, name_hi, exams, sort_order) VALUES ?
         ON DUPLICATE KEY UPDATE parent_id = VALUES(parent_id), level = VALUES(level), name_en = VALUES(name_en),
           name_hi = VALUES(name_hi), exams = VALUES(exams), sort_order = VALUES(sort_order), is_active = 1`,
        [values.slice(i, i + 200)]
      );
    }
    taxonomySeeded = true;
  } catch (err: any) {
    if (missingTable(err)) throw new TagError(503, NO_TABLES);
    throw err;
  }
}

/** False once MySQL said question_type and ai_answer are missing (migration 2027_09 not run yet). */
let typeColumns = true;

export async function saveTag(tag: QuestionTag): Promise<void> {
  if (mysqlPool) {
    const cols = ['question_id', 'exam', 'subject_id', 'topic_id', 'micro_topic_id', 'source_type', 'pyq_year', 'ca_year', 'ca_month',
      'difficulty', 'skill', 'confidence', 'status', 'tagged_by', 'note'];
    const values: any[] = [tag.questionId, tag.exam, tag.subjectId, tag.topicId, tag.microTopicId, tag.sourceType, tag.pyqYear, tag.caYear, tag.caMonth,
      tag.difficulty, tag.skill, tag.confidence, tag.status, tag.taggedBy, tag.note];
    const run = (withTypes: boolean) => {
      const c = withTypes ? [...cols, 'question_type', 'ai_answer'] : cols;
      const v = withTypes ? [...values, tag.qtype ?? null, tag.aiAnswer ? 1 : 0] : values;
      return mysqlPool!.query(
        `INSERT INTO question_tags (${c.join(', ')}) VALUES (${c.map(() => '?').join(', ')})
         ON DUPLICATE KEY UPDATE ${c.slice(1).map(x => `${x} = VALUES(${x})`).join(', ')}`, v);
    };
    try {
      try { await run(typeColumns); }
      catch (err: any) {
        if (!typeColumns || err?.code !== 'ER_BAD_FIELD_ERROR') throw err;
        console.warn('[QuestionTagger] question_type and ai_answer are missing: run migrations/2027_09_samagra_guests_and_question_types.sql');
        typeColumns = false;
        await run(false);
      }
      return;
    } catch (err: any) {
      if (missingTable(err)) throw new TagError(503, NO_TABLES);
      throw err;
    }
  }
  const list = localTags();
  const saved = { ...tag, updatedAt: new Date().toISOString() };
  const i = list.findIndex(t => t.questionId === tag.questionId);
  if (i >= 0) list[i] = saved; else list.push(saved);
}

function flushLocal(): void {
  if (!mysqlPool) db.saveLocalData();
}

export async function getTags(questionIds: string[]): Promise<Map<string, QuestionTag>> {
  const out = new Map<string, QuestionTag>();
  if (questionIds.length === 0) return out;
  if (mysqlPool) {
    try {
      const [rows]: any = await mysqlPool.query('SELECT * FROM question_tags WHERE question_id IN (?)', [questionIds]);
      for (const r of rows) out.set(r.question_id, rowToTag(r));
      return out;
    } catch (err: any) {
      if (missingTable(err)) throw new TagError(503, NO_TABLES);
      throw err;
    }
  }
  const wanted = new Set(questionIds);
  for (const t of localTags()) if (wanted.has(t.questionId)) out.set(t.questionId, t);
  return out;
}

// ── Questions with their tags ──────────────────────────────────────────────

export interface QuestionRow {
  id: string;
  quizId: string;
  quizTitle: string;
  examHint: string | null;   // exam code or name of the test series, if known
  questionText: string;
  questionTextHi: string | null;
  options: string[];
  correctAnswer: string | null;
  explanation: string | null;
}

export interface ListFilter {
  status?: TagStatus | 'UNTAGGED';
  subjectId?: string;
  topicId?: string;
  microTopicId?: string;
  quizId?: string;
  maxConfidence?: number;
  search?: string;
  page?: number;
  pageSize?: number;
}

function stripHtml(s: any): string {
  return String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

function toQuestionRow(q: any, quizTitle: string, examHint: string | null): QuestionRow {
  return {
    id: q.id,
    quizId: q.quizId,
    quizTitle,
    examHint,
    questionText: stripHtml(q.questionText),
    questionTextHi: q.questionTextHi ? stripHtml(q.questionTextHi) : null,
    options: [q.optionA, q.optionB, q.optionC, q.optionD, q.optionE].filter(o => o != null && String(o).trim() !== '').map(stripHtml),
    correctAnswer: q.verifiedAnswer || q.correctAnswer || null,
    explanation: q.explanation ? stripHtml(q.explanation).slice(0, 600) : null,
  };
}

/**
 * All questions (or one quiz's) with titles; MySQL reads only what the page needs.
 * No JOINs: lms_* tables and the Prisma tables (TestSeries, Exam) may use different collations, and MySQL refuses
 * to compare such columns ("Illegal mix of collations"). The three reads are put together here instead.
 */
async function loadQuestions(opts: { quizId?: string; ids?: string[] } = {}): Promise<QuestionRow[]> {
  if (mysqlPool) {
    const where: string[] = [];
    const params: any[] = [];
    if (opts.quizId) { where.push('quizId = ?'); params.push(opts.quizId); }
    if (opts.ids) { if (opts.ids.length === 0) return []; where.push('id IN (?)'); params.push(opts.ids); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [rows]: any = await mysqlPool.query(
      `SELECT id, quizId, questionText, questionTextHi, optionA, optionB, optionC, optionD, optionE, correctAnswer, explanation
       FROM lms_questions ${whereSql} ORDER BY quizId, orderIndex, id`, params);
    if (rows.length === 0) return [];
    const quizIds = [...new Set(rows.map((r: any) => r.quizId))];
    const [quizzes]: any = await mysqlPool.query('SELECT id, title, courseId FROM lms_quizzes WHERE id IN (?)', [quizIds]);
    const quizById = new Map<string, any>(quizzes.map((z: any) => [z.id, z]));
    // The exam of a test series is only a hint for the AI; without these tables it is simply left out.
    const examBySeries = new Map<string, string>();
    try {
      const seriesIds = [...new Set(quizzes.map((z: any) => z.courseId).filter(Boolean))];
      if (seriesIds.length) {
        const [series]: any = await mysqlPool.query('SELECT id, examId FROM TestSeries WHERE id IN (?)', [seriesIds]);
        const examIds = [...new Set(series.map((t: any) => t.examId).filter(Boolean))];
        const [exams]: any = examIds.length ? await mysqlPool.query('SELECT id, code, name FROM Exam WHERE id IN (?)', [examIds]) : [[]];
        const examName = new Map<string, string>(exams.map((e: any) => [e.id, e.code || e.name]));
        for (const t of series) { const n = examName.get(t.examId); if (n) examBySeries.set(t.id, n); }
      }
    } catch (err: any) {
      console.warn('[QuestionTagger] exam hints unavailable:', err?.code || err?.message);
    }
    return rows.map((r: any) => {
      const z = quizById.get(r.quizId);
      return toQuestionRow(r, z?.title || '', (z && examBySeries.get(z.courseId)) || null);
    });
  }
  const titles = new Map(lmsLocalQuizzes.map((z: any) => [z.id, z.title || '']));
  let list = lmsLocalQuestions as any[];
  if (opts.quizId) list = list.filter(q => q.quizId === opts.quizId);
  if (opts.ids) { const s = new Set(opts.ids); list = list.filter(q => s.has(q.id)); }
  return list.map(q => toQuestionRow(q, titles.get(q.quizId) || '', null));
}

export interface ListedQuestion extends QuestionRow { tag: QuestionTag | null }

export async function listQuestions(f: ListFilter): Promise<{ items: ListedQuestion[]; total: number; page: number; pageSize: number }> {
  const page = Math.max(1, Math.floor(f.page || 1));
  const pageSize = Math.min(100, Math.max(5, Math.floor(f.pageSize || 25)));
  const all = await loadQuestions({ quizId: f.quizId });
  const tags = await getTags(all.map(q => q.id));
  const search = (f.search || '').trim().toLowerCase();
  const filtered = all.filter(q => {
    const t = tags.get(q.id) || null;
    if (f.status === 'UNTAGGED') { if (t) return false; }
    else if (f.status && t?.status !== f.status) return false;
    if (f.subjectId && t?.subjectId !== f.subjectId) return false;
    if (f.topicId && t?.topicId !== f.topicId) return false;
    if (f.microTopicId && t?.microTopicId !== f.microTopicId) return false;
    if (f.maxConfidence != null && !(t && t.confidence != null && t.confidence <= f.maxConfidence)) return false;
    if (search && !q.questionText.toLowerCase().includes(search) && !q.quizTitle.toLowerCase().includes(search)) return false;
    return true;
  });
  const items = filtered.slice((page - 1) * pageSize, page * pageSize).map(q => ({ ...q, tag: tags.get(q.id) || null }));
  return { items, total: filtered.length, page, pageSize };
}

export async function tagStats(): Promise<any> {
  const all = await loadQuestions();
  const tags = await getTags(all.map(q => q.id));
  const byStatus: Record<string, number> = { UNTAGGED: 0, AUTO: 0, NEEDS_REVIEW: 0, REVIEWED: 0, FAILED: 0 };
  const bySubject: Record<string, number> = {};
  const bySource: Record<string, number> = {};
  for (const q of all) {
    const t = tags.get(q.id);
    if (!t) { byStatus.UNTAGGED++; continue; }
    byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    if (t.subjectId) bySubject[t.subjectId] = (bySubject[t.subjectId] || 0) + 1;
    bySource[t.sourceType] = (bySource[t.sourceType] || 0) + 1;
  }
  const quizzes = new Map<string, { quizId: string; title: string; total: number; tagged: number }>();
  for (const q of all) {
    const e = quizzes.get(q.quizId) || { quizId: q.quizId, title: q.quizTitle, total: 0, tagged: 0 };
    e.total++;
    if (tags.has(q.id)) e.tagged++;
    quizzes.set(q.quizId, e);
  }
  return { total: all.length, byStatus, bySubject, bySource, quizzes: [...quizzes.values()] };
}

// ── Taxonomy for clients ───────────────────────────────────────────────────

export async function taxonomyTree(exam?: string): Promise<any[]> {
  if (mysqlPool) await ensureTaxonomyRows().catch(() => { /* the tree is served from code either way */ });
  const keep = (n: TaxNode) => !exam || nodeFitsExam(n, exam);
  const children = (parentId: string | null): any[] =>
    TAXONOMY.filter(n => n.parentId === parentId && keep(n))
      .sort((a, b) => a.sort - b.sort)
      .map(n => ({ id: n.id, level: n.level, en: n.en, hi: n.hi, exams: n.exams, children: n.level < 3 ? children(n.id) : undefined }));
  return children(null);
}

// ── Manual edits ───────────────────────────────────────────────────────────

export interface ManualTagInput {
  exam?: string | null;
  nodeId?: string | null;        // the most specific node chosen (micro-topic, topic or subject)
  sourceType?: SourceType;
  pyqYear?: number | null;
  caYear?: number | null;
  caMonth?: number | null;
  difficulty?: number | null;
  skill?: string | null;
  qtype?: string | null;
  aiAnswer?: boolean;
  note?: string | null;
}

export async function setManualTag(questionId: string, input: ManualTagInput, userId: string): Promise<QuestionTag> {
  const [q] = await loadQuestions({ ids: [questionId] });
  if (!q) throw new TagError(404, 'Question not found.');
  if (input.nodeId && !TAXONOMY_BY_ID.has(input.nodeId)) throw new TagError(400, 'Unknown topic.');
  const prev = (await getTags([questionId])).get(questionId);
  const tree = input.nodeId !== undefined ? lineage(input.nodeId) : {
    subjectId: prev?.subjectId ?? null, topicId: prev?.topicId ?? null, microTopicId: prev?.microTopicId ?? null,
  };
  const tag: QuestionTag = {
    questionId,
    exam: input.exam !== undefined ? input.exam : prev?.exam ?? null,
    ...tree,
    sourceType: input.sourceType || prev?.sourceType || 'FA_TEST',
    pyqYear: input.pyqYear !== undefined ? input.pyqYear : prev?.pyqYear ?? null,
    caYear: input.caYear !== undefined ? input.caYear : prev?.caYear ?? null,
    caMonth: input.caMonth !== undefined ? input.caMonth : prev?.caMonth ?? null,
    difficulty: input.difficulty !== undefined ? input.difficulty : prev?.difficulty ?? null,
    skill: input.skill !== undefined ? input.skill : prev?.skill ?? null,
    qtype: input.qtype !== undefined ? input.qtype : prev?.qtype ?? null,
    aiAnswer: input.aiAnswer !== undefined ? input.aiAnswer : prev?.aiAnswer ?? false,
    confidence: 1,
    status: 'REVIEWED',
    taggedBy: userId,
    note: input.note !== undefined ? input.note : prev?.note ?? null,
    updatedAt: new Date().toISOString(),
  };
  await saveTag(tag);
  flushLocal();
  return tag;
}

/** Mark AI tags as checked without changing them. */
export async function acceptTags(questionIds: string[], userId: string): Promise<number> {
  const tags = await getTags(questionIds);
  let n = 0;
  for (const t of tags.values()) {
    if (!t.subjectId) continue; // nothing to accept
    await saveTag({ ...t, status: 'REVIEWED', taggedBy: userId });
    n++;
  }
  flushLocal();
  return n;
}

// ── Hints from the test title ──────────────────────────────────────────────

export function hintsFromTitle(title: string, examHint: string | null): { exam: string | null; sourceType: SourceType; pyqYear: number | null } {
  const t = `${title} ${examHint || ''}`;
  const exam = detectExam(t) || (/\bBihar\b|बिहार/i.test(t) ? 'BPSC' : null);
  const isPyq = /\bPYQs?\b|previous\s+years?|पिछले\s+वर्ष|विगत\s+वर्ष/i.test(t);
  const year = t.match(/\b(19[89]\d|20[0-4]\d)\b/);
  // A year in the title only means a PYQ when the title also says PYQ or names an exam paper ("UPSC Prelims 2019").
  const examPaper = year && (exam || /Prelims|प्रारंभिक/i.test(t)) && /(PSC|PCS|IAS|RAS|HCS|Prelims|प्रारंभिक).{0,25}\b(19[89]\d|20[0-4]\d)\b|\b(19[89]\d|20[0-4]\d)\b.{0,25}(PSC|PCS|IAS|RAS|HCS|Prelims|प्रारंभिक)/i.test(t);
  const sourceType: SourceType = isPyq || examPaper ? 'PYQ' : /\bNCERT\b|एनसीईआरटी/i.test(t) ? 'NCERT' : /current\s+affairs|करेंट\s+अफेयर्स|समसामयिकी/i.test(t) ? 'CA' : 'FA_TEST';
  return { exam, sourceType, pyqYear: sourceType === 'PYQ' && year ? Number(year[1]) : null };
}

/**
 * Paper labels inside the question text, e.g. "70th BPSC", "(UPSC 2019)", "UPPSC 2021".
 * Imported PYQs usually carry one; the BPSC number is kept as a note because it does not map to one year.
 */
export function hintsFromQuestion(text: string): { exam: string | null; pyqYear: number | null; paper: string | null } {
  const t = String(text || '');
  const bpsc = t.match(/\b(\d{2,3})\s*(?:st|nd|rd|th|वीं|वाँ|वां)?\s*(?:BPSC|बीपीएससी)\b/i);
  if (bpsc) return { exam: 'BPSC', pyqYear: null, paper: `${bpsc[1]}th BPSC` };
  // "UPPSC 2021", "(RAS 2018)", "UPSC CSE Prelims 2019": an exam name with a year close after it
  const dated = t.match(/\b([A-Z]{2,6}(?:\s*P(?:CS|SC))?)\b[^\d\n]{0,20}\b(19[89]\d|20[0-4]\d)\b/);
  if (dated) {
    const exam = detectExam(dated[1]);
    if (exam) return { exam, pyqYear: Number(dated[2]), paper: `${exam} ${dated[2]}` };
  }
  return { exam: null, pyqYear: null, paper: null };
}

// ── AI tagging ─────────────────────────────────────────────────────────────

const BATCH = 10;

function taxonomyPromptList(): string {
  // Only topics and micro-topics: the subject is part of every id.
  return TAXONOMY.filter(n => n.level >= 2).map(n => `${n.id} = ${n.en}`).join('\n');
}

let cachedList = '';

function buildPrompt(batch: QuestionRow[]): string {
  if (!cachedList) cachedList = taxonomyPromptList();
  const qs = batch.map((q, i) => {
    const opts = q.options.map((o, j) => `(${String.fromCharCode(97 + j)}) ${o.slice(0, 200)}`).join(' ');
    const text = (q.questionText || q.questionTextHi || '').slice(0, 1200);
    return `Q${i + 1} [id=${q.id}] [test: ${q.quizTitle.slice(0, 80)}]\n${text}\n${opts}${q.correctAnswer ? `\nAnswer: ${q.correctAnswer}` : ''}`;
  }).join('\n\n');
  return `You classify Indian civil services Prelims questions (UPSC CSE and BPSC) into a fixed topic tree.

TOPIC TREE (id = name). Ids have the form subject.topic or subject.topic.micro:
${cachedList}

RULES
- For each question pick the ONE most specific id from the list above that fits its main idea. Prefer a micro-topic (three parts). Use a topic id (two parts) only if no micro-topic fits.
- Use ONLY ids from the list. Never invent ids.
- difficulty: 1 = easy (direct fact), 2 = medium, 3 = hard (several statements, close options, or deep detail).
- skill: FACT (recall), CONCEPT (understanding), APPLICATION (apply or analyse).
- qtype, how the question is asked: DIRECT (a plain question), STATEMENT ("consider the following statements"), ASSERTION_REASON, MATCH (match the lists / pairs), CHRONOLOGY (arrange in order), NUMERICAL (calculation or reasoning), MAP (location or map based).
- exam: "BPSC" only if the question is about Bihar or clearly BPSC-specific, otherwise null (the paper's exam is taken from the test title).
- confidence: 0 to 1, how sure you are of the id.
- Questions may be in Hindi; classify them the same way.

QUESTIONS
${qs}

Reply with ONLY this JSON, one entry per question, in the same order:
{"tags":[{"id":"<the exact id from [id=...]>","node":"<topic id>","difficulty":2,"skill":"CONCEPT","qtype":"STATEMENT","exam":null,"confidence":0.9}]}`;
}

export interface AiTag { id: string; node: string; difficulty?: number; skill?: string; qtype?: string; exam?: string | null; confidence?: number }

/** Turn one AI answer into a tag; an unusable answer gives a FAILED tag. */
export function tagFromAi(q: QuestionRow, ai: AiTag | undefined, modelName = 'ai'): QuestionTag {
  const title = hintsFromTitle(q.quizTitle, q.examHint);
  const inText = hintsFromQuestion(`${q.questionText} ${q.questionTextHi || ''}`);
  const hints = inText.paper
    ? { exam: inText.exam || title.exam, sourceType: 'PYQ' as SourceType, pyqYear: inText.pyqYear ?? title.pyqYear }
    : title;
  const paperNote = inText.paper ? `Paper: ${inText.paper}` : null;
  const base = {
    questionId: q.id,
    exam: hints.exam,
    sourceType: hints.sourceType,
    pyqYear: hints.pyqYear,
    caYear: null, caMonth: null,
    qtype: null, aiAnswer: false,
    taggedBy: modelName,
    updatedAt: new Date().toISOString(),
  };
  const node = ai?.node && TAXONOMY_BY_ID.get(String(ai.node).trim());
  if (!ai || !node) {
    return { ...base, subjectId: null, topicId: null, microTopicId: null, difficulty: null, skill: null, confidence: 0,
      status: 'FAILED', note: ai ? `Unknown topic id from AI: ${String(ai.node).slice(0, 80)}` : 'No answer from AI for this question.' };
  }
  const tree = lineage(node.id);
  const difficulty = [1, 2, 3].includes(Number(ai.difficulty)) ? Number(ai.difficulty) : null;
  const skill = SKILLS.includes(String(ai.skill || '').toUpperCase() as any) ? String(ai.skill).toUpperCase() : null;
  const qtype = QTYPES.includes(String(ai.qtype || '').toUpperCase() as any) ? String(ai.qtype).toUpperCase() : null;
  let confidence = Math.max(0, Math.min(1, Number(ai.confidence)));
  if (!Number.isFinite(confidence)) confidence = 0.5;
  if (!tree.microTopicId) confidence = Math.min(confidence, 0.7); // topic only: always reviewed
  const aiExam = isExamCode(ai.exam) ? ai.exam : null;
  return {
    ...base,
    exam: hints.exam || aiExam,
    ...tree,
    difficulty,
    skill,
    qtype,
    confidence: Math.round(confidence * 1000) / 1000,
    status: confidence < REVIEW_BELOW ? 'NEEDS_REVIEW' : 'AUTO',
    note: paperNote,
  };
}

/** Every {...} in the reply that parses on its own (models sometimes send one object per question). */
export function parseAiTags(text: string): AiTag[] {
  const raw = String(text || '').replace(/```(?:json)?/gi, '');
  try {
    const whole = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    if (Array.isArray(whole?.tags)) return whole.tags;
  } catch { /* fall through to object-by-object */ }
  const out: AiTag[] = [];
  let depth = 0, start = -1, inStr = false, esc = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; continue; }
    if (c === '{') { if (depth === 0) start = i; depth++; }
    else if (c === '}' && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) {
        try {
          const o = JSON.parse(raw.slice(start, i + 1));
          if (Array.isArray(o?.tags)) out.push(...o.tags);
          else if (o && typeof o === 'object' && 'node' in o) out.push(o);
        } catch { /* skip a broken piece */ }
        start = -1;
      }
    }
  }
  return out;
}

async function tagBatch(batch: QuestionRow[]): Promise<QuestionTag[]> {
  const text = await autoNewsAgent.generateGeminiText(buildPrompt(batch), 2500, 60000);
  const list = parseAiTags(text);
  if (list.length === 0) throw new Error(`AI reply had no usable tags: ${text.slice(0, 160)}`);
  return matchAiTags(batch, list).map((t, i) => tagFromAi(batch[i], t));
}

/**
 * Pairs each question with its answer: by exact id, then by "Q<n>", and by position only when
 * the reply has exactly one answer per question. Anything unmatched stays undefined (FAILED),
 * so a shifted reply can never put one question's topic on another.
 */
export function matchAiTags(batch: Pick<QuestionRow, 'id'>[], list: AiTag[]): (AiTag | undefined)[] {
  const byId = new Map<string, AiTag>();
  for (const t of list) if (t && t.id != null) byId.set(String(t.id).replace(/^\[?id=|\]$/g, '').trim(), t);
  const sameCount = list.length === batch.length;
  return batch.map((q, i) => byId.get(q.id) || byId.get(`Q${i + 1}`) || byId.get(String(i + 1)) || (sameCount && !byId.size ? list[i] : undefined));
}

export interface TagJob {
  running: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  total: number;
  done: number;
  auto: number;
  needsReview: number;
  failed: number;
  error: string | null;
  quizId: string | null;
}

const job: TagJob = { running: false, startedAt: null, finishedAt: null, total: 0, done: 0, auto: 0, needsReview: 0, failed: 0, error: null, quizId: null };

export function tagJobStatus(): TagJob { return { ...job }; }

/**
 * Start tagging in the background. By default only untagged (and earlier FAILED) questions are sent;
 * retag also re-sends AUTO and NEEDS_REVIEW ones. REVIEWED tags are never overwritten.
 */
export async function startTagJob(opts: { limit?: number; quizId?: string; retag?: boolean } = {}): Promise<TagJob> {
  if (job.running) throw new TagError(409, 'Tagging is already running.');
  const limit = Math.min(2000, Math.max(1, Math.floor(opts.limit || 200)));
  const all = await loadQuestions({ quizId: opts.quizId });
  const tags = await getTags(all.map(q => q.id));
  if (mysqlPool) await ensureTaxonomyRows();
  const todo = all.filter(q => {
    const t = tags.get(q.id);
    if (!t || t.status === 'FAILED') return true;
    return !!opts.retag && t.status !== 'REVIEWED';
  }).filter(q => (q.questionText || q.questionTextHi || '').length > 5).slice(0, limit);

  Object.assign(job, { running: true, startedAt: new Date().toISOString(), finishedAt: null, total: todo.length, done: 0,
    auto: 0, needsReview: 0, failed: 0, error: null, quizId: opts.quizId || null });

  (async () => {
    try {
      for (let i = 0; i < todo.length; i += BATCH) {
        const batch = todo.slice(i, i + BATCH);
        let results: QuestionTag[];
        try {
          results = await tagBatch(batch);
        } catch (err: any) {
          console.error('[QuestionTagger] batch failed:', err?.message || err);
          results = batch.map(q => ({ ...tagFromAi(q, undefined), note: `AI call failed: ${String(err?.message || err).slice(0, 200)}` }));
        }
        for (const t of results) {
          // The admin's "answer by AI" mark is not the tagger's to change.
          await saveTag({ ...t, aiAnswer: tags.get(t.questionId)?.aiAnswer ?? false });
          if (t.status === 'AUTO') job.auto++; else if (t.status === 'NEEDS_REVIEW') job.needsReview++; else job.failed++;
          job.done++;
        }
        flushLocal();
      }
    } catch (err: any) {
      job.error = String(err?.message || err);
      console.error('[QuestionTagger] job stopped:', err);
    } finally {
      job.running = false;
      job.finishedAt = new Date().toISOString();
      flushLocal();
    }
  })();

  return tagJobStatus();
}
