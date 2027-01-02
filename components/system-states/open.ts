import { cubicBezier } from 'framer-motion';

/**
 * The page is there again. It stands ready and usable from its first frame; what was here before lies over it as a copy
 * and gives way. The door rolls up and there is light behind it (or the pass's empty place is filled); then one goes in:
 * the copy comes nearer, round the door, and is gone. Only then does its ground clear, so no part of the drawing ever lies
 * over the page. The page itself is never moved, cut or shown in small.
 */
const ROLL = cubicBezier(0.4, 0, 0.2, 1);
const NEAR = cubicBezier(0.5, 0, 0.3, 1);

export type Way = 'door' | 'strip' | 'plain';
const MS: Record<Way, number> = { door: 800, strip: 720, plain: 240 };
/** Up to here the old state is still being looked at; from here on it is gone and its ground gives way to the page. */
const GONE: Record<Way, number> = { door: 0.62, strip: 0.6, plain: 0.42 };
const HOLE = { door: '[data-inside]', strip: '[data-strip]' } as const;
export type Opening = {
  way: Way;
  copy: HTMLElement;
  box: DOMRect;
  hole: DOMRect | null;
  ground: string;
};

const ground = (from: Element | null) => {
  for (let e = from; e; e = e.parentElement) {
    const c = getComputedStyle(e).backgroundColor;
    if (c && c !== 'transparent' && !/, 0\)$|\/ 0\)$/.test(c)) return c;
  }
  return 'var(--bg)';
};

/** Taken while the state still stands. `inside`: which part of the drawing the page comes through. */
export function takeOpening(
  way: Way,
  page: HTMLElement,
  inside = '',
): Opening | null {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const box = page.getBoundingClientRect();
  const at = way === 'plain' ? null : `${inside} ${HOLE[way]}`.trim();
  const hole = at
    ? (page.querySelector(at)?.getBoundingClientRect() ?? null)
    : null;
  if (at && !hole) return null;
  const copy = page.cloneNode(true) as HTMLElement;
  /* The copy leaves the page's own scope, so it takes the gym's colours along. */
  const css = getComputedStyle(page);
  for (const name of ['--c-mid', '--c-deep', '--c-lit'])
    copy.style.setProperty(name, css.getPropertyValue(name));
  copy.removeAttribute('data-state-page');
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  if (inside) copy.dataset.through = inside;
  for (const x of copy.querySelectorAll('[role=status], [id]:not(svg *)'))
    x.remove();
  copy.classList.add('sy-leaving');
  Object.assign(copy.style, {
    width: `${box.width}px`,
    height: `${box.height}px`,
    background: 'none',
  });
  return { way, copy, box, hole, ground: ground(page) };
}

/**
 * When the shutter is up, counted by the clock: a hidden tab draws no frames. Fetching begins here, so the page is on its
 * way while one goes in, and no empty place is left standing.
 */
export const UP = MS.door * 0.44;

/** `stay`: the page itself is being fetched anew. The old state leaves, and its ground stands until then. */
export function open(
  { way, copy, box, hole, ground: colour }: Opening,
  stay = false,
) {
  /* It comes nearer only inside its own place: the menu beside it is never covered. */
  const frame = document.createElement('div');
  frame.className = 'sy-leaving-frame';
  Object.assign(frame.style, {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
  });
  const floor = document.createElement('i');
  floor.style.background = colour;
  frame.append(floor, copy);
  document.documentElement.append(frame);
  /* Kept by the browser and shown again on Back: the page is itself then, without this over it. */
  if (stay) addEventListener('pageshow', () => frame.remove(), { once: true });
  const roll = copy.querySelector<SVGGElement>(
    `${copy.dataset.through ?? ''} [data-roll]`.trim(),
  );
  const full = Number(roll?.dataset.roll ?? 0) + 4;
  const from = -Number(
    /translate\(0 (-?[\d.]+)/.exec(
      roll?.getAttribute('transform') ?? '',
    )?.[1] ?? 0,
  );
  const mix = (a: number, b: number, p: number) => a + (b - a) * p;
  const part = (t: number, a: number, b: number) =>
    Math.min(1, Math.max(0, (t - a) / (b - a)));
  if (hole)
    copy.style.transformOrigin = `${hole.left + hole.width / 2 - box.left}px ${hole.top + hole.height / 2 - box.top}px`;
  const beside = [
    ...copy.querySelectorAll<HTMLElement | SVGElement>(
      `.sy-stack > :not(.sy-art), .sy-top, .sy-shade, [data-shut] ~ .sy-o, ${copy.dataset.through === '[data-shut]' ? '[data-door]' : '[data-shut]'}`,
    ),
  ];
  const strip =
    way === 'strip' ? copy.querySelector<SVGElement>(HOLE.strip) : null;
  /* While the page is still being fetched, going in takes that long too. */
  const gone = stay ? 1 : GONE[way];
  const at = (t: number) => {
    /* First everything that was here leaves, then the page shows. The two are never seen together. */
    /* It begins well visible, so that no empty moment stands between the two. */
    if (!stay && t >= gone)
      floor.style.opacity = String(0.65 * (1 - part(t, gone, 1)) ** 2);
    if (!hole) return void (copy.style.opacity = String(1 - part(t, 0, gone)));
    const rolled = way === 'door' ? mix(from, full, ROLL(part(t, 0, 0.44))) : 0;
    roll?.setAttribute('transform', `translate(0 ${-rolled})`);
    if (strip) strip.style.opacity = String(ROLL(part(t, 0, 0.3)));
    for (const x of beside) x.style.opacity = String(1 - part(t, 0.14, 0.36));
    copy.style.transform = `scale(${1 + 1.5 * NEAR(part(t, 0.32, gone + 0.08))})`;
    copy.style.opacity = String(1 - part(t, 0.42, gone));
  };
  at(0);
  /* Building the page takes the time it takes. The movement begins with the first frame after that. */
  let began = 0;
  const step = (now: number) => {
    began ||= now;
    const t = Math.min(1, (now - began) / MS[way]);
    at(t);
    if (t < 1) return void requestAnimationFrame(step);
    if (!stay) frame.remove();
  };
  requestAnimationFrame(() => requestAnimationFrame(step));
}
