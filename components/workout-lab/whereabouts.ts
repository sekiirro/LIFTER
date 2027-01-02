'use client';

import { useEffect, useRef } from 'react';

type Place = { node: HTMLElement; kind: string; at: number };

/**
 * Focus mode puts the side panels away. A key that stood in one of them has nowhere to stand, so when the panels come back
 * it goes back to where it was. Somebody who went on to something else meanwhile is left there, and a field that was left
 * before focus mode is not opened again.
 */
export function useWhereabouts(away: boolean) {
  /* Where the keyboard stood when a key or the pointer was last pressed: that press may be the one that switches. */
  const now = useRef<Place | null>(null);
  const left = useRef<Place | null>(null);
  const was = useRef(away);
  useEffect(() => {
    const note = () => {
      const node = document.activeElement;
      if (!(node instanceof HTMLElement) || node === document.body)
        return void (now.current = null);
      const kind = node.classList[0]
        ? `${node.localName}.${CSS.escape(node.classList[0])}`
        : '';
      now.current = {
        node,
        kind,
        at: kind ? [...document.querySelectorAll(kind)].indexOf(node) : -1,
      };
    };
    document.addEventListener('keydown', note, true);
    document.addEventListener('pointerdown', note, true);
    return () => {
      document.removeEventListener('keydown', note, true);
      document.removeEventListener('pointerdown', note, true);
    };
  }, []);
  useEffect(() => {
    if (was.current === away) return;
    was.current = away;
    if (away) return void (left.current = now.current);
    const place = left.current;
    left.current = null;
    if (!place) return;
    const frame = requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      /* The panel may have been drawn again: then it is the same place in it. */
      const node = place.node.isConnected
        ? place.node
        : place.at >= 0
          ? document.querySelectorAll<HTMLElement>(place.kind)[place.at]
          : undefined;
      node?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [away]);
}
