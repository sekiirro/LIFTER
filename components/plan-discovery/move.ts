/*
 * How things move here. One engine for the whole page: right before React changes the page every plan on screen is
 * photographed where it really is, even half way through a movement; right after, whatever is still here travels from
 * there. That is why a movement can always be turned round, and why a plan can go from the list to the comparison and
 * back without ever being two things.
 *
 * Four characters, so that nothing feels like the same preset:
 *  glide  a plan going somewhere: heavy, no bounce          snap  a choice landing: short, a breath of overshoot
 *  pour   calories filling a day: fast start, long settle    leave going away: short and quiet
 */
import { Component, type ReactNode, type RefObject } from 'react';

export const calm = () =>
  typeof window === 'undefined' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A real spring, sampled into a CSS curve, so the browser runs it off the main thread. */
function spring(
  seconds: number,
  bounce: number,
): { duration: number; easing: string } {
  const w = (2 * Math.PI) / seconds;
  const z = 1 - bounce;
  const at = (t: number) => {
    if (z >= 1) return 1 - Math.exp(-w * t) * (1 + w * t);
    const d = w * Math.sqrt(1 - z * z);
    return (
      1 -
      Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w) / d) * Math.sin(d * t))
    );
  };
  let end = seconds;
  while (
    end < 3 &&
    (Math.abs(1 - at(end)) > 0.0015 || Math.abs(1 - at(end * 0.94)) > 0.004)
  )
    end += 0.01;
  const steps = 32;
  return {
    duration: Math.round(end * 1000),
    easing: `linear(${Array.from({ length: steps + 1 }, (_, i) => (i === steps ? 1 : Number(at((end * i) / steps).toFixed(4)))).join(', ')})`,
  };
}
export const GLIDE = spring(0.42, 0);
/** The same weight over a longer road: the comparison pushing the whole list down, and letting it back. */
export const ROAD = spring(0.5, 0);
/** The list finding its order again under an answer that is still being typed. */
export const SETTLE = spring(0.3, 0);
export const SNAP = spring(0.3, 0.2);
export const POUR = { duration: 620, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' };
export const LEAVE = {
  duration: 150,
  easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
};

type Box = { x: number; y: number; w: number; h: number };
/** A meal's bar, with what is written on it. They are one thing: they always move and grow together. */
type Bar = {
  node: HTMLElement;
  box: Box;
  lid: HTMLElement | null;
  sign: { node: HTMLElement; box: Box } | null;
};
type Figure = {
  id: string;
  host: string;
  open: boolean;
  node: HTMLElement;
  also: HTMLElement[];
  box: Box;
  seen: number;
  parts: Map<string, { node: HTMLElement; box: Box }>;
  blocks: Bar[];
};
type Photo = {
  /** Taken while things were still moving. */ midway: boolean;
  page: Box;
  figures: Map<string, Figure>;
  items: Map<string, Box>;
  boards: Map<string, Box>;
  copies: Map<string, HTMLElement>;
  order: string;
};

const boxOf = (node: Element): Box => {
  const r = node.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
/** A copy nobody can press, find or read out, with its own movements finished. */
function still(node: HTMLElement) {
  // What React has already let go of can be used as it is; copying it would only cost time.
  const copy = node.isConnected ? (node.cloneNode(true) as HTMLElement) : node;
  for (const n of [
    copy,
    ...copy.querySelectorAll<HTMLElement>(
      '[data-figure],[data-part],[data-block],[data-board],[data-item],[id]',
    ),
  ])
    for (const a of [
      'data-figure',
      'data-part',
      'data-board',
      'data-item',
      'id',
    ])
      n.removeAttribute(a);
  for (const figure of copy.querySelectorAll<HTMLElement>('[data-roll]')) {
    const said = document.createElement('span');
    said.textContent = figure.dataset.roll!;
    figure.replaceWith(said);
  }
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  copy.classList.add('d3-ghost');
  return copy;
}
/** Puts a copy where it stood, and lets it go. */
function release(
  home: HTMLElement,
  copy: HTMLElement,
  box: Box,
  duration: number,
  at: Box,
) {
  Object.assign(copy.style, {
    position: 'absolute',
    left: `${box.x - at.x}px`,
    top: `${box.y - at.y}px`,
    width: `${box.w}px`,
    height: `${box.h}px`,
    margin: '0',
    pointerEvents: 'none',
    overflow: 'hidden',
  });
  home.append(copy);
  const go = copy.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration,
    easing: 'ease-out',
    fill: 'forwards',
  });
  go.onfinish = go.oncancel = () => copy.remove();
}
function photograph(root: HTMLElement, before = false): Photo {
  const figures = new Map<string, Figure>();
  const tall = window.innerHeight;
  for (const node of root.querySelectorAll<HTMLElement>('[data-figure]')) {
    const box = boxOf(node);
    if (box.y > tall + 1000 || box.y + box.h < -400) continue;
    const parts = new Map(
      [...node.querySelectorAll<HTMLElement>('[data-part]')]
        .filter((n) => !/^g\d/.test(n.dataset.part!))
        .map((n) => [n.dataset.part!, { node: n, box: boxOf(n) }]),
    );
    const blocks = [...node.querySelectorAll<HTMLElement>('[data-block]')].map(
      (n) => {
        const lid = n.nextElementSibling as HTMLElement | null;
        const sign = lid?.querySelector<HTMLElement>('[data-part]') ?? null;
        return {
          node: n,
          box: boxOf(n),
          lid,
          sign: sign && { node: sign, box: boxOf(sign) },
        };
      },
    );
    // A plan being compared is in two places: its card, and its day on the table. It is still one plan.
    const known = figures.get(node.dataset.figure!);
    if (known) {
      parts.forEach((part, name) => known.parts.set(name, part));
      known.blocks.push(...blocks);
      known.also.push(node);
      continue;
    }
    figures.set(node.dataset.figure!, {
      id: node.dataset.figure!,
      host: node.dataset.host ?? 'row',
      open: node.hasAttribute('data-open'),
      node,
      also: [],
      box,
      seen: before && running.size ? Number(getComputedStyle(node).opacity) : 1,
      parts,
      blocks,
    });
  }
  const of = (name: string) =>
    new Map(
      [...root.querySelectorAll<HTMLElement>(`[${name}]`)].map((n) => [
        n.getAttribute(name)!,
        boxOf(n),
      ]),
    );
  // What is about to go away is kept as a picture, so it can leave instead of vanishing.
  const copies = new Map<string, HTMLElement>();
  if (before)
    for (const node of root.querySelectorAll<HTMLElement>(
      '[data-figure][data-open], [data-board=compare]',
    ))
      copies.set(node.dataset.figure ?? node.dataset.board!, still(node));
  return {
    midway: before && running.size > 0,
    page: boxOf(root),
    figures,
    items: of('data-item'),
    boards: of('data-board'),
    copies,
    order: [...root.querySelectorAll<HTMLElement>('[data-host=row]')]
      .map((n) => n.dataset.figure)
      .join(),
  };
}
/** What is moving because of the last change. Kept here: asking the browser for it costs more than all the movement. */
const running = new Set<Animation>();
const run = (
  node: Element,
  frames: Keyframe[],
  timing: { duration: number; easing: string },
  delay = 0,
) => {
  const going = node.animate(frames, { ...timing, delay, fill: 'backwards' });
  running.add(going);
  going.onfinish = () => running.delete(going);
  return going;
};
const far = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) > 0.5 ||
  Math.abs(a.y - b.y) > 0.5 ||
  Math.abs(a.w - b.w) > 0.5 ||
  Math.abs(a.h - b.h) > 0.5;
/** How long this change takes. Set once per change, so that everything in it arrives together. */
let pace = GLIDE;
/** Changes size without stretching what is drawn on it. */
function reshape(
  node: HTMLElement,
  from: Box,
  to: Box,
  delay = 0,
  timing = pace,
) {
  if (far(from, to))
    run(
      node,
      [
        {
          transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)`,
          width: `${from.w}px`,
          height: `${from.h}px`,
        },
        { transform: 'none', width: `${to.w}px`, height: `${to.h}px` },
      ],
      timing,
      delay,
    );
}
/** Along the row and across it, each in its own time: that is what bends a path, so a bar goes round the words instead of over them. */
type Bend = { along: number; across: number };
const STRAIGHT: Bend = { along: 0, across: 0 };
function bent(
  node: Element,
  x: number,
  from: Box,
  to: Box,
  bend: Bend,
  timing: typeof pace,
  clip = false,
) {
  const [a, b] = [
    {
      transform: `translateX(${x}px)`,
      width: `${from.w}px`,
      height: `${from.h}px`,
    },
    { transform: 'none', width: `${to.w}px`, height: `${to.h}px` },
  ];
  run(
    node,
    clip
      ? [
          { ...a, overflow: 'clip' },
          { ...b, overflow: 'clip' },
        ]
      : [a, b],
    timing,
    bend.along,
  );
  if (Math.abs(from.y - to.y) > 0.5)
    run(
      node,
      [{ translate: `0 ${from.y - to.y}px` }, { translate: '0 0' }],
      timing,
      bend.across,
    );
}
const isRtl = (node: Element) => getComputedStyle(node).direction === 'rtl';
/** A bar gets its new place and length, and carries its words and its sign with it. `was` is where its sign stood on it. */
function ride(
  bar: Bar,
  from: Box,
  was: Bar | null,
  open: boolean,
  rtl: boolean,
  bend = STRAIGHT,
  timing = pace,
) {
  const to = bar.box;
  if (!far(from, to)) return;
  bent(bar.node, from.x - to.x, from, to, bend, timing);
  if (!bar.lid) return;
  bent(
    bar.lid,
    rtl ? from.x + from.w - to.x - to.w : from.x - to.x,
    from,
    to,
    bend,
    timing,
    true,
  );
  // A bar too short for a sign has none to bring along.
  if (!bar.sign || !was?.sign?.box.w) return;
  const middle = (b: Box) => b.x + b.w / 2;
  const stood = middle(was.sign.box) - middle(was.box);
  // On an open lid the sign is held by the edge the words start from; on a bar it is held by the middle.
  const edge = rtl
    ? to.x + to.w - middle(bar.sign.box)
    : middle(bar.sign.box) - to.x;
  const starts = open
    ? rtl
      ? from.w / 2 - edge
      : edge - from.w / 2
    : middle(bar.sign.box) - middle(to);
  if (Math.abs(stood - starts) > 0.5)
    run(
      bar.sign.node,
      [{ transform: `translateX(${stood - starts}px)` }, { transform: 'none' }],
      timing,
      bend.along,
    );
}
function travel(node: HTMLElement, from: Box, to: Box, delay = 0) {
  if (!far(from, to)) return;
  // Words keep their size; they are held by the edge they start from.
  const x = isRtl(node) ? from.x + from.w - (to.x + to.w) : from.x - to.x;
  run(
    node,
    [
      { transform: `translate(${x}px, ${from.y - to.y}px)` },
      { transform: 'none' },
    ],
    pace,
    delay,
  );
}
/** While it passes over other plans a plan is a solid thing, so two names are never read through each other. */
function solid(
  node: HTMLElement,
  going: Animation,
  how: 'flying' | 'moving',
  until: number,
) {
  node.dataset[how] = '';
  setTimeout(() => {
    if (going.playState !== 'idle') node.removeAttribute(`data-${how}`);
  }, until);
}
/** Comes into view where it stands. */
const appear = (node: Element, duration = 180, delay = 0, from = 0) =>
  run(
    node,
    [{ opacity: from }, { opacity: 1 }],
    { duration, easing: 'ease-out' },
    delay,
  );
/** Of the plans that stay, the longest run that keeps its order: those slide. The few that would have to pass through the others are dealt again instead. */
function keepers(
  before: readonly string[],
  after: readonly string[],
): Set<string> {
  const place = new Map(before.map((id, i) => [id, i]));
  const row = after.filter((id) => place.has(id));
  const best: { n: number; back: number }[] = [];
  row.forEach((id, i) => {
    let [n, back] = [1, -1];
    for (let j = 0; j < i; j++)
      if (place.get(row[j]!)! < place.get(id)! && best[j]!.n + 1 > n) {
        n = best[j]!.n + 1;
        back = j;
      }
    best.push({ n, back });
  });
  const out = new Set<string>();
  for (
    let i = best.reduce(
      (top, b, j) => (b.n > (best[top]?.n ?? 0) ? j : top),
      0,
    );
    i >= 0 && row[i];
    i = best[i]!.back
  )
    out.add(row[i]!);
  return out;
}

/** The page as it will be when everything has arrived. */
let last: Photo | null = null;
/** Scrolls to where a plan or a board will be, not to where it is on its way there. `start` puts it at the top; otherwise only as far as needed. */
export function bring(
  root: HTMLElement,
  name: string,
  margin: number,
  start = false,
) {
  const box = last?.figures.get(name)?.box ?? last?.boards.get(name);
  if (!box) return;
  let frame: Element | null = root.parentElement;
  // A frame taller than the window does not scroll: what is moving inside it only reaches past its edge for a moment.
  while (
    frame &&
    !(
      frame.scrollHeight > frame.clientHeight + 1 &&
      frame.clientHeight <= window.innerHeight &&
      /auto|scroll/.test(getComputedStyle(frame).overflowY)
    )
  )
    frame = frame.parentElement;
  const inner =
    frame && frame !== document.documentElement && frame !== document.body
      ? frame
      : null;
  const top = inner ? inner.getBoundingClientRect().top : 0;
  const view = inner ? inner.clientHeight : window.innerHeight;
  const y = box.y - top;
  const by =
    start || y < margin || box.h > view - margin - 12
      ? y - margin
      : Math.max(0, y + box.h - view + 12);
  if (Math.abs(by) > 8)
    (inner ?? window).scrollBy({
      top: by,
      behavior: calm() ? 'auto' : 'smooth',
    });
}
export type Why = 'plans' | 'tab';
function play(root: HTMLElement, was: Photo, why: Why) {
  for (const old of running) old.cancel();
  running.clear();
  for (const node of root.querySelectorAll('[data-flying], [data-moving]')) {
    node.removeAttribute('data-flying');
    node.removeAttribute('data-moving');
  }
  const now = photograph(root);
  last = now;
  if (calm())
    return void [...now.figures.values()]
      .filter((f) => !was.figures.has(f.id))
      .forEach((f) => run(f.node, [{ opacity: 0 }, { opacity: 1 }], LEAVE));

  const rtl = isRtl(root);
  const rows = (photo: Photo) =>
    [...photo.figures.values()]
      .filter((f) => f.host === 'row')
      .sort((a, b) => a.box.y - b.box.y);
  const [before, after] = [rows(was), rows(now)];
  // The whole list, not only what is on screen: opening a plan pushes others out of sight without changing the list.
  const unfolding =
    was.order === now.order &&
    after.some(
      (f) => was.figures.has(f.id) && f.open !== was.figures.get(f.id)!.open,
    );
  const turned = why === 'tab' && !after.some((f) => was.figures.has(f.id));
  // A plan goes to the comparison, comes back from it, or changes sides in it.
  const crossing =
    was.boards.has('compare') !== now.boards.has('compare') ||
    [...now.figures.values()].some(
      (f) => was.figures.has(f.id) && was.figures.get(f.id)!.host !== f.host,
    );
  // Another answer to the question. This happens while someone is typing, so it is quicker, and what leaves goes first.
  const answered = !unfolding && !turned && !crossing;
  const gone = turned
    ? []
    : before.filter(
        (f) =>
          !now.figures.has(f.id) &&
          !f.node.isConnected &&
          f.box.y < window.innerHeight &&
          f.box.y + f.box.h > 0,
      );
  const wait = answered && gone.length ? 50 : 0;
  const keep = keepers(
    before.map((f) => f.id),
    after.map((f) => f.id),
  );
  // A board that moves carries its plans with it, so they only travel the rest of the way themselves.
  const carried = new Map<string, number>();
  // A board above that is still growing holds the ones below it back by itself; only what is left over is theirs to travel.
  const own = new Map<string, number>();
  let held = 0;
  for (const [name, box] of now.boards) {
    const old = was.boards.get(name);
    if (!old) continue;
    carried.set(name, old.y - box.y);
    own.set(name, old.y - box.y - held);
    held += old.h - box.h;
  }
  pace = answered
    ? SETTLE
    : unfolding
      ? GLIDE
      : [...carried.values()].some((y) => Math.abs(y) > 260)
        ? ROAD
        : GLIDE;
  const carry = (node: HTMLElement) =>
    carried.get(
      node.closest<HTMLElement>('[data-board]')?.dataset.board ?? '',
    ) ?? 0;
  let fresh = 0;
  // Only what can be seen is moved; the rest is already where it belongs.
  const seen = (a: Box, b: Box) =>
    Math.min(a.y, b.y) < window.innerHeight + 60 &&
    Math.max(a.y + a.h, b.y + b.h) > -60;
  let pushed = 0;
  const leaving: { copy: HTMLElement; box: Box }[] = [];
  for (const figure of now.figures.values()) {
    const old = was.figures.get(figure.id);
    const { node, box } = figure;
    const by = carry(node);
    if (!old) {
      if (figure.host !== 'row') continue;
      if (unfolding) {
        if (pushed)
          run(
            node,
            [{ transform: `translateY(${pushed}px)` }, { transform: 'none' }],
            pace,
          );
        continue;
      }
      const twin = turned ? before[after.indexOf(figure)] : undefined;
      if (!twin) {
        run(
          node,
          [
            { opacity: 0, transform: 'translateY(8px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 240, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
          (answered ? 90 : 0) + wait + Math.min(fresh++, 6) * 16,
        );
        continue;
      }
      // The other library: the bars that are here become the new bars, and carry the new signs. Only the words change.
      figure.blocks.forEach((b, i) => {
        const from = twin.blocks[Math.min(i, twin.blocks.length - 1)];
        if (!from) return;
        const extra = i >= twin.blocks.length;
        ride(
          b,
          extra
            ? {
                ...from.box,
                x: rtl ? from.box.x : from.box.x + from.box.w,
                w: 0,
              }
            : from.box,
          null,
          false,
          rtl,
        );
        if (b.sign)
          run(
            b.sign.node,
            [
              { opacity: 0, transform: 'scale(0.5)' },
              { opacity: 1, transform: 'none' },
            ],
            SNAP,
            extra ? 190 : 60,
          );
      });
      for (const words of node.querySelectorAll(
        '[data-part=mark], .d3-name, .d3-nums, .d3-unknown',
      ))
        appear(words, 170, 70);
      continue;
    }
    if (
      old.host === 'row' &&
      figure.host === 'row' &&
      old.open === figure.open
    ) {
      const [ox, oy] = [old.box.x - box.x, old.box.y - box.y];
      pushed = oy - by;
      if (!seen(old.box, box)) continue;
      if (Math.abs(oy - by) > 0.5) {
        if (
          answered &&
          !keep.has(figure.id) &&
          Math.abs(oy - by) > box.h * 0.6
        ) {
          // It would have to pass through the others: it goes out where it was and comes in where it is.
          leaving.push({ copy: still(node), box: old.box });
          appear(node, 220, wait + 90);
        } else {
          const going = run(
            node,
            [{ transform: `translateY(${oy - by}px)` }, { transform: 'none' }],
            pace,
            wait,
          );
          if (answered) solid(node, going, 'moving', pace.duration + wait);
        }
      }
      if (old.seen < 0.98) appear(node, 160, 0, old.seen);
      // The scale of the whole list changed: every day finds its new length.
      figure.blocks.forEach((b, i) => {
        const from = old.blocks[i];
        if (from && Math.abs(from.box.w - b.box.w) > 1)
          ride(
            b,
            { ...from.box, x: from.box.x - ox, y: from.box.y - oy },
            from,
            figure.open,
            rtl,
            { along: wait, across: wait },
          );
      });
      continue;
    }
    if (figure.host === 'row' && old.host === 'row' && unfolding) {
      pushed = old.box.y + old.box.h - box.y - box.h - by;
      unfold(figure, old, was.copies.get(figure.id), rtl, was.midway, by);
      continue;
    }
    if (figure.host === 'row') {
      // Back from the comparison: its day on the table becomes its place in the list again. It travels as one body, over the others.
      const [from, to] = [
        old.blocks[0]?.box ?? old.box,
        figure.blocks[0]?.box ?? box,
      ];
      const dy = from.y + from.h / 2 - by - (to.y + to.h / 2);
      const going = run(
        node,
        [{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
        pace,
      );
      solid(node, going, 'flying', pace.duration * 0.62);
      figure.blocks.forEach((b, i) => {
        const at = old.blocks[i];
        if (at)
          ride(
            b,
            { ...at.box, y: b.box.y + (b.box.h - at.box.h) / 2 },
            at,
            false,
            rtl,
          );
      });
      for (const words of node.querySelectorAll(
        '[data-part=mark], .d3-name, .d3-nums, .d3-fold',
      ))
        appear(words, 200, 40);
      continue;
    }
    // In the comparison. The card is one body: what is written on it stays on it.
    const card = { ...old.box, y: old.box.y - by };
    const inCard = figure.blocks.some((b) => node.contains(b.node));
    if (old.host === 'row') {
      // It rises out of the row it was, straight up, and lands on its side of the table.
      const dy = card.y - box.y;
      run(
        node,
        [
          { transform: `translateY(${dy}px)`, zIndex: 9 },
          { transform: 'none', zIndex: 9 },
        ],
        pace,
      );
      for (const words of node.querySelectorAll(
        '[data-part=mark], h3, small, p',
      ))
        appear(words, 200, 50);
      figure.blocks.forEach((b, i) => {
        const at = old.blocks[i];
        if (at)
          ride(
            b,
            { ...at.box, y: at.box.y - by - (node.contains(b.node) ? dy : 0) },
            at,
            false,
            rtl,
          );
      });
      for (const n of figure.also)
        run(n, [{ zIndex: 10 }, { zIndex: 10 }], pace);
      const copy = was.copies.get(figure.id);
      if (copy) {
        copy.dataset.parting = '';
        release(root, copy, old.box, 130, now.page);
      }
      continue;
    }
    if (old.host[5] !== figure.host[5]) {
      // Trading places: one passes over, the other under, so that two names are never on one line.
      const [dx, dy] = [card.x - box.x, card.y - box.y];
      const over = figure.host[5] === 'a';
      const lift = over ? -16 : 16;
      run(
        node,
        [0, 0.25, 0.5, 0.75, 1].map((k) => ({
          offset: k,
          zIndex: over ? 10 : 8,
          transform: `translate(${dx * (1 - k)}px, ${dy * (1 - k) + Math.sin(Math.PI * k) * lift}px) scale(${1 + Math.sin(Math.PI * k) * (over ? 0.02 : -0.04)})`,
        })),
        pace,
      );
    } else if (!inCard) reshape(node, card, box);
    else
      run(
        node,
        [
          { transform: `translate(${card.x - box.x}px, ${card.y - box.y}px)` },
          { transform: 'none' },
        ],
        pace,
      );
    figure.blocks.forEach((b, i) => {
      const at = old.blocks[i];
      if (at) ride(b, { ...at.box, y: at.box.y - by }, at, false, rtl);
    });
  }
  for (const [name, box] of now.items) {
    const old = was.items.get(name);
    const node = root.querySelector<HTMLElement>(
      `[data-item="${CSS.escape(name)}"]`,
    )!;
    const y = old ? old.y - box.y - carry(node) : 0;
    if (old && Math.abs(y) > 0.5)
      run(
        node,
        [{ transform: `translateY(${y}px)` }, { transform: 'none' }],
        pace,
        wait,
      );
    else if (!old) appear(node, 220, 60 + wait);
  }
  for (const [name, box] of now.boards) {
    const old = was.boards.get(name);
    const node = root.querySelector<HTMLElement>(
      `[data-board="${CSS.escape(name)}"]`,
    )!;
    if (old && (Math.abs(old.h - box.h) > 1 || Math.abs(old.y - box.y) > 1)) {
      const y = own.get(name) ?? 0;
      run(
        node,
        [
          { blockSize: `${old.h}px`, transform: `translateY(${y}px)` },
          { blockSize: `${box.h}px`, transform: 'none' },
        ],
        pace,
        wait,
      );
    } else if (!old && name === 'compare') {
      // The table is rolled out exactly as fast as the list makes room for it, so neither ever covers the other's words.
      const paper = getComputedStyle(node).backgroundColor;
      const rolled = {
        backgroundColor: 'transparent',
        backgroundImage: `linear-gradient(${paper}, ${paper})`,
        backgroundRepeat: 'no-repeat',
      };
      run(
        node,
        [
          { ...rolled, backgroundSize: '100% 0px', boxShadow: 'none' },
          { ...rolled, backgroundSize: '100% 100%' },
        ],
        pace,
      );
      appear(node.querySelector('header')!, 200, 160);
    } else if (!old && was.boards.size) appear(node, 240);
  }
  const table = was.copies.get('compare');
  if (table && !now.boards.has('compare')) {
    // The table folds up under the list that takes its place back. Its two days have already left it.
    const box = was.boards.get('compare')!;
    table.dataset.folding = '';
    release(root, table, box, 240, now.page);
    table.animate([{ height: `${box.h}px` }, { height: '40px' }], pace);
  }
  // What is no longer an answer leaves where it stood, before the rest moves.
  leaving.push(
    ...gone.slice(0, 14).map((f) => ({ copy: still(f.node), box: f.box })),
  );
  if (leaving.length) {
    // They leave from inside their board, under the plans that are moving over them.
    // A board starts from where it was, so that is where its place is known without asking the page again.
    const boards = [...root.querySelectorAll<HTMLElement>('.d3-board')].map(
      (node) => {
        const name = node.dataset.board!;
        return { node, at: was.boards.get(name) ?? now.boards.get(name)! };
      },
    );
    for (const { copy, box } of leaving) {
      const home = boards.find(
        ({ at }) => box.y >= at.y - 4 && box.y < at.y + at.h,
      ) ?? { node: root, at: now.page };
      release(home.node, copy, box, 110, home.at);
    }
  }
  if (turned) {
    before.slice(0, after.length).forEach((f) => {
      const words = still(f.node);
      words.dataset.words = '';
      release(root, words, f.box, 120, now.page);
    });
  }
}

/** Opening, a bar drops first and then widens; closing, it shortens first and then rises. The meals go one after the other. */
const bendOf = (open: boolean, i: number): Bend =>
  open
    ? { along: 46 + i * 10, across: i * 10 }
    : { along: i * 6, across: 74 + i * 6 };
/** A plan opens or closes in its own place. Everything is measured from the plan itself: the ones above it may be moving too. */
function unfold(
  figure: Figure,
  old: Figure,
  copy: HTMLElement | undefined,
  rtl: boolean,
  midway: boolean,
  by: number,
) {
  const { node, box, open } = figure;
  const inside = (b: Box): Box => ({ ...b, y: b.y - old.box.y + box.y });
  // Its place in the list has its final size at once and the margin makes up the difference, so the plans under it slide without being laid out again.
  const after = open ? 6 : 0;
  const as = { overflow: 'clip', zIndex: open ? 4 : 3 };
  run(
    node,
    [
      {
        ...as,
        blockSize: `${old.box.h}px`,
        marginBlockEnd: `${after + box.h - old.box.h}px`,
        transform: `translateY(${old.box.y - box.y - by}px)`,
      },
      {
        ...as,
        blockSize: `${box.h}px`,
        marginBlockEnd: `${after}px`,
        transform: 'none',
      },
    ],
    pace,
  );
  for (const [name, part] of figure.parts) {
    const from = old.parts.get(name);
    if (from) travel(part.node, inside(from.box), part.box);
  }
  figure.blocks.forEach((b, i) => {
    const from = old.blocks[i];
    if (from) ride(b, inside(from.box), from, open, rtl, bendOf(open, i));
  });
  if (open || !copy) return;
  // Closing: the box shuts over its food. The words on the lids stay on the lids until they are bars again.
  const words = copy.cloneNode(true) as HTMLElement;
  copy.dataset.leaving = '';
  words.dataset.lids = '';
  const [x, w] = [old.box.x - box.x, old.box.w];
  for (const [layer, frames, duration] of [
    [copy, [{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }], 300],
    [
      words,
      [{ opacity: 1 }, { opacity: 1, offset: 0.12 }, { opacity: 0 }],
      140,
    ],
  ] as const) {
    Object.assign(layer.style, {
      position: 'absolute',
      left: `${x}px`,
      top: '0',
      right: 'auto',
      width: `${w}px`,
      height: `${old.box.h}px`,
      margin: '0',
      pointerEvents: 'none',
      overflow: 'hidden',
    });
    node.append(layer);
    const go = layer.animate([...frames], {
      duration,
      easing: 'linear',
      fill: 'forwards',
    });
    go.onfinish = go.oncancel = () => layer.remove();
  }
  copy.animate([{ height: `${old.box.h}px` }, { height: `${box.h}px` }], pace);
  // Its lids may still be on their way open; then each one starts from where it really is.
  const layer = midway ? boxOf(words) : old.box;
  const lids = [...words.querySelectorAll<HTMLElement>('.d3-lid')].map(
    (lid, i) => ({
      lid,
      at: midway ? boxOf(lid) : (old.blocks[i]?.box ?? old.box),
    }),
  );
  lids.forEach(({ lid, at }, i) => {
    const [from, to] = [old.blocks[i]?.box, figure.blocks[i]?.box];
    if (!from || !to) return;
    const side = (b: Box) => (rtl ? b.x + b.w : b.x);
    const rest = at.y - layer.y;
    const bend = bendOf(false, i);
    lid.animate(
      [
        {
          transform: `translateX(${side(from) - side(at)}px)`,
          width: `${from.w}px`,
        },
        {
          transform: `translateX(${side(to) - side(at)}px)`,
          width: `${to.w}px`,
        },
      ],
      { ...pace, delay: bend.along, fill: 'backwards' },
    );
    lid.animate(
      [
        { translate: `0 ${from.y - old.box.y - rest}px` },
        { translate: `0 ${to.y - box.y - rest}px` },
      ],
      { ...pace, delay: bend.across, fill: 'backwards' },
    );
  });
}

/** Takes the picture before React touches the page and plays the difference right after. Only a class can do the first half. */
export class Choreography extends Component<{
  sign: string;
  why: Why;
  root: RefObject<HTMLElement | null>;
  children?: ReactNode;
}> {
  override getSnapshotBeforeUpdate(
    prev: Readonly<{ sign: string }>,
  ): Photo | null {
    return prev.sign !== this.props.sign && this.props.root.current
      ? photograph(this.props.root.current, true)
      : null;
  }
  override componentDidUpdate(
    _prev: unknown,
    _state: unknown,
    was: Photo | null,
  ) {
    if (was && this.props.root.current)
      play(this.props.root.current, was, this.props.why);
  }
  override render() {
    return this.props.children ?? null;
  }
}

/** What marks the chosen one travels to the next chosen one. */
export function slide(
  mark: HTMLElement,
  from: { x: number; y: number; w: number; h: number },
  to: { x: number; y: number; w: number; h: number },
) {
  mark.animate(
    [
      {
        transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)`,
        width: `${from.w}px`,
        height: `${from.h}px`,
      },
      { transform: 'none', width: `${to.w}px`, height: `${to.h}px` },
    ],
    SNAP,
  );
}
