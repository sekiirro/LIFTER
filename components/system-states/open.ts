/**
 * The page comes back through the mark. The state is already gone and the page is real and usable from its first frame;
 * this only uncovers it from where the light was: between the bars, inside the ring, out of the card.
 */
const MS = 620;
const EASE = 'cubic-bezier(0.77, 0, 0.175, 1)';

export type Way = 'ring' | 'bars' | 'card';
export type Opening = {
  way: Way;
  box: DOMRect;
  art: HTMLElement;
  host: Element;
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
  return { way, box, art: scope, host };
}

export function open({ way, box, art, host }: Opening) {
  const to = host.getBoundingClientRect();
  const timing = { duration: MS, easing: EASE, fill: 'both' } as const;
  /* Outside the body, which may be what is being uncovered; inside the page's own edges, so no menu is crossed. */
  const frame = document.createElement('div');
  frame.className = 'sy-leaving-frame';
  frame.style.left = `${to.left}px`;
  frame.style.top = `${Math.max(0, to.top)}px`;
  frame.style.width = `${to.width}px`;
  art.style.left = `${box.left - to.left}px`;
  art.style.top = `${box.top - Math.max(0, to.top)}px`;
  frame.append(art);
  document.documentElement.append(frame);
  const x = box.left + box.width / 2 - to.left;
  const y = box.top + box.height / 2 - to.top;
  let from: string, till: string;
  if (way === 'ring') {
    const r = (box.width / 2) * 0.65;
    const far = Math.hypot(
      Math.max(x, to.width - x),
      Math.max(y, innerHeight - y),
    );
    from = `circle(${r}px at ${x}px ${y}px)`;
    till = `circle(${far}px at ${x}px ${y}px)`;
    art.animate(
      [{ transform: 'none' }, { transform: `scale(${far / r})` }],
      timing,
    );
    art.animate(
      [{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }],
      {
        duration: MS * 0.72,
        fill: 'both',
      },
    );
  } else {
    const w = way === 'bars' ? box.width * 0.28 : box.width;
    const round = way === 'card' ? 28 : 0;
    from = `inset(${y - box.height / 2}px ${to.width - x - w / 2}px ${to.height - y - box.height / 2}px ${x - w / 2}px round ${round}px)`;
    till = 'inset(0px 0px 0px 0px round 0px)';
    if (way === 'card')
      art.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 260,
        fill: 'both',
      });
    else
      art.querySelectorAll<HTMLElement>('[data-side]').forEach((bar) =>
        bar.animate(
          [
            { transform: 'none' },
            {
              transform: `translateX(${bar.dataset.side === 'left' ? -(box.left + box.width * 0.36) : innerWidth - box.left - box.width * 0.64}px)`,
            },
          ],
          timing,
        ),
      );
  }
  const show = (host as HTMLElement).animate(
    [{ clipPath: from }, { clipPath: till }],
    { duration: MS, easing: EASE },
  );
  /* One clock, and it starts when the page has been painted once: building it takes the time it takes, and nothing of
     the movement is lost to that. Until then the page is already in the opening. */
  const all = [show, ...frame.getAnimations({ subtree: true })].filter(
    (a) => !(a instanceof CSSTransition),
  );
  for (const a of all) a.pause();
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const now = document.timeline.currentTime;
      for (const a of all) a.startTime = now;
    }),
  );
  const end = () => frame.remove();
  show.finished.then(end, end);
}
