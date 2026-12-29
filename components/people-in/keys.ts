'use client';

/** Ctrl Enter adds, J and K walk through the people of a sheet. Nothing here approves or records money. */
import { useEffect, useRef } from 'react';
import { pageKeyAllowed, tellPageKeys } from '../po/deck/pageKeys';

export function useKeys(
  title: string,
  rows: readonly (readonly [string, readonly string[]])[],
  act: { go?: () => void; next?: () => void; prev?: () => void },
) {
  const now = useRef(act);
  useEffect(() => {
    now.current = act;
  });
  const text = JSON.stringify(rows);
  useEffect(
    () => tellPageKeys(title, JSON.parse(text) as typeof rows),
    [title, text],
  );
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const { go, next, prev } = now.current;
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && go && !e.repeat) {
        e.preventDefault();
        go();
      } else if (!e.shiftKey && pageKeyAllowed(e)) {
        if (e.code === 'KeyJ' && next) next();
        else if (e.code === 'KeyK' && prev) prev();
        else return;
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
}
