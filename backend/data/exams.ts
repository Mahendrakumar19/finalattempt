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
  { code: 'HPPSC', en: 'HPPSC (Himachal Pradesh)', hi: 'एचपीपीएससी (हिमाचल प्रदेश)', match: /\bHPPSC\b|\bHPAS\b|एचपीपीएससी|हिमाचल\s+प्रदेश\s+लोक\s+सेवा/i, state: null },
  { code: 'WBPSC', en: 'WBPSC / WBCS (West Bengal)', hi: 'डब्ल्यूबीपीएससी (पश्चिम बंगाल)', match: /\bWBPSC\b|\bWBCS\b|पश्चिम\s+बंगाल\s+लोक\s+सेवा/i, state: null },
  { code: 'OPSC', en: 'OPSC / OAS (Odisha)', hi: 'ओपीएससी (ओडिशा)', match: /\bOPSC\b|\bOAS\b|ओपीएससी|ओडिशा\s+लोक\s+सेवा/i, state: null },
  { code: 'GPSC', en: 'GPSC (Gujarat)', hi: 'जीपीएससी (गुजरात)', match: /\bGPSC\b|जीपीएससी|गुजरात\s+लोक\s+सेवा/i, state: null },
  { code: 'MPSC', en: 'MPSC (Maharashtra)', hi: 'एमपीएससी (महाराष्ट्र)', match: /\bMPSC\b|महाराष्ट्र\s+लोक\s+सेवा/i, state: null },
  { code: 'PPSC', en: 'PPSC (Punjab)', hi: 'पीपीएससी (पंजाब)', match: /\bPPSC\b|पंजाब\s+लोक\s+सेवा/i, state: null },
  { code: 'ROARO', en: 'RO / ARO (Uttar Pradesh)', hi: 'आरओ / एआरओ (उत्तर प्रदेश)', match: /\bRO\s*\/\s*ARO\b|समीक्षा\s+अधिकारी/i, state: null },
  // Questions that are not from any exam paper: practice questions of the site's own question bank.
  { code: 'QB', en: 'Question Bank', hi: 'प्रश्न बैंक', match: /(?!)/, state: null },
];

export const EXAM_CODES = EXAM_LIST.map(e => e.code) as [string, ...string[]];
export const EXAM_BY_CODE = new Map(EXAM_LIST.map(e => [e.code, e]));

// State exams are checked before UPSC so that "UPPSC" or "BPSC" never counts as UPSC, and RO/ARO before UPPSC
// (its papers are set by UPPSC).
const byCode = (c: string) => EXAM_LIST.find(e => e.code === c)!;
const DETECT_ORDER = [byCode('ROARO'), ...EXAM_LIST.filter(e => e.code !== 'UPSC' && e.code !== 'ROARO'), byCode('UPSC')];

/** The exam named in a piece of text, or null. */
export function detectExam(text: string): string | null {
  const t = String(text || '');
  for (const e of DETECT_ORDER) if (e.match.test(t)) return e.code;
  return null;
}

export function isExamCode(v: unknown): v is string {
  return typeof v === 'string' && EXAM_BY_CODE.has(v);
}
