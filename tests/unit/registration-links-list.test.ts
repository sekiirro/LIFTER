import { expect, it } from 'vitest';
import {
  decimalToMinor,
  emptyQuery,
  parseListQuery,
  remainingShare,
} from '../../lib/registration-links/list-model';

it('converts decimal text to exact minor units', () => {
  expect(decimalToMinor('840', 2)).toBe('84000');
  expect(decimalToMinor('0.01', 2)).toBe('1');
  expect(decimalToMinor('90071992547409.93', 2)).toBe('9007199254740993');
  expect(decimalToMinor('5', 0)).toBe('5');
  for (const bad of ['', '0', '-1', '1.001', '1,5', '1e3'])
    expect(decimalToMinor(bad, 2)).toBeNull();
});
it('accepts only a well-formed list query', () => {
  const q = emptyQuery('00000000-0000-0000-0000-000000000001');
  expect(parseListQuery(q)).toEqual(q);
  for (const patch of [
    { status: 'used' },
    { sort: 'price' },
    { page: 0 },
    { duration: 1.5 },
    { currency: 'usd' },
    { market: 'Foreign' },
    { payment: 'split' },
    { createdOn: '1/2/2026' },
    { search: 'x'.repeat(101) },
  ])
    expect(parseListQuery({ ...q, ...patch })).toBeNull();
  expect(parseListQuery(null)).toBeNull();
  expect(
    parseListQuery({ ...q, market: 'International', payment: 'installments' }),
  ).toMatchObject({ market: 'International', payment: 'installments' });
});
it('bounds the remaining validity share', () => {
  expect(remainingShare(0, 100, 25)).toBe(75);
  expect(remainingShare(0, 100, 200)).toBe(0);
  expect(remainingShare(0, 100, -50)).toBe(100);
  expect(remainingShare(100, 100, 0)).toBe(0);
});
