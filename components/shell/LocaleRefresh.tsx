'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Server components render copy for the locale in the request cookie. The language switcher
 * updates the cookie and the client context only, so refresh the route to re-render
 * server-provided strings (record header, tabs, panels) in the new language.
 */
export function LocaleRefresh() {
  const router = useRouter();
  useEffect(() => {
    let latest = 0;
    const refresh = (event: Event) => {
      const mine = ++latest;
      // A switcher that animates says when it is done, so the second render never lands inside the first.
      const { settled } = ((event as CustomEvent).detail ?? {}) as {
        settled?: Promise<unknown>;
      };
      if (!settled) return router.refresh();
      const go = () => {
        if (mine === latest) router.refresh();
      };
      void settled.then(go, go);
    };
    window.addEventListener('lifter:locale-change', refresh);
    return () => {
      latest = -1;
      window.removeEventListener('lifter:locale-change', refresh);
    };
  }, [router]);
  return null;
}
