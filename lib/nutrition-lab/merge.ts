/**
 * Three-way merge for a plan edited in two places. Works per meal and per food by id: changes on
 * different things combine; the same thing changed differently is returned for the coach to choose.
 */
import type { NutritionItem } from '../plans/nutrition/types';
import { days, type Doc, type Id, type LabMeal } from './ops';
import { same } from './same';

export type Conflict = {
  /** What was changed in both places. */
  kind: 'food' | 'meal' | 'plan';
  id: Id;
  label: string;
};
export type MergeResult = { doc: Doc; conflicts: Conflict[] };

/** Picks the side that changed. When both did, `mine` wins here and the caller reports it. */
function pick<T>(base: T, mine: T, theirs: T): { value: T; clash: boolean } {
  if (same(mine, theirs)) return { value: mine, clash: false };
  if (same(base, mine)) return { value: theirs, clash: false };
  if (same(base, theirs)) return { value: mine, clash: false };
  return { value: mine, clash: true };
}

/** Order of ids after both sides added, removed or moved things. */
function mergeOrder(base: Id[], mine: Id[], theirs: Id[]): Id[] {
  const inBase = new Set(base);
  const inMine = new Set(mine);
  const inTheirs = new Set(theirs);
  const keep = (id: Id) =>
    inBase.has(id) ? inMine.has(id) && inTheirs.has(id) : true;
  const mineMoved = !same(
    mine.filter((id) => inBase.has(id)),
    base.filter((id) => inMine.has(id)),
  );
  const [lead, other] = mineMoved ? [mine, theirs] : [theirs, mine];
  const out = lead.filter(keep);
  const have = new Set(out);
  other.forEach((id, index) => {
    if (have.has(id) || !keep(id)) return;
    let at = out.length;
    for (let i = index - 1; i >= 0; i--) {
      const place = out.indexOf(other[i]!);
      if (place >= 0) {
        at = place + 1;
        break;
      }
      if (i === 0) at = 0;
    }
    if (index === 0) at = 0;
    out.splice(at, 0, id);
    have.add(id);
  });
  return out;
}

type Placed = { item: NutritionItem; mealId: Id };

/** Returns null when the two versions have a different day structure: the coach must choose one. */
export function mergeDocs(
  base: Doc,
  mine: Doc,
  theirs: Doc,
): MergeResult | null {
  const [b, m, t] = [days(base), days(mine), days(theirs)];
  if (
    mine.structure !== theirs.structure ||
    m.length !== t.length ||
    b.length !== m.length
  )
    return null;
  const conflicts: Conflict[] = [];
  const itemsOf = (list: ReturnType<typeof days>) => {
    const map = new Map<Id, Placed>();
    for (const day of list)
      for (const meal of day.meals)
        for (const item of meal.items)
          map.set(item.id, { item, mealId: meal.id });
    return map;
  };
  const [bi, mi, ti] = [itemsOf(b), itemsOf(m), itemsOf(t)];
  const merged = new Map<Id, Placed>();
  for (const id of new Set([...mi.keys(), ...ti.keys()])) {
    const [bb, mm, tt] = [bi.get(id), mi.get(id), ti.get(id)];
    if (!bb) {
      merged.set(id, (mm ?? tt)!);
      continue;
    }
    if (!mm || !tt) {
      // Deleted on one side: it stays deleted unless the other side changed it.
      const alive = mm ?? tt;
      if (alive && !same(alive.item, bb.item)) {
        merged.set(id, alive);
        conflicts.push({ kind: 'food', id, label: id });
      }
      continue;
    }
    const item = pick(bb.item, mm.item, tt.item);
    const place = pick(bb.mealId, mm.mealId, tt.mealId);
    if (item.clash) conflicts.push({ kind: 'food', id, label: id });
    merged.set(id, { item: item.value, mealId: place.value });
  }

  const mergedDays = m.map((day, index) => {
    const [bd, td] = [b[index]!, t[index]!];
    const find = (list: LabMeal[], id: Id) => list.find((x) => x.id === id);
    const order = mergeOrder(
      bd.meals.map((x) => x.id),
      day.meals.map((x) => x.id),
      td.meals.map((x) => x.id),
    );
    const meals = order.map((id): LabMeal => {
      const [bm, mm, tm] = [
        find(bd.meals, id),
        find(day.meals, id),
        find(td.meals, id),
      ];
      const shell = (meal: LabMeal | undefined) =>
        meal ? { ...meal, items: [] } : meal;
      const head =
        bm && mm && tm
          ? pick(shell(bm), shell(mm), shell(tm))
          : { value: shell(mm ?? tm)!, clash: false };
      if (head.clash) conflicts.push({ kind: 'meal', id, label: mm!.name.ar });
      const itemOrder = mergeOrder(
        (bm?.items ?? []).map((x) => x.id),
        (mm ?? tm)!.items.map((x) => x.id),
        (tm ?? mm)!.items.map((x) => x.id),
      ).filter((itemId) => merged.get(itemId)?.mealId === id);
      const listed = new Set(itemOrder);
      for (const [itemId, placed] of merged)
        if (placed.mealId === id && !listed.has(itemId)) itemOrder.push(itemId);
      return {
        ...(head.value as LabMeal),
        items: itemOrder.map((itemId) => merged.get(itemId)!.item),
      };
    });
    // A food whose meal was deleted on the other side must not vanish: keep it in the last meal.
    return { ...day, meals };
  });
  const alive = new Set(
    mergedDays.flatMap((day) =>
      day.meals.flatMap((meal) => meal.items.map((item) => item.id)),
    ),
  );
  const orphans = [...merged].filter(
    ([id, placed]) =>
      !alive.has(id) &&
      // Only foods this side or the other changed or added; plain deletions of a whole meal stay deleted.
      (!bi.has(id) || !same(bi.get(id)!.item, placed.item)),
  );
  if (orphans.length) {
    const last = mergedDays[0]!.meals.at(-1);
    if (last) {
      last.items = [...last.items, ...orphans.map(([, placed]) => placed.item)];
      for (const [id] of orphans)
        conflicts.push({ kind: 'food', id, label: id });
    } else return null;
  }

  const title = pick(base.title, mine.title, theirs.title);
  const notes = pick(base.notes, mine.notes, theirs.notes);
  const types = pick(base.dayTypes, mine.dayTypes, theirs.dayTypes);
  if (title.clash || notes.clash || types.clash)
    conflicts.push({ kind: 'plan', id: 'plan', label: '' });
  const out: Doc = {
    ...mine,
    title: title.value,
    notes: notes.value,
    dayTypes: types.value,
  };
  if (mine.structure === 'single_day') out.meals = mergedDays[0]!.meals;
  else
    out.days = (mine.days ?? []).map((day) => {
      const index = m.findIndex((x) => x.index === day.dayIndex);
      const theirDay = (theirs.days ?? []).find(
        (x) => x.dayIndex === day.dayIndex,
      );
      const baseDay = (base.days ?? []).find(
        (x) => x.dayIndex === day.dayIndex,
      );
      const note = pick(
        baseDay?.note ?? null,
        day.note ?? null,
        theirDay?.note ?? null,
      );
      const next = { ...day, meals: mergedDays[index]!.meals };
      delete next.note;
      return note.value ? { ...next, note: note.value } : next;
    });
  return { doc: out, conflicts };
}
