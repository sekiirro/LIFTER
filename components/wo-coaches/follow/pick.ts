'use client';

import { useMemo, useState } from 'react';
import { isLate, type Item } from '../data';
import { useDesk } from '../kit';

/** The submitted check-ins that wait, the open one, and the coach one came from. The address keeps both. */
export function useQueue() {
  const d = useDesk();
  const [coach, setCoach] = useState<string | null>(() => d.q('coach'));
  const [id, setId] = useState<string | null>(() => d.q('open'));
  const from = d.q('from');
  const all = useMemo(
    () =>
      d.world.items
        .filter((i) => i.kind === 'checkin')
        .sort((a, b) => b.hours - a.hours),
    [d.world.items],
  );
  const mine = coach ? all.filter((i) => i.coach === coach) : all;
  const waiting = mine.filter((i) => d.acts[i.id] !== 'done');
  const total = all.filter((i) => d.acts[i.id] !== 'done');
  const on = id ? (all.find((i) => i.id === id) ?? null) : null;
  const say = (c: string | null, i: string | null) =>
    d.go(
      'trainer-check-ins',
      { coach: c ?? undefined, open: i ?? undefined, from: from ?? undefined },
      true,
    );
  const open = (i: Item | null) => {
    setId(i?.id ?? null);
    say(coach, i?.id ?? null);
  };
  const only = (c: string | null) => {
    setCoach(c);
    setId(null);
    say(c, null);
  };
  /* After the one that is open, in the order of the wait. */
  const next = waiting.find((i) => i !== on);
  return {
    d,
    all,
    mine,
    waiting,
    total,
    late: total.filter(isLate).length,
    on,
    open,
    coach,
    only,
    next,
    from,
  };
}
