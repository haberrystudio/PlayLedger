import { balance, posting } from './ledger';

const charge = { id: '1', amount: 10001, kind: 'charge', target: null };
const paid = { id: '2', amount: 5000, kind: 'payment', target: null };
const reversed = { id: '3', amount: 5000, kind: 'reverse', target: '2' };
const open = [charge, paid];

test('partial receipt and reversal', () => {
  expect(balance(open)).toBe(5001);
  expect(balance([...open, reversed])).toBe(10001);
  expect(posting(open, { kind: 'reverse', target: '2' }).amount).toBe(5000);
});
test('percentage in basis points, fixed offer and waiver', () => {
  expect(posting(open, { kind: 'percent', value: 5000 }).amount).toBe(2501);
  expect(posting(open, { kind: 'offer', value: 1 }).amount).toBe(1);
  expect(posting(open, { kind: 'waive' }).amount).toBe(5001);
});
test('normalize receipt references', () => {
  expect(posting(open, { kind: 'payment', value: 10, reference: ' upi-12 ' }).reference).toBe('UPI-12');
});
test('reject invalid amounts and unsafe reversals', () => {
  for (const input of [
    { kind: 'offer', value: 5002 }, { kind: 'percent', value: 10001 },
    { kind: 'charge', value: -1 }, { kind: 'charge', value: 0.5 },
    { kind: 'reverse', target: '1' }, { kind: 'reverse', target: 'unknown' },
    { kind: 'payment', value: 20 }, { kind: 'payment', value: 5100, reference: 'REF' },
  ]) expect(() => posting(open, input)).toThrow();
  expect(() => posting([...open, reversed], { kind: 'reverse', target: '2' })).toThrow();
});
