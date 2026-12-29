'use client';

/** N makes the link, S gives it to the other one. Nothing here pays, publishes or deletes. */
import { useEffect, useRef } from 'react';
import { pageKeyAllowed, tellPageKeys } from '../../po/deck/pageKeys';
import type { Offer } from './model';
import type { Desk } from './shelf';
import type { Words } from './words';

export function useOfferKeys(desk: Desk, t: Words, link: (o: Offer) => void) {
  const now = useRef({ desk, link });
  useEffect(() => {
    now.current = { desk, link };
  });
  const one = !!desk.a;
  const two = !!desk.b;
  useEffect(() => {
    if (!one) return;
    return tellPageKeys(t.title, [
      [t.link, ['N']],
      ...(two ? [[t.swap, ['S']] as const] : []),
    ]);
  }, [t, one, two]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.shiftKey || !pageKeyAllowed(e)) return;
      const { a, b, take } = now.current.desk;
      if (e.code === 'KeyN' && a) now.current.link(a);
      else if (e.code === 'KeyS' && b) take(b);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
}
