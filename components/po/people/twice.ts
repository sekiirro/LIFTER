'use client';

/** The same choice, on the same device, as in Registration Approvals: two separate presses for anyone who can't keep a button pressed. */
import { useCallback, useSyncExternalStore } from 'react';

const KEY = 'lifter.po.press-twice',
  heard = new Set<() => void>();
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
export function useTwice(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(listen, read, () => false);
  const set = useCallback((next: boolean) => {
    try {
      if (next) localStorage.setItem(KEY, '1');
      else localStorage.removeItem(KEY);
    } catch {
      /* private window */
    }
    heard.forEach((f) => f());
  }, []);
  return [on, set];
}
