'use client';

import { useSyncExternalStore } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { useLocaleMessages } from '../../../lib/i18n/LocaleProvider';
import { s91ShellAr } from '../../../lib/i18n/messages/s91-shell.ar';
import { s91ShellEn } from '../../../lib/i18n/messages/s91-shell.en';

export type ShellCopy = Record<keyof typeof s91ShellEn, string>;

/** Locale-reactive copy: global messages plus the S91 shell strings. */
export function useShellCopy(initial?: Locale) {
  const { locale, messages } = useLocaleMessages(initial);
  const copy: ShellCopy = locale === 'ar' ? s91ShellAr : s91ShellEn;
  return {
    locale,
    m: messages,
    s: copy,
    dir: locale === 'ar' ? 'rtl' : 'ltr',
  } as const;
}

function subscribeMedia(query: string) {
  return (notify: () => void) => {
    const list = window.matchMedia(query);
    list.addEventListener('change', notify);
    return () => list.removeEventListener('change', notify);
  };
}

/** True when the primary pointer is coarse (touch): controls grow to 44 pt. */
export function useCoarsePointer() {
  return useSyncExternalStore(
    subscribeMedia('(pointer: coarse)'),
    () => window.matchMedia('(pointer: coarse)').matches,
    () => false,
  );
}

export function useReducedMotionPref() {
  return useSyncExternalStore(
    subscribeMedia('(prefers-reduced-motion: reduce)'),
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false,
  );
}

/** Narrow (<768) layout: bottom tab bar replaces the persistent sidebar. */
export function useCompactViewport() {
  return useSyncExternalStore(
    subscribeMedia('(max-width: 1023px)'),
    () => window.matchMedia('(max-width: 1023px)').matches,
    () => false,
  );
}
