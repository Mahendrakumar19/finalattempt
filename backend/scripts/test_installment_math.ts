// Pure-math checks for the installment system. No database. Run: npx ts-node -T scripts/test_installment_math.ts
import assert from 'assert';
import { buildSchedule, addMonthsClamped, allocatePayment, reminderStage, isPastGrace, monthsFromDurationText, daysBetween } from '../services/installmentMath';

const s = buildSchedule(1000000, 3, '2026-12-22');
assert.deepStrictEqual(s.map(r => r.amountPaise), [333300, 333300, 333400]);
assert.deepStrictEqual(s.map(r => r.dueDate), ['2026-12-22', '2027-01-22', '2027-02-22']);
assert.deepStrictEqual(buildSchedule(999950, 4, '2027-01-01').map(r => r.amountPaise), [249987, 249987, 249987, 249989]);
for (const [p, n] of [[1234500, 7], [100, 2], [1200000, 12], [9999900, 11]] as const) {
  assert.strictEqual(buildSchedule(p, n, '2027-03-31').reduce((a, r) => a + r.amountPaise, 0), p);
}
assert.throws(() => buildSchedule(100000, 1, '2027-01-01'));
assert.strictEqual(addMonthsClamped('2027-01-31', 1), '2027-02-28');
assert.strictEqual(addMonthsClamped('2028-01-31', 1), '2028-02-29');
assert.strictEqual(addMonthsClamped('2026-11-30', 3), '2027-02-28');
assert.strictEqual(addMonthsClamped('2026-12-15', 1), '2027-01-15');

const inst = [
  { id: 'a', seqNo: 1, amount: 333300, paidAmount: 0, status: 'due' },
  { id: 'b', seqNo: 2, amount: 333300, paidAmount: 0, status: 'due' },
  { id: 'c', seqNo: 3, amount: 333400, paidAmount: 0, status: 'due' },
];
let r = allocatePayment(inst, 200000);
assert.deepStrictEqual(r.parts, [{ installmentId: 'a', amount: 200000, becomesPaid: false }]);
inst[0].paidAmount = 200000; inst[0].status = 'partial';
r = allocatePayment(inst, 500000);
assert.deepStrictEqual(r.parts.map(p => [p.installmentId, p.amount, p.becomesPaid]), [['a', 133300, true], ['b', 333300, true], ['c', 33400, false]]);
assert.strictEqual(r.leftover, 0);
assert.strictEqual(allocatePayment(inst, 2000000).leftover, 2000000 - 133300 - 333300 - 333400);

assert.strictEqual(reminderStage('2027-01-10', '2027-01-05'), 'D_MINUS_5');
assert.strictEqual(reminderStage('2027-01-10', '2027-01-04'), null);
assert.strictEqual(reminderStage('2027-01-10', '2027-01-09'), 'D_MINUS_1');
assert.strictEqual(reminderStage('2027-01-10', '2027-01-10'), 'D_DUE');
assert.strictEqual(reminderStage('2027-01-10', '2027-01-12'), 'D_PLUS_2');
assert.strictEqual(reminderStage('2027-01-10', '2027-01-15'), 'D_PLUS_5');
assert.strictEqual(reminderStage('2027-01-10', '2027-01-17'), null);
assert.strictEqual(isPastGrace('2027-01-10', '2027-01-16'), false);
assert.strictEqual(isPastGrace('2027-01-10', '2027-01-17'), true);
assert.strictEqual(daysBetween('2026-12-31', '2027-01-01'), 1);
assert.strictEqual(monthsFromDurationText('6 Months'), 6);
assert.strictEqual(monthsFromDurationText('1 Year'), 12);
assert.strictEqual(monthsFromDurationText('Unlimited'), null);
console.log('installment math: all checks passed');
