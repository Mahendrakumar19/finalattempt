// Offline checks for the practice test builder (no database).
// Run: DB_HOST= DB_NAME= npx ts-node -T scripts/test_practice.ts
import assert from 'assert';
import { pickQuestions, validateInput, publicQuestion, PracticeError, weakTopics, masteryOf } from '../services/practiceTests';
import { nextStat, dueOf, REVIEW_STEPS, QuestionStat } from '../services/practiceStats';

let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed++; console.log('  ok', name); };

const entry = (id: string, micro: string, extra: Record<string, any> = {}) => {
  const parts = micro.split('.');
  return { id, exam: 'UPSC', subjectId: parts[0], topicId: parts.slice(0, 2).join('.'), microTopicId: micro, year: 2020, difficulty: 2, skill: 'FACT', ...extra };
};
const pool = [
  ...Array.from({ length: 30 }, (_, i) => entry(`p${i}`, 'pol.fr.writs')),
  ...Array.from({ length: 4 }, (_, i) => entry(`g${i}`, 'geo.climate.monsoon', { exam: 'BPSC', year: 2012 })),
  ...Array.from({ length: 20 }, (_, i) => entry(`e${i}`, 'env.ecology.cycles', { difficulty: 3 })),
];

test('questions are spread over the chosen topics', () => {
  const ids = pickQuestions(pool, { nodeIds: ['pol', 'env'] }, 10, new Set());
  assert.strictEqual(ids.length, 10);
  assert.strictEqual(new Set(ids).size, 10);
  assert.strictEqual(ids.filter(i => i.startsWith('p')).length, 5);
  assert.strictEqual(ids.filter(i => i.startsWith('e')).length, 5);
});

test('a small topic gives its share to the others', () => {
  const ids = pickQuestions(pool, { nodeIds: ['geo', 'pol'] }, 12, new Set());
  assert.strictEqual(ids.filter(i => i.startsWith('g')).length, 4);
  assert.strictEqual(ids.filter(i => i.startsWith('p')).length, 8);
});

test('filters by exam, year and difficulty', () => {
  assert.deepStrictEqual(pickQuestions(pool, { exam: 'BPSC' }, 10, new Set()).sort(), ['g0', 'g1', 'g2', 'g3']);
  assert.strictEqual(pickQuestions(pool, { yearTo: 2015 }, 50, new Set()).length, 4);
  assert.ok(pickQuestions(pool, { difficulty: [3] }, 50, new Set()).every(i => i.startsWith('e')));
});

test('unseen questions come first', () => {
  const seen = new Set(Array.from({ length: 25 }, (_, i) => `p${i}`));
  const ids = pickQuestions(pool, { nodeIds: ['pol.fr.writs'] }, 5, seen);
  assert.deepStrictEqual(ids.sort(), ['p25', 'p26', 'p27', 'p28', 'p29']);
});

test('input is checked and cleaned', () => {
  const v = validateInput({ exam: 'UPSC', nodeIds: ['pol', 'pol.fr', 'pol.fr.writs', 'env'], questions: 25, minutes: 30, yearFrom: 2020, yearTo: 2010 });
  assert.deepStrictEqual(v.nodeIds, ['pol', 'env']);
  assert.strictEqual(v.yearFrom, 2010); assert.strictEqual(v.yearTo, 2020);
  assert.throws(() => validateInput({ questions: 500, minutes: 30 }), PracticeError);
  assert.throws(() => validateInput({ questions: 10, minutes: 10, nodeIds: ['made.up'] }), PracticeError);
  assert.throws(() => validateInput({ exam: 'XYZ', questions: 10, minutes: 10 }), PracticeError);
});

test('the answer never reaches the player', () => {
  const q = publicQuestion({ id: 'q', questionText: 'x', optionA: 'a', correctAnswer: 'A', verifiedAnswer: 'A', explanation: 'e', explanationHi: 'ह' });
  assert.ok(!('correctAnswer' in q) && !('verifiedAnswer' in q) && !('explanation' in q) && !('explanationHi' in q));
});

const DAY = 24 * 3600 * 1000;
const t0 = new Date('2027-01-01T10:00:00Z');
const at = (days: number) => new Date(t0.getTime() + days * DAY);

test('a wrong answer comes back after 1, 3, 7, 15 and 30 days, then is learnt', () => {
  let s = nextStat(undefined, 'u', { questionId: 'q', studentAnswer: 'B', isCorrect: false }, t0);
  assert.strictEqual(s.nextReviewAt, at(1).toISOString());
  let day = 1;
  for (const step of REVIEW_STEPS.slice(1)) {
    s = nextStat(s, 'u', { questionId: 'q', studentAnswer: 'A', isCorrect: true }, at(day));
    assert.strictEqual(s.intervalDays, step);
    day += step;
    assert.strictEqual(s.nextReviewAt, at(day).toISOString());
  }
  s = nextStat(s, 'u', { questionId: 'q', studentAnswer: 'A', isCorrect: true }, at(day));
  assert.strictEqual(s.nextReviewAt, null);
  assert.strictEqual(s.attempts, 6); assert.strictEqual(s.wrong, 1);
});

test('a right first answer is not reviewed; a skipped one counts only as seen', () => {
  const right = nextStat(undefined, 'u', { questionId: 'q', studentAnswer: 'A', isCorrect: true }, t0);
  assert.strictEqual(right.nextReviewAt, null);
  const skipped = nextStat(undefined, 'u', { questionId: 'q', studentAnswer: null, isCorrect: false }, t0);
  assert.strictEqual(skipped.attempts, 0); assert.strictEqual(skipped.nextReviewAt, null);
  const wrongAgain = nextStat({ ...right, intervalDays: 15 }, 'u', { questionId: 'q', studentAnswer: 'C', isCorrect: false }, t0);
  assert.strictEqual(wrongAgain.intervalDays, 1);
});

test('due questions come oldest first, and only when due', () => {
  const mk = (id: string, next: string | null): QuestionStat =>
    ({ userId: 'u', questionId: id, attempts: 1, correct: 0, wrong: 1, lastCorrect: false, lastSeenAt: t0.toISOString(), intervalDays: 1, nextReviewAt: next });
  const list = [mk('late', at(-1).toISOString()), mk('later', at(-3).toISOString()), mk('future', at(2).toISOString()), mk('none', null)];
  assert.deepStrictEqual(dueOf(list, t0.getTime()), ['later', 'late']);
});

test('weak topics need 3 answers and under 60% right', () => {
  const st = (id: string, ok: boolean): QuestionStat =>
    ({ userId: 'u', questionId: id, attempts: 1, correct: ok ? 1 : 0, wrong: ok ? 0 : 1, lastCorrect: ok, lastSeenAt: t0.toISOString(), intervalDays: null, nextReviewAt: null });
  const pol = [entry('w1', 'pol.fr.writs'), entry('w2', 'pol.fr.writs'), entry('w3', 'pol.fr.writs')];
  const env = [entry('x1', 'env.ecology.cycles'), entry('x2', 'env.ecology.cycles')];
  const stats = [st('w1', false), st('w2', false), st('w3', true), st('x1', false), st('x2', false)];
  const weak = weakTopics(stats, [...pol, ...env], null);
  assert.deepStrictEqual(weak.map(w => w.id), ['pol.fr']);
  assert.strictEqual(weak[0].accuracy, 33);
  assert.strictEqual(masteryOf({ answered: 0, attempts: 0, correct: 0 }), 'NEW');
  assert.strictEqual(masteryOf({ answered: 2, attempts: 2, correct: 2 }), 'STARTED');
  assert.strictEqual(masteryOf({ answered: 4, attempts: 4, correct: 1 }), 'WEAK');
  assert.strictEqual(masteryOf({ answered: 4, attempts: 4, correct: 2 }), 'WEAK');
  assert.strictEqual(masteryOf({ answered: 3, attempts: 3, correct: 2 }), 'FAIR');
  assert.strictEqual(masteryOf({ answered: 4, attempts: 4, correct: 4 }), 'STRONG');
});

test('weak and review tests ignore chosen topics', () => {
  assert.deepStrictEqual(validateInput({ mode: 'WEAK', nodeIds: ['pol'], questions: 10, minutes: 12 }).nodeIds, []);
  assert.strictEqual(validateInput({ mode: 'NOPE' as any, questions: 10, minutes: 12 }).mode, 'TOPICS');
});

console.log(`\n${passed} checks passed.`);
