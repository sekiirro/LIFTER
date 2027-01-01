'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Month as Published,
  Read,
  Row,
} from '../../../../lib/leaderboard/month';
import { useWords } from '../kit';

/** A month as the stage draws it. Who was left out is there only for those who may read it. */
export type Month = Omit<Published, 'out' | 'hidden'> &
  Partial<Pick<Published, 'out' | 'hidden'>>;
export type BoardRead =
  Exclude<Read, { status: 'ok' }> | { status: 'ok'; month: Month };
export type MonthPort = (
  month: string,
  after: number,
) => Promise<BoardRead | null>;
/** The words of a page that shows the order alone: with them no reason is asked for, offered or explained. */
export type PlainWords = { hint: string; noNames: string; noMonthWhy: string };
/** How many places somebody may walk through the address alone before the podium opens instead. */
const FAR = 300;

/** The first `many` places as they are now. null: they did not arrive, or the order changed once more; it is not chased. */
async function afresh(
  port: MonthPort,
  month: string,
  many: number,
): Promise<BoardRead | null> {
  let whole: Month | null = null;
  for (;;) {
    const got: BoardRead | null = await port(month, whole?.rows.length ?? 0);
    if (got?.status !== 'ok' || got.month.month !== month) return null;
    if (whole && got.month.total !== whole.total) return null;
    const page: Month = got.month,
      before: Month | null = whole,
      now: Month = before
        ? { ...before, rows: [...before.rows, ...page.rows] }
        : page;
    if (!page.rows.length || now.rows.length >= Math.min(many, now.total))
      return { status: 'ok', month: now };
    whole = now;
  }
}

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
  /** The order was just read again from its beginning. */
  const reread = useRef(false);
  /** What one looks at by the time an answer is here. */
  const looks = useRef({ month: id, who });
  useEffect(() => {
    looks.current = { month: id, who };
  });
  const more = useCallback(async () => {
    if (paging.current || rows.length >= on.total) return null;
    paging.current = true;
    setRest('busy');
    let got = await port(on.month, rows.length);
    /*
     * Somebody came in or went out while it was read, so the pages no longer fit together: one would stand here twice, or be
     * missing. What was here is read again from its beginning, all of it, so nothing jumps, and whoever was chosen stays chosen. Two people may share a name, so a
     * name alone asks for that only once.
     */
    const names = new Set(rows.map((r) => r.name));
    const moved =
      got?.status === 'ok' &&
      got.month.month === on.month &&
      (got.month.total !== on.total ||
        (!reread.current &&
          got.month.rows.some((r) => r.name !== null && names.has(r.name))));
    if (moved) got = await afresh(port, on.month, rows.length);
    paging.current = false;
    if (!here.current) return null;
    if (got?.status !== 'ok' || got.month.month !== on.month) {
      setRest('lost');
      return null;
    }
    reread.current = moved;
    const { month: page } = got;
    const all = moved ? page.rows : [...rows, ...page.rows];
    setKept((k) => ({
      ...k,
      [on.month]: moved ? page : { ...on, rows: all },
    }));
    const { month: at, who: chosen } = looks.current;
    if (moved && chosen !== null && at === on.month) {
      const name = rows.find((r) => r.key === chosen)?.name;
      const row = name ? all.find((r) => r.name === name) : undefined;
      setWho(row?.key ?? null);
      note(on.month, row?.n ?? null);
    }
    setRest('idle');
    return all;
  }, [note, on, port, rows]);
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
