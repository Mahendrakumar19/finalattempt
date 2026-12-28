// PYQ Samagra logic: the question index, the student's record, picking and ordering questions, and the
// weak-topic advice. Pure functions, no React.

export type Lang = 'en' | 'hi';
export type QLang = 'hi' | 'en' | 'both';

export interface TNode {
  id: string; level: number; en: string; hi: string; exams: string[];
  parent: TNode | null; children: TNode[]; order: number;
}
/** One question: exam, year (0 when none, as in the Question Bank), its topic path, difficulty, skill, type, AI answer. */
export interface Q { id: string; ex: string; y: number; ks: string[]; d: number | null; k: string | null; qt: string | null; ai: boolean }
export interface Exam { code: string; en: string; hi: string; state: string | null }
export interface Index {
  exams: Exam[]; examCodes: string[]; nodes: Map<string, TNode>; roots: TNode[]; qs: Q[]; byId: Map<string, Q>;
}

type RawQ = [string, string, number, string | null, string | null, string | null, number | null, string | null, (string | null)?, number?];
type RawIndex = { exams: Exam[]; nodes: [string, number, string, string, string][]; questions: RawQ[] };

export function parseIndex(raw: RawIndex): Index {
  const nodes = new Map<string, TNode>();
  const roots: TNode[] = [];
  raw.nodes.forEach(([id, level, en, hi, exams], order) => {
    const cut = id.lastIndexOf('.');
    const parent = cut > 0 ? nodes.get(id.slice(0, cut)) || null : null;
    const n: TNode = { id, level, en, hi, exams: exams ? exams.split(',') : [], parent, children: [], order };
    nodes.set(id, n);
    if (parent) parent.children.push(n); else roots.push(n);
  });
  const qs: Q[] = raw.questions.map(([id, ex, y, s, t, m, d, k, qt, ai]) => ({
    id, ex, y: Number(y) || 0, ks: [s, t, m].filter((x): x is string => !!x && nodes.has(x)), d, k, qt: qt ?? null, ai: !!ai,
  })).filter(q => q.ks.length > 0);
  return { exams: raw.exams, examCodes: raw.exams.map(e => e.code), nodes, roots, qs, byId: new Map(qs.map(q => [q.id, q])) };
}

/** The student's record: right and wrong last time, and saved. */
export interface Mine { right: Set<string>; wrong: Set<string>; saved: Set<string> }
export const NO_MINE: Mine = { right: new Set(), wrong: new Set(), saved: new Set() };
export const triedOf = (m: Mine, id: string) => m.right.has(id) || m.wrong.has(id);

/** The three exams shown as their own buttons; the rest are under "Others". */
export const MAIN_EXAMS = ['UPSC', 'BPSC', 'UPPSC'];
/** One test holds at most this many questions: what one request can bring. */
export const SET_MAX = 200;
export const SECONDS_PER_QUESTION = 48;

export function shuffle<T>(a: T[]): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** In syllabus order, then the newest year first. */
export function sortSyllabus(idx: Index, list: Q[]): Q[] {
  const deep = (q: Q) => idx.nodes.get(q.ks[q.ks.length - 1])?.order ?? 0;
  return [...list].sort((a, b) => deep(a) - deep(b) || b.y - a.y || a.id.localeCompare(b.id));
}

/** A node fits an exam when it is general, or special to that exam (Bihar special for BPSC). */
export const nodeFits = (exam: string, n: TNode) => !exam || exam === 'QB' || n.exams.includes('UPSC') || n.exams.includes(exam);

/** Questions of an exam ('' = all) under a node ('' = all), of one year (0 = all). */
export const poolOf = (idx: Index, exam: string, nodeId: string, year = 0) =>
  idx.qs.filter(q => (!exam || q.ex === exam) && (!nodeId || q.ks.includes(nodeId)) && (!year || q.y === year));

/** n questions at random, those the student has not tried coming first, then in syllabus order. */
export function pickSet(idx: Index, pool: Q[], n: number, mine: Mine): Q[] {
  const s = shuffle(pool);
  const fresh = s.filter(q => !triedOf(mine, q.id));
  const old = s.filter(q => triedOf(mine, q.id));
  return [...fresh, ...old].slice(0, Math.min(n, SET_MAX));
}

// ── Colours: each subject keeps its own hue ──
export const HX = [222, 24, 158, 350, 286, 96, 196, 8, 136, 250, 42, 178, 322];
export const subjectHue = (idx: Index, n: TNode) => {
  let r = n; while (r.parent) r = r.parent;
  return HX[Math.max(0, idx.roots.indexOf(r)) % HX.length];
};

// ── Weak topics: at least `minWrong` wrong and under 60% right; the ones with most mistakes first ──
export interface Row { id: string; n: number; c: number; w: number }
export const weakOf = (rows: Row[], minWrong: number) =>
  rows.filter(r => r.w >= minWrong && r.c / Math.max(1, r.c + r.w) < 0.6)
    .sort((a, b) => (b.w * b.w) / (b.c + b.w) - (a.w * a.w) / (a.c + a.w));

/** Right and wrong of every deepest topic the student answered. */
export function topicRows(idx: Index, mine: Mine): Row[] {
  const g = new Map<string, Row>();
  for (const q of idx.qs) {
    if (!triedOf(mine, q.id)) continue;
    const k = q.ks[q.ks.length - 1];
    const r = g.get(k) || { id: k, n: 0, c: 0, w: 0 };
    r.n++;
    if (mine.right.has(q.id)) r.c++; else r.w++;
    g.set(k, r);
  }
  return [...g.values()];
}

/** The question type the student slips on most (at least 5 answered, under 50% right and clearly below their average). */
export function weakType(idx: Index, mine: Mine): { type: string; n: number; wrong: number } | null {
  const g = new Map<string, { c: number; n: number }>();
  let c = 0; let n = 0;
  for (const q of idx.qs) {
    if (!q.qt || !triedOf(mine, q.id)) continue;
    const r = g.get(q.qt) || { c: 0, n: 0 };
    r.n++; n++;
    if (mine.right.has(q.id)) { r.c++; c++; }
    g.set(q.qt, r);
  }
  const x = [...g.entries()].filter(([, r]) => r.n >= 5 && r.c / r.n < 0.5 && r.c / r.n < c / n - 0.1)
    .sort((a, b) => a[1].c / a[1].n - b[1].c / b[1].n)[0];
  return x ? { type: x[0], n: x[1].n, wrong: x[1].n - x[1].c } : null;
}
