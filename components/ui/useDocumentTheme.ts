'use client';

import { useSyncExternalStore } from 'react';

type DocumentTheme = 'dark' | 'light';

function subscribe(onStoreChange: () => void) {
  if (typeof document === 'undefined') return () => {};

  const observer = new MutationObserver(onStoreChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  return () => observer.disconnect();
}

function getSnapshot(): DocumentTheme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function getServerSnapshot(): DocumentTheme {
  return 'light';
}

export function useDocumentTheme(): DocumentTheme {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
