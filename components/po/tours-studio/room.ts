'use client';

/** How much of the window the studio has: shared by a tour being made and by the choice of where it begins. */
import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';

/** Two layers may hold the window for a moment while one hands it to the other. */
let holders = 0;
let before = '';

/** The whole window, over the shell: to play, and always in a hand. Same element, so nothing in it reloads. */
export function useWholeWindow(
  root: RefObject<HTMLElement | null>,
  full: boolean,
) {
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !full || typeof el.showPopover !== 'function') return;
    el.setAttribute('popover', 'manual');
    try {
      el.showPopover();
    } catch {
      el.removeAttribute('popover');
    }
    const html = document.documentElement;
    if (holders++ === 0) before = html.style.overflow;
    html.style.overflow = 'hidden';
    return () => {
      if (--holders === 0) html.style.overflow = before;
      if (el.matches(':popover-open')) el.hidePopover();
      el.removeAttribute('popover');
    };
  }, [full, root]);
}

/** The keyboard of a phone takes its room from the page, not from the words. */
export function useRoom(narrow: boolean) {
  const [room, setRoom] = useState<{ height: number; top: number } | null>(
    null,
  );
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv || !narrow) return;
    const read = () =>
      setRoom({ height: Math.round(vv.height), top: Math.round(vv.offsetTop) });
    read();
    vv.addEventListener('resize', read);
    vv.addEventListener('scroll', read);
    return () => {
      vv.removeEventListener('resize', read);
      vv.removeEventListener('scroll', read);
    };
  }, [narrow]);
  return room;
}

/** On a desk the studio fills what is left under the shell. */
export function useTall(
  root: RefObject<HTMLElement | null>,
  full: boolean,
  /** What the shell keeps for itself at the bottom. */
  foot = 20,
) {
  const [tall, setTall] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (full) return;
    const read = () => {
      const el = root.current;
      if (!el) return;
      window.scrollTo(0, 0);
      const top = el.getBoundingClientRect().top;
      setTall(Math.max(520, window.innerHeight - top - foot));
    };
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, [full, root, foot]);
  return tall;
}
