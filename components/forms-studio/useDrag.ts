'use client';

/** Where a lifted question would land, read from what is on screen. Sideways makes it a follow-up, or frees it. */
import type { RefObject } from 'react';
import {
  canHaveFollowUp,
  moveTo,
  placeForm,
  withFollowUps,
  type Spot,
} from '../../lib/forms/engine/tree';
import { layoutRect, type LiftPoint } from './shared/useLift';
import { refusalText, type Editor } from './shared/useEditor';

export const INDENT = 40;
export const sameSpot = (a: Spot, b: Spot) =>
  a.sectionId === b.sectionId &&
  a.beforeId === b.beforeId &&
  a.parentId === b.parentId;

export function pickUp(ed: Editor, id: string) {
  const ids = withFollowUps(
    ed.now(),
    ed.picked.includes(id) ? ed.picked : [id],
  );
  const row = document.querySelector<HTMLElement>(
    `[data-lift-id="${CSS.escape(id)}"] .fr-ln-row`,
  );
  if (!row) return null;
  const r = row.getBoundingClientRect();
  const height = ids.reduce(
    (sum, x) =>
      sum +
      (document.querySelector<HTMLElement>(
        `[data-lift-id="${CSS.escape(x)}"] .fr-ln-row`,
      )?.offsetHeight ?? 0),
    0,
  );
  const me = ed.placed.get(ids[0]!)!;
  const items = ed.sections.find((s) => s.id === me.question.sectionId)!.items;
  const lifted = new Set(ids);
  const after = items
    .slice(items.indexOf(me))
    .find((i) => !lifted.has(i.question.id));
  return {
    ids,
    box: new DOMRect(r.left, r.top, r.width, height),
    spot: {
      sectionId: me.question.sectionId,
      beforeId: after?.question.id ?? null,
      parentId: me.parentId,
    },
  };
}

export function findSpot(
  ed: Editor,
  sheet: RefObject<HTMLElement | null>,
  p: LiftPoint,
  current: Spot,
  ids: readonly string[],
  ar: boolean,
): { spot: Spot; refusal?: string | null } {
  const el = sheet.current;
  if (!el) return { spot: current };
  const stops = [...el.querySelectorAll<HTMLElement>('[data-stop]')];
  const lifted = new Set(ids);
  const base = ed.now();
  const placed = placeForm(base);
  const by = new Map(
    placed.flatMap((s) => s.items.map((i) => [i.question.id, i] as const)),
  );
  let gap = false;
  let prev: { section: string; id: string | null } = {
    section: base.sections[0]!.id,
    id: null,
  };
  const half = Math.min(p.height, 48) / 2;
  for (const stop of stops) {
    const id = stop.dataset.liftId ?? null;
    if (id && lifted.has(id)) {
      gap = true;
      continue;
    }
    const r = layoutRect(stop);
    const middle = id
      ? r.top + Math.min(r.height, 48) / 2
      : r.top + r.height / 2;
    const passed = gap
      ? p.top + p.height - half > middle
      : p.top + half > middle;
    if (
      !passed &&
      !(
        prev.id === null &&
        prev.section === base.sections[0]!.id &&
        !id &&
        stop === stops[0]
      )
    )
      break;
    prev = { section: stop.dataset.section!, id };
  }
  const items = placed
    .find((s) => s.id === prev.section)!
    .items.filter((i) => !lifted.has(i.question.id));
  let at = prev.id ? items.findIndex((i) => i.question.id === prev.id) + 1 : 0;
  const shift = Math.round((ar ? -p.dx : p.dx) / INDENT);
  const from = by.get(ids[0]!)?.depth ?? 0;
  // Between a question and its follow-ups there is only room for another follow-up. Unless it was pulled inwards, step over the family.
  const want = Math.max(0, from + shift);
  if (items[at] && items[at]!.depth > want) {
    let head = at - 1,
      end = at;
    while (head > 0 && items[head]!.depth > want) head -= 1;
    while (items[end] && items[end]!.depth > want) end += 1;
    at = (at - head) * 2 <= end - head ? head : end;
  }
  const before = items[at - 1],
    after = items[at];
  const top = before
    ? before.depth +
      (canHaveFollowUp(before.question) && before.depth < 3 ? 1 : 0)
    : 0;
  const depth = Math.max(after?.depth ?? 0, Math.min(top, from + shift));
  let parentId: string | null = null;
  if (depth > 0)
    for (let i = at - 1; i >= 0; i -= 1)
      if (items[i]!.depth === depth - 1) {
        parentId = items[i]!.question.id;
        break;
      }
  const next: Spot = {
    sectionId: prev.section,
    beforeId: after?.question.id ?? null,
    parentId,
  };
  const r = moveTo(base, ids, next);
  return {
    spot: next,
    refusal: r.ok ? null : refusalText(base, r.refusal, ar),
  };
}
