'use client';

/* What the reader and its windows share: the layer above the app frame, the person's own preferences, and keys as they are printed. */
import { useSyncExternalStore } from 'react';

const media = (query: string) => ({
  subscribe: (change: () => void) => {
    const list = window.matchMedia(query);
    list.addEventListener('change', change);
    return () => list.removeEventListener('change', change);
  },
  now: () => window.matchMedia(query).matches,
});
const CALM = media('(prefers-reduced-motion: reduce)');
const PHONE = media('(max-width: 767px)');
export const usePrefersReducedMotion = () =>
  useSyncExternalStore(CALM.subscribe, CALM.now, () => false);
export const usePhone = () =>
  useSyncExternalStore(PHONE.subscribe, PHONE.now, () => false);

const NAMES: Record<string, string> = {
  tab: 'Tab',
  enter: '↵',
  up: '↑',
  down: '↓',
  esc: 'Esc',
  shift: '⇧',
  alt: 'Alt',
};
export function Keys({ combo }: { combo: string }) {
  const mac =
    typeof navigator !== 'undefined' &&
    /Mac|iPhone|iPad/.test(navigator.platform || '');
  return (
    <span className="pd-keys" dir="ltr" aria-hidden suppressHydrationWarning>
      {combo.split('+').map((key) => (
        <kbd key={key} suppressHydrationWarning>
          {key === 'mod'
            ? mac
              ? '⌘'
              : 'Ctrl'
            : key === 'alt' && mac
              ? '⌥'
              : (NAMES[key] ?? key.toUpperCase())}
        </kbd>
      ))}
    </span>
  );
}
