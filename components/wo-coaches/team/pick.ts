'use client';

import { useState } from 'react';
import { KINDS, type Coach, type Item, type Kind } from '../data';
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
  const [kind, setKind] = useState<Kind | 'all'>(
    () => KINDS.find((k) => k === d.q('kind')) ?? 'all',
  );
  /** Where the words come from: the side of the coach one went to, or from below for another kind of work. */
  const [move, setMove] = useState<[x: number, y: number] | null>([0, 0]);
  const at = Math.max(
    0,
    seats.findIndex((s) => s.c.id === id),
  );
  const say = (c: string, k: Kind | 'all') =>
    d.go('team', { coach: c, kind: k === 'all' ? undefined : k }, true);
  const choose = (c: string, letter?: boolean) => {
    const to = seats.findIndex((s) => s.c.id === c);
    if (to === at) return;
    /* The kind of work stays while the next coach has any of it; an empty answer is never what one asked for. */
    const k = seats[to]!.items.some((i) => i.kind === kind) ? kind : 'all';
    /* By letter there is nothing to follow with the eye: it is just the next one. */
    setMove(letter ? null : [Math.sign(to - at) * (d.ar ? -1 : 1), 0]);
    set(c);
    setKind(k);
    say(c, k);
  };
  const filter = (k: Kind | 'all') => {
    if (k === kind) return;
    setMove([0, 1]);
    setKind(k);
    say(seats[at]!.c.id, k);
  };
  useKeys(d.t.team, {
    KeyJ: [
      d.ar ? 'المدرب اللي بعده' : 'Next coach',
      () => seats.length && choose(seats[(at + 1) % seats.length]!.c.id, true),
    ],
    KeyK: [
      d.ar ? 'المدرب اللي قبله' : 'Previous coach',
      () =>
        seats.length &&
        choose(seats[(at + seats.length - 1) % seats.length]!.c.id, true),
    ],
  });
  return { d, seats, on: seats[at], choose, kind, filter, move };
}
const first = (all: readonly Item[], coach: string) =>
  Math.max(-1, ...all.filter((i) => i.coach === coach).map((i) => i.hours));
/** Where one piece of work opens. */
export function useOpen() {
  const d = useDesk();
  return (i: Item, kind: Kind | 'all' = 'all') =>
    i.kind === 'checkin'
      ? d.go('trainer-check-ins', {
          coach: i.coach,
          open: i.id,
          from: kind === 'all' ? 'team' : `team.${kind}`,
        })
      : d.go(`clients/${i.id}`, {});
}
