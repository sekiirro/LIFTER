'use client';

import { useEffect, useRef } from 'react';
import { useDeckContext } from './context';

/**
 * How an editor tells the Platform Owner shell, and the browser, that leaving now would lose something. Outside that
 * shell it does nothing, so editors shared with other roles behave there exactly as before. Pass a function when the
 * answer lives in a ref rather than in state.
 */
export function useReportUnsaved(dirty: boolean | ((asked: Event) => boolean)) {
  const inDeck = useDeckContext() !== null;
  const latest = useRef(dirty);
  useEffect(() => {
    latest.current = dirty;
  });
  useEffect(() => {
    if (!inDeck) return;
    const warn = (event: BeforeUnloadEvent) => {
      const now = latest.current;
      if (typeof now === 'function' ? now(event) : now) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [inDeck]);
}
