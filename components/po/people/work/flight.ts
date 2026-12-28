/**
 * Between the list and one coach two things are the same thing: the face, and the marks on their line. They travel from where they
 * stood to where they stand; everything round them fades. Words are never scaled.
 */
const GLIDE = 'cubic-bezier(0.32, 0.72, 0, 1)';
type Box = { x: number; y: number; w: number };
/** `x`, `y` of the face are its corner; of the marks, the start of their line. `h` is how high one check-in is drawn. */
export type Stand = { face: Box | null; plot: (Box & { h: number }) | null };
/** Where a lane or an open coach last stood on the screen, so the next one starts from there. */
export type Flight = {
  lanes?: Record<string, Stand>;
  hero?: { id: string; at: Stand };
};

const parts = (el: HTMLElement) => {
  const days = el.querySelector<HTMLElement>('.wk-days');
  return {
    face: el.querySelector<HTMLElement>('.wk-face'),
    days,
    cols: days?.querySelector<HTMLElement>('.wk-cols') ?? null,
  };
};
export function standOf(el: HTMLElement): Stand {
  const { face, days, cols } = parts(el),
    f = face?.getBoundingClientRect(),
    p = cols?.getBoundingClientRect();
  return {
    face: f?.width ? { x: f.left, y: f.top, w: f.width } : null,
    plot:
      p?.width && days
        ? {
            x: p.left,
            y: p.bottom,
            w: p.width,
            h:
              Number.parseFloat(
                days.style.getPropertyValue(
                  days.dataset.lens === 'months' ? '--tall' : '--u',
                ),
              ) || 1,
          }
        : null,
  };
}
const seen = (y: number) => y > -40 && y < window.innerHeight + 40;
/** The light comes with the face, not before it. */
export const dawn = (el: HTMLElement) => {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    el.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 350,
      easing: 'ease-in',
      pseudoElement: '::before',
    });
};
/** Moves the two of them, and fades in whatever else is new. */
export function travel(
  el: HTMLElement,
  from: Stand | undefined,
  round: Iterable<Element>,
  ms: number,
) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const x of round)
    x.animate([{ opacity: 0.25 }, { opacity: 1 }], {
      duration: 150,
      easing: 'ease-out',
    });
  if (!from) return;
  const to = standOf(el),
    { face, cols } = parts(el);
  if (face && from.face && to.face && seen(from.face.y) && seen(to.face.y))
    face.animate(
      [
        {
          transformOrigin: '0 0',
          transform: `translate(${from.face.x - to.face.x}px, ${from.face.y - to.face.y}px) scale(${from.face.w / to.face.w})`,
          zIndex: 3,
        },
        { transformOrigin: '0 0', transform: 'none', zIndex: 3 },
      ],
      { duration: ms, easing: GLIDE },
    );
  if (cols && from.plot && to.plot && seen(from.plot.y) && seen(to.plot.y)) {
    cols.animate(
      [
        {
          transformOrigin: '0 100%',
          transform: `translate(${from.plot.x - to.plot.x}px, ${from.plot.y - to.plot.y}px) scale(${from.plot.w / to.plot.w}, ${from.plot.h / to.plot.h})`,
        },
        { transformOrigin: '0 100%', transform: 'none' },
      ],
      { duration: ms, easing: GLIDE },
    );
    cols
      .querySelectorAll('.wk-peak')
      .forEach((x) =>
        x.animate(
          [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }],
          { duration: ms },
        ),
      );
  }
}
/** The light of the selected lane: behind the face, then along that person's line, gone within the first third of the marks. */
export function light(el: HTMLElement) {
  const box = el.getBoundingClientRect(),
    id = el.querySelector('.wk-id')!.getBoundingClientRect(),
    at = standOf(el),
    rtl = getComputedStyle(el).direction === 'rtl' ? -1 : 1;
  if (!at.face) return;
  const x = at.face.x + at.face.w / 2 - box.left,
    y = at.face.y + at.face.w * 0.62 - box.top,
    beside =
      at.plot &&
      at.plot.y > id.top &&
      el.querySelector('.wk-chart')!.getBoundingClientRect().top < id.bottom,
    end = beside
      ? (rtl > 0
          ? at.plot!.x + at.plot!.w / 3
          : at.plot!.x + (at.plot!.w * 2) / 3) - box.left
      : x + rtl * 230,
    line = beside ? at.plot!.y - box.top - 26 : y;
  for (const [k, v] of [
    ['--fx', x],
    ['--fy', y],
    ['--tx', (x + end) / 2],
    ['--ty', line],
    ['--tr', Math.abs(end - x) / 2],
  ] as const)
    el.style.setProperty(k, `${Math.round(v)}px`);
}
