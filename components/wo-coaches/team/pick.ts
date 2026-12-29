'use client';

import { useState } from 'react';
import type { Coach, Item } from '../data';
import { useDesk, useKeys } from '../kit';

export type Seat = { c: Coach; items: Item[]; oldest?: Item };
/** The coaches with what waits for them, the longest wait first, and the one who is chosen. The address keeps the choice. */
export function useSeats() {
  const d = useDesk();
  const seats: Seat[] = d.world.coaches
    .map((c) => {
      const items = d.open.filter((i) => i.coach === c.id);
      return { c, items, oldest: items[0] };
    })
    /* Fixed for as long as the page is open: reviewing something must not move the people. */
    .sort(
      (a, b) => first(d.world.items, b.c.id) - first(d.world.items, a.c.id),
    );
  const [id, set] = useState(() => d.q('coach'));
  const at = Math.max(
    0,
    seats.findIndex((s) => s.c.id === id),
  );
  const choose = (c: string) => {
    set(c);
    d.go('team', { coach: c }, true);
  };
  useKeys(d.t.team, {
    KeyJ: [
      d.ar ? 'المدرب اللي بعده' : 'Next coach',
      () => choose(seats[(at + 1) % seats.length]!.c.id),
    ],
    KeyK: [
      d.ar ? 'المدرب اللي قبله' : 'Previous coach',
      () => choose(seats[(at + seats.length - 1) % seats.length]!.c.id),
    ],
  });
  return { d, seats, on: seats[at]!, choose };
}
const first = (all: readonly Item[], coach: string) =>
  Math.max(-1, ...all.filter((i) => i.coach === coach).map((i) => i.hours));
/** Where one piece of work opens. */
export function useOpen() {
  const d = useDesk();
  return (i: Item) =>
    i.kind === 'checkin'
      ? d.go('trainer-check-ins', { coach: i.coach, open: i.id, from: 'team' })
      : d.go(`clients/${i.id}`, {});
}
