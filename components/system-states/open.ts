import { cubicBezier } from 'framer-motion';

/**
 * The page is there again. It stands ready and usable from its first frame; what was here before lies over it as a copy
 * and gives way. The door rolls up and the page is seen through it; then one goes in: the copy comes nearer, round the
 * door, and is gone. Nothing of the page itself is moved, cut or covered by a frame of its own.
 */
const ROLL = cubicBezier(0.4, 0, 0.2, 1);
const NEAR = cubicBezier(0.5, 0, 0.3, 1);

export type Way = 'door' | 'strip' | 'plain';
const MS: Record<Way, number> = { door: 860, strip: 620, plain: 200 };
const HOLE = { door: '[data-inside]', strip: '[data-strip]' } as const;
export type Opening = {
  way: Way;
  copy: HTMLElement;
  box: DOMRect;
  hole: DOMRect | null;
};

const ground = (from: Element | null) => {
  for (let e = from; e; e = e.parentElement) {
    const c = getComputedStyle(e).backgroundColor;
    if (c && c !== 'transparent' && !/, 0\)$|\/ 0\)$/.test(c)) return c;
  }
  return 'Canvas';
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
    background: ground(page),
  });
  return { way, copy, box, hole };
}

export function open({ way, copy, box, hole }: Opening) {
  /* It comes nearer only inside its own place: the menu beside it is never covered. */
  const frame = document.createElement('div');
  frame.className = 'sy-leaving-frame';
  Object.assign(frame.style, {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
  });
  frame.append(copy);
  document.documentElement.append(frame);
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
  const words = [
    ...copy.querySelectorAll<HTMLElement>('.sy-stack > :not(.sy-art), .sy-top'),
  ];
  const at = (t: number) => {
    if (!hole) return void (copy.style.opacity = String(1 - t));
    const rolled = way === 'door' ? mix(from, full, ROLL(part(t, 0, 0.5))) : 0;
    roll?.setAttribute('transform', `translate(0 ${-rolled})`);
    /* Through the door only as far as it is up. */
    const lift =
      way === 'door' ? Math.min(1, rolled / (full - 4)) : part(t, 0, 0.3);
    const l = hole.left - box.left;
    const b = hole.bottom - box.top;
    copy.style.clipPath = `path(evenodd, "M0 0H${box.width}V${box.height}H0ZM${l} ${b - hole.height * lift}H${l + hole.width}V${b}H${l}Z")`;
    /* The old words are gone before anything of the page shows beside them. */
    const said = String(1 - part(t, way === 'door' ? 0.14 : 0, 0.4));
    for (const x of words) x.style.opacity = said;
    const p = part(t, way === 'door' ? 0.4 : 0.32, 1);
    copy.style.transform = `scale(${1 + 1.6 * NEAR(p)})`;
    copy.style.opacity = String(1 - ROLL(part(p, 0.1, 0.9)));
  };
  at(0);
  /* Building the page takes the time it takes. The movement begins with the first frame after that. */
  let began = 0;
  const step = (now: number) => {
    began ||= now;
    const t = Math.min(1, (now - began) / MS[way]);
    at(t);
    if (t < 1) return void requestAnimationFrame(step);
    frame.remove();
  };
  requestAnimationFrame(() => requestAnimationFrame(step));
}
