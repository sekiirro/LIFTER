import { describe, expect, it } from 'vitest';
import {
  arrange,
  PITCH,
  widthFor,
} from '../../../components/food-library/gram/arrange';
import {
  draftFrom,
  emptyDraft,
  readDraft,
  rebase,
  writeDraft,
} from '../../../components/food-library/gram/draft';
import {
  readAddress,
  readFilters,
  writeAddress,
} from '../../../components/food-library/gram/url';
import {
  canSwap,
  gather,
  LibraryStore,
  linesOf,
} from '../../../components/food-library/gram/store';
import { NO_FILTERS, type LibraryFood } from '../../../lib/food-library/ask';

const ID = 'f8bdded2-cc1d-4d39-8481-4591028a3c41';
const TWO = '7c9aa175-88ce-4b18-90cd-ffebbab07657';
const food = (over: Partial<LibraryFood> = {}): LibraryFood =>
  ({
    id: ID,
    version: 3,
    slug: 'bread',
    names: { ar: 'عيش بلدي', en: 'Baladi bread' },
    aliases: ['خبز'],
    brand: null,
    group: 'bread',
    family: null,
    line: null,
    state: 'ready',
    basis: 'g',
    per100: { kcal: 254, protein: 8.8, carbs: 52.5, fat: 1, fiber: null },
    servings: [
      { unitKey: 'reference', ar: '100 جم', en: '100 g', quantity: 100 },
      { unitKey: '1_loaf', ar: 'رغيف', en: 'loaf', quantity: 90 },
    ],
    practical: null,
    contains: null,
    diet: null,
    popularity: null,
    trust: 'verified',
    note: null,
    weight: 80,
    exact: false,
    origin: 'official',
    ...over,
  }) as LibraryFood;
const store = (
  foods = [food(), food({ id: TWO, names: { ar: 'عيش فينو', en: 'Fino' } })],
) => {
  const it = new LibraryStore({
    locale: 'ar',
    role: 'platform_owner',
    workspaceId: null,
    user: 'u',
    person: 'x',
  });
  it.fill(foods);
  return it;
};

describe('the address', () => {
  it('gives back the same page it was written from', () => {
    const it = store();
    it.set({
      text: 'عيش 2 رغيف',
      measure: { kind: 'reach', by: 'kcal', value: 300 },
      open: ID,
      chosen: {
        [ID]: { value: '1.5', unit: { kind: 'serving', unitKey: '1_loaf' } },
      },
      beside: { by: 'protein', ids: [ID, TWO] },
    });
    const search = writeAddress(it.get(), '?workspace=w1&cursor=old');
    expect(new URLSearchParams(search).get('workspace')).toBe('w1');
    expect(search).not.toContain('cursor');
    expect(readAddress(search)).toEqual({
      text: 'عيش 2 رغيف',
      measure: { kind: 'reach', by: 'kcal', value: 300 },
      shelf: 'all',
      open: ID,
      amount: { value: '1.5', unit: '1_loaf' },
      beside: { by: 'protein', ids: [ID, TWO] },
      from: null,
      filters: NO_FILTERS,
      mode: 'read',
    });
  });
  it.each([
    '?food=../../x',
    '?n=1e9&u=g',
    '?with=a,b',
    '?per=kcal0',
    '?show=secret',
    '?by=price',
    '?edit=1',
    '?n=-5',
  ])('takes nothing from a broken address: %s', (search) => {
    const read = readAddress(search);
    expect(read).toMatchObject({
      open: null,
      beside: null,
      amount: null,
      shelf: 'all',
      mode: 'read',
      measure: { kind: 'usual' },
    });
  });
  it('keeps what is left out, and skips words it does not know', () => {
    const it = store();
    const filters = {
      ...NO_FILTERS,
      groups: ['fish', 'egg'],
      weighed: 'cooked' as const,
      trust: 'verified' as const,
      without: ['gluten', 'milk'],
      diet: 'vegan' as const,
    };
    it.set({ filters });
    const search = writeAddress(it.get(), '');
    expect(new URLSearchParams(search).get('f')).toBe(
      'cooked,verified,vegan,fish,egg,no-gluten,no-milk',
    );
    const read = readAddress(search).filters;
    expect({ ...read, groups: [...read.groups].sort() }).toEqual({
      ...filters,
      groups: ['egg', 'fish'],
    });
    expect(readFilters('no-such,cooked,<script>,toString')).toEqual({
      ...NO_FILTERS,
      weighed: 'cooked',
    });
    it.set({ filters: NO_FILTERS });
    expect(writeAddress(it.get(), search)).toBe('');
  });
  it('a new food remembers the one it is like', () => {
    const it = store();
    it.set({ mode: 'new', from: ID, open: TWO });
    expect(readAddress(writeAddress(it.get(), ''))).toMatchObject({
      mode: 'new',
      from: ID,
      open: null,
    });
  });
});

describe('writing a food', () => {
  it('one like another takes its values and servings, and none of its names for itself', () => {
    const draft = draftFrom(food(), 'ar');
    expect(draft).toMatchObject({
      aliases: '',
      product: null,
      reference: null,
      state: 'ready',
      group: 'bread',
    });
    const written = writeDraft({ ...draft, ar: 'عيش بلدي سن', en: '' }, 'ar')!;
    expect(written.product).toBe('عيش بلدي سن');
    expect(written.servings.map((one) => one.unitKey)).toEqual([
      'reference',
      '1_loaf',
    ]);
  });
  it('empty fibre is not zero, and other empty numbers are a question', () => {
    const draft = {
      ...emptyDraft('كيك'),
      state: 'ready' as const,
      numbers: { kcal: '400', protein: '5', carbs: '', fat: '0', fiber: '' },
    };
    expect(readDraft(draft).problems).toEqual({ carbs: true });
    const written = writeDraft(
      { ...draft, numbers: { ...draft.numbers, carbs: '50' } },
      'ar',
    )!;
    expect(written.per100).toMatchObject({ fiber: null, fat: 0 });
  });
  it('reads Arabic digits and numbers printed for a pack', () => {
    const draft = {
      ...emptyDraft('بار'),
      state: 'ready' as const,
      per: '٤٠',
      numbers: { kcal: '١٦٠', protein: '8', carbs: '20', fat: '5', fiber: '2' },
    };
    expect(readDraft(draft).values).toMatchObject({
      kcal: 400,
      protein: 20,
      carbs: 50,
      fat: 12.5,
      fiber: 5,
    });
  });
  it('refuses more than a hundred grams in a hundred', () => {
    const draft = {
      ...emptyDraft('x'),
      state: 'ready' as const,
      numbers: { kcal: '400', protein: '50', carbs: '50', fat: '1', fiber: '' },
    };
    expect(readDraft(draft).problems.sum).toBe(true);
    expect(writeDraft(draft, 'ar')).toBeNull();
  });
  it('somebody else saved first: their change stays, and mine is written on top', () => {
    const start = draftFrom(food(), 'ar');
    const mine = {
      ...start,
      numbers: { ...start.numbers, protein: '9.5' },
      brand: 'ريتش بيك',
    };
    const fresh = {
      ...start,
      ar: 'عيش بلدي أسمر',
      numbers: { ...start.numbers, kcal: '260', protein: '8' },
    };
    expect(rebase(fresh, start, mine)).toMatchObject({
      ar: 'عيش بلدي أسمر',
      brand: 'ريتش بيك',
      numbers: { kcal: '260', protein: '9.5', carbs: '52.5' },
    });
    expect(rebase(fresh, start, start)).toEqual(fresh);
  });
});

describe('the drawing', () => {
  it('keeps one scale for all, and steps back only when a drawing does not fit', () => {
    expect(arrange([20], 600, 600, false).pitch).toBe(PITCH);
    const { pitch, places } = arrange([10, 590], 800, 500, false);
    expect(pitch).toBeLessThan(PITCH);
    expect(places[1]!.radius / places[0]!.radius).toBeCloseTo(Math.sqrt(59), 5);
    for (const place of places) {
      expect(place.x - place.radius).toBeGreaterThanOrEqual(0);
      expect(place.x + place.radius).toBeLessThanOrEqual(800);
      expect(place.radius * 2).toBeLessThanOrEqual(500);
    }
  });
  it('reads from the right in Arabic', () => {
    const [a, b] = arrange([100, 100], 800, 400, true).places;
    expect(a!.x).toBeGreaterThan(b!.x);
  });
  it.each([2, 3, 4])('%i foods under each other never overlap', (n) => {
    const grams = [150, 1200, 10, 590].slice(0, n);
    const { places } = arrange(grams, 150, n * 144 + 12, true, {
      column: true,
      label: 128,
    });
    places.forEach((place, i) => {
      expect(place.x).toBe(75);
      if (i) expect(place.y - places[i - 1]!.y).toBeGreaterThanOrEqual(128);
    });
    expect(widthFor(n)).toBeGreaterThan(n * 132);
  });
});

describe('what the rows are', () => {
  it('water equals nothing, and the last three foods are worth a list of their own', () => {
    expect(canSwap(food())).toBe(true);
    expect(
      canSwap(
        food({
          per100: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null },
        }),
      ),
    ).toBe(false);
    const many = ['1', '2', '3', '4'].map((n) =>
      food({
        id: `${n.repeat(8)}-1111-4111-8111-111111111111`,
        names: { ar: `أكلة ${n}`, en: `Food ${n}` },
      }),
    );
    const it = store(many);
    const recent = () =>
      linesOf(it.get(), '').some((line) => line.key === 'recent');
    it.set({ recent: many.slice(0, 2).map((one) => one.id) });
    expect(recent()).toBe(false);
    it.set({ recent: many.slice(0, 3).map((one) => one.id) });
    expect(recent()).toBe(true);
  });
  it('one letter is not a word yet', () => {
    const it = store();
    const all = linesOf(it.get(), '').length;
    expect(linesOf(it.get(), 'ع')).toHaveLength(all);
    expect(linesOf(it.get(), 'فينو').length).toBeLessThan(all);
  });
});

describe('what each person is given', () => {
  it('hidden foods and team foods come only from the desk, and never enter the search', () => {
    const hidden = food({
      id: '11111111-1111-4111-8111-111111111111',
      names: { ar: 'مخفية', en: 'Hidden' },
    });
    const foods = gather([food()], {
      hidden: [hidden],
      team: [],
      mine: [],
      ours: [],
      elsewhere: [],
    });
    expect(foods.filter((one) => one.hidden)).toHaveLength(1);
    const it = store(foods);
    expect(
      it.get().index.some((entry) => JSON.stringify(entry).includes('مخفية')),
    ).toBe(false);
    expect(gather([food()], null)).toHaveLength(1);
  });
});

describe('a whole list made ready in short turns', () => {
  it('is the same as one made at once', async () => {
    const at = store();
    const turned = store([]);
    expect(await turned.fillInTurns(at.get().foods)).toBe(true);
    expect(turned.get().index).toEqual(at.get().index);
    expect(turned.get().foods).toEqual(at.get().foods);
  });
  it('gives way to a food that was changed meanwhile', async () => {
    const at = store();
    const many = Array.from({ length: 3000 }, (_, i) =>
      food({ id: `${ID}${i}`, names: { ar: `عيش ${i}`, en: `Bread ${i}` } }),
    );
    const filling = at.fillInTurns(many);
    at.put(food({ version: 4 }));
    expect(await filling).toBe(false);
    expect(at.get().foods).toHaveLength(2);
    expect(at.get().byId.get(ID)!.version).toBe(4);
  });
});
