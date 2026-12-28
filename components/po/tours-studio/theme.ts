'use client';

import { useSyncExternalStore } from 'react';

const read = (): 'light' | 'dark' => {
  const set = document.documentElement.dataset.theme;
  if (set === 'light' || set === 'dark') return set;
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
};
function subscribe(notify: () => void) {
  const mo = new MutationObserver(notify);
  mo.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener('change', notify);
  return () => {
    mo.disconnect();
    mq.removeEventListener('change', notify);
  };
}
/** What the studio itself looks like now, so its pictures match. */
export const useThemeName = () =>
  useSyncExternalStore(subscribe, read, () => 'light' as const);
