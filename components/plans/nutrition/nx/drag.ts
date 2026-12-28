/*
 * Dragging foods and meals. The thing lifts under the finger, a gap opens where it will land, and it settles
 * into place. Every drag has a keyboard and a menu twin (Alt with the arrows, "Move to").
 */
import {
  findMeal,
  moveItems,
  moveMeal,
  type Id,
} from '../../../../lib/nutrition-lab/ops';
import { toArabic } from './commands';
import { captureFlip, continueFrom, EASE, forgetFlip, reduced } from './motion';
import type { Lab } from './store';

type Target = { mealId: Id; at: number | null; node: HTMLElement };

const HOLD = 4;
const EDGE = 64;

export function startDrag(
  event: React.PointerEvent<HTMLElement>,
  lab: Lab,
  what: { kind: 'food'; ids: Id[] } | { kind: 'meal'; id: Id },
) {
  if (event.button !== 0) return;
  const grip = event.currentTarget;
  const lifted =
    what.kind === 'food'
      ? grip.closest<HTMLElement>('[data-row]')
      : grip.closest<HTMLElement>('[data-meal]');
  if (!lifted) return;
  const start = { x: event.clientX, y: event.clientY };
  const origin = lifted.getBoundingClientRect();
  let point = { ...start };
  let ghost: HTMLElement | null = null;
  let target: Target | null = null;
  let frame = 0;
  let shifted: HTMLElement[] = [];
  const height = origin.height;
  const ids = what.kind === 'food' ? new Set(what.ids) : new Set<Id>();
  const sources =
    what.kind === 'food'
      ? [...document.querySelectorAll<HTMLElement>('.nx [data-row]')].filter(
          (row) => ids.has(row.dataset.row!),
        )
      : [lifted];
  const scroller = lifted.closest<HTMLElement>('[data-nx-scroll]');

  const unshift = () => {
    for (const node of shifted) node.style.transform = '';
    shifted = [];
  };

  /* A small label travels with the finger, so it never hides the place it is going to. */
  const begin = () => {
    ghost = document.createElement('div');
    ghost.className = 'nx-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.dir = getComputedStyle(lifted).direction;
    const mark = lifted.querySelector('.nx-sky');
    if (mark) ghost.append(mark.cloneNode(true));
    const text = document.createElement('span');
    text.textContent = lifted.dataset.label ?? '';
    ghost.append(text);
    if (what.kind === 'food' && ids.size > 1)
      ghost.dataset.count = String(ids.size);
    (lifted.closest('.nx') ?? document.body).append(ghost);
    const box = ghost.getBoundingClientRect();
    ghost.style.left = `${start.x - (ghost.dir === 'rtl' ? box.width - 18 : 18)}px`;
    ghost.style.top = `${start.y - box.height / 2}px`;
    for (const node of sources) node.dataset.lifted = '';
    document.documentElement.dataset.nxDragging = what.kind;
  };

  const locate = () => {
    if (!ghost) return;
    const stack = document
      .elementsFromPoint(point.x, point.y)
      .filter((node) => !ghost!.contains(node));
    let under = stack
      .find((node) => node.closest('[data-drop]'))
      ?.closest<HTMLElement>('[data-drop]');
    if (!under) {
      // A meal's name, note and writing line belong to it too, so the sheet has no dead zones.
      under =
        stack
          .find((node) => node.closest('.nx-sheet [data-meal]'))
          ?.closest('[data-meal]')
          ?.querySelector<HTMLElement>('[data-drop-list]') ?? undefined;
      // Over the gap that just opened: that is still the same place.
      if (!under && target && stack.some((node) => node === scroller)) return;
    }
    const mealId = under?.dataset.drop;
    if (!under || !mealId) return aim(null);
    if (what.kind === 'meal') {
      if (mealId === what.id) return aim(null);
      const whole = under.closest<HTMLElement>('[data-meal]') ?? under;
      const rect = whole.getBoundingClientRect();
      const after = point.y > rect.top + rect.height / 2;
      return aim({ mealId, at: after ? 1 : 0, node: whole });
    }
    if (under.dataset.dropList === undefined)
      return aim({ mealId, at: null, node: under });
    const rows = [...under.querySelectorAll<HTMLElement>('[data-row]')];
    let at = rows.length;
    for (let i = 0; i < rows.length; i++) {
      const rect = rows[i]!.getBoundingClientRect();
      const shift = shifted.includes(rows[i]!.parentElement!) ? height : 0;
      if (point.y < rect.top - shift + rect.height / 2) {
        at = i;
        break;
      }
    }
    aim({ mealId, at, node: under });
  };

  const aim = (next: Target | null) => {
    if (
      next?.mealId === target?.mealId &&
      next?.at === target?.at &&
      next?.node === target?.node
    )
      return;
    target?.node.removeAttribute('data-over');
    unshift();
    target = next;
    if (!next) return;
    next.node.setAttribute(
      'data-over',
      what.kind === 'meal' ? (next.at ? 'after' : 'before') : '',
    );
    if (what.kind !== 'food' || next.at === null || reduced()) return;
    // Everything below makes room, the next meals included.
    const meal = next.node.closest<HTMLElement>('[data-meal]');
    shifted = [
      ...[...next.node.children].slice(next.at),
      ...(meal?.querySelectorAll('.nx-add') ?? []),
    ] as HTMLElement[];
    for (
      let after = meal?.nextElementSibling;
      after;
      after = after.nextElementSibling
    )
      shifted.push(after as HTMLElement);
    for (const node of shifted)
      node.style.transform = `translateY(${height}px)`;
  };

  const paint = () => {
    frame = 0;
    if (!ghost) return;
    ghost.style.transform = `translate(${point.x - start.x}px, ${point.y - start.y}px)`;
    if (scroller) {
      const rect = scroller.getBoundingClientRect();
      const up = rect.top + EDGE - point.y;
      const down = point.y - (rect.bottom - EDGE);
      const inside = point.x > rect.left && point.x < rect.right;
      const speed = inside ? (up > 0 ? -up : down > 0 ? down : 0) / 5 : 0;
      if (speed) {
        scroller.scrollTop += speed;
        frame = requestAnimationFrame(paint);
      }
    }
    locate();
  };

  const move = (next: PointerEvent) => {
    point = { x: next.clientX, y: next.clientY };
    if (!ghost) {
      if (Math.hypot(point.x - start.x, point.y - start.y) < HOLD) return;
      begin();
    }
    next.preventDefault();
    if (!frame) frame = requestAnimationFrame(paint);
  };

  const finish = (drop: boolean) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', key, true);
    cancelAnimationFrame(frame);
    const goal = drop ? target : null;
    const lift = ghost?.getBoundingClientRect();
    target?.node.removeAttribute('data-over');
    // Measured with the gap still open: the rows are already where they will be, so nothing jumps back first.
    if (goal) captureFlip();
    unshift();
    for (const node of sources) delete node.dataset.lifted;
    delete document.documentElement.dataset.nxDragging;
    if (!ghost || !lift) return;
    const flying = ghost;
    ghost = null;
    let changed = false;
    if (goal && what.kind === 'food') {
      const meal = findMeal(lab.get().doc, goal.mealId);
      const name = meal?.meal.name[lab.get().init.locale] ?? '';
      const list = [...ids];
      changed = lab.edit(
        (doc) => moveItems(doc, ids, goal.mealId, goal.at ?? undefined),
        {
          label: 'move',
          still: true,
          mealId: goal.mealId,
          cursor: list[0],
          say:
            goal.at === null
              ? lab.t(`اتنقلت ${toArabic(name)}`, `Moved to ${name}`)
              : undefined,
        },
      );
      if (changed) continueFrom(list[0]!, lift);
    } else if (goal && what.kind === 'meal') {
      const over = findMeal(lab.get().doc, goal.mealId);
      if (over)
        changed = lab.edit(
          (doc) =>
            moveMeal(doc, what.id, over.day.index, over.index + (goal.at ?? 0)),
          { label: 'move-meal', still: true, mealId: what.id },
        );
    }
    if (!changed) forgetFlip();
    if (changed || reduced()) return flying.remove();
    flying
      .animate([{ transform: flying.style.transform }, { transform: 'none' }], {
        duration: 200,
        easing: EASE,
      })
      .finished.finally(() => flying.remove())
      .catch(() => undefined);
  };
  const up = () => finish(true);
  const cancel = () => finish(false);
  const key = (next: KeyboardEvent) => {
    if (next.key !== 'Escape') return;
    next.preventDefault();
    next.stopPropagation();
    cancel();
  };
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key, true);
}
