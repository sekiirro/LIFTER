'use client';

import { useSyncExternalStore } from 'react';
import type { ThemePreference } from '../../../lib/design/preferences';

/**
 * Current theme preference from <html data-theme> (absent = system), plus
 * whether dark is in effect. External store: follows attribute changes and
 * the OS scheme; the server snapshot is "system / light".
 */
const darkQuery = () =>
  typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  const media = darkQuery();
  media?.addEventListener('change', onChange);
  return () => {
    observer.disconnect();
    media?.removeEventListener('change', onChange);
  };
}

function preference(): ThemePreference {
  const explicit = document.documentElement.dataset.theme;
  return explicit === 'dark' || explicit === 'light' ? explicit : 'system';
}

export function useThemePreference(): {
  preference: ThemePreference;
  dark: boolean;
} {
  const pref = useSyncExternalStore(
    subscribe,
    preference,
    () => 'system' as ThemePreference,
  );
  const systemDark = useSyncExternalStore(
    subscribe,
    () => darkQuery()?.matches ?? false,
    () => false,
  );
  return {
    preference: pref,
    dark: pref === 'dark' || (pref === 'system' && systemDark),
  };
}
