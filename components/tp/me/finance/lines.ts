'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fits,
  type Event,
  type Filter,
  type LinesPort,
  type MonthPoints,
} from './model';

type Got = {
  key: string;
  lines: Event[];
  /** Where the next page begins, in the server's own words. */
  next: string | null;
  failed: boolean;
};
/** The lines behind one number. What the page holds whole is answered at once; anything else is read a page at a time.
 *  The number itself always comes from the server, never from the lines that happen to be here. */
export function useLines(
  m: MonthPoints,
  f: Filter,
  n: number,
  port: LinesPort,
  asks = true,
) {
  const key = `${m.month}|${f.ws ?? ''}|${f.why ?? ''}|${f.sign ?? ''}|${f.day ?? ''}`;
  const whole = m.events.length >= m.count;
  const { ws, why, sign, day } = f;
  const held = useMemo(() => {
    const some = m.events.filter((e) =>
      fits(e, m.month, { ws, why, sign, day }),
    );
    return whole || some.length === n ? some : null;
  }, [m, ws, why, sign, day, whole, n]);
  const [got, setGot] = useState<Got>({
    key: '',
    lines: [],
    next: null,
    failed: false,
  });
  const [busy, setBusy] = useState(false);
  /* Only the last question may answer. */
  const turn = useRef(0);
  const mine = got.key === key ? got : null;
  const read = useCallback(
    async (after: string | null, before: Event[]) => {
      const me = ++turn.current;
      setBusy(true);
      const page = await port(m.month, { ws, why, sign, day }, after);
      if (me !== turn.current) return;
      setBusy(false);
      setGot({
        key,
        lines: page ? [...before, ...page.lines] : before,
        next: page ? page.next : after,
        failed: !page,
      });
    },
    [port, m.month, ws, why, sign, day, key],
  );
  const need = asks && !held && !mine;
  useEffect(() => {
    if (!need) return;
    const id = setTimeout(() => void read(null, []));
    return () => {
      clearTimeout(id);
      turn.current += 1;
    };
  }, [need, read]);
  const lines = held ?? mine?.lines ?? [];
  return {
    key,
    lines,
    left: Math.max(0, n - lines.length),
    failed: !held && !!mine?.failed,
    busy: !held && (busy || !mine),
    more: () =>
      mine?.next ? void read(mine.next, lines) : void read(null, []),
  };
}
