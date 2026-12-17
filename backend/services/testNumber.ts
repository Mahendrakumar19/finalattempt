const TEST_WORD = /(?:tests?|quiz|मि​नी|मिनी|टेस्ट)\s*[-:–—#.]?\s*(\d{1,3})(?!\d)/i;
const PAPER_WORD = /(?:mock|paper|mini|set|मॉक|पेपर)\s*[-:–—#.]?\s*(\d{1,3})(?!\d)/i;
const LEADING_NUMBER = /^\s*#?(\d{1,3})\s*(?:[-:–—.)]|$)/;

/** The test number written in a title: "71st BPSC Test 5" is 5, "UPPSC Prelims 2026" has none. */
export function testNumberFromTitle(title: unknown): number | null {
  const text = String(title ?? '');
  const match = text.match(TEST_WORD) || text.match(PAPER_WORD) || text.match(LEADING_NUMBER);
  return match ? parseInt(match[1], 10) : null;
}

/** The number an admin typed, or null when the field was left empty. */
export function cleanTestNumber(value: unknown): number | null {
  const number = Number(value);
  return value !== null && value !== '' && Number.isInteger(number) && number > 0 && number < 10000 ? number : null;
}

/**
 * The tests of one series in order, each with its sequence_number: the number set by the admin,
 * otherwise the one in the title, otherwise its position. Packages and free tests go by this number.
 */
export function numberTests(quizzes: any[]): any[] {
  const known = (q: any) => cleanTestNumber(q.testNumber) ?? testNumberFromTitle(q.title);
  const created = (q: any) => new Date(q.createdAt || 0).getTime() || 0;
  return [...quizzes]
    .sort((a, b) => (known(a) ?? 99999) - (known(b) ?? 99999) || created(a) - created(b))
    .map((q, index) => ({ ...q, sequence_number: known(q) ?? index + 1 }));
}
