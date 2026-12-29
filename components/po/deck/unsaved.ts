'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Editors already tell the browser about unsaved work through `beforeunload`. Asking them the same question the
 * browser would ask covers every editor in the portal without wiring each one to the shell.
 */
export function hasUnsaved() {
  const ask = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(ask);
  return ask.defaultPrevented;
}

const historyIndex = () =>
  (window as { navigation?: { currentEntry?: { index: number } | null } })
    .navigation?.currentEntry?.index ?? -1;

/** `signOut`: what signing out would do to the work, instead of only leaving the page. */
export type Leaving = { run: () => void; signOut?: 'kept' | 'lost' };

/** Asks once before anything the shell does, and before browser Back and Forward, would drop unsaved work. */
export function useUnsaved(path: string) {
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  const guard = useCallback((run: () => void) => {
    if (hasUnsaved()) setLeaving({ run });
    else run();
  }, []);

  /* The history entry this page is, so a step away from it can be undone. */
  const at = useRef({ index: -1, state: null as unknown, url: '' });
  useEffect(() => {
    at.current = {
      index: historyIndex(),
      state: window.history.state,
      url: window.location.href,
    };
  }, [path]);
  useEffect(() => {
    /** Steps this hook asked for itself, in order: true may reach the router, false may not. */
    const own: boolean[] = [];
    const onPop = (e: PopStateEvent) => {
      const mine = own.shift();
      if (mine === false) return e.stopImmediatePropagation();
      const from = at.current;
      const index = historyIndex();
      const here = new URL(from.url || window.location.href);
      const samePage =
        here.pathname + here.search ===
        window.location.pathname + window.location.search;
      if (mine || samePage || !hasUnsaved()) return;
      e.stopImmediatePropagation();
      const by = index - from.index;
      if (from.index < 0 || index < 0 || !by) {
        // No way to know which way that went: stand on this page again and leave through it.
        window.history.pushState(from.state, '', from.url);
        setLeaving({
          run: () => {
            own.push(true);
            window.history.back();
          },
        });
        return;
      }
      own.push(false);
      window.history.go(-by);
      setLeaving({
        run: () => {
          own.push(true);
          window.history.go(by);
        },
      });
    };
    /* Capture, and registered before the router's own listener. */
    window.addEventListener('popstate', onPop, true);
    return () => window.removeEventListener('popstate', onPop, true);
  }, []);

  return { leaving, setLeaving, guard };
}
