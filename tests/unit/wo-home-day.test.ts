// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { empty, quiet, sure, yours } from '../../components/home/day/model';
import { whenOf } from '../../components/home/day/bits';
import { forget, recall, wish } from '../../components/home/day/memory';
import {
  DAY_CASES,
  sample,
  withMoney,
} from '../../components/home/day/samples';
import { without } from '../../components/home/day/store';
import { curve, passed, running } from '../../components/home/light/curve';
import { lightWords } from '../../components/home/light/words';

const pay = () => sample('busy').you!.items.find((x) => x.kind === 'payment')!;

describe('the day of one gym', () => {
  it('names Cairo’s day in the first hours after midnight', () => {
    const at = { today: '2026-12-29', asOf: '2026-12-28T22:23:00.000Z' };
    expect(whenOf(at, 'en')).toEqual({
      day: 'Tuesday 29 December',
      time: '12:23 am',
    });
    expect(whenOf(at, 'ar').day).toContain('29');
  });
  it.each(DAY_CASES)('%s never contradicts itself', (kind) => {
    const d = sample(kind);
    for (const c of d.team?.list ?? []) {
      if (!c.waiting) {
        expect([c.oldest, c.work.length]).toEqual([null, 0]);
        continue;
      }
      /* The work shown behind a number starts with its oldest thing and never holds more than there is. */
      expect(c.work[0]!.days).toBe(c.oldest);
      expect(c.work.length).toBeLessThanOrEqual(c.waiting);
      expect([...c.work].sort((a, b) => b.days - a.days)).toEqual(c.work);
    }
    if (d.you) {
      /* The list may be shorter than the count, never the other way round. */
      const n = (k: string) => d.you!.items.filter((i) => i.kind === k).length;
      expect(d.you.items.length).toBeLessThanOrEqual(yours(d)!);
      expect(n('approval')).toBeLessThanOrEqual(d.you.approvals);
      expect(n('payment')).toBeLessThanOrEqual(d.you.payments);
    }
    if (d.packs)
      expect(d.packs.list.reduce((n, p) => n + p.clients, d.packs.rest)).toBe(
        d.total,
      );
    if (d.ends) {
      expect(d.ends.days).toHaveLength(7);
      expect(d.ends.days.reduce((n, x) => n + x.count, 0)).toBe(d.ends.count);
      expect(
        d.ends.days.reduce((n, x) => n + (x.urgent ? x.count : 0), 0),
      ).toBe(d.ends.urgent);
    }
    if (d.money)
      expect(BigInt(d.money.share) + BigInt(d.money.stays)).toBe(
        BigInt(d.money.paid),
      );
    /* The line and the figure beside it are the same money. */
    if (d.money?.days) {
      expect(d.money.days).toHaveLength(Number(d.today.slice(8, 10)));
      expect(running(d.money.days).at(-1)).toBe(Number(d.money.paid));
      const more = withMoney(d, 84000).money!;
      expect(running(more.days!).at(-1)).toBe(Number(more.paid));
    }
    if (d.money?.before)
      expect(running(d.money.before).at(-1)).toBe(Number(d.money.previous));
  });
  it('is never called quiet, or empty, while a part is missing', () => {
    expect(quiet(sample('quiet'))).toBe(true);
    expect(sure(sample('recover'))).toBe(false);
    expect(quiet(sample('recover'))).toBe(false);
    expect(empty(sample('empty'))).toBe(true);
    expect(empty({ ...sample('empty'), missing: ['payments'] })).toBe(false);
    /* Nobody is in yet, but somebody waits to be let in: that is work, not an empty gym. */
    expect(empty({ ...sample('normal'), total: 0 })).toBe(false);
  });
  it('counts one thing less, not one person less, when a client had two', () => {
    const d = sample('tie');
    const two = d.you!.items.filter((i) => i.name === 'Hassan Fathy');
    expect(two).toHaveLength(2);
    const after = without(d, new Set([two[0]!.id]));
    expect(yours(after)).toBe(yours(d)! - 1);
    expect(after.you!.items.some((i) => i.name === 'Hassan Fathy')).toBe(true);
  });
  it('says one, two, a few and many the Egyptian way', () => {
    const t = lightWords('ar');
    expect([1, 2, 3, 11, 100, 103].map(t.things)).toEqual([
      'حاجة واحدة مستنية',
      'حاجتين مستنيين',
      '3 حاجات مستنية',
      '11 حاجة مستنية',
      '100 حاجة مستنية',
      '103 حاجات مستنية',
    ]);
    expect([1, 2, 3].map(t.moreThatDay)).toEqual([
      'وواحد كمان في نفس اليوم',
      'واتنين كمان في نفس اليوم',
      'و3 كمان في نفس اليوم',
    ]);
  });
});
describe('one wish, one key', () => {
  beforeEach(() => {
    forget();
    sessionStorage.clear();
  });
  it('changes with the day, the amount and the version, and with nothing else', () => {
    const i = pay();
    const w = wish(i, '2026-12-28');
    expect(wish({ ...i, name: 'x', days: 99 }, '2026-12-28')).toBe(w);
    expect(wish(i, '2026-12-27')).not.toBe(w);
    expect(wish({ ...i, amountMinor: '1' }, '2026-12-28')).not.toBe(w);
    expect(
      wish({ ...i, pay: { ...i.pay!, revision: 1 } }, '2026-12-28'),
    ).not.toBe(w);
  });
  it('is a UUID that survives leaving, coming back and a reload', () => {
    const i = pay();
    const key = recall('me', 'gym').keyFor(i, '2026-12-28');
    expect(key).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(recall('me', 'gym').keyFor(i, '2026-12-28')).toBe(key);
    forget();
    expect(recall('me', 'gym').keyFor(i, '2026-12-28')).toBe(key);
    expect(recall('me', 'gym').keyFor(i, '2026-12-27')).not.toBe(key);
  });
  it('is never shared with another account or another gym', () => {
    const i = pay();
    const key = recall('me', 'gym').keyFor(i, '2026-12-28');
    expect(recall('you', 'gym').keyFor(i, '2026-12-28')).not.toBe(key);
    expect(recall('me', 'gym-2').keyFor(i, '2026-12-28')).not.toBe(key);
  });
});
describe('the line of the month', () => {
  it('goes through every day and never above or below its neighbours', () => {
    const p = [
      [0, 0],
      [1, 5],
      [2, 5],
      [3, 40],
      [4, 41],
    ] as const;
    const c = curve(p);
    for (const [x, y] of p) expect(c.at(x)).toBeCloseTo(y, 6);
    for (let x = 0; x < 4; x += 0.05) {
      const [a, b] = [p[Math.floor(x)]![1], p[Math.ceil(x)]![1]];
      expect(c.at(x)).toBeGreaterThanOrEqual(Math.min(a, b) - 1e-9);
      expect(c.at(x)).toBeLessThanOrEqual(Math.max(a, b) + 1e-9);
    }
  });
  it('finds the day it went past for good', () => {
    expect(passed([0, 4, 11, 9, 12, 13], 10)).toBe(4);
    expect(passed([0, 4, 9, 10], 10)).toBeNull();
    /* Refunds took it back under on the last day, so it has not passed. */
    expect(passed([0, 11, 12, 9], 10)).toBeNull();
    /* A month with nothing in it is passed by the first money, and a missing one is never asked about. */
    expect(passed([0, 0, 3], 0)).toBe(2);
    expect(sample('newgym').money!.previous).toBeNull();
    const m = sample('busy').money!;
    expect(passed(running(m.days!), Number(m.previous))).toBe(27);
    const n = sample('normal').money!;
    expect(passed(running(n.days!), Number(n.previous))).toBeNull();
  });
});
