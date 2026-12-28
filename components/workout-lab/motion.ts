/*
 * How the lab moves. What is on screen never enters again: it travels. A line of the week that becomes a row of the
 * sheet is the same name and the same marks, so those two cross the gap in front of everything while the row's numbers
 * settle where they belong. Every run starts from where things stand at that moment, so it can be turned round halfway.
 * Keys move nothing but the numbers.
 */
import { flushSync } from 'react-dom';

export const OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
export const MOVE = 'cubic-bezier(0.32, 0.72, 0, 1)';
export const reduced = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Part = { rect: DOMRect; size: number };
type Was = {
  rect: DOMRect;
  node: HTMLElement;
  kind: string;
  name: Part | null;
  marks: Part | null;
};
let seen: Map<string, Was> | null = null;
let quiet = false;
/** What is crossing right now, by exercise. */
const crossing = new Map<string, { name?: HTMLElement; marks?: HTMLElement }>();
/** Call right before a key changes something, so nothing slides for a hand that is already on the next key. */
export const byKey = () => {
  quiet = true;
};

/** In and out of focus mode the sheet is one object that grows into the room, and everything round it fades. Without the browser's own transition the change is simply there. */
let morphs = 0;
export function morph(change: () => void) {
  const doc = document as Document & {
    startViewTransition?: (run: () => void) => {
      ready: Promise<void>;
      finished: Promise<void>;
    };
  };
  if (!doc.startViewTransition || reduced()) return change();
  const mine = ++morphs,
    page = document.documentElement;
  land();
  seen = null;
  page.dataset.ecMorph = '';
  /* Pressed again halfway, the first run ends and the second one keeps the names. */
  const run = doc.startViewTransition(() => flushSync(change));
  run.ready.catch(() => undefined);
  run.finished
    .catch(() => undefined)
    .finally(() => {
      if (mine === morphs) delete page.dataset.ecMorph;
    });
}

const near = (r: DOMRect) =>
  r.bottom > -80 && r.top < window.innerHeight + 80 && r.width > 0;
const kindOf = (n: HTMLElement) => n.dataset.kindFly ?? 'row';
function textOf(node: HTMLElement): Part | null {
  const el = node.querySelector<HTMLElement>('[data-fly-name]');
  if (!el?.firstChild) return null;
  const range = document.createRange();
  range.selectNodeContents(el);
  const rect = range.getBoundingClientRect(),
    box = el.getBoundingClientRect();
  /* A name cut short with an ellipsis is as wide as its box. */
  const left = Math.max(rect.left, box.left),
    right = Math.min(rect.right, box.right);
  return {
    rect: new DOMRect(left, rect.top, right - left, rect.height),
    size: parseFloat(getComputedStyle(el).fontSize),
  };
}
function marksOf(node: HTMLElement): Part | null {
  const el = node.querySelector<SVGElement>('svg.ec-marks');
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  return { rect, size: rect.height };
}
export function capture(
  root: ParentNode | null = document.querySelector('.ec'),
) {
  if (!root) return;
  seen = new Map();
  let away: Element | null = null;
  for (const node of root.querySelectorAll<HTMLElement>('[data-fly]')) {
    /* The lines of a day that is far down the list are not asked. */
    if (away?.contains(node)) continue;
    const rect = node.getBoundingClientRect();
    if (!near(rect)) {
      away = node;
      continue;
    }
    const key = node.dataset.fly!,
      item = key.startsWith('i:');
    const now = crossing.get(key);
    const live = (
      el: HTMLElement | undefined,
      rest: Part | null,
    ): Part | null =>
      el && rest
        ? {
            rect: el.getBoundingClientRect(),
            size:
              rest.size *
              (el.getBoundingClientRect().height /
                Math.max(1, el.offsetHeight)),
          }
        : rest;
    seen.set(key, {
      rect,
      node,
      kind: kindOf(node),
      name: item ? live(now?.name, textOf(node)) : null,
      marks: item ? live(now?.marks, marksOf(node)) : null,
    });
  }
}
/** A dropped row goes on from the hand. */
export function from(key: string, rect: DOMRect) {
  const s = seen?.get(key);
  if (s) seen!.set(key, { ...s, rect, name: s.name && { ...s.name, rect } });
}
/** A number that changed while the hand was somewhere else says so, once. */
export function told(node: Element | null | undefined) {
  if (!node || document.documentElement.dataset.ecPull) return;
  const ink = 'color-mix(in srgb, var(--tint-fill) 24%, transparent)';
  node.animate([{ backgroundColor: ink }, { backgroundColor: 'transparent' }], {
    duration: 900,
    easing: 'ease-out',
  });
}

const land = () => {
  for (const c of crossing.values()) {
    c.name?.remove();
    c.marks?.remove();
  }
  crossing.clear();
};

type Look = Pick<
  CSSStyleDeclaration,
  'font' | 'color' | 'direction' | 'fontKerning' | 'whiteSpace'
>;
type Crossing = {
  key: string;
  what: 'name' | 'marks';
  el: HTMLElement | SVGElement;
  look?: Look;
  was: Part;
  now: Part;
  delay: number;
  ms: number;
};
const lookOf = (el: HTMLElement): Look => {
  const { font, color, direction, fontKerning, whiteSpace } =
    getComputedStyle(el);
  return { font, color, direction, fontKerning, whiteSpace };
};
/** Pieces of lines, crossing in front from where they were to where they are. All are made, put in at once, and only then moved: nothing is asked of the page in between. */
function crossAll(root: HTMLElement, list: Crossing[], rtl: boolean) {
  const edge = rtl ? 'right' : 'left',
    all = document.createDocumentFragment();
  const boxes = list.map(({ key, what, el, look, now }) => {
    const box = document.createElement('div');
    box.className = 'ec-cross';
    box.setAttribute('aria-hidden', 'true');
    const wide =
      what === 'name' ? Math.ceil(now.rect.width) + 1 : now.rect.width;
    Object.assign(box.style, {
      left: `${rtl ? now.rect.right - wide : now.rect.left}px`,
      top: `${now.rect.top}px`,
      width: `${wide}px`,
      transformOrigin: rtl ? 'right top' : 'left top',
    });
    if (look) {
      Object.assign(box.style, {
        font: look.font,
        color: look.color,
        direction: look.direction,
        fontKerning: look.fontKerning,
        ...(look.whiteSpace.startsWith('nowrap')
          ? {
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }
          : {}),
      });
      box.textContent = el.textContent;
    } else box.append(el.cloneNode(true));
    all.append(box);
    crossing.set(key, { ...crossing.get(key), [what]: box });
    return box;
  });
  root.append(all);
  list.forEach(({ key, what, el, was, now, delay, ms }, i) => {
    const box = boxes[i]!,
      flight = { duration: ms, delay, easing: MOVE, fill: 'both' as const };
    box
      .animate(
        [
          {
            transform: `translate(${was.rect[edge] - now.rect[edge]}px, ${was.rect.top - now.rect.top}px) scale(${was.size / now.size})`,
          },
          { transform: 'none' },
        ],
        flight,
      )
      .finished.then(() => {
        box.remove();
        const c = crossing.get(key);
        if (c?.[what] === box) crossing.delete(key);
      })
      .catch(() => undefined);
    el.animate([{ opacity: 0 }, { opacity: 0 }], {
      id: 'ec-fly',
      duration: ms + delay,
    });
  });
}

/** After React has drawn: whoever was somewhere else a moment ago comes from there. */
export function play(root: HTMLElement | null) {
  const before = seen;
  const still = quiet || reduced();
  seen = null;
  quiet = false;
  if (!before || !root) return;
  land();
  const stage = root.closest<HTMLElement>('.ec') ?? root;
  const nodes = [...root.querySelectorAll<HTMLElement>('[data-fly]')];
  for (const n of nodes)
    for (const a of n.getAnimations({ subtree: true }))
      if (a.id === 'ec-fly') a.cancel();
  const now = nodes.map((n) => n.getBoundingClientRect());
  /* Where a crossing name lands is read before anything moves: a day that travels would carry its lines with it. */
  const lands = nodes.map((n, i) => {
    const w = before.get(n.dataset.fly!);
    return !still && w && w.name && w.kind !== kindOf(n) && near(now[i]!)
      ? {
          name: textOf(n),
          marks: marksOf(n),
          look: lookOf(n.querySelector<HTMLElement>('[data-fly-name]') ?? n),
        }
      : null;
  });
  const rtl = getComputedStyle(stage).direction === 'rtl',
    goes: Crossing[] = [];
  const moved = new Map<HTMLElement, { x: number; y: number }>();
  let fresh = 0,
    flights = 0;
  /* A whole day going back to the week is not the news: it is simply there again. A line or two sent there does travel. */
  const home =
    nodes.filter((n) => {
      const w = before.get(n.dataset.fly!);
      return w && kindOf(n) === 'line' && w.kind !== 'line';
    }).length > 3;
  nodes.forEach((node, i) => {
    const rect = now[i]!,
      key = node.dataset.fly!;
    if (!near(rect)) return;
    const was = before.get(key);
    if (!was) {
      if (still || node.dataset.flyNew === undefined) return;
      node.animate(
        [
          { opacity: 0, transform: 'translateY(-8px)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          id: 'ec-fly',
          duration: 220,
          delay: Math.min(fresh++, 8) * 22,
          easing: OUT,
          fill: 'backwards',
        },
      );
      return;
    }
    if (still) return;
    if (was.kind !== kindOf(node)) {
      /* A week that says everything had this line all along. */
      if (kindOf(node) === 'line' && node.closest('[data-full]')) return;
      if (home && kindOf(node) === 'line') {
        node.animate([{ opacity: 0 }, { opacity: 1 }], {
          id: 'ec-fly',
          duration: 260,
          delay: 60,
          easing: OUT,
          fill: 'backwards',
        });
        return;
      }
      /* A day that takes another form is the ground its lines land on, so it is there first. */
      if (key.startsWith('d:')) {
        node.animate([{ opacity: 0 }, { opacity: 1 }], {
          id: 'ec-fly',
          duration: 200,
          easing: OUT,
        });
        return;
      }
      const { name, marks, look } = lands[i] ?? {
        name: null,
        marks: null,
        look: undefined,
      };
      const delay = Math.min(flights++, 10) * 12,
        far = Math.hypot(was.rect.left - rect.left, was.rect.top - rect.top);
      const ms = Math.min(460, 300 + far * 0.16);
      if (name && was.name)
        goes.push({
          key,
          what: 'name',
          el: node.querySelector<HTMLElement>('[data-fly-name]')!,
          look,
          was: was.name,
          now: name,
          delay,
          ms,
        });
      if (marks && was.marks)
        goes.push({
          key,
          what: 'marks',
          el: node.querySelector<SVGElement>('svg.ec-marks')!,
          was: was.marks,
          now: marks,
          delay,
          ms,
        });
      /* The rest of the row was not in the other place, so it only settles. */
      node.animate([{ opacity: 0 }, { opacity: 1 }], {
        id: 'ec-fly',
        duration: 240,
        delay: delay + 90,
        easing: OUT,
        fill: 'backwards',
      });
      return;
    }
    const dir = rtl ? 'right' : 'left';
    /* A line inside a day that is moving already moves with it. */
    const parent = node.parentElement?.closest<HTMLElement>('[data-fly]');
    const with_ = (parent && moved.get(parent)) || { x: 0, y: 0 };
    const x = was.rect[dir] - rect[dir],
      y = was.rect.top - rect.top;
    if (Math.abs(x) >= 1 || Math.abs(y) >= 1) moved.set(node, { x, y });
    const dx = x - with_.x,
      dy = y - with_.y;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    node.animate(
      [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
      {
        id: 'ec-fly',
        duration: Math.min(420, 240 + Math.hypot(dx, dy) * 0.18),
        easing: MOVE,
      },
    );
  });
  if (goes.length) crossAll(stage, goes, rtl);
  if (still) return;
  /* What left fades where it stood, so a removal is seen. */
  const here = new Set(nodes.map((n) => n.dataset.fly));
  let ghosts = 0;
  for (const [key, { node, rect }] of before) {
    if (here.has(key) || node.dataset.flyNew === undefined || ghosts++ > 10)
      continue;
    const ghost = node.cloneNode(true) as HTMLElement;
    ghost.removeAttribute('data-fly');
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
    stage.append(ghost);
    ghost
      .animate([{ opacity: 0.8 }, { opacity: 0, transform: 'scale(0.985)' }], {
        duration: 140,
        easing: OUT,
        fill: 'forwards',
      })
      .finished.finally(() => ghost.remove())
      .catch(() => undefined);
  }
}
/** A short nod at what stands in the way. */
export function nod(node: Element | null | undefined) {
  node?.animate(
    reduced()
      ? [{ opacity: 0.4 }, { opacity: 1 }]
      : [
          { transform: 'none' },
          { transform: 'translateX(4px)' },
          { transform: 'translateX(-3px)' },
          { transform: 'none' },
        ],
    { duration: 240, easing: MOVE },
  );
}
