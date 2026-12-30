'use client';

/**
 * Money and Payments on the gym's own data. The page arrives with one month and what is open; everything else is asked when
 * somebody opens it. After recording, the month and what is open are read again and nothing is added up here.
 */
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  readLinesAction,
  readMoneyAction,
  readMonthsAction,
  readOpenPageAction,
  readPlanAction,
  readUpgradesAction,
  recordMoneyAction,
  upgradeMoneyAction,
} from '../../app/(app)/wo-money';
import { invalidatePriorities } from '../../lib/priorities/invalidate';
import { BookProvider, type MoneyPort, type PayPage } from './book';
import { DeskProvider } from './draw/Desk';
import { Ledger } from './draw/Ledger';
import { Length } from './draw/Length';
import { Blank } from './draw/States';
import {
  sumsOf,
  type Money,
  type Month,
  type Open,
  type OpenPage,
} from './model';
import { useWords } from './words';

export type FirstMoney = { today: string; month: Month; open: Open };
type Totals = Record<string, { net: number; paid: number }>;
const MONTH = /^20\d\d-(0[1-9]|1[0-2])$/;
const PAGE = 20;
const REACH = 24;
/** How long the held button shows its end (Settle), and a little more. */
const SEAL = 900;

const shift = (month: string, by: number) => {
  const t = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + by;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
/** Which months somebody can go to, as far as it is known: all of them once they were read, before that the neighbours. */
export function reachable(now: string, shown: Month, totals: Totals | null) {
  if (totals) return Object.keys(totals).sort().reverse();
  const out: string[] = [];
  for (let m = now; m > shown.month; m = shift(m, -1)) out.push(m);
  out.push(shown.month);
  if (shown.before) out.push(shown.before.month);
  return out;
}
/** A smaller month is a shorter one, against the largest that was read. Never under two fifths, or its own parts can't be told apart. */
export function scaleOf(m: Month, read: readonly Month[]) {
  const { paid } = sumsOf(m);
  const most = Math.max(m.scale, ...read.map((x) => x.scale));
  return paid > 0 ? Math.min(most, paid / 0.4) : most;
}
const totalsOf = (
  all: { month: string; net: number; paid: number }[],
): Totals =>
  Object.fromEntries(all.map(({ month, net, paid }) => [month, { net, paid }]));
const nothing = (m: Month, o: Open) =>
  !m.before &&
  !m.cells.length &&
  !m.backs.length &&
  !m.unrated.length &&
  !o.late.count &&
  !o.coming.count &&
  !o.undated.count;

export function LiveMoney({
  who,
  ws,
  page,
  first,
}: {
  who: string;
  ws: string;
  page: 'money' | 'payments';
  first: FirstMoney | null;
}) {
  const w = useWords();
  const [got, setGot] = useState(first);
  const [months, setMonths] = useState<Readonly<Record<string, Month>>>(
    first ? { [first.month.month]: first.month } : {},
  );
  const [totals, setTotals] = useState<Totals | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /** Goes up when something was recorded: what had been read is asked again. */
  const [turn, setTurn] = useState(0);
  const now = got?.today.slice(0, 7) ?? '';
  const param = useSearchParams().get('month');
  /* As far back as the server answers; an older link is this month, as on the first load. */
  const asked =
    param && MONTH.test(param) && param <= now && param >= shift(now, -REACH)
      ? param
      : now;

  /* An answer counts only while its question is still the last one. */
  const latest = useRef('');
  const readMonth = useCallback(
    async (month: string) => {
      latest.current = month;
      setFailed(null);
      const x = await readMoneyAction(who, ws, month, false).catch(() => null);
      if (x) setMonths((m) => ({ ...m, [month]: x.month }));
      else if (latest.current === month) setFailed(month);
    },
    [who, ws],
  );
  useEffect(() => {
    if (!got || months[asked] || failed === asked) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address asks for another month; the answer sets the state
    void readMonth(asked);
  }, [got, asked, months, failed, readMonth]);

  /**
   * After something was recorded, or when the browser brings the page back. A payment may carry a day of an earlier month, so
   * every month that was read is forgotten: the one on the screen is asked again, the others when somebody goes there.
   */
  const refresh = useCallback(async () => {
    const today = now || cairoMonth();
    const [x, here, all] = await Promise.all([
      readMoneyAction(who, ws, today, true).catch(() => null),
      asked && asked !== today
        ? readMoneyAction(who, ws, asked, false).catch(() => null)
        : null,
      totals ? readMonthsAction(who, ws).catch(() => null) : null,
    ]);
    if (x?.open) {
      setGot({ today: x.today, month: x.month, open: x.open });
      setMonths((m) => ({
        [x.month.month]: x.month,
        ...(here
          ? { [here.month.month]: here.month }
          : m[asked] && asked !== x.month.month
            ? { [asked]: m[asked] }
            : {}),
      }));
      if (all) setTotals(totalsOf(all));
      setFailed(null);
    }
    setTurn((n) => n + 1);
    return !!x?.open;
  }, [who, ws, now, asked, totals]);

  /* The other months: when somebody opens the list of them. */
  const [none, setNone] = useState(false);
  const asking = useRef(false);
  const askMonths = useCallback(async () => {
    if (asking.current || totals) return;
    asking.current = true;
    setNone(false);
    const all = await readMonthsAction(who, ws).catch(() => null);
    asking.current = false;
    if (all) setTotals(totalsOf(all));
    else setNone(true);
  }, [who, ws, totals]);
  const others = useMemo(
    () => ({ failed: none, ask: () => void askMonths() }),
    [none, askMonths],
  );
  /* The browser may bring back a page it kept: its numbers are from then. */
  useEffect(() => {
    const back = (e: PageTransitionEvent) => {
      if (e.persisted) void refresh();
    };
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, [refresh]);

  /** What stands on the screen: the month that was asked, or the one before it until it is there. */
  const [shown, setShown] = useState(asked);
  if (shown !== asked && months[asked]) setShown(asked);
  const month = months[shown] ?? got?.month;
  const scale = useMemo(
    () => (month ? scaleOf(month, Object.values(months)) : 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chosen when a month comes up; learning about another later must not make it jump
    [month],
  );
  const money = useMemo(
    (): Money | null =>
      got && month
        ? {
            who,
            gym: ws,
            today: got.today,
            month: { ...month, scale },
            months: reachable(now, month, totals),
            totals: totals
              ? Object.fromEntries(
                  Object.entries(totals).map(([k, x]) => [k, x.net]),
                )
              : null,
            open: got.open,
          }
        : null,
    [got, month, who, ws, now, totals, scale],
  );

  const port = useMemo(
    () => livePort(who, ws, got?.today ?? '', turn),
    [who, ws, got?.today, turn],
  );
  const working = useMemo(
    (): MoneyPort => ({
      ...port,
      record: async (plan, step, on, key) => {
        const a = await recordMoneyAction(
          who,
          ws,
          { sub: plan.sub, clientId: plan.clientId, cur: plan.cur },
          {
            id: step.id,
            seq: step.seq,
            minor: step.minor,
            revision: step.revision,
            tail: step.tail,
          },
          on,
          key,
        );
        if (a === 'done' || a === 'already') {
          /* Not before the button has shown that it is done: the plan would be read again under it and take the receipt along. */
          setTimeout(() => void refresh(), SEAL);
          invalidatePriorities(ws);
        }
        return a;
      },
      upgrade: async (plan, offer, rev, key) => {
        const a = await upgradeMoneyAction(
          who,
          ws,
          { sub: plan.sub, clientId: plan.clientId, cur: plan.cur },
          { id: offer.id, add: offer.add },
          rev,
          key,
        );
        if (a === 'done' || a === 'already')
          setTimeout(() => void refresh(), SEAL);
        return a;
      },
    }),
    [port, who, ws, refresh],
  );

  if (!money)
    return (
      <Blank w={w} page={page} kind="failed" again={() => void refresh()} />
    );
  if (nothing(money.month, money.open))
    return <Blank w={w} page={page} kind="empty" />;
  return (
    <BookProvider
      money={money}
      port={working}
      waiting={shown !== asked && failed !== asked}
      failed={failed === asked ? () => void readMonth(asked) : undefined}
      months={others}
    >
      <DeskProvider>{page === 'money' ? <Length /> : <Ledger />}</DeskProvider>
    </BookProvider>
  );
}
const cairoMonth = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
  })
    .format(new Date())
    .slice(0, 7);

/** The questions. A longer list only asks for the pages it doesn't have yet. */
function livePort(
  who: string,
  ws: string,
  today: string,
  turn: number,
): Omit<MoneyPort, 'record' | 'upgrade'> {
  const had = new Map<string, OpenPage | PayPage>();
  async function pages<T extends OpenPage | PayPage>(
    key: string,
    size: number,
    ask: (page: number) => Promise<T | null>,
  ): Promise<T | null> {
    const all: T[] = [];
    for (let n = 1; n <= Math.ceil(size / PAGE); n++) {
      const name = `${turn}|${key}|${n}`;
      const x = (had.get(name) as T | undefined) ?? (await ask(n));
      if (!x) return null;
      had.set(name, x);
      all.push(x);
      if (x.rows.length < PAGE) break;
    }
    const seen = new Set<string>();
    return {
      ...all.at(-1)!,
      /* Somebody may have paid between two pages; nobody is listed twice for it. */
      rows: all
        .flatMap((x) => x.rows as { id: string }[])
        .filter((r) => !seen.has(r.id) && seen.add(r.id)),
    } as unknown as T;
  }
  return {
    records: (month, keep, asked) =>
      readLinesAction(who, ws, month, keep, '', 1, 6, asked ?? null),
    list: (month, keep, q, size) =>
      pages(
        `in|${month}|${keep.day ?? ''}|${keep.pack ?? ''}|${q}`,
        size,
        (n) => readLinesAction(who, ws, month, keep, q, n, PAGE, null),
      ),
    open: (kind, q, size) =>
      pages(`${kind}|${q}`, size, (n) =>
        readOpenPageAction(who, ws, kind, q, n, PAGE, today),
      ),
    plan: (id) => readPlanAction(who, ws, id),
    upgrades: (plan) => readUpgradesAction(who, ws, plan.sub),
  };
}
