'use client';

import { useCallback, useSyncExternalStore } from 'react';

const KEY = 'lifter.po.press-twice';
const heard = new Set<() => void>();
const listen = (f: () => void) => {
  heard.add(f);
  window.addEventListener('storage', f);
  return () => {
    heard.delete(f);
    window.removeEventListener('storage', f);
  };
};
const read = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};
/** For anyone who can't keep a button pressed: two separate presses instead, remembered on this device. */
export function useTwice(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(listen, read, () => false);
  const set = useCallback((next: boolean) => {
    try {
      if (next) localStorage.setItem(KEY, '1');
      else localStorage.removeItem(KEY);
    } catch {
      /* Private windows forget it, nothing more. */
    }
    for (const f of heard) f();
  }, []);
  return [on, set];
}
