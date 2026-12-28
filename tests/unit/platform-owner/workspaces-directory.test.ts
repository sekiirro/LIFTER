import { describe, expect, it } from 'vitest';
import {
  addressFrom,
  askFrom,
  changeFrom,
  dealFrom,
  draftFrom,
  finds,
  fold,
  goodAddress,
  isEmail,
  likeThis,
  listingFrom,
  openingFrom,
  passes,
  PLAIN,
  sketchOf,
  troubleFrom,
  written,
  type Draft,
} from '../../../lib/platform-owner/directory';

const ID = '11111111-1111-4111-8111-111111111111';
const row = (over: Record<string, unknown> = {}) => ({
  id: ID,
  name: 'نادي الجزيرة',
  slug: 'gezira',
  created_at: '2026-03-31T23:30:00Z',
  life: 'live',
  used: 20,
  limit: 20,
  clients: 31,
  egp_minor: '123450',
  commission_minor: '6172',
  offers: 2,
  rate: 500,
  rate_low: 500,
  rate_high: 500,
  low_minor: '90000',
  low_currency: 'EGP',
  owner: { id: 'o1', name: 'Tamer Samy' },
  waiting: [
    { kind: 'overdue', n: 3, since: '2026-12-20T10:00:00Z' },
    { kind: 'something_new', n: 9, since: '2026-12-20T10:00:00Z' },
  ],
  mark: { color: '#0071e3', corner: 'rounded', tone: 'neutral', logo: null },
  place: { brought: 1, seats: 2, clients: 3, age: 4 },
  hay: fold('نادي الجزيرة gezira Tamer Samy'),
  ...over,
});
const answer = (rows: unknown[], over: Record<string, unknown> = {}) => ({
  status: 'ok',
  as_of: '2026-12-25T10:00:00Z',
  today: '2026-12-25',
  month: '2026-12',
  complete: true,
  money: true,
  everything: rows.length,
  total: rows.length,
  offset: 0,
  counts: { live: 1, waiting: 1 },
  commission_minor: '6172',
  top: { brought: ['6172'], seats: [20], clients: [31], since: null },
  likes: [],
  rows,
  ...over,
});
const deal = (over: Record<string, unknown> = {}) => ({
  status: 'ok',
  as_of: '2026-12-25T10:00:00Z',
  row: row(),
  limits: { coaches: 3, sales: null },
  team: {
    coaches: { n: 1, names: ['Dina'] },
    sales: { n: 0, names: [] },
  },
  packages: [
    {
      offer: 'off-1',
      version: 'ver-1',
      en: 'Daily balance',
      ar: 'خطة توازن يومية',
      days: 1,
      price_minor: '150000',
      currency: 'EGP',
      type: 'Standard',
    },
  ],
  off: ['nutrition_planner', 'not_a_feature'],
  owner: { id: 'o1', name: 'Tamer Samy', email: 'tamer@example.com' },
  next_owner: null,
  seen: { clients: 'a', rate: 'b' },
  ...over,
});
const sketch = (over: Partial<Draft> = {}): Draft => ({
  ...PLAIN,
  id: ID,
  like: null,
  revision: 0,
  ...over,
});

describe('reading the list', () => {
  const [w] = listingFrom(answer([row()]))!.rows;
  it('keeps money exact and days in Cairo', () => {
    expect(w).toMatchObject({
      collected: 1234.5,
      brought: 61.72,
      opened: '2026-04-01',
      share: 5,
      from: { amount: 900, money: 'EGP' },
    });
  });
  it('counts how long something waited and leaves out what it does not know', () => {
    expect(w!.waiting).toEqual([{ kind: 'overdue', n: 3, days: 5 }]);
  });
  it("takes LIFTER's own colour as no colour chosen", () => {
    expect(w!.mark.colour).toBeNull();
  });
  it('does not make up a percentage when packages disagree', () => {
    const [m] = listingFrom(
      answer([row({ rate_low: 500, rate_high: 800 })]),
    )!.rows;
    expect(m).toMatchObject({ share: null, low: 5, high: 8 });
  });
  it('says nothing about money it could not read, instead of zero', () => {
    const [m] = listingFrom(answer([row()], { money: false }))!.rows;
    expect(m).toMatchObject({ collected: null, brought: null });
  });
  it('drops a broken row and refuses a broken answer', () => {
    expect(
      listingFrom(answer([row(), { id: ID }, null, 'x']))!.rows,
    ).toHaveLength(1);
    expect(listingFrom({ status: 'error' })).toBeNull();
    expect(listingFrom(null)).toBeNull();
  });
  it('filters like the database does', () => {
    expect(passes(w!, null)).toBe(true);
    expect(passes(w!, 'full')).toBe(true);
    expect(passes(w!, 'waiting')).toBe(true);
    expect(passes(w!, 'closed')).toBe(false);
    expect(passes({ ...w!, life: 'archived' }, null)).toBe(false);
    expect(passes({ ...w!, life: 'archived' }, 'full')).toBe(false);
  });
});

describe('finding', () => {
  const [w] = listingFrom(answer([row()]))!.rows;
  it.each(['الجزيره', 'جزيرة نادي', 'TAMER', 'gez sam', '  ', 'نادى'])(
    'finds it by %j',
    (q) => expect(finds(w!, q)).toBe(true),
  );
  it('does not find what is not there', () =>
    expect(finds(w!, 'gezira hana')).toBe(false));
  it('folds marks, hamzas and tatweel away', () =>
    expect(fold('أحـــمَد ÉCOLE')).toBe('احمد ecole'));
});

describe('an address', () => {
  it.each([
    ['Iron Gym', 'iron-gym'],
    ['آيرون جيم', 'airon-gim'],
    ['  --  ', 'workspace'],
    ['', ''],
    ['🏋️', 'workspace'],
    ['Café & Co.', 'cafe-co'],
  ])('%j starts as %j', (name, slug) => expect(addressFrom(name)).toBe(slug));
  it('ends a long one at a whole word, and is always a good one', () => {
    const s = addressFrom(
      'The Extraordinarily Long Strength And Conditioning Society Of Alexandria',
    );
    expect(s.length).toBeLessThanOrEqual(44);
    expect(goodAddress(s)).toBe(true);
    expect(s.endsWith('-strength-and')).toBe(true);
    expect(goodAddress(addressFrom('x'.repeat(300)))).toBe(true);
  });
  it.each(['-a', 'a-', 'A', 'a b', 'عربي', 'a'.repeat(51), ''])(
    'refuses %j',
    (s) => expect(goodAddress(s)).toBe(false),
  );
  it('knows an email from a name', () => {
    expect(isEmail('a@b.co')).toBe(true);
    expect(isEmail('a@b')).toBe(false);
    expect(isEmail(`${'a'.repeat(250)}@b.co`)).toBe(false);
  });
});

describe('one workspace', () => {
  const d = dealFrom(deal())!;
  it('is read whole, without what the page does not know', () => {
    expect(d.off).toEqual(['nutrition_planner']);
    expect(d.prices[0]).toMatchObject({ offer: 'off-1', amount: 1500 });
    expect(d.coaches).toEqual({ limit: 3, n: 1, names: ['Dina'] });
    expect(d.seen.rate).toBe('b');
  });
  it('is not read without the versions a save has to say back', () =>
    expect(dealFrom(deal({ seen: null }))).toBeNull());

  describe('Start like', () => {
    const like = likeThis(d, () => 'new');
    it('copies packages, percentage, seats and features', () => {
      expect(like).toMatchObject({
        share: 5,
        clients: 20,
        coaches: 3,
        sales: null,
        off: ['nutrition_planner'],
        like: { id: ID },
      });
      expect(like.prices).toEqual([
        expect.objectContaining({ id: 'new', from: 'ver-1', offer: undefined }),
      ]);
    });
    it('never its people, its look or its money', () => {
      expect(Object.keys(like).sort()).toEqual(
        'clients coaches like off prices sales share'.split(' '),
      );
      expect(JSON.stringify(like)).not.toMatch(
        /Tamer|example\.com|61\.72|1234|Dina/,
      );
    });
  });
});

describe('what is saved', () => {
  const now = sketchOf(dealFrom(deal())!);
  it('is only what was touched', () => {
    expect(changeFrom({ share: 7.25 }, { ...now, share: 7.25 })).toEqual({
      rate: 725,
    });
    expect(changeFrom({}, now)).toEqual({});
  });
  it('says no limit as null, and never a percentage nobody chose', () => {
    expect(changeFrom({ clients: null }, { ...now, clients: null })).toEqual({
      clients: null,
    });
    expect(changeFrom({ share: null }, { ...now, share: null })).toEqual({});
  });
  it('keeps what is sold already and leaves out a package without a price', () => {
    const prices = [
      ...now.prices,
      {
        id: 'x',
        en: 'New',
        ar: '',
        days: 30,
        amount: 0,
        money: 'EGP' as const,
        fresh: true,
      },
    ];
    expect(changeFrom({ prices }, { ...now, prices }).packages).toEqual([
      expect.objectContaining({ offer: 'off-1', price_minor: '150000' }),
    ]);
  });
  it('takes a logo away in words and sends a new one beside', () => {
    expect(changeFrom({ logo: null }, { ...now, logo: null })).toEqual({
      logo: 'drop',
    });
    const logo = 'data:image/webp;base64,AA';
    expect(changeFrom({ logo }, { ...now, logo })).toEqual({});
  });
  it('opens with a name alone, on the usual percentage', () => {
    expect(
      openingFrom(sketch({ name: ' Iron ', short: 'iron' })),
    ).toMatchObject({
      name: 'Iron',
      slug: 'iron',
      rate: 500,
      clients: null,
      packages: [],
      owner: null,
      look: null,
    });
  });
  it('has a plain answer for a status it has never heard of', () => {
    expect(troubleFrom('seats_taken')).toBe('seats_taken');
    expect(troubleFrom('nonsense')).toBe('failed');
    expect(troubleFrom(undefined)).toBe('failed');
  });
});

describe('a draft', () => {
  it('comes back as it was kept', () => {
    const s = sketch({
      name: 'Iron',
      clients: 40,
      share: 7.5,
      colour: '#1F7A4D',
    });
    expect(draftFrom({ id: ID, revision: 0, sketch: s })).toEqual(s);
  });
  it('is not trusted', () => {
    expect(
      draftFrom({
        id: ID,
        revision: 'x',
        sketch: {
          name: 5,
          clients: -3,
          share: 400,
          prices: [{ money: 'BTC', days: 30 }, null],
          off: ['zzz'],
          colour: 'red',
          corners: 'constructor',
          logo: 'https://elsewhere.example/x.png',
        },
      }),
    ).toEqual(sketch({ prices: [] }));
    expect(draftFrom(null)).toBeNull();
  });
  it('is only worth keeping once something was decided', () => {
    expect(written(sketch())).toBe(false);
    expect(written(sketch({ name: '  ' }))).toBe(false);
    expect(written(sketch({ clients: 20 }))).toBe(true);
  });
});

describe('what an address may ask', () => {
  it('knows the four orders and the five filters, and nothing else', () => {
    expect(askFrom({ by: 'seats', only: 'full', q: 'x', offset: 60 })).toEqual({
      by: 'seats',
      only: 'full',
      q: 'x',
      offset: 60,
    });
    expect(
      askFrom({
        by: 'x; drop',
        only: ['nope'],
        q: ['a', 'b'],
        offset: -1,
        find: 'zz',
      }),
    ).toEqual({ by: 'brought', only: null, q: 'a', offset: 0 });
    expect(askFrom({ q: 'x'.repeat(500) }).q).toHaveLength(120);
  });
});
