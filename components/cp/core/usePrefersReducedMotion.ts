'use client';

import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

// Environments without matchMedia (old embedded webviews, jsdom) report no preference.
const media = () =>
  typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null;

function subscribe(onChange: () => void) {
  const mql = media();
  mql?.addEventListener('change', onChange);
  return () => mql?.removeEventListener('change', onChange);
}

/**
 * Hydration-safe reduced-motion preference. Server snapshot is `false`; the
 * client re-renders after hydration with the real value (React 19 does not
 * patch attribute mismatches, so a first-render read would stick).
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => media()?.matches ?? false,
    () => false,
  );
}
