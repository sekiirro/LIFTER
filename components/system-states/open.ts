import { cubicBezier } from 'framer-motion';

/**
 * Access is back: the page comes through the drawing. The state is already gone and the page is real and usable from its
 * first frame; this only uncovers it, through the rolled up door or out of the pass's own strip.
 */
const MS = 760;
const ROLL = cubicBezier(0.4, 0, 0.2, 1);
const GROW = cubicBezier(0.7, 0, 0.15, 1);

export type Way = 'door' | 'strip';
export type Opening = {
  way: Way;
  /** Where the page is first seen, on the screen. */
  hole: DOMRect;
  art: HTMLElement;
  host: Element;
};
const HOLE: Record<Way, string> = {
  door: '[data-inside]',
  strip: '[data-strip]',
};

/** Taken while the drawing still stands. `host` is what holds the page now and will hold the next one. */
export function takeOpening(
  way: Way,
  form: HTMLElement,
  inside = '',
): Opening | null {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const hole = form.querySelector(`${inside} ${HOLE[way]}`.trim());
  if (!hole) return null;
  const host =
    form.closest('[data-state-page]')?.closest('#po-content') ?? document.body;
  const box = form.getBoundingClientRect();
  const art = form.cloneNode(true) as HTMLElement;
  /* The copy leaves the page's own scope, so it takes its size and colours along. */
  const css = getComputedStyle(form);
  for (const name of ['--k', '--tint-1', '--tint-2'])
    art.style.setProperty(name, css.getPropertyValue(name));
  for (const x of art.querySelectorAll('.sy-shade, .sy-deeper')) x.remove();
  const door = art.querySelector<SVGElement>(`${inside} ${HOLE[way]}`.trim());
  if (door && way === 'door') door.style.opacity = '0';
  Object.assign(art.style, {
    position: 'absolute',
    margin: '0',
    left: `${box.left}px`,
    top: `${box.top}px`,
  });
  if (inside) art.dataset.through = inside;
  return { way, hole: hole.getBoundingClientRect(), art, host };
}

export function open({ way, hole, art, host }: Opening) {
  const page = host as HTMLElement;
  const to = page.getBoundingClientRect();
  /* Outside the body, which may be what is being uncovered; inside the page's own edges, so no menu is crossed. */
  const frame = document.createElement('div');
  const top = Math.max(0, to.top);
  frame.className = 'sy-leaving';
  frame.style.left = `${to.left}px`;
  frame.style.top = `${top}px`;
  frame.style.width = `${to.width}px`;
  art.style.left = `${parseFloat(art.style.left) - to.left}px`;
  art.style.top = `${parseFloat(art.style.top) - top}px`;
  frame.append(art);
  document.documentElement.append(frame);

  const roll = art.querySelector<SVGGElement>(
    `${art.dataset.through ?? ''} [data-roll]`.trim(),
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
  const at = (t: number) => {
    const rolled = way === 'door' ? ROLL(part(t, 0, 0.44)) : 1;
    const p = GROW(part(t, way === 'door' ? 0.3 : 0.12, 1));
    roll?.setAttribute('transform', `translate(0 ${-mix(from, full, rolled)})`);
    page.style.clipPath = `inset(${mix(hole.top - to.top, 0, p)}px ${mix(to.right - hole.right, 0, p)}px ${mix(to.bottom - hole.bottom, 0, p)}px ${mix(hole.left - to.left, 0, p)}px round ${way === 'strip' ? 6 * (1 - p) : 0}px)`;
    art.style.opacity = String(1 - part(p, 0.02, 0.3));
  };
  at(0);
  /* Building the page takes the time it takes. The movement begins with the first frame after that. */
  let began = 0;
  const step = (now: number) => {
    began ||= now;
    const t = Math.min(1, (now - began) / MS);
    at(t);
    if (t < 1 && page.isConnected) return void requestAnimationFrame(step);
    page.style.clipPath = '';
    frame.remove();
  };
  requestAnimationFrame(() => requestAnimationFrame(step));
}
