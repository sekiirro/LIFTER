import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  have,
  listOf,
  NO_PARTS,
  readAnswer,
  takeParts,
  type FoodParts,
  type FoodsAnswer,
  type Have,
} from '../../lib/nutrition-lab/food-parts';
import { buildFoodIndex, foodIndexing } from '../../lib/nutrition-lab/foods';
import { buildSearchIndex, indexing } from '../../lib/nutrition-lab/search';
import { atOnce, inTurns } from '../../lib/nutrition-lab/turns';
import type { LabFood } from '../../lib/nutrition-lab/types';
import { ALL } from './nx-fixture';

/* No browser storage here: every reading finds nothing and every writing is let go, as in a private window. */
const { foodNews } = await import('../../components/plans/nutrition/nx/cache');

const SIZE = 4;
/** The database's side of the agreement, small: the part of a food is decided by its id and never by its place. */
function database(foods: LabFood[], piece = 2) {
  const at = (food: LabFood) => food.id.charCodeAt(food.id.length - 1) % SIZE;
  return (asked: Have): string => {
    const known = asked?.parts.length === SIZE ? asked : null;
    const byId = [...foods].sort((a, b) => (a.id < b.id ? -1 : 1));
    const parts = Array.from({ length: SIZE }, (_, part) => {
      const own = byId.filter((food) => at(food) === part);
      return { part, print: JSON.stringify(own), foods: own };
    });
    const differs = parts.filter(
      ({ part, print }) => known?.parts[part] !== print,
    );
    const order = foods.map((food) => food.id).join();
    return JSON.stringify({
      v: 1,
      size: SIZE,
      more: differs.length > piece,
      parts: differs.slice(0, piece),
      ...(known?.order === order
        ? {}
        : { order, places: byId.map((food) => foods.indexOf(food)) }),
    } satisfies FoodsAnswer);
  };
}
const load = async (kept: FoodParts, ask: (asked: Have) => string) => {
  const sent: string[] = [];
  const more = async (asked: Have) => {
    sent.push(ask(asked));
    return sent.at(-1)!;
  };
  const news = await foodNews('p', kept, await more(have(kept)), more);
  return { news, sent };
};
const keptAfter = (ask: (asked: Have) => string) => {
  let kept = NO_PARTS;
  for (;;) {
    const answer = readAnswer(ask(have(kept)))!;
    kept = takeParts(kept, answer);
    if (!answer.more) return kept;
  }
};

describe('the food list a device keeps', () => {
  it('comes in pieces and is the list as the database orders it', async () => {
    const { news, sent } = await load(NO_PARTS, database(ALL));
    expect(sent.length).toBeGreaterThan(1);
    expect(news).toEqual({ status: 'new', foods: ALL });
  });
  it('brings nothing when nothing changed', async () => {
    const kept = keptAfter(database(ALL));
    const { news, sent } = await load(kept, database(ALL));
    expect(news).toEqual({ status: 'same' });
    expect(JSON.parse(sent[0]!)).toEqual({
      v: 1,
      size: SIZE,
      more: false,
      parts: [],
    });
  });
  it.each<[string, (foods: LabFood[]) => LabFood[]]>([
    ['a food that is no longer offered', (foods) => foods.slice(1)],
    [
      'a changed food',
      ([first, ...rest]) => [
        { ...first!, brand: { ar: 'جديد', en: 'New' } },
        ...rest,
      ],
    ],
    ['another order', (foods) => [...foods].reverse()],
    [
      'a new food',
      (foods) => [{ ...foods[0]!, id: `${foods[0]!.id}9` }, ...foods],
    ],
  ])('takes over %s', async (_, change) => {
    const kept = keptAfter(database(ALL));
    const now = change(ALL);
    expect((await load(kept, database(now))).news).toEqual({
      status: 'new',
      foods: now,
    });
    expect(listOf(kept)).toEqual(ALL);
  });
  it('goes on where a first load was cut off, and never shows half a list', async () => {
    const ask = database(ALL);
    const half = takeParts(NO_PARTS, readAnswer(ask(null))!);
    expect(listOf(half)).toBeNull();
    const { news, sent } = await load(half, ask);
    expect(news).toEqual({ status: 'new', foods: ALL });
    const again = sent.flatMap((text) =>
      readAnswer(text)!.parts.map(({ part }) => part),
    );
    expect(again.some((part) => half.parts[part])).toBe(false);
  });
  it('is not trusted when it does not fit its order', () => {
    const kept = keptAfter(database(ALL));
    expect(listOf({ ...kept, places: kept.places.slice(1) })).toBeNull();
    expect(listOf({ ...kept, places: kept.places.map(() => 0) })).toBeNull();
    expect(
      listOf({ ...kept, parts: [null, ...kept.parts.slice(1)] }),
    ).toBeNull();
  });
  it.each<[string, (kept: FoodParts) => FoodParts]>([
    [
      'places cut, order kept',
      (kept) => ({ ...kept, places: kept.places.slice(3) }),
    ],
    [
      'places that name one food twice',
      (kept) => ({ ...kept, places: kept.places.map(() => 0) }),
    ],
    [
      'a part that lost foods, fingerprint kept',
      (kept) => ({
        ...kept,
        parts: kept.parts.map((part) => part && { ...part, foods: [] }),
      }),
    ],
  ])('heals by itself: %s', async (_, spoil) => {
    const ask = database(ALL);
    const spoiled = spoil(keptAfter(ask));
    // The database sees nothing wrong: by the fingerprints this device has everything.
    expect(readAnswer(ask(have(spoiled)))).toMatchObject({
      more: false,
      parts: [],
    });
    const { news } = await load(spoiled, ask);
    expect(news).toEqual({ status: 'new', foods: ALL });
  });
  it('asks from the beginning only once', async () => {
    const wrong = JSON.stringify({
      ...JSON.parse(database(ALL, SIZE)(null)),
      places: [0],
    });
    const more = vi.fn(async () => wrong);
    expect(await foodNews('p', NO_PARTS, wrong, more)).toEqual({
      status: 'failed',
    });
    expect(more).toHaveBeenCalledExactlyOnceWith(null);
  });
  it('fails, and ends, on answers that are not what was agreed', async () => {
    const more = vi.fn(async () => null as string | null);
    for (const text of ['', 'null', '{"v":2}', '{"v":1,"size":0,"parts":[]}'])
      expect(await foodNews('p', NO_PARTS, text, more)).toEqual({
        status: 'failed',
      });
    expect(more).not.toHaveBeenCalled();
    const first = database(ALL)(null);
    expect(await foodNews('p', NO_PARTS, first, more)).toEqual({
      status: 'failed',
    });
    const endless = vi.fn(async () => first);
    expect(await foodNews('p', NO_PARTS, first, endless)).toEqual({
      status: 'failed',
    });
    expect(endless.mock.calls.length).toBeLessThanOrEqual(60);
  });
});

describe('work in short turns', () => {
  beforeEach(() => vi.useRealTimers());
  it('makes the same indexes as at once', async () => {
    expect(await inTurns(indexing(ALL))).toEqual(buildSearchIndex(ALL));
    expect(await inTurns(foodIndexing(ALL))).toEqual(buildFoodIndex(ALL));
  });
  it('lays the foods of a plan over the list without touching it', () => {
    const base = buildFoodIndex(ALL);
    const extra = { ...ALL[0]!, version: ALL[0]!.version + 1 };
    const size = base.byKey.size;
    const laid = atOnce(foodIndexing([], [extra], base));
    expect(laid).toEqual(buildFoodIndex(ALL, [extra]));
    expect(base.byKey.size).toBe(size);
  });
  it('lets others in between, and stops when nobody wants it any more', async () => {
    let steps = 0;
    function* long() {
      for (; steps < 1000; steps++) {
        const end = performance.now() + 1;
        while (performance.now() < end);
        yield;
      }
      return 'done';
    }
    let pressed = false;
    setTimeout(() => (pressed = true), 20);
    expect(await inTurns(long(), () => !pressed)).toBeNull();
    expect(steps).toBeLessThan(500);
  });
});
