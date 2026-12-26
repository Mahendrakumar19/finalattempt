// Offline checks for the practice test builder (no database).
// Run: DB_HOST= DB_NAME= npx ts-node -T scripts/test_practice.ts
import assert from 'assert';
import { pickQuestions, validateInput, publicQuestion, PracticeError } from '../services/practiceTests';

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

console.log(`\n${passed} checks passed.`);
