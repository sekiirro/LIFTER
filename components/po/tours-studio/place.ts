'use client';

/* Where the owner is, kept in the address: ?tour= &step= &new=1 &at= &play= &who= &q=. Back always means one place back. */
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import { PORTALS, type Portal } from '../../../lib/platform-owner/releases';

export type Spot = {
  tour: string | null;
  step: string | null;
  /** Choosing where a new tour begins, and the page looked at there. */
  fresh: boolean;
  at: string | null;
  /** Playing: 'all', the id of the step it started on, or 'release'. */
  play: string | null;
  who: Portal | 'all';
  q: string;
  only: 'use' | 'lost' | null;
};

export function useSpot() {
  const params = useSearchParams();
  const pathname = usePathname();
  const spot = useMemo<Spot>(() => {
    const who = params.get('who');
    const only = params.get('only');
    return {
      tour: params.get('tour'),
      step: params.get('step'),
      fresh: params.get('new') === '1',
      at: params.get('at'),
      play: params.get('play'),
      who: PORTALS.includes(who as Portal) ? (who as Portal) : 'all',
      q: params.get('q') ?? '',
      only: only === 'use' || only === 'lost' ? only : null,
    };
  }, [params]);
  const go = useCallback(
    (next: Partial<Spot>, replace = false) => {
      const q = new URLSearchParams(window.location.search);
      const put = (key: string, value: string | null | undefined) => {
        if (value === undefined) return;
        if (value) q.set(key, value);
        else q.delete(key);
      };
      put('tour', next.tour);
      put('step', next.step);
      put(
        'new',
        next.fresh === undefined ? undefined : next.fresh ? '1' : null,
      );
      put('at', next.at);
      put('play', next.play);
      put('who', next.who === 'all' ? null : next.who);
      put('q', next.q);
      put('only', next.only);
      const url = `${pathname}${q.size ? `?${q}` : ''}`;
      if (url === window.location.pathname + window.location.search) return;
      if (replace) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
    },
    [pathname],
  );
  return { spot, go };
}
export type Go = ReturnType<typeof useSpot>['go'];
