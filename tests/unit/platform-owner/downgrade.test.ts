import { describe, expect, it } from 'vitest';
import {
  amountOf,
  shareOf,
  smallerFrom,
} from '../../../lib/platform-owner/downgrade';

const offer = (more: object = {}) => ({
  offer: 'o1',
  name_en: 'Base',
  minor: 75_000,
  cur: 'EGP',
  days: 90,
  tier: 1,
  kind: 'lower',
  why: null,
  used: 40,
  left: 50,
  suggested: 36_111,
  ...more,
});
const answer = (more: object = {}, ...offers: object[]) => ({
  status: 'ok',
  today: '2026-12-27',
  on: '2026-12-27',
  why: null,
  end: '2027-02-15',
  paid: 140_000,
  share: 14_000,
  from: { name: 'Plus', minor: 140_000, cur: 'EGP', days: 90, tier: 2 },
  offers,
  ...more,
});

describe('smaller packages, as the server answers', () => {
  it('keeps its number and its reasons, and works nothing out', () => {
    const s = smallerFrom(
      answer({}, offer(), offer({ kind: 'shorter', why: 'length', days: 30 })),
    )!;
    expect(s.offers.map((o) => [o.kind, o.why, o.suggested])).toEqual([
      ['lower', null, 36_111],
      ['shorter', 'length', null],
    ]);
    expect(smallerFrom(answer({ why: 'unpaid' }))!.why).toBe('unpaid');
  });
  it('is nothing at all when any of it is not understood, never "nothing in the way"', () => {
    for (const bad of [
      null,
      { status: 'invalid_input' },
      answer({ why: 'moon' }),
      answer({}, offer({ why: 'moon' })),
      answer({}, offer({ kind: 'cheaper' })),
      answer({}, offer({ suggested: undefined })),
    ])
      expect(smallerFrom(bad)).toBeNull();
  });
});
describe('the amount', () => {
  it('is what was typed to the piaster, and zero is an amount', () => {
    expect(['0', '361.11', '1,000', '5.5', '12.'].map(amountOf)).toEqual([
      0, 36_111, 100_000, 550, 1_200,
    ]);
    expect(['', '-5', 'ten', '1.234', '1e3', '٥'].map(amountOf)).toEqual(
      Array(6).fill(null),
    );
  });
  it('takes the same part of the share with it', () => {
    expect(shareOf(36_111, 140_000, 14_000)).toBe(3_611);
    expect(shareOf(0, 140_000, 14_000)).toBe(0);
    expect(shareOf(5, 0, 0)).toBe(0);
  });
});
