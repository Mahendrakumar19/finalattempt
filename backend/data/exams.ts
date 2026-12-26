// Exams whose previous year papers go into the question bank (PYQ Samagra and the practice builder).
// Codes are stored in question_tags.exam; never rename a code once questions carry it, add a new one instead.
// `match` finds the exam in a test title or a paper label such as "UPPSC 2021" or "70th BPSC".

export interface ExamInfo {
  code: string;
  en: string;
  hi: string;
  /** Matches the exam's name in titles and question labels. */
  match: RegExp;
  /** State whose "special" subject applies (e.g. Bihar Special for BPSC); null for national exams. */
  state: string | null;
}

export const EXAM_LIST: ExamInfo[] = [
  { code: 'UPSC', en: 'UPSC Civil Services', hi: 'यूपीएससी सिविल सेवा', match: /\bUPSC\b|यूपीएससी|\bCSE\b|\bIAS\b/i, state: null },
  { code: 'BPSC', en: 'BPSC (Bihar)', hi: 'बीपीएससी (बिहार)', match: /\bBPSC\b|बीपीएससी|बिहार\s+लोक\s+सेवा/i, state: 'bih' },
  { code: 'UPPSC', en: 'UPPSC (Uttar Pradesh)', hi: 'यूपीपीएससी (उत्तर प्रदेश)', match: /\bUP\s*P(?:CS|SC)\b|यूपीपीएससी|यूपीपीसीएस|उत्तर\s+प्रदेश\s+लोक\s+सेवा/i, state: null },
  { code: 'MPPSC', en: 'MPPSC (Madhya Pradesh)', hi: 'एमपीपीएससी (मध्य प्रदेश)', match: /\bMP\s*P(?:CS|SC)\b|\bMP\s*PSC\b|एमपीपीएससी|मध्य\s+प्रदेश\s+लोक\s+सेवा/i, state: null },
  { code: 'RPSC', en: 'RPSC / RAS (Rajasthan)', hi: 'आरपीएससी / आरएएस (राजस्थान)', match: /\bRPSC\b|\bRAS\b|आरपीएससी|आरएएस|राजस्थान\s+लोक\s+सेवा/i, state: null },
  { code: 'JPSC', en: 'JPSC (Jharkhand)', hi: 'जेपीएससी (झारखंड)', match: /\bJPSC\b|जेपीएससी|झारखंड\s+लोक\s+सेवा/i, state: null },
  { code: 'UKPSC', en: 'UKPSC (Uttarakhand)', hi: 'यूकेपीएससी (उत्तराखंड)', match: /\bUKPSC\b|\bUKPCS\b|यूकेपीएससी|उत्तराखंड\s+लोक\s+सेवा/i, state: null },
  { code: 'CGPSC', en: 'CGPSC (Chhattisgarh)', hi: 'सीजीपीएससी (छत्तीसगढ़)', match: /\bCGPSC\b|सीजीपीएससी|छत्तीसगढ़\s+लोक\s+सेवा/i, state: null },
  { code: 'HPSC', en: 'HPSC / HCS (Haryana)', hi: 'एचपीएससी / एचसीएस (हरियाणा)', match: /\bHPSC\b|\bHCS\b|एचपीएससी|हरियाणा\s+लोक\s+सेवा/i, state: null },
];

export const EXAM_CODES = EXAM_LIST.map(e => e.code) as [string, ...string[]];
export const EXAM_BY_CODE = new Map(EXAM_LIST.map(e => [e.code, e]));

// State exams are checked before UPSC so that "UPPSC" or "BPSC" never counts as UPSC.
const DETECT_ORDER = [...EXAM_LIST.filter(e => e.code !== 'UPSC'), EXAM_LIST[0]];

/** The exam named in a piece of text, or null. */
export function detectExam(text: string): string | null {
  const t = String(text || '');
  for (const e of DETECT_ORDER) if (e.match.test(t)) return e.code;
  return null;
}

export function isExamCode(v: unknown): v is string {
  return typeof v === 'string' && EXAM_BY_CODE.has(v);
}
