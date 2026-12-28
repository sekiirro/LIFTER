'use client';

/*
 * D02-010 / D02-011: pending and failed client navigations inside the persistent WO shell.
 * - Pending: after PENDING_MS without the route committing, a localized skeleton covers the content
 *   area only (shell stays static) so a slow RSC never leaves the old page looking frozen.
 * - Failed: an RSC response with HTTP >= 500 / a network error (or no commit within WATCHDOG_MS)
 *   replaces the skeleton with the localized error + Retry (re-issues the same navigation).
 * Reduced motion: no animation is used here at all.
 */
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PageSkeleton } from '../../ds/PageSkeleton';
import { FetchError } from './states';
import { useShellCopy } from './hooks';

export const NAV_PENDING_MS = 250;
export const NAV_WATCHDOG_MS = 15000;

type Phase = 'idle' | 'pending' | 'failed';

/** Same-origin in-app link target that differs from the current location, or null. */
export function navigationTarget(
  event: Pick<
    MouseEvent,
    | 'button'
    | 'metaKey'
    | 'ctrlKey'
    | 'shiftKey'
    | 'altKey'
    | 'defaultPrevented'
  >,
  anchor: Pick<HTMLAnchorElement, 'href' | 'target'> & {
    hasAttribute: (name: string) => boolean;
  },
  current: { origin: string; pathname: string; search: string },
): string | null {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return null;
  if (anchor.target && anchor.target !== '_self') return null;
  if (anchor.hasAttribute('download')) return null;
  let url: URL;
  try {
    url = new URL(anchor.href);
  } catch {
    return null;
  }
  if (url.origin !== current.origin) return null;
  if (url.pathname === current.pathname && url.search === current.search)
    return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

export function NavigationGuard() {
  const { s } = useShellCopy();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const locationKey = `${pathname}?${search}`;
  // The state remembers which location it started from: once the route commits (location changes)
  // it no longer matches and the guard is idle again, without a setState inside an effect.
  const [state, setState] = useState<{ phase: Phase; from: string }>({
    phase: 'idle',
    from: '',
  });
  // Arriving forgets it, or browser Back to that same address would find the old answer and cover the page for good.
  const [arrived, setArrived] = useState(locationKey);
  if (arrived !== locationKey) {
    setArrived(locationKey);
    if (state.phase !== 'idle') setState({ phase: 'idle', from: '' });
  }
  const phase: Phase = state.from === locationKey ? state.phase : 'idle';
  const target = useRef<string | null>(null);
  const timers = useRef<number[]>([]);
  const phaseRef = useRef<Phase>('idle');
  const keyRef = useRef(locationKey);

  const set = useCallback((next: Phase) => {
    phaseRef.current = next;
    setState({ phase: next, from: keyRef.current });
  }, []);
  const clear = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);
  const start = useCallback(
    (href: string) => {
      clear();
      target.current = href;
      phaseRef.current = 'idle';
      timers.current = [
        window.setTimeout(() => {
          if (phaseRef.current === 'idle') set('pending');
        }, NAV_PENDING_MS),
        window.setTimeout(() => set('failed'), NAV_WATCHDOG_MS),
      ];
    },
    [clear, set],
  );

  // A committed route (path or query change) ends any pending/failed navigation.
  useEffect(() => {
    keyRef.current = locationKey;
    phaseRef.current = 'idle';
    target.current = null;
    clear();
  }, [locationKey, clear]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.('a[href]');
      if (!anchor) return;
      const next = navigationTarget(event, anchor as HTMLAnchorElement, {
        origin: window.location.origin,
        pathname: window.location.pathname,
        search: window.location.search,
      });
      if (next) start(next);
    };
    // Capture phase: Next's <Link> calls preventDefault() while handling the click, which would make
    // a bubble-phase listener ignore every client navigation (`defaultPrevented`).
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [start]);

  // Surface failed (non-prefetch) RSC navigation requests that Next leaves pending.
  useEffect(() => {
    const original = window.fetch;
    const patched: typeof window.fetch = async (input, init) => {
      const headers = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      );
      const rsc =
        headers.get('RSC') === '1' && !headers.has('Next-Router-Prefetch');
      try {
        const response = await original(input, init);
        if (rsc && target.current && response.status >= 500) {
          clear();
          set('failed');
        }
        return response;
      } catch (error) {
        if (rsc && target.current) {
          clear();
          set('failed');
        }
        throw error;
      }
    };
    window.fetch = patched;
    return () => {
      if (window.fetch === patched) window.fetch = original;
      clear();
    };
  }, [clear, set]);

  if (phase === 'idle') return null;
  return (
    <div
      data-nav-guard={phase}
      className="absolute inset-0 z-20 overflow-hidden bg-background"
    >
      {phase === 'failed' ? (
        <FetchError
          retry={() => {
            const href = target.current;
            if (!href) return;
            start(href);
            set('pending');
            router.push(href);
          }}
        />
      ) : (
        <div className="mx-auto w-full max-w-[72rem] px-4 py-6 md:px-6 md:py-8">
          <PageSkeleton variant="list" label={s.loadingPage} />
        </div>
      )}
    </div>
  );
}
