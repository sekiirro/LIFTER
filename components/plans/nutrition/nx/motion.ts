/*
 * Movement for the lab. Everything here can be interrupted: each run starts from where things are on screen
 * at that moment, never from where they were supposed to be.
 */
import { flushSync } from 'react-dom';

export const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
export const FAST = 150;
export const BASE = 250;
export const SLOW = 350;

/** From here on the browser may leave the foods of far meals undrawn until they come near (`data-heavy` in the styles). */
const HEAVY = 45;
export const isHeavy = (meals: readonly { items: readonly unknown[] }[]) =>
  meals.reduce((sum, meal) => sum + meal.items.length, 0) > HEAVY;
/** How many meals, from the top, it takes to have more than this many foods. */
export function firstMeals(
  meals: readonly { items: readonly unknown[] }[],
  foods: number,
) {
  let sum = 0;
  const at = meals.findIndex((meal) => (sum += meal.items.length) > foods);
  return at < 0 ? meals.length : at + 1;
}
/** How many rows a list will have, so an undrawn one already takes its room. */
export const rowsStyle = (rows: number) =>
  ({ '--rows': rows }) as React.CSSProperties;

/* One piece of drawing after the other, with room for the screen and the hand in between. */
const queue: (() => void)[] = [];
let turn = 0;
function next() {
  turn = 0;
  queue.shift()?.();
  if (queue.length) turn = window.setTimeout(next, 16);
}
/** Runs when its turn comes. Returns the way to call it off. */
export function inTurn(run: () => void) {
  queue.push(run);
  turn ||= window.setTimeout(next, 48);
  return () => {
    const at = queue.indexOf(run);
    if (at >= 0) queue.splice(at, 1);
  };
}

export const reduced = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Seen = { node: HTMLElement; rect: DOMRect };
let seen: Map<string, Seen> | null = null;

const root = () => document.querySelector<HTMLElement>('[data-nx-flip]');
const visible = (rect: DOMRect) =>
  rect.bottom > -200 && rect.top < window.innerHeight + 200;
/* Foods of a meal that is far from the screen cannot be on it. Asking where each of them is would make the browser lay
   out a hundred rows nobody sees, on every change. */
function farMeals(area: HTMLElement) {
  const far = new Set<Element>();
  for (const meal of area.querySelectorAll('[data-meal]'))
    if (!visible(meal.getBoundingClientRect())) far.add(meal);
  return (node: HTMLElement) =>
    !node.dataset.flip!.startsWith('meal:') &&
    far.has(node.closest('[data-meal]')!);
}

/** Remember where foods and meals are now. Call it just before a change that moves them. */
export function captureFlip() {
  const area = typeof document === 'undefined' ? null : root();
  if (!area) return;
  const map = new Map<string, Seen>();
  const far = farMeals(area);
  for (const node of area.querySelectorAll<HTMLElement>('[data-flip]')) {
    if (far(node)) continue;
    const rect = node.getBoundingClientRect();
    if (visible(rect)) map.set(node.dataset.flip!, { node, rect });
  }
  seen = map;
}
export const forgetFlip = () => {
  seen = null;
};
/** A dropped food continues from the finger, not from its old row. */
export function continueFrom(id: string, rect: DOMRect) {
  const entry = seen?.get(id);
  if (entry) entry.rect = rect;
}

/** Play the difference after React has drawn the new state. */
export function playFlip(area: HTMLElement | null) {
  const before = seen;
  seen = null;
  if (!before || !area) return;
  const calm = reduced();
  const nodes = [...area.querySelectorAll<HTMLElement>('[data-flip]')];
  for (const run of area.getAnimations({ subtree: true }))
    if (run.id === 'nx-flip') run.cancel();
  const moved = new Map<HTMLElement, { x: number; y: number }>();
  const far = farMeals(area);
  const now = nodes.map((node) =>
    far(node) && !before.has(node.dataset.flip!)
      ? null
      : node.getBoundingClientRect(),
  );
  let entering = 0;
  nodes.forEach((node, i) => {
    const rect = now[i];
    const was = before.get(node.dataset.flip!);
    const parent = node.parentElement?.closest<HTMLElement>('[data-flip]');
    const carried = (parent && moved.get(parent)) || { x: 0, y: 0 };
    if (!was || !rect) {
      moved.set(node, carried);
      if (
        !rect ||
        !visible(rect) ||
        (parent && !before.has(parent.dataset.flip!))
      )
        return;
      node.animate(
        calm
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { opacity: 0, transform: 'translateY(-6px) scale(0.985)' },
              { opacity: 1, transform: 'none' },
            ],
        {
          id: 'nx-flip',
          duration: 200,
          delay: Math.min(entering++, 6) * 30,
          easing: EASE,
          fill: 'backwards',
        },
      );
      return;
    }
    const total = { x: was.rect.left - rect.left, y: was.rect.top - rect.top };
    moved.set(node, total);
    const x = total.x - carried.x;
    const y = total.y - carried.y;
    if (calm || (Math.abs(x) < 1 && Math.abs(y) < 1)) return;
    node.animate(
      [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }],
      { id: 'nx-flip', duration: BASE, easing: EASE },
    );
  });
  // What left fades where it stood, so a deletion is seen and not guessed.
  const here = new Set(nodes.map((node) => node.dataset.flip));
  let ghosts = 0;
  for (const [id, { node, rect }] of before) {
    if (here.has(id) || ghosts > 12 || !visible(rect)) continue;
    const parent = node.parentElement?.closest<HTMLElement>('[data-flip]');
    if (parent && !here.has(parent.dataset.flip)) continue;
    ghosts += 1;
    const ghost = node.cloneNode(true) as HTMLElement;
    ghost.removeAttribute('data-flip');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    Object.assign(ghost.style, {
      position: 'fixed',
      margin: '0',
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      pointerEvents: 'none',
      zIndex: '40',
    });
    area.append(ghost);
    ghost
      .animate(
        calm
          ? [{ opacity: 0.7 }, { opacity: 0 }]
          : [
              { opacity: 0.8, transform: 'none' },
              { opacity: 0, transform: 'scale(0.97)' },
            ],
        { duration: 140, easing: EASE, fill: 'forwards' },
      )
      .finished.finally(() => ghost.remove())
      .catch(() => undefined);
  }
}

/** Large, rare changes of the whole frame, such as focus mode. Falls back to an instant change. */
let morphs = 0;
export function morph(change: () => void) {
  const doc = document as Document & {
    startViewTransition?: (run: () => void) => { finished: Promise<void> };
  };
  if (!doc.startViewTransition || reduced()) return change();
  /* Pressed again halfway, the first run ends and the second one keeps the names. */
  const mine = ++morphs;
  document.documentElement.dataset.nxMorph = '';
  doc
    .startViewTransition(() => flushSync(change))
    .finished.finally(() => {
      if (mine === morphs) delete document.documentElement.dataset.nxMorph;
    })
    .catch(() => undefined);
}

/** A short nod on something the coach should look at. Never blocks. */
export function nudge(node: Element | null | undefined) {
  if (!node) return;
  node.animate(
    reduced()
      ? [{ opacity: 0.5 }, { opacity: 1 }]
      : [
          { transform: 'none' },
          { transform: 'translateX(4px)' },
          { transform: 'translateX(-3px)' },
          { transform: 'none' },
        ],
    { duration: 240, easing: EASE },
  );
}

/**
 * Something that is pulled also takes the keyboard, so the arrows go on from there. A hand that pressed it knows where
 * it is and gets no ring; the first key brings the ring back.
 */
export function holdFocus(node: HTMLElement) {
  node.dataset.touched = '';
  node.focus({ preventScroll: true });
  const off = () => {
    delete node.dataset.touched;
    node.removeEventListener('keydown', off);
    node.removeEventListener('blur', off);
  };
  node.addEventListener('keydown', off);
  node.addEventListener('blur', off);
}
