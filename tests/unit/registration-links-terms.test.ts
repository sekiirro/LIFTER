import { expect, it } from 'vitest';
import {
  PAGE_SIZE,
  countByStatus,
  deriveTerms,
  filterLinks,
} from '../../lib/registration-links/terms';

it('counts and filters recent links by status', () => {
  const links = [
    { status: 'valid' },
    { status: 'consumed' },
    { status: 'consumed' },
    { status: 'expired' },
  ];
  expect(countByStatus(links)).toEqual({
    all: 4,
    valid: 1,
    opened: 0,
    consumed: 2,
    expired: 1,
  });
  expect(filterLinks(links, 'consumed')).toHaveLength(2);
  expect(filterLinks(links, 'all')).toHaveLength(4);
  expect(PAGE_SIZE).toBe(8);
});
it('derives terms per mode', () => {
  expect(
    deriveTerms({ mode: 'full', priceMinor: '1200', upfront: '400', rows: [] }),
  ).toMatchObject({
    schedule: null,
    valid: true,
    flexible: null,
    total: '1200',
    paymentCount: 1,
  });
  const blankSplit = deriveTerms({
    mode: 'split',
    priceMinor: '1200',
    upfront: '',
    rows: [],
  });
  expect(blankSplit.schedule).toBeNull();
  expect(blankSplit.valid).toBe(false);
  expect(blankSplit.upfrontError).toBe('required');
  const split = deriveTerms({
    mode: 'split',
    priceMinor: '1200',
    upfront: '400',
    rows: [],
  });
  expect(split.valid).toBe(true);
  expect(split.schedule).toEqual([
    { seq: 1, amountMinor: '400', dueOffsetDays: 0 },
    { seq: 2, amountMinor: '800', dueOffsetDays: 30 },
  ]);
  expect(
    deriveTerms({
      mode: 'split',
      priceMinor: '1200',
      upfront: '1200',
      rows: [],
    }).paymentCount,
  ).toBe(1);
  expect(
    deriveTerms({
      mode: 'split',
      priceMinor: '1200',
      upfront: '12.5',
      rows: [],
    }).valid,
  ).toBe(false);
  expect(
    deriveTerms({
      mode: 'custom',
      priceMinor: '1200',
      upfront: '',
      rows: [{ amount: '400', offset: '0' }],
    }).valid,
  ).toBe(false);
  expect(
    deriveTerms({
      mode: 'custom',
      priceMinor: '1200',
      upfront: '',
      rows: [
        { amount: '400', offset: 'x' },
        { amount: '800', offset: '3' },
      ],
    }).valid,
  ).toBe(false);
  const emptyCustom = deriveTerms({
    mode: 'custom',
    priceMinor: '1200',
    upfront: '',
    rows: [],
  });
  expect(emptyCustom.schedule).toBeNull();
  expect(emptyCustom.valid).toBe(false);

  const dupOffset = deriveTerms({
    mode: 'custom',
    priceMinor: '1200',
    upfront: '',
    rows: [
      { amount: '600', offset: '0' },
      { amount: '600', offset: '0' },
    ],
  });
  expect(dupOffset.valid).toBe(false);
  expect(dupOffset.sequenceError).toBe(true);
  expect(dupOffset.sumMismatch).toBe(false);
  expect(dupOffset.rowErrors[0]).toEqual({ amount: null, offset: null });
  expect(dupOffset.rowErrors[1]).toEqual({
    amount: null,
    offset: 'must_increase',
  });
});
