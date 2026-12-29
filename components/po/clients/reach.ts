/**
 * The frame's bars, a short screen and the keyboard all take room, most of all on a phone. What somebody is about to press is brought between
 * them. Nothing here changes a page that has the room already.
 */
import { useEffect, type RefObject } from 'react';

const box = (q: string) => {
  const r = document.querySelector(q)?.getBoundingClientRect();
  return r && r.width > 0 && r.height > 0 ? r : null;
};
/** The part of the window that nothing stands on: under the head, above the bottom bar or the keyboard. */
export function room(): { top: number; bottom: number } {
  const v = window.visualViewport,
    seen = v ? v.offsetTop + v.height : window.innerHeight,
    heads = ['.dk-ph-top', '.dk-bar', '.cx-stick[data-on] > div'].map(
      (q) => box(q)?.bottom ?? 0,
    ),
    /* The tabs, and for the Platform Owner the gym's card standing on them. */
    low = [...document.querySelectorAll('.dk-ph-tabs, .dk-sel .dk-card-in')]
      .map((x) => x.getBoundingClientRect())
      .filter((r) => r.height > 0 && r.top > seen / 3 && r.top < seen)
      .map((r) => r.top);
  return {
    /* A head that has not reached the top yet is further down, and covers nothing. */
    top: Math.max(v?.offsetTop ?? 0, ...heads.filter((y) => y < seen / 3)) + 8,
    bottom: Math.min(seen, ...low) - 12,
  };
}
export function bring(el: Element | null | undefined, slack = 1) {
  if (!el) return;
  const r = el.getBoundingClientRect(),
    { top, bottom } = room(),
    /* Its end counts more than its beginning: that is where the button is. What is taller than the room stays at its end. */
    by =
      r.bottom > bottom
        ? r.bottom - bottom
        : r.top < top
          ? Math.max(r.top - top, r.bottom - bottom)
          : 0;
  if (Math.abs(by) < slack) return;
  window.scrollBy({
    top: by,
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth',
  });
}
/** For a line that appears inside a scrolling sheet. */
export const shown = (el: HTMLElement | null) => {
  el?.scrollIntoView({ block: 'nearest' });
};
/** Keeps what was opened in reach: when it opens, and again when the keyboard comes or goes while somebody is in it. */
export function useReach(ref: RefObject<HTMLElement | null>, on: unknown) {
  useEffect(() => {
    if (!on) return;
    const now = () => bring(ref.current),
      soon = requestAnimationFrame(now);
    /* Looked at once more when what was opened, and the frame's own bars, have come to rest: the few pixels of an opening are no reason to move again. */
    const rest = () => bring(ref.current, 14);
    let late = window.setTimeout(rest, 380);
    const typed = () => {
      if (!ref.current?.contains(document.activeElement)) return;
      now();
      clearTimeout(late);
      late = window.setTimeout(rest, 380);
    };
    /* Whoever scrolls by hand meanwhile has decided where they want to be. */
    const moved = () => clearTimeout(late);
    window.addEventListener('wheel', moved, { passive: true });
    window.addEventListener('touchmove', moved, { passive: true });
    window.visualViewport?.addEventListener('resize', typed);
    return () => {
      cancelAnimationFrame(soon);
      clearTimeout(late);
      window.removeEventListener('wheel', moved);
      window.removeEventListener('touchmove', moved);
      window.visualViewport?.removeEventListener('resize', typed);
    };
  }, [ref, on]);
}
/** How much of the window the keyboard covers, for what is fixed to the bottom. */
export function useKeyboard() {
  useEffect(() => {
    const v = window.visualViewport,
      root = document.documentElement;
    if (!v) return;
    const say = () => {
      const kb =
        v.scale > 1.05
          ? 0
          : Math.max(0, window.innerHeight - v.height - v.offsetTop);
      if (kb > 80) root.style.setProperty('--kb', `${Math.round(kb)}px`);
      else root.style.removeProperty('--kb');
    };
    say();
    v.addEventListener('resize', say);
    v.addEventListener('scroll', say);
    return () => {
      v.removeEventListener('resize', say);
      v.removeEventListener('scroll', say);
      root.style.removeProperty('--kb');
    };
  }, []);
}
