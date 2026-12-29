'use client';

import { useState } from 'react';
import type { Month, Place, Rule } from '../data';
import { useDesk } from '../kit';

export type Row = Place & {
  /** The number everybody sees. A place without a name has none. */
  n: number | null;
  /** What put this place ahead of the one right after it. Absent when either of the two has no name, or it is the last. */
  how?: Rule;
};
/** The published order as it may be read here. */
export function rowsOf(m: Month): Row[] {
  let n = 0;
  return m.places.map((p, i) => {
    const under = m.places[i + 1];
    return {
      key: p.key,
      name: p.name,
      n: p.name ? ++n : null,
      ...(p.name && under?.name && p.rule ? { how: p.rule } : {}),
    };
  });
}
/** The month in the address, and who is being explained. */
export function useMonths() {
  const d = useDesk();
  const { months } = d.world;
  const [id, setId] = useState(() => d.q('month') ?? months[0]!.month);
  /** Older or newer than the month one came from: the order arrives from that side. */
  const [way, setWay] = useState(0);
  const on = months.find((m) => m.month === id) ?? months[0]!;
  const rows = rowsOf(on);
  const [who, setWho] = useState<string | null>(() => {
    const n = Number(d.q('place'));
    return rows.find((r) => r.n === n)?.key ?? null;
  });
  const say = (month: string, place?: number | null) =>
    d.go(
      'workspace-leaderboard',
      {
        month,
        place: place ? String(place) : undefined,
        concept: d.q('concept') ?? undefined,
      },
      true,
    );
  const at = rows.findIndex((r) => r.key === who);
  return {
    d,
    months,
    on,
    rows,
    /** Index in the whole order, -1: nobody, the podium stands. */
    at,
    concept: d.q('concept') === 'weight',
    way,
    month: (m: string) => {
      setWay(Math.sign(m.localeCompare(on.month)));
      setId(m);
      setWho(null);
      say(m);
    },
    pick: (r: Row | null) => {
      setWho(r?.key ?? null);
      say(on.month, r?.n);
    },
  };
}
