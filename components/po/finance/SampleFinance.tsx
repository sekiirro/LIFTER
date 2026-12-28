'use client';

/** The money pages on sample records, inside the real shell. For the showcase only: nothing here reaches a server. */
import { useMemo, type ReactNode } from 'react';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import { DeckShell } from '../deck/DeckView';
import { parsePrefs, type DeckBoot, type DeckPort } from '../deck/port';
import { addDays, monthOf, read, type Book, type Workspace } from './model';
import type { Answer, Found, Port } from './port';
import { sample, STATES, TODAY, type SampleState } from './sample/money';
import { Steps } from './Steps';
import { FinanceStore, useFin } from './store';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A moment on the road, then a yes. In one of the samples every answer is a no. */
function portFor(state: SampleState, book: Book): Port {
  let n = 0;
  async function yes<T extends object>(give: T): Promise<Answer<T>> {
    await wait(420);
    return state === 'trouble'
      ? { ok: false, why: 'failed' }
      : { ok: true, ...give };
  }
  /** What was given back while looking at the sample. */
  const gone = new Map<string, number>(),
    risen = new Set<string>();
  const day = TODAY,
    moved = () => yes({ day, rev: ++n, event: `e-${n}` });
  return {
    live: false,
    record: moved,
    undo: moved,
    rate: () => yes({}),
    prices: () => yes({}),
    pay: () => yes({ day }),
    close: () => yes({ unsettled: 0, waiting: 0 }),
    line: () => yes({ line: `l-new-${++n}` }),
    purchase: async (sub) => {
      await wait(420);
      if (state === 'trouble') return null;
      const mine = book.payments.filter((p) => p.client === sub),
        owed = book.dues.filter((d) => d.client === sub),
        any = mine[0] ?? owed[0],
        cur = any?.cur ?? 'EGP',
        paid = mine.reduce((q, p) => q + p.minor, 0),
        back =
          (gone.get(sub) ?? 0) +
          book.refunds
            .filter((r) => r.client === sub)
            .reduce((q, r) => q + r.minor, 0),
        rate = any ? any.share / any.minor : 0,
        offer = (id: string, name: string, days: number, add: number) => ({
          id,
          name,
          days,
          price: paid + add,
          add,
          share: Math.round(add * rate),
          until: addDays(TODAY, days),
        });
      return {
        cur,
        pack: book.clients[sub]?.pack ?? '',
        days: 30,
        refund: {
          left: Math.max(0, paid - back),
          back,
          rev: mine.length,
          owes: owed.reduce((q, d) => q + d.minor, 0),
          unpaid: owed.length,
          renewed: 0,
          ended: false,
          coaches: book.staff
            .filter((q) => q.role === 'coach')
            .map((q, k) => ({ id: q.id, name: q.name, own: !k })),
        },
        upgrade: {
          rev: 0,
          owes: owed.reduce((q, d) => q + d.minor, 0),
          why: owed.length
            ? 'owes'
            : back && back >= paid
              ? 'closed'
              : risen.has(sub)
                ? 'none'
                : null,
          back,
          offers:
            owed.length || risen.has(sub) || (back && back >= paid)
              ? []
              : [
                  offer('o-1', 'Move Better Plus', 60, 50_000 + back),
                  offer(
                    'o-2',
                    'Strong All Year with a personal coach',
                    180,
                    210_000 + back,
                  ),
                ],
        },
      };
    },
    refund: async (row) => {
      const r = await yes({ day });
      if (r.ok) gone.set(row.sub, (gone.get(row.sub) ?? 0) + row.minor);
      return r;
    },
    upgrade: async (row) => {
      const r = await yes({ day, id: `up-${++n}` });
      if (r.ok) risen.add(row.sub);
      return r;
    },
    find: async (term) => {
      await wait(200);
      const out: Found[] = [];
      for (const p of [...book.payments].sort((a, b) =>
        b.on.localeCompare(a.on),
      )) {
        const c = book.clients[p.client]!;
        if (
          c.name.toLowerCase().includes(term.toLowerCase()) &&
          !out.some((q) => q.client === c.id)
        )
          out.push({
            client: c.id,
            name: c.name,
            ws: c.ws,
            on: p.on,
            open: p.id.replace(/^p-/, ''),
          });
      }
      return out.slice(0, 6);
    },
    bases: (_, rows) =>
      yes({ revs: Object.fromEntries(rows.map((r) => [r.id, r.rev + 1])) }),
    read: async () => {
      await wait(700);
      return {
        today: TODAY,
        clients: book.clients,
        plans: {},
        people: book.staff.map((s) => ({
          id: s.id,
          name: s.name,
          role: s.role,
          ws: s.ws,
          cur: s.cur,
          joined: s.joined,
          look: s.look,
        })),
        prices: book.prices,
        open: { workspaces: book.workspaces, dues: book.dues },
        year: { first: book.first, money: [], pay: [] },
        months: Object.fromEntries(
          Array.from(
            { length: 12 },
            (_, i) => `2026-${String(i + 1).padStart(2, '0')}`,
          ).map((m) => [
            m,
            {
              payments: book.payments.filter((p) => monthOf(p.on) === m),
              refunds: book.refunds.filter((r) => monthOf(r.on) === m),
              pay: Object.fromEntries(
                book.staff.flatMap((s) => (s.pay[m] ? [[s.id, s.pay[m]]] : [])),
              ),
              points: Object.fromEntries(
                Object.entries(book.points).flatMap(([k, p]) =>
                  k.endsWith(`|${m}`) ? [[k.slice(0, -8), p]] : [],
                ),
              ),
              reviews: book.reviews,
            },
          ]),
        ),
      };
    },
  };
}

export function SampleFinance({
  state,
  children,
}: {
  state: SampleState;
  children: ReactNode;
}) {
  // eslint-disable-next-line react-hooks/preserve-manual-memoization -- the shell must not start again while the sample is the same
  const book = useMemo(() => sample(state), [state]),
    base = `/showcase/po-finance/${state}`,
    { boot, port } = useMemo(() => shell(book, state), [book, state]),
    money = useMemo(() => portFor(state, book), [state, book]);
  return (
    <DeckShell boot={boot} port={port} base={base}>
      <FinanceStore
        port={money}
        start={
          state === 'loading' ? undefined : state === 'failed' ? null : book
        }
        today={TODAY}
        base={base}
        memory={`sample-${state}`}
      >
        <Place>{children}</Place>
        <Choose state={state} />
      </FinanceStore>
    </DeckShell>
  );
}
const Place = ({ children }: { children: ReactNode }) =>
  useFin().place ? <Steps /> : children;
const NAME: Record<SampleState, string> = {
  full: 'A normal December',
  hard: 'Salaries above the share',
  huge: '64 people, 12 workspaces',
  done: 'Everything paid',
  first: 'The first month',
  empty: 'No money yet',
  loading: 'Loading',
  failed: 'Nothing loaded',
  trouble: 'Saving fails',
  worst: 'Worst case',
};
/** The showcase's own control. It is not part of the pages. */
const Choose = ({ state }: { state: SampleState }) => (
  <aside className="sx-lab">
    <span>Sample</span>
    <select
      aria-label="Sample"
      value={state}
      onChange={(e) => {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- another sample is loaded from the start on purpose
        window.location.href = `/showcase/po-finance/${e.target.value}/reports`;
      }}
    >
      {STATES.map((s) => (
        <option key={s} value={s}>
          {NAME[s]}
        </option>
      ))}
    </select>
  </aside>
);

/** The shell's own facts, read from the same sample, so its cards and counters agree with the page. */
function shell(
  book: Book,
  state: SampleState,
): { boot: DeckBoot; port: DeckPort } {
  const now = read(book, monthOf(TODAY));
  const people = (id: string) =>
    Object.values(book.clients).filter((c) => c.ws === id).length;
  const cards = book.workspaces.map((w) => ({
    id: w.id,
    label: w.name,
    finish: w.finish,
    clients: people(w.id),
    since: 2025,
  }));
  const items: PoPriority[] = [];
  const add = (
    kind: PoPriority['kind'],
    w: Workspace | null,
    quantity: number,
    since: string,
    href: string,
  ) =>
    quantity &&
    items.push({
      eventKey: `${kind}:${w?.id ?? 'platform'}`,
      kind,
      workspaceId: w?.id ?? null,
      workspaceName: w?.name ?? 'LIFTER',
      createdAt: new Date(`${since}T09:00:00Z`).toISOString(),
      quantity,
      href,
      read: true,
    });
  for (const w of book.workspaces) {
    const late = now.dues.filter((d) => d.ws === w.id && d.on && d.on < TODAY);
    add(
      'overdue',
      w,
      late.length,
      late[0]?.on ?? TODAY,
      `/payments?workspace=${w.id}`,
    );
    add(
      'fx_pending',
      w,
      now.pays.filter((p) => p.ws === w.id && p.rate === null).length,
      '2026-12-22',
      `/reports?workspace=${w.id}`,
    );
  }
  add('payroll', null, now.salaries.unpaid, addDays(TODAY, -2), '/payroll');
  const facts = { items, unread: 0, asOf: `${TODAY}T10:00:00Z` };
  return {
    boot: {
      userId: `finance-${state}`,
      profile: { name: 'Mariam Samy', email: 'owner@example.test' },
      workspaces: cards,
      total: cards.length,
      prefs: { ...parsePrefs(undefined), pins: cards[0] ? [cards[0].id] : [] },
      facts: Promise.resolve({ decisions: facts, clients: null }),
    },
    port: {
      decisions: async () => facts,
      markRead: async () => true,
      signOut: async () => false,
      findClients: async () => [],
      findWorkspaces: async (term) =>
        cards.filter((w) => w.label.toLowerCase().includes(term.toLowerCase())),
      resolveWorkspace: async (id) =>
        cards.find((w) => w.id === id) ?? 'missing',
    },
  };
}
