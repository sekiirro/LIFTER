/** The row's name and its picture grow into the page, and go back the same way. Without support, or with less motion, the page simply changes. */
type Doc = Document & {
  startViewTransition?: (f: () => Promise<void>) => {
    finished: Promise<void>;
    ready: Promise<void>;
  };
};
let landed: (() => void) | null = null;
export function travel(row: Element | null, go: () => void) {
  const d = document as Doc;
  if (
    !d.startViewTransition ||
    !row ||
    matchMedia('(prefers-reduced-motion: reduce), (max-width: 767px)').matches
  )
    return go();
  const who = row.querySelector<HTMLElement>('.tw-face'),
    pic = row.querySelector<HTMLElement>('.tw-term'),
    clock = row.querySelector<SVGElement>('.tw-due svg');
  who?.style.setProperty('view-transition-name', 'cx-who');
  pic?.style.setProperty('view-transition-name', 'cx-sky');
  clock?.style.setProperty('view-transition-name', 'cx-clock');
  document.documentElement.dataset.travel = '';
  const t = d.startViewTransition(
    () =>
      new Promise<void>((ok) => {
        const x = setTimeout(() => {
          landed = null;
          ok();
        }, 1500);
        /* No frame is painted while the browser waits here, so nothing may wait for one. */
        landed = () => {
          clearTimeout(x);
          landed = null;
          ok();
        };
        go();
      }),
  );
  t.ready.catch(() => {});
  void t.finished
    .catch(() => {})
    .finally(() => {
      delete document.documentElement.dataset.travel;
      who?.style.removeProperty('view-transition-name');
      pic?.style.removeProperty('view-transition-name');
      clock?.style.removeProperty('view-transition-name');
    });
}
export const arrive = () => landed?.();
/** The same way back: the page shrinks into the row it came from. */
export function travelBack(go: () => void) {
  const d = document as Doc;
  if (
    !d.startViewTransition ||
    matchMedia('(prefers-reduced-motion: reduce), (max-width: 767px)').matches
  )
    return go();
  document.documentElement.dataset.travel = 'back';
  const t = d.startViewTransition(
    () =>
      new Promise<void>((ok) => {
        const x = setTimeout(() => {
          landed = null;
          ok();
        }, 1500);
        landed = () => {
          clearTimeout(x);
          landed = null;
          const row = document.querySelector('.ct-row[data-back]');
          row
            ?.querySelector<HTMLElement>('.tw-face')
            ?.style.setProperty('view-transition-name', 'cx-who');
          row
            ?.querySelector<HTMLElement>('.tw-term')
            ?.style.setProperty('view-transition-name', 'cx-sky');
          row
            ?.querySelector<SVGElement>('.tw-due svg')
            ?.style.setProperty('view-transition-name', 'cx-clock');
          ok();
        };
        go();
      }),
  );
  t.ready.catch(() => {});
  void t.finished
    .catch(() => {})
    .finally(() => {
      delete document.documentElement.dataset.travel;
      document
        .querySelectorAll<HTMLElement>('.tw-face, .tw-term, .tw-due svg')
        .forEach((e) => e.style.removeProperty('view-transition-name'));
    });
}
