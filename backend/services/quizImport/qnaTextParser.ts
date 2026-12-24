/**
 * Reads multiple-choice questions out of plain text taken from a PDF, Word or text file.
 *
 * Question papers come in two shapes and this handles both:
 *  - answers next to each question ("Ans: (b)", "Explanation: ...")
 *  - questions first, then a separate "Answer Key" / "Answers & Explanations" part
 *    where each entry starts with the question number ("1. (b) Because ...").
 * The two parts are split first and then joined back by question number, so the
 * answer part is never read as more questions.
 */

export type OptionLetter = 'A' | 'B' | 'C' | 'D' | 'E';

export interface ParsedQuestion {
  number: number;
  questionText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  optionE: string;
  correctAnswer: OptionLetter | '';
  explanation: string;
  /** Where the answer came from, so the admin can see what was guessed. */
  answerSource: 'inline' | 'answer-section' | 'marked-option' | 'none';
  warnings: string[];
}

export interface ParseResult {
  questions: ParsedQuestion[];
  /** The heading line that started the separate answer part, if one was found. */
  answerSectionHeading: string | null;
  answersInSection: number;
  warnings: string[];
}

const LETTERS: OptionLetter[] = ['A', 'B', 'C', 'D', 'E'];
const HINDI_LETTERS: Record<string, OptionLetter> = { 'क': 'A', 'ख': 'B', 'ग': 'C', 'घ': 'D', 'ङ': 'E' };
const OPTION_TOKEN = '[A-Ea-e]|[कखगघङ]';

function toLetter(raw: string): OptionLetter | '' {
  const t = raw.trim();
  if (HINDI_LETTERS[t]) return HINDI_LETTERS[t];
  const up = t.toUpperCase();
  return (LETTERS as string[]).includes(up) ? (up as OptionLetter) : '';
}

function normalise(raw: string): string[] {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    // Devanagari digits → ASCII, so "प्रश्न १" numbers the same as "Q1"
    .replace(/[०-९]/g, d => String('०१२३४५६७८९'.indexOf(d)))
    .replace(/\t/g, ' ')
    .split('\n')
    .map(l => l.replace(/ {2,}/g, ' ').trim())
    // Bare page numbers and "Page 3 of 10" lines are noise
    .filter(l => !/^(?:page\s*)?\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?$/i.test(l) && !/^[-–—]\s*\d{1,3}\s*[-–—]$/.test(l));
}

// ── Line patterns ────────────────────────────────────────────────────────────

const QUESTION_START = /^(?:(?:Q(?:uestion)?|Ques)\s*\.?\s*(?:No\.?\s*)?|प्रश्न\s*(?:संख्या\s*)?|प्र\s*\.\s*)?(\d{1,3})\s*(?:[.):\-–—]|\s(?=\S))\s*(.*)$/i;
const HAS_Q_PREFIX = /^(?:(?:Q(?:uestion)?|Ques)\s*\.?|प्रश्न|प्र\s*\.)/i;

const INLINE_ANSWER = new RegExp(
  `^(?:Ans(?:wer)?s?|Correct\\s*(?:Answer|Option|Ans)|Right\\s*Answer|Key|सही\\s*उत्तर|उत्तर)\\s*[.:\\-–—=]*\\s*(?:is\\s*)?(?:Option\\s*)?[(\\[]?(${OPTION_TOKEN})(?![A-Za-z\\u0900-\\u097F])[)\\]]?\\s*[.:\\-–—]?\\s*(.*)$`,
  'i'
);
// "Answer: Delhi" — the answer given as the option's text, not its letter
const INLINE_ANSWER_TEXT = /^(?:Ans(?:wer)?s?|Correct\s*Answer|सही\s*उत्तर|उत्तर)\s*[.:\-–—=]+\s*(.+)$/i;
const EXPLANATION_START = /^(?:Explanation|Explain|Expl|Exp|Solution|Sol|Reason|Hint|Note|व्याख्या|स्पष्टीकरण|हल)\s*(?:[.:\-–—]+\s*(.*)|$)/i;

const ANSWER_HEADING = /^(?:answer\s*key|answer\s*sheet|answers?(?:\s*(?:and|&|with)\s*(?:explanations?|solutions?))?|key\s*answers?|(?:detailed\s*)?solutions?|explanations?|hints?\s*(?:and|&)\s*solutions?|उत्तर\s*(?:कुंजी|माला|तालिका)?|उत्तरमाला|उत्तर\s*(?:एवं|और|व)\s*व्याख्या|व्याख्या|हल)$/i;

/** One answer entry: "1. (b)", "Q1 - B", "1) Ans: c", "प्रश्न 1 उत्तर (ख)". */
const ANSWER_ENTRY = new RegExp(
  `^(?:Q(?:uestion)?\\s*\\.?\\s*(?:No\\.?\\s*)?|प्रश्न\\s*)?(\\d{1,3})\\s*[.):\\-–—=]?\\s*(?:(?:Ans(?:wer)?|Correct\\s*(?:Answer|Option)|उत्तर)\\s*[.:\\-–—=]*\\s*)?(?:Option\\s*)?` +
  // Bracketed letter, or a bare letter that is followed by punctuation / end of line
  `(?:[(\\[](${OPTION_TOKEN})[)\\]]|(${OPTION_TOKEN})(?=$|[\\s]*[.,;:)\\-–—]|\\s+\\d))\\s*[.,;:)\\-–—]*\\s*(.*)$`,
  'i'
);
/** Several answers on one line: "1-b 2-c 3-a" or "1.(b), 2.(c)". */
const COMPACT_ENTRY = new RegExp(`(\\d{1,3})\\s*[.):\\-–—=]?\\s*[(\\[]?(${OPTION_TOKEN})[)\\]]?(?=$|[\\s,;|/])`, 'gi');

function isAnswerHeading(line: string): boolean {
  const stripped = line.replace(/^[\s*#=_~|:.\-–—()[\]]+|[\s*#=_~|:.\-–—()[\]]+$/g, '').trim();
  return stripped.length > 0 && stripped.length <= 40 && ANSWER_HEADING.test(stripped);
}

function compactEntries(line: string): Array<{ num: number; letter: OptionLetter }> | null {
  const found: Array<{ num: number; letter: OptionLetter }> = [];
  let rest = line;
  COMPACT_ENTRY.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = COMPACT_ENTRY.exec(line)) !== null) {
    const letter = toLetter(m[2]);
    if (letter) found.push({ num: Number(m[1]), letter });
    rest = rest.replace(m[0], ' ');
  }
  // Only a line made of nothing but entries counts, e.g. never "1. A train leaves"
  if (found.length >= 2 && !/[A-Za-z\u0900-\u097F]{2,}/.test(rest.replace(/\b(?:Ans|Answers?|Q)\b/gi, ''))) return found;
  return null;
}

// ── Options inside a question ────────────────────────────────────────────────

const OPTION_MARKER = new RegExp(`(?:^|\\s)(?:[(\\[](${OPTION_TOKEN})[)\\]]|(${OPTION_TOKEN})[).])\\s*`, 'g');

/**
 * Splits a line into options when it starts with the next expected option marker.
 * "(a) Delhi (b) Mumbai" → [A: Delhi, B: Mumbai]. Returns null when the line is not options.
 */
function splitOptions(line: string, nextIndex: number): Array<{ letter: OptionLetter; text: string }> | null {
  const marks: Array<{ letter: OptionLetter; start: number; end: number; bracketed: boolean }> = [];
  OPTION_MARKER.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = OPTION_MARKER.exec(line)) !== null) {
    const letter = toLetter(m[1] || m[2]);
    if (!letter) continue;
    const start = m.index + (m[0].length - m[0].trimStart().length);
    marks.push({ letter, start, end: m.index + m[0].length, bracketed: !!m[1] });
  }
  if (!marks.length || marks[0].start !== 0) return null;

  // Keep markers that run in order (a, b, c...) from the expected letter
  const chosen: typeof marks = [];
  let want = nextIndex;
  for (const mk of marks) {
    if (LETTERS.indexOf(mk.letter) !== want) continue;
    // A bare "b." mid-line counts only when it matches the case of the first marker
    // ("A. x B. y"), so "vitamin b. deficiency" after "(A)" is not taken for option B
    if (chosen.length && !mk.bracketed) {
      if (chosen[0].bracketed) continue;
      const ch = line.charAt(mk.start);
      const firstCh = line.charAt(chosen[0].start);
      const sameCase = (/[A-E]/.test(firstCh) && /[A-E]/.test(ch))
        || (/[a-e]/.test(firstCh) && /[a-e]/.test(ch))
        || /[कखगघङ]/.test(ch);
      if (!sameCase) continue;
    }
    chosen.push(mk);
    want++;
    if (want >= LETTERS.length) break;
  }
  if (!chosen.length || chosen[0].start !== 0) return null;
  // "A. P. J. Abdul Kalam was..." starts with "A." but is a sentence, not option A
  if (nextIndex === 0 && chosen.length === 1 && !chosen[0].bracketed && /^[A-E]\.\s*[A-Z]\./.test(line)) return null;

  return chosen.map((mk, i) => ({
    letter: mk.letter,
    text: line.slice(mk.end, i + 1 < chosen.length ? chosen[i + 1].start : undefined).trim(),
  }));
}

const CORRECT_MARK = /\s*(?:[✓✔☑]|\(\s*correct\s*\)|\[\s*correct\s*\]|\(\s*सही\s*\))\s*$/i;

// ── Question part ────────────────────────────────────────────────────────────

interface Draft {
  number: number;
  text: string[];
  options: Partial<Record<OptionLetter, string>>;
  lastOption: OptionLetter | null;
  answer: OptionLetter | '';
  answerSource: ParsedQuestion['answerSource'];
  answerText: string;
  explanation: string[];
  mode: 'question' | 'options' | 'explanation';
}

function newDraft(number: number, firstLine: string): Draft {
  return { number, text: firstLine ? [firstLine] : [], options: {}, lastOption: null, answer: '', answerSource: 'none', answerText: '', explanation: [], mode: 'question' };
}

function optionCount(d: Draft | null): number {
  return d ? Object.values(d.options).filter(v => v !== undefined).length : 0;
}

function parseQuestionLines(lines: string[], lenient: boolean): { drafts: Draft[]; looseAnswers: Map<number, OptionLetter> } {
  const drafts: Draft[] = [];
  const looseAnswers = new Map<number, OptionLetter>();
  let cur: Draft | null = null;

  const startNew = (num: number, rest: string) => {
    cur = newDraft(num, rest);
    drafts.push(cur);
  };

  for (const line of lines) {
    if (!line) continue;

    // A line that is only answers ("1-b 2-c 3-a") wherever it sits
    const compact = compactEntries(line);
    if (compact) {
      compact.forEach(e => looseAnswers.set(e.num, e.letter));
      continue;
    }

    const qm = QUESTION_START.exec(line);
    if (qm) {
      const num = Number(qm[1]);
      const rest = qm[2] || '';
      const c = cur as Draft | null;
      const prefixed = HAS_Q_PREFIX.test(line);
      // Numbered statements ("1. ... 2. ...") inside a question must not start new
      // questions, so a new one starts only once the current one has its options.
      const canStart = !c
        || prefixed
        || optionCount(c) >= 2
        || c.mode === 'explanation'
        || !!c.answer
        || (lenient && num === c.number + 1);
      if (canStart && num > 0 && rest !== '' ) {
        startNew(num, rest);
        continue;
      }
      if (canStart && num > 0 && prefixed) {
        startNew(num, '');
        continue;
      }
    }

    if (!cur) continue; // title lines before the first question
    const d = cur as Draft;

    const ans = INLINE_ANSWER.exec(line);
    if (ans && (optionCount(d) >= 2 || /^(?:Ans|Correct|Right|उत्तर|सही)/i.test(line))) {
      const letter = toLetter(ans[1]);
      if (letter) {
        d.answer = letter;
        d.answerSource = 'inline';
        if (ans[2]) d.explanation.push(ans[2].replace(EXPLANATION_START, '$1').trim());
        d.mode = 'explanation';
        continue;
      }
    }
    const ansText = optionCount(d) >= 2 ? INLINE_ANSWER_TEXT.exec(line) : null;
    if (ansText) {
      d.answerText = ansText[1].trim();
      d.mode = 'explanation';
      continue;
    }

    const exp = EXPLANATION_START.exec(line);
    if (exp && (optionCount(d) >= 2 || d.answer)) {
      d.mode = 'explanation';
      if (exp[1]) d.explanation.push(exp[1].trim());
      continue;
    }

    if (d.mode === 'explanation') {
      d.explanation.push(line);
      continue;
    }

    const nextIdx = optionCount(d);
    const opts = nextIdx < LETTERS.length ? splitOptions(line, nextIdx) : null;
    if (opts) {
      for (const o of opts) {
        let text = o.text;
        if (CORRECT_MARK.test(text)) {
          text = text.replace(CORRECT_MARK, '').trim();
          if (!d.answer) { d.answer = o.letter; d.answerSource = 'marked-option'; }
        }
        d.options[o.letter] = text;
        d.lastOption = o.letter;
      }
      d.mode = 'options';
      continue;
    }

    if (d.mode === 'options' && d.lastOption) {
      // A wrapped option carries on onto the next line
      d.options[d.lastOption] = `${d.options[d.lastOption]} ${line}`.trim();
    } else {
      d.text.push(line);
    }
  }
  return { drafts, looseAnswers };
}

// ── Answer part ──────────────────────────────────────────────────────────────

interface AnswerEntry { letter: OptionLetter; explanation: string[] }

function parseAnswerLines(lines: string[]): Map<number, AnswerEntry> {
  const map = new Map<number, AnswerEntry>();
  let cur: AnswerEntry | null = null;
  for (const line of lines) {
    if (!line || isAnswerHeading(line)) continue;
    const compact = compactEntries(line);
    if (compact) {
      compact.forEach(e => { if (!map.has(e.num)) map.set(e.num, { letter: e.letter, explanation: [] }); });
      cur = null;
      continue;
    }
    const m = ANSWER_ENTRY.exec(line);
    const letter = m ? toLetter(m[2] || m[3]) : '';
    if (m && letter) {
      cur = { letter, explanation: [] };
      const rest = (m[4] || '').replace(EXPLANATION_START, '$1').trim();
      if (rest) cur.explanation.push(rest);
      map.set(Number(m[1]), cur);
      continue;
    }
    if (cur) {
      const exp = EXPLANATION_START.exec(line);
      cur.explanation.push(exp ? (exp[1] || '').trim() : line);
    }
  }
  return map;
}

/**
 * Finds where the separate answer part begins. A heading only counts when what
 * follows it reads as answer entries rather than more questions, so an
 * "Explanation:" line inside one question is not taken for the answer part.
 */
function findAnswerSection(lines: string[]): { index: number; answers: Map<number, AnswerEntry> } | null {
  for (let i = 0; i < lines.length; i++) {
    if (!isAnswerHeading(lines[i])) continue;
    const before = parseQuestionLines(lines.slice(0, i), false).drafts.filter(d => optionCount(d) >= 2);
    if (!before.length) continue;
    const after = lines.slice(i + 1);
    const answers = parseAnswerLines(after);
    if (!answers.size) continue;
    const questionsAfter = parseQuestionLines(after, false).drafts.filter(d => optionCount(d) >= 2).length;
    if (questionsAfter > Math.max(1, answers.size * 0.2)) continue;
    return { index: i, answers };
  }
  return null;
}

// ── Main entry ───────────────────────────────────────────────────────────────

function finish(d: Draft): ParsedQuestion {
  const warnings: string[] = [];
  const opt = (l: OptionLetter) => (d.options[l] || '').trim();
  let answer = d.answer;
  let source = d.answerSource;
  if (!answer && d.answerText) {
    const want = d.answerText.toLowerCase().replace(/[.\s]+$/, '');
    const hit = LETTERS.find(l => opt(l) && opt(l).toLowerCase().replace(/[.\s]+$/, '') === want);
    if (hit) { answer = hit; source = 'inline'; }
  }
  const questionText = d.text.join('\n').trim();
  if (!questionText) warnings.push('Question text is empty');
  if (optionCount(d) < 2) warnings.push('Fewer than 2 options found');
  else if (!opt('C') || !opt('D')) warnings.push('Options C/D missing');
  if (!answer) warnings.push('No answer found');
  else if (!opt(answer)) warnings.push(`Answer ${answer} has no option text`);
  return {
    number: d.number,
    questionText,
    optionA: opt('A'), optionB: opt('B'), optionC: opt('C'), optionD: opt('D'), optionE: opt('E'),
    correctAnswer: answer,
    explanation: d.explanation.join('\n').trim(),
    answerSource: answer ? source : 'none',
    warnings,
  };
}

export function parseQnaText(raw: string): ParseResult {
  const lines = normalise(raw || '');
  const section = findAnswerSection(lines);
  const questionLines = section ? lines.slice(0, section.index) : lines;

  let { drafts, looseAnswers } = parseQuestionLines(questionLines, false);
  // A paper with no options anywhere would collapse into one question; number by sequence instead
  if (drafts.length <= 1 && questionLines.filter(l => QUESTION_START.test(l)).length > 2) {
    ({ drafts, looseAnswers } = parseQuestionLines(questionLines, true));
  }

  const warnings: string[] = [];
  const seen = new Set<number>();
  let answersInSection = 0;
  for (const d of drafts) {
    if (seen.has(d.number)) warnings.push(`Question number ${d.number} appears more than once`);
    seen.add(d.number);
    const fromSection = section?.answers.get(d.number);
    if (fromSection) {
      answersInSection++;
      // The answer part is the paper's own key, so it wins over a guess from a ✓ mark
      if (!d.answer || d.answerSource === 'marked-option') {
        d.answer = fromSection.letter;
        d.answerSource = 'answer-section';
      } else if (d.answer !== fromSection.letter) {
        warnings.push(`Q${d.number}: answer next to the question (${d.answer}) differs from the answer key (${fromSection.letter}); kept ${d.answer}`);
      }
      if (!d.explanation.length && fromSection.explanation.length) d.explanation = fromSection.explanation;
    } else if (!d.answer && looseAnswers.has(d.number)) {
      d.answer = looseAnswers.get(d.number)!;
      d.answerSource = 'answer-section';
    }
  }
  if (section) {
    const missing = [...section.answers.keys()].filter(n => !seen.has(n));
    if (missing.length) warnings.push(`Answer key has entries for questions not found: ${missing.slice(0, 10).join(', ')}${missing.length > 10 ? '…' : ''}`);
  }

  return {
    questions: drafts.map(finish).filter(q => q.questionText || q.optionA),
    answerSectionHeading: section ? lines[section.index] : null,
    answersInSection,
    warnings,
  };
}
