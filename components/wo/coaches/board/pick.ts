'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Month, Read, Row } from '../../../../lib/leaderboard/month';
import { useWords } from '../kit';

export type MonthPort = (month: string, after: number) => Promise<Read | null>;
/** How many places somebody may walk through the address alone before the podium opens instead. */
const FAR = 300;

/** The month one reads, the others when they are asked for, and who is being explained. */
export function useMonths({
  first,
  port,
  place,
  note,
}: {
  first: Month;
  port: MonthPort;
  /** The number in the address. */
  place: number | null;
  note: (month: string, place: number | null) => void;
}) {
  const words = useWords();
  const [kept, setKept] = useState<Record<string, Month>>({
    [first.month]: first,
  });
  const [id, setId] = useState(first.month);
  /** Pressed, and still on its way or lost: the one that is read stays until it is here. */
  const [next, setNext] = useState<{ month: string; lost?: boolean } | null>(
    null,
  );
  /** Older or newer than the month one came from: the order arrives from that side. */
  const [way, setWay] = useState(0);
  const on = kept[id]!;
  const { rows } = on;
  const [who, setWho] = useState<string | null>(
    () => rows.find((r) => r.n !== null && r.n === place)?.key ?? null,
  );
  const at = rows.findIndex((r) => r.key === who);
  const seq = useRef(0);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const show = (m: Month) => {
    setWay(Math.sign(m.month.localeCompare(id)));
    setId(m.month);
    setWho(null);
    setNext(null);
    note(m.month, null);
  };
  const month = async (to: string) => {
    const turn = ++seq.current;
    if (to === id) return setNext(null);
    if (kept[to]) return show(kept[to]);
    setNext({ month: to });
    const got = await port(to, 0);
    if (!here.current || turn !== seq.current) return;
    if (got?.status !== 'ok') return setNext({ month: to, lost: true });
    setKept((k) => ({ ...k, [to]: got.month }));
    show(got.month);
  };

  /* ------------------------------------------------ the rest of a long order */
  const [rest, setRest] = useState<'idle' | 'busy' | 'lost'>('idle');
  const paging = useRef(false);
  const more = useCallback(async () => {
    if (paging.current || rows.length >= on.total) return null;
    paging.current = true;
    setRest('busy');
    const got = await port(on.month, rows.length);
    paging.current = false;
    if (!here.current) return null;
    if (got?.status !== 'ok' || got.month.month !== on.month) {
      setRest('lost');
      return null;
    }
    const all = [...rows, ...got.month.rows];
    setKept((k) => ({ ...k, [on.month]: { ...on, rows: all } }));
    setRest('idle');
    return all;
  }, [on, port, rows]);
  /* An address may name a place further down: it is walked to, a page at a time. */
  const [seek, setSeek] = useState(who === null && place ? place : null);
  useEffect(() => {
    if (!seek) return;
    let off = false;
    void Promise.resolve().then(() => {
      if (off) return;
      const row = rows.find((r) => r.n === seek);
      if (row) {
        setWho(row.key);
        setSeek(null);
      } else if (seek > FAR || rows.length >= on.total || rest === 'lost')
        setSeek(null);
      else void more();
    });
    return () => {
      off = true;
    };
  }, [more, on.total, rest, rows, seek]);

  return {
    ...words,
    on,
    rows,
    /** Index in the whole order, -1: nobody, the podium stands. */
    at,
    way,
    next,
    month,
    more,
    rest,
    pick: (r: Row | null) => {
      setSeek(null);
      setWho(r?.key ?? null);
      note(on.month, r?.n ?? null);
    },
  };
}
