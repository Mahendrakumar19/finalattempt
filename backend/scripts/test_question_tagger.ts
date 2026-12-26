// Offline checks for the question tagger (no database, no AI call).
// Run: npx ts-node -T scripts/test_question_tagger.ts
import assert from 'assert';
import { TAXONOMY, TAXONOMY_BY_ID, lineage, nodeFitsExam } from '../data/questionTaxonomy';
import { detectExam } from '../data/exams';
import { hintsFromTitle, hintsFromQuestion, tagFromAi, parseAiTags, matchAiTags, QuestionRow } from '../services/questionTagger';

let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed++; console.log('  ok', name); };

test('taxonomy ids are unique and well formed', () => {
  assert.strictEqual(TAXONOMY_BY_ID.size, TAXONOMY.length);
  for (const n of TAXONOMY) {
    assert.match(n.id, /^[a-z0-9-]+(\.[a-z0-9-]+){0,2}$/, n.id);
    assert.strictEqual(n.id.split('.').length, n.level, n.id);
    if (n.parentId) assert.ok(TAXONOMY_BY_ID.has(n.parentId), n.id);
    assert.ok(n.en.trim() && n.hi.trim(), n.id);
  }
});

test('every topic has micro-topics', () => {
  for (const t of TAXONOMY.filter(n => n.level === 2)) {
    assert.ok(TAXONOMY.some(n => n.parentId === t.id), t.id);
  }
});

test('lineage', () => {
  assert.deepStrictEqual(lineage('pol.fr.writs'), { subjectId: 'pol', topicId: 'pol.fr', microTopicId: 'pol.fr.writs' });
  assert.deepStrictEqual(lineage('geo.climate'), { subjectId: 'geo', topicId: 'geo.climate', microTopicId: null });
  assert.deepStrictEqual(lineage('nope'), { subjectId: null, topicId: null, microTopicId: null });
});

test('title hints', () => {
  assert.deepStrictEqual(hintsFromTitle('UPSC Prelims 2019 GS Paper I', null), { exam: 'UPSC', sourceType: 'PYQ', pyqYear: 2019 });
  assert.deepStrictEqual(hintsFromTitle('BPSC 70th PYQ', null), { exam: 'BPSC', sourceType: 'PYQ', pyqYear: null });
  assert.deepStrictEqual(hintsFromTitle('GS Test 4 - Modern India', 'UPSC'), { exam: 'UPSC', sourceType: 'FA_TEST', pyqYear: null });
  assert.deepStrictEqual(hintsFromTitle('Polity Mock Test 2026', null), { exam: null, sourceType: 'FA_TEST', pyqYear: null });
  assert.strictEqual(hintsFromTitle('NCERT Class 11 Geography', null).sourceType, 'NCERT');
});

const q: QuestionRow = { id: 'q1', quizId: 'z1', quizTitle: 'BPSC Mock 3', examHint: null, questionText: 'x', questionTextHi: null, options: [], correctAnswer: 'A', explanation: null };

test('AI answer with a micro-topic and high confidence is AUTO', () => {
  const t = tagFromAi(q, { id: 'q1', node: 'pol.fr.writs', difficulty: 2, skill: 'concept', confidence: 0.92 });
  assert.strictEqual(t.status, 'AUTO');
  assert.strictEqual(t.microTopicId, 'pol.fr.writs');
  assert.strictEqual(t.skill, 'CONCEPT');
  assert.strictEqual(t.exam, 'BPSC');
});

test('topic-only answer always needs review', () => {
  const t = tagFromAi(q, { id: 'q1', node: 'geo.climate', confidence: 0.99 });
  assert.strictEqual(t.status, 'NEEDS_REVIEW');
  assert.strictEqual(t.microTopicId, null);
  assert.ok((t.confidence || 0) <= 0.7);
});

test('unknown id or missing answer fails', () => {
  assert.strictEqual(tagFromAi(q, { id: 'q1', node: 'made.up.id', confidence: 1 }).status, 'FAILED');
  assert.strictEqual(tagFromAi(q, undefined).status, 'FAILED');
});

test('bad numbers are cleaned', () => {
  const t = tagFromAi(q, { id: 'q1', node: 'env.biodiversity.ramsar', difficulty: 7, skill: 'GUESS', confidence: 4 });
  assert.strictEqual(t.difficulty, null);
  assert.strictEqual(t.skill, null);
  assert.strictEqual(t.confidence, 1);
});

test('AI reply parsing: wrapper, one object per question, code fences', () => {
  assert.strictEqual(parseAiTags('{"tags":[{"id":"a","node":"pol.fr"},{"id":"b","node":"geo"}]}').length, 2);
  const many = '```json\n{"id":"a","node":"pol.fr.writs","note":"has } and \\" inside"}\n{"id":"b","node":"env.ecology.cycles"}\n```';
  const got = parseAiTags(many);
  assert.deepStrictEqual(got.map(t => t.id), ['a', 'b']);
  assert.strictEqual(parseAiTags('sorry, no').length, 0);
});

test('paper labels in the question text make it a PYQ', () => {
  assert.deepStrictEqual(hintsFromQuestion('कर्क रेखा किस राज्य से होकर गुजरती है? 70thBPSC'), { exam: 'BPSC', pyqYear: null, paper: '70th BPSC' });
  assert.deepStrictEqual(hintsFromQuestion('Consider the statements (UPSC 2019)'), { exam: 'UPSC', pyqYear: 2019, paper: 'UPSC 2019' });
  assert.strictEqual(hintsFromQuestion('Which river flows through Bihar?').paper, null);
  const t = tagFromAi({ ...q, quizTitle: 'final quiz', questionText: 'Which hills ... 65th BPSC' }, { id: 'q1', node: 'bih.geography.physical', confidence: 0.9 });
  assert.strictEqual(t.sourceType, 'PYQ');
  assert.strictEqual(t.exam, 'BPSC');
  assert.strictEqual(t.note, 'Paper: 65th BPSC');
});

test('answers are matched by id, never shifted onto another question', () => {
  const batch = [{ id: 'x1' }, { id: 'x2' }, { id: 'x3' }];
  const m = matchAiTags(batch, [{ id: 'x3', node: 'c' }, { id: 'x1', node: 'a' }]);
  assert.deepStrictEqual(m.map(t => t?.node), ['a', undefined, 'c']);
  assert.deepStrictEqual(matchAiTags(batch, [{ id: 'Q2', node: 'b' }]).map(t => t?.node), [undefined, 'b', undefined]);
  // a short reply without ids must not be spread over the questions by position
  assert.deepStrictEqual(matchAiTags(batch, [{ node: 'a' } as never, { node: 'b' } as never]).map(t => t?.node), [undefined, undefined, undefined]);
  assert.deepStrictEqual(matchAiTags(batch, [{ node: 'a' }, { node: 'b' }, { node: 'c' }] as never).map(t => t?.node), ['a', 'b', 'c']);
});

test('state exams are told apart from UPSC', () => {
  assert.strictEqual(detectExam('UPPSC Prelims 2021'), 'UPPSC');
  assert.strictEqual(detectExam('UP PCS 2019 GS Paper'), 'UPPSC');
  assert.strictEqual(detectExam('यूपीपीएससी प्रारंभिक परीक्षा'), 'UPPSC');
  assert.strictEqual(detectExam('MPPSC 2020'), 'MPPSC');
  assert.strictEqual(detectExam('RAS Pre 2018'), 'RPSC');
  assert.strictEqual(detectExam('70th BPSC'), 'BPSC');
  assert.strictEqual(detectExam('UPSC CSE 2023'), 'UPSC');
  assert.strictEqual(detectExam('Polity mock test 4'), null);
  assert.deepStrictEqual(hintsFromQuestion('Consider the following (UPPSC 2021)'), { exam: 'UPPSC', pyqYear: 2021, paper: 'UPPSC 2021' });
  assert.deepStrictEqual(hintsFromQuestion('... (RAS 2018)'), { exam: 'RPSC', pyqYear: 2018, paper: 'RPSC 2018' });
  const h = hintsFromTitle('UPPSC Prelims 2022 GS-I', null);
  assert.strictEqual(h.exam, 'UPPSC'); assert.strictEqual(h.sourceType, 'PYQ'); assert.strictEqual(h.pyqYear, 2022);
  assert.strictEqual(hintsFromTitle('Mock Test 2024', null).sourceType, 'FA_TEST');
});

test('Bihar Special shows only for BPSC', () => {
  const bih = TAXONOMY_BY_ID.get('bih')!, pol = TAXONOMY_BY_ID.get('pol')!;
  assert.ok(nodeFitsExam(bih, 'BPSC'));
  assert.ok(!nodeFitsExam(bih, 'UPPSC'));
  assert.ok(nodeFitsExam(pol, 'UPPSC'));
});

const counts = [1, 2, 3].map(l => TAXONOMY.filter(n => n.level === l).length);
console.log(`\n${passed} checks passed. Tree: ${counts[0]} subjects, ${counts[1]} topics, ${counts[2]} micro-topics.`);
