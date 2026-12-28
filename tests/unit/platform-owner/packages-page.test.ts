import { describe, expect, it } from 'vitest';
import {
  bpOf,
  check,
  draftOf,
  farOff,
  lifters,
  minorOf,
  movedBy,
  pastOf,
  perMonth,
  periodOn,
  same,
  termsOf,
} from '../../../components/po/packages/range/model';
import {
  settle,
  type Port,
  type Reply,
} from '../../../components/po/packages/range/port';
import { shopFrom, termsTo } from '../../../lib/platform-owner/packages-page';

const v = (id: string, n: number, minor: string, more = {}) => ({
  id,
  n,
  at: '2026-12-01T10:00:00Z',
  en: 'Gold',
  ar: 'جولد',
  gets_en: 'A plan',
  gets_ar: '',
  minor,
  currency: 'EGP',
  bp: 500,
  ...more,
});
const answer = (more = {}) => ({
  status: 'ok',
  today: '2026-12-27',
  rate: 500,
  levels: [
    { tier: 1, locale: 'en', name: null },
    { tier: 2, locale: 'ar', name: 'الوسط' },
  ],
  groups: [
    { id: 'g1', market: 'Egypt', type: 'Year-round', from: null, to: null },
    {
      id: 'g2',
      market: 'International',
      type: 'Promotional',
      from: '2026-12-01',
      to: '2026-12-31',
    },
  ],
  offers: [
    {
      id: 'o1',
      group: 'g1',
      tier: 2,
      days: 90,
      months: 3,
      on: true,
      current: 'v2',
      versions: [v('v2', 2, '270000'), v('v1', 1, '240000')],
      people: [
        { id: 'p1', name: 'Mona', is: 'frozen', v: 1, end: '2027-01-10' },
        { id: 'p2', name: '', is: 'waiting', v: 2, end: null },
      ],
    },
  ],
  ...more,
});

describe('the read', () => {
  it('becomes the page, with the platform names where a workspace has none', () => {
    const s = shopFrom(answer())!;
    expect(s.levels[1]).toEqual({ en: 'Silver', ar: 'سيلفر' });
    expect(s.levels[2]).toEqual({ en: 'Gold', ar: 'الوسط' });
    expect(s.periods.International).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(s.packs[0]).toMatchObject({
      market: 'Egypt',
      kind: 'Year-round',
      level: 2,
      months: 3,
      onSale: true,
    });
    expect(s.packs[0]!.versions.map((x) => x.minor)).toEqual([270000, 240000]);
    expect(s.packs[0]!.people[0]).toEqual({
      id: 'p1',
      name: 'Mona',
      is: 'on',
      frozen: true,
      v: 1,
      end: '2027-01-10',
    });
  });
  it('puts the version in force first, whatever its number', () => {
    const o = answer().offers[0]!;
    expect(
      shopFrom(
        answer({ offers: [{ ...o, current: 'v1' }] }),
      )!.packs[0]!.versions.map((x) => x.id),
    ).toEqual(['v1', 'v2']);
  });
  it('is refused whole when one part of it is not understood', () => {
    const o = answer().offers[0]!;
    for (const bad of [
      { status: 'no' },
      { offers: null },
      { offers: [{ ...o, group: 'gone' }] },
      { offers: [{ ...o, current: 'gone' }] },
      { offers: [{ ...o, tier: 4 }] },
      { offers: [{ ...o, versions: [v('v2', 2, '1.5')] }] },
      {
        offers: [
          {
            ...o,
            people: [{ id: 'x', name: 'x', is: 'new', v: 1, end: null }],
          },
        ],
      },
    ])
      expect(shopFrom(answer(bad))).toBeNull();
    expect(shopFrom(null)).toBeNull();
  });
});
describe('what is written', () => {
  const t = {
    en: ' Gold ',
    ar: 'جولد',
    getsEn: 'x',
    getsAr: '',
    minor: 270000,
    currency: 'EGP',
    bp: 500,
  };
  it('goes out trimmed and exact, or not at all', () => {
    expect(termsTo(t)).toEqual({
      en: 'Gold',
      ar: 'جولد',
      gets_en: 'x',
      gets_ar: '',
      minor: '270000',
      currency: 'EGP',
      bp: '500',
    });
    for (const bad of [
      { minor: 0 },
      { minor: 1.5 },
      { minor: '270000' },
      { bp: 10_001 },
      { currency: 'EUR' },
      { en: ' ' },
      { ar: 'ج'.repeat(121) },
      { getsEn: 'x'.repeat(1001) },
      { getsAr: undefined },
    ])
      expect(termsTo({ ...t, ...bad })).toBeNull();
    expect(termsTo({ ...t, en: 'x'.repeat(120) })).not.toBeNull();
    expect(termsTo(null)).toBeNull();
  });
  it('survives the form unchanged', () => {
    const terms = {
      en: 'Gold',
      ar: 'جولد',
      getsEn: 'x',
      getsAr: '',
      minor: 42050,
      currency: 'USD' as const,
      bp: 750,
    };
    expect(same(termsOf(draftOf(terms)), terms)).toBe(true);
    expect(check(draftOf(terms))).toEqual({});
  });
});
describe('money and days', () => {
  it('counts in the smallest unit', () => {
    expect([
      minorOf('2,700'),
      minorOf('٣٢٠٠'),
      minorOf('420.5'),
      minorOf('0'),
      minorOf('1.234'),
      minorOf(''),
    ]).toEqual([270000, 320000, 42050, null, null, null]);
    expect([bpOf('5'), bpOf('7.25%'), bpOf('100'), bpOf('100.01')]).toEqual([
      500,
      725,
      10_000,
      null,
    ]);
    expect(lifters({ minor: 270000, bp: 500 })).toBe(13500);
    expect(perMonth(498000, 180)).toBe(83000);
    expect([
      farOff(540000, 270000),
      farOff(135000, 270000),
      farOff(300000, 270000),
    ]).toEqual([true, true, false]);
  });
  it('sells on the last day itself, and renews only after it', () => {
    const p = { from: '2026-12-01', to: '2026-12-27' };
    expect([
      periodOn(p, '2026-12-27'),
      periodOn(p, '2026-12-28'),
      periodOn(p, '2026-11-30'),
      periodOn({ from: null, to: null }, '2026-12-28'),
    ]).toEqual([true, false, false, true]);
    const x = {
      id: 'a',
      name: 'a',
      is: 'on' as const,
      v: 1,
      end: '2027-01-10',
    };
    expect([movedBy(x, '2027-01-10'), movedBy(x, '2027-01-11')]).toEqual([
      false,
      true,
    ]);
    /* Starts later, and has an end all the same. */
    expect([
      movedBy({ ...x, is: 'ready' }, '2027-01-11'),
      movedBy({ ...x, is: 'ready', end: null }, '2027-01-11'),
    ]).toEqual([true, false]);
  });
});
describe('the prices drawn', () => {
  it('never leave out one that somebody holds for one that nobody does', () => {
    const p = shopFrom(answer())!.packs[0]!;
    const versions = [6, 5, 4, 3, 2, 1].map((n) => ({
      ...p.versions[0]!,
      id: `v${n}`,
      n,
    }));
    const people = [
      { id: 'a', name: 'a', is: 'on' as const, v: 1, end: '2027-01-10' },
    ];
    expect(pastOf({ ...p, versions, people }, 2).map((v) => v.n)).toEqual([
      1, 5,
    ]);
    expect(
      pastOf(
        { ...p, versions, people: [{ ...people[0]!, is: 'ended' }] },
        2,
      ).map((v) => v.n),
    ).toEqual([4, 5]);
  });
});
describe('an answer that never came', () => {
  const shop = shopFrom(answer())!;
  const port = (read: Port['read']) => ({ read }) as Port;
  const lost = async (): Promise<Reply> => {
    throw new Error('offline');
  };
  it('is looked up before anything is said', async () => {
    expect(
      await settle(
        port(async () => shop),
        lost,
        () => 'o1',
      ),
    ).toEqual({ ok: true, shop, offer: 'o1' });
    expect(
      await settle(
        port(async () => shop),
        lost,
        () => false,
      ),
    ).toMatchObject({ ok: false, why: 'failed' });
    expect(
      await settle(
        port(async () => null),
        lost,
        () => true,
      ),
    ).toEqual({ ok: false, why: 'unsure' });
    expect(
      await settle(
        port(lost as never),
        async () => ({ ok: false, why: 'changed' }),
        () => true,
      ),
    ).toEqual({ ok: false, why: 'changed' });
  });
});
