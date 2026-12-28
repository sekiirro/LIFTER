import { flushSync } from 'react-dom';

type Doc = Document & {
  startViewTransition?: (run: () => void) => {
    finished: Promise<void>;
    skipTransition: () => void;
  };
};
let running: { skipTransition: () => void } | null = null;
export const still = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** One picture becomes the next: what carries the same name in both travels, the rest fades. A second change cuts the first short. */
export function morph(change: () => void) {
  const doc = document as Doc;
  if (!doc.startViewTransition || still() || document.hidden)
    return flushSync(change);
  running?.skipTransition();
  document.documentElement.dataset.pkMorph = '';
  const t = doc.startViewTransition(() => flushSync(change));
  running = t;
  void t.finished.finally(() => {
    if (running !== t) return;
    running = null;
    delete document.documentElement.dataset.pkMorph;
  });
}
export const pane = (id: string) =>
  ({
    viewTransitionName: `pk-pane-${id}`,
    viewTransitionClass: 'pk-pane',
  }) as React.CSSProperties;
export const figure = (id: string) =>
  ({
    viewTransitionName: `pk-fig-${id}`,
    viewTransitionClass: 'pk-fig',
  }) as React.CSSProperties;
