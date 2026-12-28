'use client';

/** Keys, screen sizes, and knowing when the page's own shortcuts should wait. */
import { useEffect, useRef, useSyncExternalStore } from 'react';

export const isMac = () =>
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform);
const KEY: Record<string, [mac: string, other: string]> = {
  mod: ['⌘', 'Ctrl'],
  alt: ['⌥', 'Alt'],
  shift: ['⇧', 'Shift'],
  up: ['↑', '↑'],
  down: ['↓', '↓'],
  enter: ['↵', 'Enter'],
  esc: ['Esc', 'Esc'],
  tab: ['Tab', 'Tab'],
  del: ['⌫', 'Del'],
  space: ['Space', 'Space'],
};
export function Keys({ of }: { of: string }) {
  const mac = useSyncExternalStore(
    () => () => {},
    isMac,
    () => false,
  );
  return (
    <span className="fr-fs-keys" dir="ltr">
      {of.split('+').map((k) => (
        <kbd key={k}>{KEY[k]?.[mac ? 0 : 1] ?? k.toUpperCase()}</kbd>
      ))}
    </span>
  );
}

export function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
export const usePhone = () => useMedia('(max-width: 767px)');

export function useKeydown(
  handler: (e: KeyboardEvent) => void,
  capture = false,
) {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const on = (e: KeyboardEvent) => ref.current(e);
    window.addEventListener('keydown', on, capture);
    return () => window.removeEventListener('keydown', on, capture);
  }, [capture]);
}
/** A menu, sheet or card is open on top; page keys wait. A layer on its way out does not count. */
export const layerOpen = () =>
  document.querySelector(
    '[data-fs-layer][data-state="open"], [role="dialog"][data-state="open"]',
  ) !== null;
export const typingIn = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
