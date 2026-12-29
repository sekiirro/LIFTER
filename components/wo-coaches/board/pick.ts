'use client';

import { useState } from 'react';
import type { Month, Place, Rule } from '../data';
import { useDesk } from '../kit';

export type Row = Place & {
  /** The number everybody sees. A place without a name has none. */
  n: number | null;
  /** The next place that has a name, and the rule that put this one ahead of it. Absent when a nameless one is between. */
  below?: string;
  how?: Rule;
};
/** The published order as it may be read here. */
export function rowsOf(m: Month): Row[] {
  let n = 0;
  return m.places.map((p, i) => {
    const under = m.places[i + 1];
    return {
      ...p,
      n: p.name ? ++n : null,
      ...(p.name && under?.name && p.rule
        ? { below: under.name, how: p.rule }
        : {}),
    };
  });
}
export function useMonths() {
  const d = useDesk();
  const { months } = d.world;
  const [id, set] = useState(() => d.q('month') ?? months[0]!.month);
  const on = months.find((m) => m.month === id) ?? months[0]!;
  const choose = (m: string) => {
    set(m);
    d.go('workspace-leaderboard', { month: m }, true);
  };
  return {
    d,
    months,
    on,
    choose,
    rows: rowsOf(on),
    named: rowsOf(on).filter((r) => r.name),
  };
}
/** Sizes that step down with the place and always fit the line, in % of the list's width. */
export function stepsOf(
  rows: readonly Row[],
  top = 11.8,
  by = 1.75,
  room = 84,
): number[] {
  const five = rows.filter((r) => r.name).slice(0, 5);
  let size = top + by;
  return five.map((r, i) => {
    /* Even steps say "one place further", nothing else. An equal result is an equal size: there is no step to see. */
    const tied =
      i > 0 && five[i - 1]!.how !== undefined && five[i - 1]!.how !== 'score';
    if (!tied) size -= by;
    size = Math.min(size, room / (r.name!.length * 0.57));
    return size;
  });
}
