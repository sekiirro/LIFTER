/**
 * How this page moves.
 * 1. A question is one object. Its drawing travels between the list, the form, the send and the answers; it never
 *    leaves the screen to come back as something else.
 * 2. What opens grows out of the thing it belongs to.
 * 3. Everything starts from where it is now, so a change of mind halfway is a turn, not a jump.
 */
import type { Transition } from 'motion/react';

export const OUT = [0.23, 1, 0.32, 1] as const;
export const travel: Transition = {
  type: 'spring',
  visualDuration: 0.34,
  bounce: 0,
};
export const settle: Transition = {
  type: 'spring',
  visualDuration: 0.3,
  bounce: 0.14,
};
export const follow: Transition = {
  type: 'spring',
  stiffness: 640,
  damping: 46,
  mass: 0.7,
};
export const unfold: Transition = {
  type: 'spring',
  visualDuration: 0.36,
  bounce: 0,
};
export const leave: Transition = { duration: 0.12, ease: OUT };

/* ── one page becoming the next ── */
type Was = { rect: DOMRect; font: number };
let from: {
  drawings: Map<string, DOMRect>;
  titles: Map<string, Was>;
  surfaces: Map<string, DOMRect>;
  page: { still: HTMLElement; rect: DOMRect } | null;
} | null = null;
let left = 0;
const calm = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const near = (r: DOMRect) =>
  r.width > 0 && r.bottom > -40 && r.top < innerHeight + 40;

/**
 * Remember where everything that will travel is, mid-flight positions included. Call just before the page changes.
 * When a whole page is left behind, a still of it stays a moment, so what surrounds the traveller steps back instead of
 * vanishing.
 */
export function depart(away = false) {
  // A still that is leaving is not the page. Read what is really there, then let it go.
  const root: ParentNode =
    document.querySelector('main.fr-page:not([aria-hidden])') ?? document;
  from = {
    drawings: new Map(),
    titles: new Map(),
    surfaces: new Map(),
    page: away && !calm() ? still() : null,
  };
  left = performance.now();
  for (const el of root.querySelectorAll<HTMLElement>('[data-g]')) {
    const r = el.getBoundingClientRect();
    if (!near(r)) continue;
    // Several of the same kind stand behind one drawing; each of them leaves from there.
    for (const id of (el.dataset.gs ?? el.dataset.g!).split(' '))
      from.drawings.set(id, r);
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-t]')) {
    const r = el.getBoundingClientRect();
    if (near(r))
      from.titles.set(el.dataset.t!, {
        rect: r,
        font:
          parseFloat(getComputedStyle(el).fontSize) *
          (el.offsetHeight ? r.height / el.offsetHeight : 1),
      });
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-surface]')) {
    const r = seen(el);
    if (near(r)) from.surfaces.set(el.dataset.surface!, r);
  }
  gone?.();
}
/** How much of a surface is on screen: one still opening is only as large as it has become. */
function seen(el: HTMLElement): DOMRect {
  const r = el.getBoundingClientRect(),
    m = /^inset\((.*?)(?: round .*)?\)$/.exec(getComputedStyle(el).clipPath);
  if (!m) return r;
  const [t = 0, e = t, b = t, s = e] = m[1]!
    .trim()
    .split(/\s+/)
    .map((x) => Math.max(0, parseFloat(x) || 0));
  return new DOMRect(r.left + s, r.top + t, r.width - s - e, r.height - t - b);
}
let gone: (() => void) | null = null;
function still() {
  const page = document.querySelector<HTMLElement>(
    'main.fr-page:not([aria-hidden])',
  );
  if (!page) return null;
  const copy = page.cloneNode(true) as HTMLElement,
    typed = page.querySelectorAll('textarea');
  copy.querySelectorAll('textarea').forEach((t, i) => {
    t.value = typed[i]!.value;
  });
  // What was still fading in leaves from the strength it had reached.
  const faint = [
    ...page.querySelectorAll<HTMLElement>('[data-calm], .fr-ed-back'),
  ].map((el) => getComputedStyle(el).opacity);
  copy
    .querySelectorAll<HTMLElement>('[data-calm], .fr-ed-back')
    .forEach((el, i) => {
      if (faint[i] !== '1') el.style.opacity = faint[i]!;
    });
  copy.querySelectorAll('[id]').forEach((el) => {
    if (!el.closest('defs')) el.removeAttribute('id');
  });
  copy.removeAttribute('data-tour');
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  return { still: copy, rect: page.getBoundingClientRect() };
}
/** The page that was here, behind the one that is. What travels has already left it. */
function stepBack(
  page: HTMLElement,
  was: NonNullable<NonNullable<typeof from>['page']>,
  taken: (el: HTMLElement) => boolean,
) {
  const { still: copy, rect } = was,
    seat = page.parentElement;
  if (!seat) return;
  for (const el of copy.querySelectorAll<HTMLElement>(
    '[data-g], [data-t], [data-surface]',
  ))
    if (taken(el)) el.style.visibility = 'hidden';
  Object.assign(copy.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    margin: '0',
    zIndex: '0',
    inlineSize: `${rect.width}px`,
    blockSize: `${Math.min(rect.height, innerHeight - rect.top)}px`,
    overflow: 'hidden',
    pointerEvents: 'none',
  });
  seat.insertBefore(copy, page);
  const at = copy.getBoundingClientRect();
  copy.style.top = `${rect.top - at.top}px`;
  copy.style.left = `${rect.left - at.left}px`;
  page.style.zIndex = '1';
  const done = () => {
    copy.remove();
    page.style.zIndex = '';
    if (gone === done) gone = null;
  };
  gone = done;
  const fade = copy.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 150,
    easing: 'cubic-bezier(0.4, 0, 0.6, 1)',
    fill: 'forwards',
  });
  fade.onfinish = done;
  fade.oncancel = done;
}
/** The way back is the way in, reversed: the sheet draws in to its row, and its words leave first. */
function drawIn(
  page: HTMLElement,
  row: HTMLElement,
  a: DOMRect,
  words: HTMLElement | null,
) {
  const seat = page.getBoundingClientRect(),
    b = row.getBoundingClientRect(),
    plate = document.createElement('div');
  const top = Math.max(a.top, -20),
    height = Math.min(a.bottom, innerHeight + 20) - top;
  if (height <= 0) return;
  plate.className = 'fr-mv-plate';
  plate.setAttribute('aria-hidden', 'true');
  Object.assign(plate.style, {
    top: `${top - seat.top}px`,
    left: `${a.left - seat.left}px`,
    inlineSize: `${a.width}px`,
    blockSize: `${height}px`,
  });
  if (words) {
    words.style.visibility = 'visible';
    words.removeAttribute('data-surface');
    words.style.marginBlockStart = `${a.top - top}px`;
    plate.append(words);
    words.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 110,
      easing: 'linear',
      fill: 'forwards',
    });
  }
  page.append(plate);
  row.style.zIndex = '5';
  // The plate can be narrower than the row it returns to; it lands as much of it as it covers.
  const end = `inset(${Math.max(0, b.top - top)}px ${Math.max(0, a.right - b.right)}px ${Math.max(0, top + height - b.bottom)}px ${Math.max(0, b.left - a.left)}px round 16px)`;
  plate.animate(
    [{ clipPath: 'inset(0px 0px 0px 0px round 24px)' }, { clipPath: end }],
    { duration: 340, easing: EASE, fill: 'forwards' },
  );
  const last = plate.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 120,
    delay: 260,
    fill: 'forwards',
  });
  const done = () => {
    plate.remove();
    row.style.zIndex = '';
  };
  last.onfinish = done;
  last.oncancel = done;
}
const EASE = 'cubic-bezier(0.3, 0.05, 0.1, 1)';
/**
 * Bring it all to its new place: the name grows into the heading, the row opens into the page, the string bends into a
 * column, and each question's words come out from behind its drawing while it is still arriving.
 */
export function arrive(root: HTMLElement) {
  const was = from;
  from = null;
  if (!was || performance.now() - left > 900 || calm()) return 0;
  const rtl = getComputedStyle(document.documentElement).direction === 'rtl';
  if (was.page) {
    const here = (name: 'g' | 't') =>
      new Set(
        [...root.querySelectorAll<HTMLElement>(`[data-${name}]`)].map(
          (el) => el.dataset[name]!,
        ),
      );
    const drawings = here('g'),
      titles = here('t');
    const grows = new Set(
      [...root.querySelectorAll<HTMLElement>('[data-surface]')]
        .filter((el) => {
          const a = was.surfaces.get(el.dataset.surface!);
          return a && el.getBoundingClientRect().height > a.height;
        })
        .map((el) => el.dataset.surface!),
    );
    const back = [...root.querySelectorAll<HTMLElement>('[data-surface]')].find(
      (el) =>
        was.surfaces.has(el.dataset.surface!) &&
        !grows.has(el.dataset.surface!),
    );
    stepBack(root, was.page, (el) =>
      el.dataset.g
        ? drawings.has(el.dataset.g)
        : el.dataset.t
          ? titles.has(el.dataset.t)
          : grows.has(el.dataset.surface!) ||
            el.dataset.surface === back?.dataset.surface,
    );
    // Its words leave on a copy, so the page behind keeps its shape.
    const words = back
      ? ((was.page.still
          .querySelector(
            `[data-surface="${CSS.escape(back.dataset.surface!)}"]`,
          )
          ?.cloneNode(true) as HTMLElement | undefined) ?? null)
      : null;
    if (back)
      drawIn(root, back, was.surfaces.get(back.dataset.surface!)!, words);
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-t]')) {
    const a = was.titles.get(el.dataset.t!);
    if (!a) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 180,
        delay: 70,
        fill: 'backwards',
        easing: 'linear',
      });
      continue;
    }
    const b = el.getBoundingClientRect(),
      k = a.font / parseFloat(getComputedStyle(el).fontSize);
    const dx = rtl ? a.rect.right - b.right : a.rect.left - b.left,
      line = Math.min(b.height, a.rect.height / k);
    el.style.transformOrigin = rtl ? '100% 0' : '0 0';
    // Nothing passes in front of the name on its way up.
    el.closest('.fr-ed-head')?.animate([{ zIndex: 20 }, { zIndex: 20 }], {
      duration: 400,
    });
    el.animate(
      [
        {
          transform: `translate(${dx}px, ${a.rect.top + a.rect.height / 2 - (b.top + (line * k) / 2)}px) scale(${k})`,
        },
        { transform: 'none' },
      ],
      { duration: 400, easing: EASE },
    );
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-surface]')) {
    const a = was.surfaces.get(el.dataset.surface!);
    if (!a) continue;
    const b = el.getBoundingClientRect();
    if (b.height > a.height)
      el.animate(
        [
          {
            clipPath: `inset(${Math.max(0, a.top - b.top)}px ${Math.max(0, b.right - a.right)}px ${Math.max(0, b.bottom - a.bottom)}px ${Math.max(0, a.left - b.left)}px round 16px)`,
          },
          { clipPath: 'inset(0px 0px 0px 0px round 24px)' },
        ],
        { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    else
      el.animate(
        [
          { backgroundColor: 'transparent' },
          {
            backgroundColor:
              'color-mix(in srgb, var(--tint-fill) 7%, var(--card))',
          },
          { backgroundColor: 'transparent' },
        ],
        { duration: 900, delay: 260, easing: 'ease-out' },
      );
  }
  const seen = [...root.querySelectorAll<HTMLElement>('[data-g]')]
    .map((el) => ({
      el,
      a: was.drawings.get(el.dataset.g!),
      b: el.getBoundingClientRect(),
    }))
    .filter((x) => x.b.width && x.b.top < innerHeight + 60);
  let n = 0;
  for (const { el, a, b } of seen) {
    const wait = Math.min(n, 12) * 11;
    if (a) {
      const dx = a.left + a.width / 2 - (b.left + b.width / 2),
        dy = a.top + a.height / 2 - (b.top + b.height / 2),
        k = a.width / b.width;
      // One curve, one landing: sideways first, then into line, and it stops where it belongs.
      const path = Array.from({ length: 13 }, (_, i) => {
        const t = i / 12,
          x = 1 - (1 - t) ** 2.6,
          y = t * t * (3 - 2 * t);
        return {
          transform: `translate(${dx * (1 - x)}px, ${dy * (1 - y)}px) scale(${k + (1 - k) * t})`,
        };
      });
      el.animate(path, {
        duration: 440,
        delay: wait,
        fill: 'backwards',
        easing: 'cubic-bezier(0.25, 0.4, 0.2, 1)',
      });
      n += 1;
    } else
      el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 180,
        delay: 160,
        fill: 'backwards',
      });
    el.closest('.fr-ln')
      ?.querySelector<HTMLElement>('.fr-ln-words')
      ?.animate(
        [
          { opacity: 0, transform: `translateX(${rtl ? 16 : -16}px)` },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: 260,
          delay: 110 + wait,
          fill: 'backwards',
          easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
        },
      );
  }
  for (const el of root.querySelectorAll<HTMLElement>('.fr-lb-list'))
    el.animate(
      [{ backgroundColor: 'transparent', boxShadow: '0 0 0 transparent' }, {}],
      { duration: 220, easing: 'ease-out' },
    );
  for (const el of root.querySelectorAll<HTMLElement>(
    '[data-calm], .fr-ed-back',
  ))
    el.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 180,
      delay: Number(el.dataset.calm ?? 170),
      fill: 'backwards',
      easing: 'linear',
    });
  return n;
}
