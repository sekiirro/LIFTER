'use client';

import { useSyncExternalStore } from 'react';

const dark = () => {
  const t = document.documentElement.dataset.theme;
  return (
    t === 'dark' ||
    (t !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  );
};
const watch = (f: () => void) => {
  const o = new MutationObserver(f);
  o.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'class'],
  });
  const m = window.matchMedia('(prefers-color-scheme: dark)');
  m.addEventListener('change', f);
  return () => {
    o.disconnect();
    m.removeEventListener('change', f);
  };
};
/** The look the page has now, so the four apps start in the same one. */
export const usePageTheme = () =>
  useSyncExternalStore<'light' | 'dark'>(
    watch,
    () => (dark() ? 'dark' : 'light'),
    () => 'light',
  );
