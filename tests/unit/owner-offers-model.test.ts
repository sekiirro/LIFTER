import { describe, expect, it } from 'vitest';
import {
  lengthOf,
  monthly,
  onSale,
  opening,
  samePackage,
  split,
  textOf,
  twinOf,
  type Offer,
} from '../../components/packages/offers/model';
import { shelfFor, TODAY } from '../../components/packages/offers/sample';
import { wordsFor } from '../../components/packages/offers/words';
import { wordsFor as linkWords } from '../../components/po/links/words';

const offer = (patch: Partial<Offer> = {}): Offer => ({
  id: 'x',
  level: 2,
  name: 'Plus',
  market: 'Egypt',
  currency: 'EGP',
  days: 90,
  months: 3,
  minor: 360000,
  season: null,
  ar: '',
  en: '',
  bp: 1000,
  ...patch,
});

describe('the length of a package', () => {
  it('is months only when it is sold by the month, on the page and at the link', () => {
    expect(lengthOf(offer())).not.toBe(lengthOf(offer({ months: null })));
    for (const l of ['ar', 'en'] as const)
      for (const [days, months] of [
        [30, 1],
        [90, 3],
        [180, 6],
        [360, 12],
        [45, null],
        [90, null],
      ] as const)
        expect(linkWords(l).term(days, months)).toBe(
          wordsFor(l).length({ days, months }),
        );
    expect(wordsFor('en').length({ days: 180, months: 6 })).toBe('6 months');
    expect(wordsFor('en').length({ days: 90, months: null })).toBe('90 days');
  });
  it('makes a month 30 days', () => {
    expect(monthly(offer())).toBe(120000);
    expect(monthly(offer({ days: 45, months: null, minor: 130000 }))).toBe(
      86667,
    );
  });
});

describe('what the client gets', () => {
  it('is shared word for word or not at all', () => {
    expect(split(['A plan', 'Two calls.'], ['Two calls', 'One plan'])).toEqual({
      both: ['Two calls.'],
      x: ['A plan'],
      y: ['One plan'],
    });
  });
  it('says when it is written in the other language only, and nothing when nothing is written', () => {
    expect(textOf(offer({ ar: 'خطة' }), 'en')).toMatchObject({
      lang: 'ar',
      only: true,
    });
    expect(textOf(offer(), 'ar')).toBeNull();
  });
});

describe('the season', () => {
  it('ends with its last selling day', () => {
    const o = offer({ season: { last: TODAY } });
    expect(onSale(o, TODAY)).toBe(true);
    expect(onSale(o, '2026-12-30')).toBe(false);
    expect(onSale(offer({ season: { last: null } }), '2030-01-01')).toBe(true);
  });
  it('is the other price of the same level and length, never of another one', () => {
    const { offers } = shelfFor('promos');
    for (const o of offers) {
      const other = twinOf(o, offers);
      if (other)
        expect([other.level, lengthOf(other)]).toEqual([o.level, lengthOf(o)]);
    }
  });
});

describe('a regular and a seasonal price', () => {
  const season = { last: null };
  const same = (a: string, b: string, level: string) => {
    const x = offer({ name: a });
    const y = offer({ id: 'y', name: b, season });
    expect(samePackage(y, x, level)).toBe(samePackage(x, y, level));
    return samePackage(x, y, level);
  };
  it('belong to one package when the names say so', () => {
    expect(same('Move Better', 'Move Better', 'Gold')).toBe(true);
    expect(same('Move Better', 'Move Better Ramadan', 'Gold')).toBe(true);
    expect(same('Plus', 'New Year Plus', 'Plus')).toBe(true);
    expect(same('Plus Coaching', 'New Year Plus', 'Plus')).toBe(true);
  });
  it('are two packages when they are called differently', () => {
    expect(same('Move Better Starter', 'Strength and Fitness', 'Gold')).toBe(
      false,
    );
    expect(same('Starter', 'New Year Plus', 'Plus')).toBe(false);
    /* A part of a word is not the name. */
    expect(same('Fit', 'Fitness', 'Gold')).toBe(false);
  });
});
it('opens with two levels where every level has one length', () => {
  const month = offer({ id: 'm', level: 1, days: 30, months: 1 });
  const season = offer({ id: 's', level: 1, season: { last: null } });
  const three = offer({ id: 't', level: 2 });
  const far = offer({ id: 'f', level: 3 });
  expect(opening([far, three, season, month])).toEqual([month, three]);
  expect(opening([month, season])).toEqual([month, null]);
});
it('opens with two packages of one level, or with the only one', () => {
  const [a, b] = opening(shelfFor('busy').offers)!;
  expect(b?.level).toBe(a.level);
  expect(opening([offer()])).toEqual([offer(), null]);
  expect(opening([])).toBeNull();
});
