import { cubicBezier } from 'framer-motion';

/**
 * The page comes back through the mark. The state is already gone and the page is real and usable from its first frame;
 * this only uncovers it from where the light was: between the bars, inside the ring, out of the card.
 */
const MS = 620;
const EASE = cubicBezier(0.77, 0, 0.175, 1);

export type Way = 'ring' | 'bars' | 'card';
export type Opening = {
  way: Way;
  box: DOMRect;
  art: HTMLElement;
  host: Element;
  /** How far the bars stand apart right now. */
  gap: number;
};

/** Taken while the mark still stands. `host` is what holds the page now and will hold the next one. */
export function takeOpening(way: Way, form: HTMLElement): Opening | null {
  const page = form.closest('[data-state-page]');
  const host = page?.closest('#po-content') ?? document.body;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const box = form.getBoundingClientRect();
  const art = form.cloneNode(true) as HTMLElement;
  /* The copy leaves the page's own scope, so it takes its sizes and colours along. */
  const scope = document.createElement('div');
  const css = getComputedStyle(form);
  for (const name of ['--m', '--hot', '--mid', '--deep', '--slab'])
    scope.style.setProperty(name, css.getPropertyValue(name));
  scope.className = 'sy-leaving';
  scope.setAttribute('aria-hidden', 'true');
  Object.assign(scope.style, {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
  });
  art.dataset.state = 'leaving';
  scope.append(art);
  /* The closing piece goes on where the light is, so the ring is whole and not patched. */
  const [run, patch] = [form, art].map((x) =>
    x.querySelectorAll<HTMLElement>('.sy-ring-light'),
  );
  if (run?.[0] && patch?.[0] && patch[1]) {
    const now = getComputedStyle(run[0]).transform;
    patch[0].style.transform = now;
    patch[1].style.transform = now;
  }
  const [one, two] = [...form.querySelectorAll('[data-side]')].map((x) =>
    x.getBoundingClientRect(),
  );
  return {
    way,
    box,
    art: scope,
    host,
    gap: one && two ? two.left - one.right : 0,
  };
}

export function open({ way, box, art, host, gap }: Opening) {
  const page = host as HTMLElement;
  const to = page.getBoundingClientRect();
  /* Outside the body, which may be what is being uncovered; inside the page's own edges, so no menu is crossed. */
  const frame = document.createElement('div');
  const top = Math.max(0, to.top);
  frame.className = 'sy-leaving-frame';
  frame.style.left = `${to.left}px`;
  frame.style.top = `${top}px`;
  frame.style.width = `${to.width}px`;
  art.style.left = `${box.left - to.left}px`;
  art.style.top = `${box.top - top}px`;
  frame.append(art);
  document.documentElement.append(frame);

  const x = box.left + box.width / 2 - to.left;
  const y = box.top + box.height / 2 - to.top;
  const half = box.height / 2;
  /* Where the copy's bars stand by themselves (states.css: 1.3 wide, two of 0.47). */
  const rest = (box.width * 0.36) / 1.3;
  const mix = (a: number, b: number, p: number) => a + (b - a) * p;
  const bars = art.querySelectorAll<HTMLElement>('[data-side]');
  /* The edge of the page and the edge of the mark are one edge, so both are set in the same frame. */
  const at = (p: number) => {
    if (way === 'ring') {
      const r = half * 0.65;
      const far = Math.hypot(
        Math.max(x, to.width - x),
        Math.max(y, innerHeight - to.top - y),
      );
      const now = mix(r, far, p);
      page.style.clipPath = `circle(${now}px at ${x}px ${y}px)`;
      art.style.transform = `scale(${now / r})`;
      art.style.opacity = String(Math.max(0, 1 - p * 2.6));
      return;
    }
    const w = way === 'bars' ? gap : box.width;
    const start = mix(x - w / 2, 0, p);
    const end = mix(to.width - x - w / 2, 0, p);
    page.style.clipPath = `inset(${mix(y - half, 0, p)}px ${end}px ${mix(to.height - y - half, 0, p)}px ${start}px round ${way === 'card' ? 28 * (1 - p) : 0}px)`;
    if (way === 'card') art.style.opacity = String(Math.max(0, 1 - p * 5));
    for (const bar of bars)
      bar.style.transform = `translateX(${bar.dataset.side === 'left' ? start - (x - rest / 2) : to.width - x - rest / 2 - end}px)`;
  };
  at(0);
  /* Building the page takes the time it takes. The movement begins with the first frame after that. */
  let began = 0;
  const step = (now: number) => {
    began ||= now;
    const t = Math.min(1, (now - began) / MS);
    at(EASE(t));
    if (t < 1 && page.isConnected) return void requestAnimationFrame(step);
    page.style.clipPath = '';
    frame.remove();
  };
  requestAnimationFrame(() => requestAnimationFrame(step));
}
