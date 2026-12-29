'use client';

/**
 * The page on real data. The shell already keeps the list of what is waiting for the menu and the bell; this reads what
 * is inside, and shows the two together only once both are in, so counts and names always agree.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  approveClientsAction,
  approveSalariesAction,
  changeSeatsAction,
  readPriorityDetailsAction,
  recordPaymentsAction,
  type Outcome,
} from '../../../app/(app)/po-priority-decisions';
import { decisionHref } from '../../../lib/platform-owner/decision-href';
import type {
  PriorityDetail,
  PriorityDetails,
} from '../../../lib/platform-owner/priority-details';
import { waitingSince } from '../../../lib/platform-owner/priority-order';
import { useDeckContext } from '../deck/context';
import {
  PrioritiesContext,
  type Done,
  type Priorities,
  type Reason,
} from './context';
import { itemsFrom, pageTime, type Feed } from './live-model';
import { poPlan } from './poPlan';
import { TheLine } from './TheLine';
import type { Item } from './model';

const EVERY = 5 * 60_000;
const TEN = 10;
type Shown = { feed: Feed; details: PriorityDetails | null };

export function LivePriorities({
  details: first,
}: {
  /** Streamed by the page, so the names are on their way before this code has loaded. */
  details: Promise<PriorityDetails | null>;
}) {
  return (
    <Provider first={first}>
      <TheLine />
    </Provider>
  );
}

function Provider({
  first,
  children,
}: {
  first: Promise<PriorityDetails | null>;
  children: ReactNode;
}) {
  const shell = useDeckContext()!;
  const { asOf, decisions, refresh, markRead, byId } = shell;
  const [shown, setShown] = useState<Shown | null>(null);
  const [insideFailed, setInsideFailed] = useState(false);
  const [last, setLast] = useState<Done | null>(null);

  /* What was settled here, and how many settlements there had been by then. A reading that began later knows of it. */
  const settled = useRef(0);
  const [gone, setGone] = useState<ReadonlyMap<string, number>>(new Map());
  const asked = useRef(0);
  const best = useRef<PriorityDetails | null>(null);
  const start = useRef<Promise<PriorityDetails | null> | null>(first);
  const feed = useRef<Feed | null>(null);

  const read = useCallback(async () => {
    const n = ++asked.current;
    const knows = settled.current;
    const streamed = start.current;
    start.current = null;
    let next: PriorityDetails | null = null;
    try {
      /* Awaited, not chained: a promise streamed by React has no working `catch`. */
      next = await (streamed ?? readPriorityDetailsAction());
    } catch {
      // Unanswered. The last good answer stays.
    }
    if (n !== asked.current) return;
    setInsideFailed(!next);
    if (next) {
      best.current = next;
      setGone((old) => {
        const kept = [...old].filter(([, at]) => at > knows);
        return kept.length === old.size ? old : new Map(kept);
      });
    }
    if (feed.current)
      setShown({ feed: feed.current, details: next ?? best.current });
  }, []);

  /* Every new reading of the list is followed by what is inside it. */
  useEffect(() => {
    if (asOf === null) return;
    feed.current = { asOf, items: decisions };
    void read();
    // Marking something as read changes the list but not what is waiting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asOf, read]);
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh(true);
    }, EVERY);
    return () => clearInterval(id);
  }, [refresh]);

  const items = useMemo(
    () => (shown ? itemsFrom(shown.feed, shown.details, gone) : []),
    [shown, gone],
  );
  const now = shown ? pageTime(shown.feed, shown.details) : 0;
  const inside = useMemo(
    () => new Map(shown?.details?.items.map((d) => [d.eventKey, d])),
    [shown],
  );

  /* The same question keeps its key until it is answered, so asking again after a lost answer cannot act twice. */
  const keys = useRef(new Map<string, string>());
  const keyFor = (question: string) => {
    const had = keys.current.get(question);
    if (had) return had;
    const key = crypto.randomUUID();
    keys.current.set(question, key);
    return key;
  };
  const hide = (ids: string[]) => {
    const at = ++settled.current;
    setGone((old) => new Map([...old, ...ids.map((id) => [id, at] as const)]));
  };
  const running = useRef(false);

  const settle: NonNullable<Priorities['settle']> = async (
    item,
    ids,
    on = '',
  ) => {
    const d = inside.get(item.key);
    if (running.current || !d) return;
    running.current = true;
    setLast(null);
    const want = new Set(ids);
    const question = (id: string) => `${item.key}/${id}|${on}`;
    const { answers, names } = await send(d, item, want, on, (id) =>
      keyFor(question(id)),
    );
    for (const a of answers)
      if (a.refused !== 'unsure') keys.current.delete(question(a.id));
    const ok = answers.filter((a) => !a.refused).map((a) => a.id);
    const missed = answers.filter((a) => a.refused);
    const suspended = !!item.ws && byId.get(item.ws)?.status === 'suspended';
    const why = missed.map((a): Reason => {
      if (a.refused === 'changed' && a.waitsFor && !ok.includes(a.waitsFor))
        return 'earlier';
      return a.refused === 'unsure' && suspended ? 'suspended' : a.refused!;
    });
    hide(ok.map((id) => `${item.key}/${id}`));
    setLast({
      id: Date.now(),
      item,
      n: ok.length,
      ...(missed.length
        ? {
            missed: {
              name: names.get(missed[0]!.id) ?? '',
              more: missed.length - 1,
              reason: why.every((r) => r === why[0]) ? why[0]! : null,
            },
          }
        : {}),
    });
    running.current = false;
    void refresh();
  };

  const seats: NonNullable<Priorities['seats']> = async (item, kind, to) => {
    if (item.kind !== 'capacity' || !item.ws || running.current) return false;
    const seat = item.seats.find((s) => s.kind === kind);
    if (!seat) return false;
    running.current = true;
    setLast(null);
    const change = (from: number, next: number) =>
      changeSeatsAction({
        workspaceId: item.ws!,
        kind,
        from,
        to: next,
      }).catch(() => 'unsure' as const);
    const kept = (reason: Reason): Done => ({
      id: Date.now(),
      item,
      n: 0,
      missed: { name: '', more: 0, reason },
    });
    const refused = await change(seat.limit, to);
    const id = `${item.key}/${kind}`;
    if (refused) setLast(kept(refused));
    else {
      hide([id]);
      setLast({
        id: Date.now(),
        item,
        n: to,
        undo: () => {
          if (running.current) return;
          running.current = true;
          void change(to, seat.limit).then((no) => {
            running.current = false;
            if (no) return setLast(kept(no));
            settled.current += 1;
            setGone((old) => {
              const next = new Map(old);
              next.delete(id);
              return next;
            });
            setLast(null);
            void refresh();
          });
        },
      });
    }
    running.current = false;
    void refresh();
    return !refused;
  };

  const seen = useCallback((key: string) => void markRead([key]), [markRead]);
  const status = shown
    ? 'ready'
    : shell.status === 'error'
      ? 'failed'
      : 'loading';
  const page: Priorities = {
    plan: poPlan,
    now,
    status,
    stale: shell.stale || (insideFailed && !!shown?.details),
    /* A newer list is here and what is inside it is still on its way. */
    busy: shell.busy || (asOf !== null && shown?.feed.asOf !== asOf),
    items,
    last,
    dismiss: () => setLast(null),
    retry: () => void refresh(),
    rowsFailed: (key) => {
      const d = inside.get(key);
      return (
        !d ||
        ('rows' in d && !d.rows.length) ||
        ('seats' in d && !d.seats.length)
      );
    },
    retryRows: read,
    settle,
    seats,
    seen,
    hrefOf: (item) => {
      const f = shown?.feed.items.find((x) => x.eventKey === item.key);
      return f ? decisionHref(f, waitingSince(f)) : '/priority';
    },
  };
  return <PrioritiesContext value={page}>{children}</PrioritiesContext>;
}

type Answer = Outcome & { waitsFor?: string | null };
/** Ten at a time and in order: a plan's earlier payment goes before its later one. */
async function send(
  d: PriorityDetail,
  item: Item,
  want: ReadonlySet<string>,
  on: string,
  key: (id: string) => string,
): Promise<{ answers: Answer[]; names: Map<string, string> }> {
  const answers: Answer[] = [];
  const names = new Map<string, string>();
  async function each<T extends { name: string }>(
    rows: T[],
    idOf: (row: T) => string,
    ask: (some: (T & { requestKey: string })[]) => Promise<Outcome[] | null>,
    waitsFor?: (row: T) => string | null,
  ) {
    const mine = rows.filter((r) => want.has(idOf(r)));
    for (const r of mine) names.set(idOf(r), r.name);
    let lost = false;
    for (let i = 0; i < mine.length; i += TEN) {
      const some = mine.slice(i, i + TEN);
      const got: Outcome[] | null = lost
        ? null
        : await ask(
            some.map((r) => ({ ...r, requestKey: key(idOf(r)) })),
          ).catch(() => null);
      /* No answer at all: the rest would most likely meet the same. Nobody is told it went through. */
      lost ||= !got;
      for (const r of some) {
        const id = idOf(r);
        const a = got?.find((x) => x.id === id);
        answers.push({
          id,
          refused: a ? a.refused : 'unsure',
          waitsFor: waitsFor?.(r),
        });
      }
    }
  }
  if (d.kind === 'registration')
    await each(
      d.rows,
      (r) => r.clientId,
      (some) => approveClientsAction(item.ws!, some, on),
    );
  else if (d.kind === 'overdue')
    await each(
      [...d.rows].sort((a, b) => a.seq - b.seq),
      (r) => r.obligationId,
      (some) => recordPaymentsAction(item.ws!, some, on),
      (r) => r.after,
    );
  else if (d.kind === 'payroll')
    await each(
      d.rows,
      (r) => r.employeeId,
      (some) =>
        approveSalariesAction(
          item.key.slice('payroll:'.length),
          some.map((r) => ({
            employeeId: r.employeeId,
            amountMinor: r.amountMinor!,
            currency: r.currency!,
            requestKey: r.requestKey,
          })),
        ),
    );
  return { answers, names };
}
