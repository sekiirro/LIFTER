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
    const refresh = () => router.refresh();
    window.addEventListener('lifter:locale-change', refresh);
    return () => window.removeEventListener('lifter:locale-change', refresh);
  }, [router]);
  return null;
}
