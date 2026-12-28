import { describe, expect, it } from 'vitest';
import { snapshotEntries } from '../../lib/nutrition-lab/foods';
import {
  copyForReuse,
  privateNotes,
  withoutPrivate,
  type ReuseScope,
} from '../../lib/plan-discovery/reuse';
import type { NutritionDocumentV1 } from '../../lib/plans/nutrition/types';
import { FOODS, sampleLibrary } from '../fixtures/plan-discovery/samples';
import { openDocument } from '../../components/plan-discovery/use-document';
import { pickDay, pickPlan } from '../../components/plan-discovery/pick';

const clients = sampleLibrary('clients', 'full');
const templates = sampleLibrary('templates', 'full');
const allEntries = [...FOODS.byKey.values()].flatMap(snapshotEntries);
const open = (document: NutritionDocumentV1) =>
  openDocument({ document, entries: allEntries, notes: 0 }, 'ar');
const idsOf = (document: NutritionDocumentV1) => {
  const out: string[] = document.dayTypes.map((t) => t.id);
  for (const meal of document.meals ?? document.days!.flatMap((d) => d.meals)) {
    out.push(meal.id);
    for (const item of meal.items)
      out.push(item.id, ...item.alternatives.map((a) => a.id));
  }
  return out;
};
const foodsOf = (document: NutritionDocumentV1) =>
  (document.meals ?? document.days!.flatMap((d) => d.meals)).map((m) =>
    m.items.map((i) => [
      i.foodId,
      i.foodVersion,
      i.quantity.value,
      i.alternatives.map((a) => [a.foodId, a.foodVersion, a.quantity.value]),
    ]),
  );

/** Every readable version of every sample client plan, with a mark planted in each place a coach can write. */
const planted = clients.entries.flatMap((entry) =>
  entry.versions
    .filter((v) => !v.unreadable)
    .map((v) => {
      const document = structuredClone(clients.document(entry.id, v.version)!);
      document.title = {
        ar: `خطة ${entry.client!.name} SECRET-title`,
        en: 'SECRET-title',
      };
      document.notes = 'SECRET-plan';
      for (const type of document.dayTypes)
        type.targets = { kcal: '1234', protein: '99', carbs: '99', fat: '99' };
      for (const day of document.days ?? [])
        day.note = `SECRET-day-${day.dayIndex}`;
      for (const meal of document.meals ??
        document.days!.flatMap((d) => d.meals)) {
        meal.note = 'SECRET-meal';
        // The mark for training days arrives with Nutrition Lab. The product's validator does not know it yet.
        delete (meal as { trainingOnly?: true }).trainingOnly;
        for (const item of meal.items) item.note = 'SECRET-food';
      }
      return { entry, version: v.version, document };
    }),
);

describe('taking a plan from a client', () => {
  it('leaves every note, target, title and name behind, for every sample plan', () => {
    expect(planted.length).toBeGreaterThan(25);
    for (const { entry, document } of planted) {
      const copy = JSON.stringify(
        copyForReuse(document, {
          scope: { kind: 'plan' },
          fromClient: true,
          clientName: entry.client!.name,
        }),
      );
      expect(copy).not.toContain('SECRET');
      expect(copy).not.toContain('"1234"');
      for (const word of entry.client!.name.split(' '))
        if (word.length > 3) expect(copy).not.toContain(word);
    }
  });
  it('removes the client’s name from a meal name in any common spelling', () => {
    const { document } = planted.find((p) => p.document.meals)!;
    document.meals![0]!.name = { ar: 'فطار أحمد قبل الشغل', en: 'Breakfast' };
    const copy = copyForReuse(document, {
      scope: { kind: 'plan' },
      fromClient: true,
      clientName: 'احمد سمير',
    });
    expect(copy.meals![0]!.name.ar).toBe('وجبة 1');
  });
  it('removes the name behind a preposition, and from the name of a day', () => {
    const { document } = structuredClone(
      planted.find((p) => p.document.meals)!,
    );
    document.meals![0]!.name = { ar: 'وجبة لمنى', en: "Mona's snack" };
    document.dayTypes[0]!.name = { ar: 'يوم منى', en: 'Training' };
    const copy = copyForReuse(document, {
      scope: { kind: 'plan' },
      fromClient: true,
      clientName: 'مني حازم',
    });
    expect(copy.meals![0]!.name).toEqual({ ar: 'وجبة 1', en: 'Meal 1' });
    expect(copy.dayTypes[0]!.name).toEqual({ ar: 'يوم 1', en: 'Day 1' });
  });
  it('writes only known fields for a browser, and keeps the ids', () => {
    const { document } = structuredClone(
      planted.find((p) => p.document.meals)!,
    );
    Object.assign(document, { selection: 'SECRET' });
    Object.assign(document.meals![0]!, { mood: 'SECRET' });
    const seen = withoutPrivate(document);
    expect(JSON.stringify(seen)).not.toContain('SECRET');
    expect(seen.notes).toBeGreaterThan(0);
    expect(seen.document.meals!.map((meal) => meal.id)).toEqual(
      document.meals!.map((meal) => meal.id),
    );
  });
  it('is a separate plan: no id is shared, and the source is untouched', () => {
    for (const { document } of planted) {
      const before = JSON.stringify(document);
      const copy = copyForReuse(document, {
        scope: { kind: 'plan' },
        fromClient: true,
      });
      const old = new Set(idsOf(document));
      const fresh = idsOf(copy);
      expect(fresh.some((id) => old.has(id))).toBe(false);
      expect(new Set(fresh).size).toBe(fresh.length);
      expect(JSON.stringify(document)).toBe(before);
      expect(foodsOf(copy)).toEqual(foodsOf(document));
    }
  });
  it('keeps a template’s own notes: a coach wrote them for everybody', () => {
    const entry = templates.entries.find((e) => !e.versions[0]!.unreadable)!;
    const document = structuredClone(
      templates.document(entry.id, entry.versions[0]!.version)!,
    );
    document.notes = 'اشرب مية كفاية';
    expect(
      copyForReuse(document, { scope: { kind: 'plan' }, fromClient: false })
        .notes,
    ).toBe('اشرب مية كفاية');
  });
});

describe('what the picker hands to the lab', () => {
  it('is valid, complete and the exact version that was open', () => {
    for (const { entry, version, document } of planted.slice(0, 20)) {
      const picked = pickPlan(
        entry,
        version,
        open(document),
        { kind: 'plan' },
        false,
      );
      expect(picked.sources).toEqual([
        { kind: 'clients', id: entry.id, version, name: entry.name },
      ]);
      const known = new Set(
        picked.entries.map((e) =>
          e.kind === 'basis'
            ? `${e.foodId}@${e.version}`
            : `${e.snapshot.foodId}@${e.snapshot.version}`,
        ),
      );
      for (const meal of foodsOf(picked.document))
        for (const [id, v] of meal) expect(known.has(`${id}@${v}`)).toBe(true);
      expect(picked.document.structure).toBe(document.structure);
    }
  });
  it('is called what the template is called now, and nothing when it was a client’s', () => {
    const entry = templates.entries.find((e) => !e.versions[0]!.unreadable)!;
    const { version } = entry.versions[0]!;
    const from = open(templates.document(entry.id, version)!);
    const whole = pickPlan(
      { ...entry, name: 'اسم جديد' },
      version,
      from,
      { kind: 'plan' },
      false,
    );
    expect(whole.document.title).toEqual({ ar: 'اسم جديد', en: 'اسم جديد' });
    const [mine] = planted;
    const other = pickPlan(
      mine!.entry,
      mine!.version,
      open(mine!.document),
      { kind: 'plan' },
      false,
    );
    expect(other.document.title).toBeNull();
  });
  it('takes one day of a week without the others', () => {
    const week = planted
      .concat(
        templates.entries
          .filter(
            (e) => e.versions[0]!.days.length > 1 && !e.versions[0]!.unreadable,
          )
          .map((entry) => ({
            entry,
            version: entry.versions[0]!.version,
            document: templates.document(entry.id, entry.versions[0]!.version)!,
          })),
      )
      .find((p) => p.document.days)!;
    const picked = pickPlan(
      week.entry,
      week.version,
      open(week.document),
      { kind: 'day', index: 1 },
      false,
    );
    expect(picked.document.structure).toBe('single_day');
    expect(foodsOf(picked.document)).toEqual(
      week.document
        .days!.find((d) => d.dayIndex === 1)!
        .meals.map((m) =>
          m.items.map((i) => [
            i.foodId,
            i.foodVersion,
            i.quantity.value,
            i.alternatives.map((a) => [
              a.foodId,
              a.foodVersion,
              a.quantity.value,
            ]),
          ]),
        ),
    );
  });
  it('mixes meals of several plans with unique ids and no private words', () => {
    const three = [
      ...new Map(
        planted.filter((p) => p.document.meals).map((p) => [p.entry.id, p]),
      ).values(),
    ].slice(0, 3);
    const picked = pickDay(
      three.map((p, i) => ({
        entry: p.entry,
        version: p.version,
        open: open(p.document),
        mealId:
          p.document.meals![Math.min(i, p.document.meals!.length - 1)]!.id,
      })),
      'ar',
    );
    expect(picked.sources).toHaveLength(3);
    expect(picked.document.meals).toHaveLength(3);
    expect(new Set(idsOf(picked.document)).size).toBe(
      idsOf(picked.document).length,
    );
    expect(JSON.stringify(picked.document)).not.toContain('SECRET');
  });
});

describe('what the server sends about another client', () => {
  it('keeps every note, title and target back, and says only how many notes there are', () => {
    for (const { document } of planted) {
      const before = JSON.stringify(document);
      const sent = withoutPrivate(document);
      expect(JSON.stringify(sent.document)).not.toContain('SECRET');
      expect(JSON.stringify(sent.document)).not.toContain('"1234"');
      expect(sent.notes).toBe(privateNotes(document, () => '', 'ar').length);
      expect(foodsOf(sent.document)).toEqual(foodsOf(document));
      expect(JSON.stringify(document)).toBe(before);
    }
  });
});

describe('a template used with a client', () => {
  it('gives its food and never its target, whatever part of it is taken', () => {
    for (const { document } of planted) {
      const scopes: ReuseScope[] = [
        { kind: 'plan' },
        { kind: 'day', index: document.days?.[0]?.dayIndex ?? 0 },
      ];
      for (const scope of scopes) {
        const copy = copyForReuse(document, { scope, fromClient: false });
        for (const type of copy.dayTypes) expect(type.targets).toBeNull();
      }
      expect(
        foodsOf(
          copyForReuse(document, {
            scope: { kind: 'plan' },
            fromClient: false,
          }),
        ),
      ).toEqual(foodsOf(document));
    }
  });
});
