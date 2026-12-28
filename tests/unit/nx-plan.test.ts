import { describe, expect, it } from 'vitest';
import {
  buildFoodIndex,
  foodsFromEntries,
  snapshotEntries,
} from '../../lib/nutrition-lab/foods';
import {
  push,
  redo,
  startHistory,
  undo,
} from '../../lib/nutrition-lab/history';
import { mealKind } from '../../lib/nutrition-lab/meals';
import { mergeDocs } from '../../lib/nutrition-lab/merge';
import * as ops from '../../lib/nutrition-lab/ops';
import { compareDocs } from '../../lib/nutrition-lab/review';
import { computeDocumentValues } from '../../lib/plans/nutrition/macros';
import { ALL, F, id, item, meal, plan } from './nx-fixture';

const index = buildFoodIndex(ALL);
const make = () =>
  plan([
    meal('الفطار', [item(F.oats, 80), item(F.milk, 250)]),
    meal('الغدا', [
      item(F.chicken, 200, 'من غير جلد'),
      item(F.rice, 250),
      item(F.oil, 10),
    ]),
    meal('العشا', []),
  ]);
const ids = (doc: ops.Doc) =>
  ops.days(doc)[0]!.meals.map((m) => m.items.map((i) => i.foodId));
const kcal = (doc: ops.Doc) =>
  Number(computeDocumentValues(doc, index.snapshots).totals.kcal);

describe('moving foods', () => {
  it('moves between meals with amount, note and alternatives', () => {
    let doc = make();
    const [b, l, d] = doc.meals!;
    doc = ops.addAlternative(
      doc,
      l!.items[0]!.id,
      F.tuna,
      { value: '240', unit: { kind: 'basis', value: 'g' } },
      id,
    );
    const before = ops.findItem(doc, l!.items[0]!.id)!.item;
    const next = ops.moveItems(doc, new Set([l!.items[0]!.id]), d!.id);
    expect(ops.findItem(next, before.id)!.meal.id).toBe(d!.id);
    expect(ops.findItem(next, before.id)!.item).toEqual(before);
    expect(kcal(next)).toBeCloseTo(kcal(doc), 6);
    expect(next.meals![0]).toBe(b); // untouched meals keep their identity
  });
  it('keeps the order of several foods and lands where it was dropped', () => {
    const doc = make();
    const [b, l] = doc.meals!;
    const next = ops.moveItems(
      doc,
      new Set([l!.items[0]!.id, l!.items[2]!.id]),
      b!.id,
      1,
    );
    expect(ids(next)[0]).toEqual([
      F.oats.id,
      F.chicken.id,
      F.oil.id,
      F.milk.id,
    ]);
    expect(ids(next)[1]).toEqual([F.rice.id]);
  });
  it('dropping in place changes nothing, so undo stays clean', () => {
    const doc = make();
    const l = doc.meals![1]!;
    expect(ops.moveItems(doc, new Set([l.items[1]!.id]), l.id, 1)).toBe(doc);
    expect(ops.moveItems(doc, new Set([l.items[1]!.id]), l.id, 2)).toBe(doc);
  });
  it('nudges inside a meal and across its edge', () => {
    const doc = make();
    const l = doc.meals![1]!;
    const down = ops.nudgeItem(doc, l.items[0]!.id, 1);
    expect(ids(down)[1]).toEqual([F.rice.id, F.chicken.id, F.oil.id]);
    expect(ids(ops.nudgeItem(down, l.items[0]!.id, -1))).toEqual(ids(doc));
    expect(ids(ops.nudgeItem(doc, l.items[0]!.id, -1))[0]).toEqual([
      F.oats.id,
      F.milk.id,
      F.chicken.id,
    ]);
    expect(ids(ops.nudgeItem(doc, l.items[2]!.id, 1))[2]).toEqual([F.oil.id]);
    expect(ops.nudgeItem(doc, doc.meals![0]!.items[0]!.id, -1)).toBe(doc);
  });
});

describe('replacing and alternatives', () => {
  it('never carries the old alternatives, and the note only on request', () => {
    let doc = make();
    const old = doc.meals![1]!.items[0]!;
    const q = {
      value: '240',
      unit: { kind: 'basis' as const, value: 'g' as const },
    };
    doc = ops.addAlternative(doc, old.id, F.beef, q, id);
    const cleared = ops.findItem(
      ops.replaceItem(doc, old.id, F.tuna, q, { keepNote: false }),
      old.id,
    )!.item;
    expect(cleared).toMatchObject({
      id: old.id,
      foodId: F.tuna.id,
      note: null,
      alternatives: [],
      quantity: q,
    });
    expect(
      ops.findItem(
        ops.replaceItem(doc, old.id, F.tuna, q, { keepNote: true }),
        old.id,
      )!.item.note,
    ).toBe('من غير جلد');
  });
  it('allows three different alternatives, never the food itself or a repeat', () => {
    let doc = make();
    const it0 = doc.meals![1]!.items[0]!.id;
    const q = {
      value: '100',
      unit: { kind: 'basis' as const, value: 'g' as const },
    };
    for (const f of [F.chicken, F.tuna, F.tuna, F.beef, F.egg, F.whey])
      doc = ops.addAlternative(doc, it0, f, q, id);
    expect(
      ops.findItem(doc, it0)!.item.alternatives.map((a) => a.foodId),
    ).toEqual([F.tuna.id, F.beef.id, F.egg.id]);
  });
});

describe('scaling', () => {
  it('gives amounts people can weigh and scales alternatives too', () => {
    let doc = make();
    const l = doc.meals![1]!;
    doc = ops.addAlternative(
      doc,
      l.items[0]!.id,
      F.egg,
      { value: '7', unit: { kind: 'serving', unitKey: 'large' } },
      id,
    );
    const { doc: next, changes } = ops.scaleItems(
      doc,
      new Set(l.items.map((i) => i.id)),
      1.1,
      index,
    );
    expect(changes.map((c) => c.to)).toEqual(['220', '280', '11']);
    expect(
      ops.findItem(next, l.items[0]!.id)!.item.alternatives[0]!.quantity.value,
    ).toBe('7.5');
    expect(next.meals![0]).toBe(doc.meals![0]);
  });
  it('never scales a food to nothing', () => {
    const doc = make();
    const all = new Set(doc.meals!.flatMap((m) => m.items.map((i) => i.id)));
    for (const c of ops.scaleItems(doc, all, 0.01, index).changes)
      expect(Number(c.to)).toBeGreaterThan(0);
  });
  it('switching the unit keeps the real amount', () => {
    expect(
      ops.convertUnit(
        F.egg,
        { value: '150', unit: { kind: 'basis', value: 'g' } },
        { kind: 'serving', unitKey: 'large' },
      ).value,
    ).toBe('3');
    expect(
      ops.convertUnit(
        F.oil,
        { value: '2', unit: { kind: 'serving', unitKey: 'tbsp' } },
        { kind: 'basis', value: 'g' },
      ).value,
    ).toBe('27');
  });
});

describe('meals and days', () => {
  it('marks a meal for training days and removes the mark cleanly', () => {
    const doc = make();
    const m = doc.meals![0]!.id;
    const on = ops.setTrainingOnly(doc, m, true);
    expect(ops.findMeal(on, m)!.meal.trainingOnly).toBe(true);
    expect(
      'trainingOnly' in
        ops.findMeal(ops.setTrainingOnly(on, m, false), m)!.meal,
    ).toBe(false);
  });
  it('duplicates a day without touching the first and with fresh ids', () => {
    const doc = make();
    const two = ops.duplicateDay(
      doc,
      0,
      { ar: 'يوم 2', en: 'Day 2' },
      { ar: 'يوم 1', en: 'Day 1' },
      id,
    );
    const [a, b] = ops.days(two);
    expect(two.structure).toBe('cycle');
    expect(a!.meals).toEqual(doc.meals);
    expect(ids(two)).toEqual(ids(doc));
    const seen = [...a!.meals, ...b!.meals].flatMap((m) => [
      m.id,
      ...m.items.map((i) => i.id),
    ]);
    expect(new Set(seen).size).toBe(seen.length);
    expect([a!.name!.en, b!.name!.en]).toEqual(['Day 1', 'Day 2']);
    expect(ops.days(ops.removeDay(two, 1))).toHaveLength(1);
  });
  it('targets of one day never leak into another that shares its type', () => {
    const doc = make();
    const two = ops.toCycle(doc);
    const shared: ops.Doc = {
      ...two,
      days: [two.days![0]!, { ...two.days![0]!, dayIndex: 1, meals: [] }],
    };
    const next = ops.setTargets(
      shared,
      1,
      { kcal: '2000', protein: '150', carbs: '200', fat: '60' },
      id,
    );
    expect(ops.days(next).map((d) => d.targets?.kcal ?? null)).toEqual([
      null,
      '2000',
    ]);
  });
  it('renaming or noting a one-day plan never turns it into a cycle', () => {
    const doc = make();
    expect(ops.setDayNote(doc, 0, 'اشرب مية').structure).toBe('single_day');
    expect(ops.renameDay(doc, 0, 'x', id)).toBe(doc);
  });
  it('moves a meal inside the day and to another day', () => {
    const doc = make();
    const [b, l, d] = doc.meals!.map((m) => m.id);
    expect(
      ops.days(ops.moveMeal(doc, b!, 0, 3))[0]!.meals.map((m) => m.id),
    ).toEqual([l, d, b]);
    expect(
      ops.days(ops.moveMeal(doc, d!, 0, 0))[0]!.meals.map((m) => m.id),
    ).toEqual([d, b, l]);
    expect(ops.moveMeal(doc, b!, 0, 1)).toBe(doc);
  });
  it.each([
    ['الفطار', 'breakfast'],
    ['غداء', 'lunch'],
    ['العشا', 'dinner'],
    ['سناك 2', 'snack'],
    ['قبل التمرين', 'pre'],
    ['Post-workout', 'post'],
    ['سحور', 'suhoor'],
    ['الوجبة التالتة', 'meal'],
  ])('%s looks like %s', (name, kind) =>
    expect(mealKind({ ar: name, en: name })).toBe(kind),
  );
});

describe('undo and redo', () => {
  it('reverses exactly, joins typing in one place, and forgets redo after a new change', () => {
    const doc = make();
    const first = doc.meals![0]!.items[0]!.id;
    const q = (value: string) => ({
      value,
      unit: { kind: 'basis' as const, value: 'g' as const },
    });
    let h = startHistory(doc);
    for (const [i, v] of ['9', '90', '95'].entries())
      h = push(h, ops.setQuantity(h.present, first, q(v)), {
        label: 'amount',
        key: 'q:' + first,
        at: 1000 + i * 200,
      });
    h = push(h, ops.removeItems(h.present, new Set([first])), {
      label: 'delete',
      at: 5000,
    });
    expect(h.past).toHaveLength(2);
    const back = undo(undo(h));
    expect(back.present).toBe(doc);
    expect(redo(redo(back)).present).toBe(h.present);
    expect(
      push(back, ops.setQuantity(back.present, first, q('70')), {
        label: 'amount',
        at: 9000,
      }).future,
    ).toEqual([]);
  });
  it('keeps at most 100 steps', () => {
    let h = startHistory(0);
    for (let i = 1; i <= 150; i++) h = push(h, i, { label: 'x', at: i * 5000 });
    expect(h.past).toHaveLength(100);
  });
});

describe('two people editing', () => {
  const q = (value: string) => ({
    value,
    unit: { kind: 'basis' as const, value: 'g' as const },
  });
  it('combines changes on different foods, meals and notes', () => {
    const base = make();
    const [b, l, d] = base.meals!;
    let mine = ops.setQuantity(base, b!.items[0]!.id, q('100'));
    mine = ops.insertItems(mine, d!.id, [item(F.egg, 150)]);
    let theirs = ops.setQuantity(base, l!.items[1]!.id, q('180'));
    theirs = ops.setMealNote(theirs, l!.id, 'بهدوء');
    theirs = ops.removeItems(theirs, new Set([l!.items[2]!.id]));
    const { doc, conflicts } = mergeDocs(base, mine, theirs)!;
    expect(conflicts).toEqual([]);
    expect(ids(doc)).toEqual([
      [F.oats.id, F.milk.id],
      [F.chicken.id, F.rice.id],
      [F.egg.id],
    ]);
    expect(doc.meals![0]!.items[0]!.quantity.value).toBe('100');
    expect(doc.meals![1]!.items[1]!.quantity.value).toBe('180');
    expect(doc.meals![1]!.note).toBe('بهدوء');
  });
  it('reports the same food changed twice and keeps mine until the coach chooses', () => {
    const base = make();
    const food = base.meals![0]!.items[0]!.id;
    const r = mergeDocs(
      base,
      ops.setQuantity(base, food, q('100')),
      ops.setQuantity(base, food, q('60')),
    )!;
    expect(r.conflicts).toEqual([{ kind: 'food', id: food, label: food }]);
    expect(r.doc.meals![0]!.items[0]!.quantity.value).toBe('100');
  });
  it('never loses an edited food that the other side deleted, or its deleted meal', () => {
    const base = make();
    const [b] = base.meals!;
    const mine = ops.setQuantity(base, b!.items[0]!.id, q('100'));
    const r = mergeDocs(base, mine, ops.removeMeal(base, b!.id))!;
    expect(ids(r.doc).flat()).toContain(F.oats.id);
    expect(r.conflicts.length).toBeGreaterThan(0);
  });
  it('follows a move on one side and an amount on the other', () => {
    const base = make();
    const [, l, d] = base.meals!;
    const food = l!.items[1]!.id;
    const { doc, conflicts } = mergeDocs(
      base,
      ops.moveItems(base, new Set([food]), d!.id),
      ops.setQuantity(base, food, q('300')),
    )!;
    expect(conflicts).toEqual([]);
    expect(ops.findItem(doc, food)).toMatchObject({
      meal: { id: d!.id },
      item: { quantity: { value: '300' } },
    });
  });
  it('merges to the same content whichever side it starts from', () => {
    const base = make();
    const [b, l] = base.meals!;
    const x = ops.removeItems(base, new Set([b!.items[1]!.id]));
    const y = ops.setQuantity(base, l!.items[0]!.id, q('170'));
    expect(mergeDocs(base, x, y)!.doc).toEqual(mergeDocs(base, y, x)!.doc);
  });
  it('asks when the day structure itself differs', () => {
    const base = make();
    const two = ops.duplicateDay(
      base,
      0,
      { ar: '2', en: '2' },
      { ar: '1', en: '1' },
      id,
    );
    expect(mergeDocs(base, base, two)).toBeNull();
  });
});

describe('what the client will notice', () => {
  it('says each change once and nothing for an unchanged plan', () => {
    const base = make();
    expect(compareDocs(base, base)).toEqual([]);
    const [b, l, d] = base.meals!;
    const g = {
      value: '150',
      unit: { kind: 'basis' as const, value: 'g' as const },
    };
    let next = ops.setQuantity(base, l!.items[0]!.id, g);
    next = ops.moveItems(next, new Set([l!.items[2]!.id]), d!.id);
    next = ops.removeItems(next, new Set([b!.items[1]!.id]));
    next = ops.replaceItem(next, l!.items[1]!.id, F.potato, g, {
      keepNote: false,
    });
    next = ops.setTrainingOnly(next, b!.id, true);
    expect(
      compareDocs(base, next)
        .map((c) => c.kind)
        .sort(),
    ).toEqual(['amount', 'moved', 'removed', 'replaced', 'training-only']);
  });
});

it('food index: totals equal hand arithmetic and old versions survive a round trip', () => {
  const doc = plan([meal('x', [item(F.chicken, 150), item(F.rice, 200)])]);
  expect(kcal(doc)).toBeCloseTo(247.5 + 260, 6);
  const [back] = foodsFromEntries(snapshotEntries(F.egg));
  expect(back).toMatchObject({
    id: F.egg.id,
    per100: { kcal: 155 },
    servings: [{ unitKey: 'large', quantity: 50 }],
  });
});

describe('plans that came back from the database', () => {
  /** jsonb keeps its own key order. */
  const reorder = <T>(value: T): T =>
    Array.isArray(value)
      ? (value.map(reorder) as T)
      : value && typeof value === 'object'
        ? (Object.fromEntries(
            Object.entries(value)
              .reverse()
              .map(([key, entry]) => [key, reorder(entry)]),
          ) as T)
        : value;
  it('are the same plan whatever the key order', () => {
    const doc = make();
    expect(JSON.stringify(reorder(doc))).not.toBe(JSON.stringify(doc));
    expect(compareDocs(doc, reorder(doc))).toEqual([]);
  });

  it('merge an edit made elsewhere without inventing a conflict', () => {
    const base = make();
    const oats = base.meals![0]!.items[0]!;
    const mine = ops.setQuantity(base, oats.id, {
      ...oats.quantity,
      value: '90',
    });
    const theirs = reorder(
      ops.setMealNote(base, base.meals![0]!.id, 'من مكان تاني'),
    );
    const merged = mergeDocs(base, mine, theirs)!;
    expect(merged.conflicts).toEqual([]);
    expect(merged.doc.meals![0]!.note).toBe('من مكان تاني');
    expect(merged.doc.meals![0]!.items[0]!.quantity.value).toBe('90');
  });
});

describe('bringing a plan in', () => {
  const targets = { kcal: '1900', protein: '150', carbs: '180', fat: '60' };
  const source = () => {
    const two = ops.duplicateDay(
      make(),
      0,
      { ar: 'يوم 2', en: 'Day 2' },
      { ar: 'يوم 1', en: 'Day 1' },
      id,
    );
    return ops.setTargets(two, 1, { ...targets, kcal: '3000' }, id);
  };
  const everyId = (doc: ops.Doc) =>
    ops
      .days(doc)
      .flatMap((day) =>
        day.meals.flatMap((m) => [m.id, ...m.items.map((i) => i.id)]),
      );

  it('as meals: adds to the open day and never repeats an id', () => {
    const mine = make();
    const once = ops.bringIn(mine, make(), 'meals', 0, id);
    const twice = ops.bringIn(once, mine, 'meals', 0, id);
    expect(ops.days(twice)[0]!.meals).toHaveLength(9);
    expect(new Set(everyId(twice)).size).toBe(everyId(twice).length);
    expect(ops.days(twice)[0]!.meals.slice(0, 3)).toEqual(mine.meals);
  });

  it('as a day: replaces that day only and keeps its target', () => {
    const mine = ops.setTargets(source(), 0, targets, id);
    const other = plan([meal('سناك', [item(F.egg, 100)])]);
    const next = ops.days(ops.bringIn(mine, other, 'day', 0, id));
    expect(next[0]!.meals.map((m) => m.name.ar)).toEqual(['سناك']);
    expect(next[0]!.targets).toEqual(targets);
    expect(next[1]).toEqual(ops.days(mine)[1]);
  });

  it('as a plan: takes the days, keeps the title and the targets of this client', () => {
    const mine = ops.setTitle(ops.setTargets(make(), 0, targets, id), 'خطتي');
    const from = source();
    const next = ops.bringIn(mine, from, 'plan', 0, id);
    expect(next.title?.ar).toBe('خطتي');
    expect(ops.days(next)).toHaveLength(2);
    expect(ops.days(next).map((day) => day.targets)).toEqual([
      targets,
      targets,
    ]);
    expect(ids(next)).toEqual(ids(from));
    const before = new Set(everyId(from));
    expect(everyId(next).some((entry) => before.has(entry))).toBe(false);
  });

  it('as a plan: a target written for somebody else never comes along', () => {
    const next = ops.bringIn(make(), source(), 'plan', 0, id);
    expect(ops.days(source())[1]!.targets?.kcal).toBe('3000');
    expect(ops.days(next).map((day) => day.targets)).toEqual([null, null]);
  });
  it('as a plan: the note on this client’s plan stays', () => {
    const mine = { ...make(), notes: 'حساسية من البيض' };
    const from = { ...source(), notes: 'كلام عن حد تاني' };
    expect(ops.bringIn(mine, from, 'plan', 0, id).notes).toBe(
      'حساسية من البيض',
    );
  });
});
