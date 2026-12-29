'use client';

import { useState } from 'react';
import {
  countOf,
  KINDS,
  NONE,
  type Group,
  type Item,
  type Kind,
} from '../../../../lib/team/work';
import { useKeys } from '../kit';
import { useDesk, type Desk } from '../store';

export type Pick = Kind | 'all';
/** The coaches with what waits for them, the longest wait first, and the one who is chosen. The address keeps the choice. */
export function useSeats() {
  const d = useDesk();
  /* Fixed for as long as the page is open: finishing something must not move the people. Whoever joins stands at the end. */
  const [order, setOrder] = useState(() => ids(d.work.groups));
  const now = ids(d.work.groups);
  if (now.some((id) => !order.includes(id)))
    setOrder([...order, ...now.filter((id) => !order.includes(id))]);
  const seats = order.flatMap(
    (id) => d.work.groups.find((g) => g.id === id) ?? [],
  );
  const [id, set] = useState(() => d.q('coach'));
  const [kind, setKind] = useState<Pick>(
    () => KINDS.find((k) => k === d.q('kind')) ?? 'all',
  );
  /** Where the words come from: the side of the coach one went to, or from below for another kind of work. */
  const [move, setMove] = useState<[x: number, y: number] | null>([0, 0]);
  const at = Math.max(
    0,
    seats.findIndex((s) => s.id === id),
  );
  const say = (c: string, k: Pick) =>
    d.note('team', { coach: c, kind: k === 'all' ? undefined : k });
  const choose = (c: string, letter?: boolean) => {
    const to = seats.findIndex((s) => s.id === c);
    if (to === at || to < 0) return;
    /* The kind of work stays while the next coach has any of it; an empty answer is never what one asked for. */
    const k = countOf(seats[to], kind).count ? kind : 'all';
    /* By letter there is nothing to follow with the eye: it is just the next one. */
    setMove(letter ? null : [Math.sign(to - at) * (d.ar ? -1 : 1), 0]);
    set(c);
    setKind(k);
    say(c, k);
  };
  const filter = (k: Pick) => {
    if (k === kind) return;
    setMove([0, 1]);
    setKind(k);
    say(seats[at]!.id, k);
  };
  const step = (by: number) =>
    seats.length &&
    choose(seats[(at + seats.length + by) % seats.length]!.id, true);
  useKeys(d.t.team, {
    KeyJ: [d.t.nextCoach, () => step(1)],
    KeyK: [d.t.prevCoach, () => step(-1)],
  });
  return { d, seats, on: seats[at], choose, kind, filter, move };
}
const ids = (groups: readonly Group[]) =>
  groups.filter((g) => g.id !== NONE).map((g) => g.id);

/**
 * What may be said when no piece of work can be named. The counts decide, never the rows that happen to be loaded: only a
 * coach with nothing of any kind has finished; without this kind there is still the rest; and rows still on their way count.
 */
export const quietOf = (g: Group, kind: Pick): 'calm' | 'noKind' | 'more' =>
  !countOf(g, 'all').count
    ? 'calm'
    : countOf(g, kind).count
      ? 'more'
      : 'noKind';

/** Where one piece of work opens. A plan and a food request are answered in the client's file. */
export const placeOf = (d: Desk, i: Item, kind: Pick = 'all') =>
  i.kind === 'checkin'
    ? d.to('trainer-check-ins', {
        trainer: i.coach,
        open: i.id,
        via: kind === 'all' ? 'team' : `team.${kind}`,
      })
    : d.to(
        `clients/${i.client}`,
        i.kind === 'swap'
          ? { tab: 'nutrition', request: i.id }
          : { tab: 'workout' },
      );
