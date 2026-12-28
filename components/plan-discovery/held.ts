'use client';

/* What a coach is holding while they look around: the open plan, the one it is compared with, and the meals taken from each. */
import { useCallback, useMemo, useState } from 'react';
import { key as wordKey } from '../../lib/plan-discovery/lexicon';
import { nearBand } from '../../lib/plan-discovery/match';
import type {
  Condition,
  FoodFact,
  Match,
  PlanEntry,
  Plate,
  VersionFacts,
} from '../../lib/plan-discovery/types';
import { splice, write } from '../../lib/plan-discovery/write';
import type { PickedPlan } from '../../lib/plan-discovery/contract';
import type { Discovery } from './use-unified';
import type { OpenDocument } from './use-document';
import { pickDay, pickPlan, type Pick } from './pick';

export type Taken = Pick & { plate: Plate; from: PlanEntry };

export function useHeld({ d, onApply }: HeldInit) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [versions, setVersions] = useState<Record<string, number>>({});
  const [pinned, setPinned] = useState<Match | null>(null);
  const [facing, setFacing] = useState<{
    other: Match;
    from: DOMRect | null;
  } | null>(null);
  const [taken, setTaken] = useState<Taken[]>([]);
  const versionOf = useCallback(
    (m: Match): VersionFacts =>
      m.entry.versions.find((v) => v.version === versions[m.entry.id]) ??
      m.version,
    [versions],
  );
  const take = useCallback(
    (next: Taken) =>
      setTaken((old) =>
        old.some((t) => t.mealId === next.mealId && t.from.id === next.from.id)
          ? old.filter(
              (t) => !(t.mealId === next.mealId && t.from.id === next.from.id),
            )
          : [...old, next],
      ),
    [],
  );
  return {
    openId,
    setOpenId,
    pinned,
    setPinned,
    facing,
    setFacing,
    taken,
    take,
    setTaken,
    versionOf,
    setVersion: (id: string, version: number) =>
      setVersions((old) => ({ ...old, [id]: version })),
    isTaken: (entry: string, meal: string) =>
      taken.some((t) => t.from.id === entry && t.mealId === meal),
    applyPlan: (
      entry: PlanEntry,
      version: number,
      open: OpenDocument,
      adjust = false,
    ) => onApply?.(pickPlan(entry, version, open, { kind: 'plan' }, adjust)),
    applyDay: (adjust = false) =>
      taken.length && onApply?.(pickDay(taken, d.locale, adjust)),
  };
}
type HeldInit = { d: Discovery; onApply?: (picked: PickedPlan) => void };
export type Held = ReturnType<typeof useHeld>;

/** The calories in question: what was written, or the client's target. */
export function wantedOf(d: Discovery): {
  kcal: number | null;
  protein: number | null;
  mine: boolean;
  near: number;
} {
  const number = (field: 'kcal' | 'protein') =>
    d.conditions.find(
      (c): c is Extract<Condition, { kind: 'number' }> =>
        c.kind === 'number' && c.field === field,
    );
  const kcal = number('kcal');
  const protein = number('protein');
  if (kcal)
    return {
      kcal:
        kcal.op === 'between' && kcal.max
          ? (kcal.value + kcal.max) / 2
          : kcal.value,
      protein: protein?.value ?? null,
      mine: false,
      near: kcal.within ?? nearBand('kcal', kcal.value),
    };
  if (d.target)
    return {
      kcal: d.target.kcal,
      protein: d.target.protein ?? null,
      mine: true,
      near: nearBand('kcal', d.target.kcal),
    };
  return { kcal: null, protein: protein?.value ?? null, mine: false, near: 0 };
}
/** Writes figures into the coach's own sentence, where they already stand or at its end. */
export function writeNumbers(
  d: Discovery,
  values: { kcal?: number; protein?: number },
) {
  let text = d.text;
  const parts = [...d.query.parts].sort((a, b) => b.start - a.start);
  const left = new Map(
    Object.entries(values) as ['kcal' | 'protein', number][],
  );
  for (const part of parts) {
    const c = part.condition;
    if (c.kind === 'target' && left.has('kcal')) {
      text = splice(text, part.start, part.end, '');
      continue;
    }
    if (c.kind !== 'number' || !left.has(c.field as 'kcal')) continue;
    text = splice(
      text,
      part.start,
      part.end,
      write(
        {
          kind: 'number',
          field: c.field,
          op: 'about',
          value: left.get(c.field as 'kcal')!,
        },
        d.locale,
      ),
    );
    left.delete(c.field as 'kcal');
  }
  for (const [field, value] of left)
    text = splice(
      text,
      text.length,
      text.length,
      write({ kind: 'number', field, op: 'about', value }, d.locale),
    );
  d.setText(text);
}

const says = (food: FoodFact, word: string) => {
  const want = wordKey(word);
  return [
    food.ar,
    food.en,
    food.short.ar,
    food.short.en,
    ...(food.words ?? []),
  ].some(
    (name) =>
      wordKey(name) === want ||
      name.split(' ').some((part) => wordKey(part) === want),
  );
};
/** The meals that answer the question light up inside the drawing, showing the food that was asked for. */
export function useLit(d: Discovery) {
  return useMemo(() => {
    const foods = d.conditions.flatMap((c) =>
      c.kind === 'food' && !c.exclude ? [c.food] : [],
    );
    const training = d.conditions.some(
      (c) => c.kind === 'trait' && c.trait === 'training-meals',
    );
    if (!foods.length && !training) return null;
    return (plate: Plate, version: VersionFacts): FoodFact | boolean =>
      plate.foods
        .flatMap((id) => version.foods.find((f) => f.id === id) ?? [])
        .find((food) => foods.some((word) => says(food, word))) ??
      (training && (plate.slot === 'training' || plate.trainingOnly === true));
  }, [d.conditions]);
}
/** Three states for one food: any, with it, without it. Each press writes the words for the next one. */
export function foodState(
  d: Discovery,
  food: string,
): 'any' | 'with' | 'without' {
  const part = d.query.parts.find(
    (p) =>
      p.condition.kind === 'food' &&
      wordKey(p.condition.food) === wordKey(food),
  );
  return !part
    ? 'any'
    : part.condition.kind === 'food' && part.condition.exclude
      ? 'without'
      : 'with';
}
export function turnFood(d: Discovery, food: string) {
  const part = d.query.parts.find(
    (p) =>
      p.condition.kind === 'food' &&
      wordKey(p.condition.food) === wordKey(food),
  );
  if (!part) d.add({ kind: 'food', food, exclude: false });
  else if (part.condition.kind === 'food' && !part.condition.exclude)
    d.replace(part, { kind: 'food', food, exclude: true });
  else d.remove(part);
}
/** One value per kind: choosing another replaces it, choosing the same one takes it away. */
export function turnOne(
  d: Discovery,
  same: (c: Condition) => boolean,
  next: Condition,
) {
  const part = d.query.parts.find((p) => same(p.condition));
  if (!part) d.add(next);
  else if (write(part.condition, d.locale) === write(next, d.locale))
    d.remove(part);
  else d.replace(part, next);
}
