/**
 * The monthly order of one workspace's clients, as the page needs it. No score, answer or weight is part of this
 * shape on purpose: spec 024 (FR-023, FR-024) keeps them on the server.
 */
export const PUBLIC = 5;

/** What put a client above the next one when both have the same score. */
export type Tie = 'adherence' | 'date' | 'registration' | 'kept';
export type Entry = {
  id: string;
  /** null: ranked when the month was prepared, not shown any more. The place stays, the name does not. */
  name: string | null;
  rank: number;
  /** Same score as the next place, and the rule that decided. Absent: a higher score. */
  tie?: Tie;
};
export type OutReason =
  | 'checkin'
  | 'weight'
  | 'goal'
  | 'days'
  | 'frozen'
  | 'ended'
  | 'future'
  | 'none'
  | 'overdue'
  | 'username'
  | 'record'
  | 'opted';
export type Out = {
  id: string;
  /** null: this client never chose a username. */
  name: string | null;
  why: OutReason;
  days?: number;
};
export type Result = {
  id: string;
  /** YYYY-MM */
  month: string;
  state: 'waiting' | 'approved' | 'rejected';
  /** Cairo day, or day and time. Check-ins up to this moment are counted. */
  prepared: string;
  decided?: string;
  entries: Entry[];
  out: Out[] | null;
  /** Whether the rule behind each place was kept when the month was prepared. */
  reasons: boolean;
};
/** What became of a decision nobody answered, by the state the database is in now. */
export const settledOf = (
  ledger: { results: readonly Pick<Result, 'id' | 'state'>[] },
  id: string,
  v: 'approve' | 'reject',
): 'done' | 'conflict' | 'unsaved' | 'failed' => {
  const now = ledger.results.find((r) => r.id === id)?.state;
  if (!now) return 'failed';
  if (now === 'waiting') return 'unsaved';
  return (now === 'approved') === (v === 'approve') ? 'done' : 'conflict';
};
export type Ledger = {
  /** First month with a result, or the running one. */
  since: string;
  /** The workspace feature switch. Off: nothing can be prepared or approved, and clients see nothing. */
  on: boolean;
  /** In the order they were prepared. */
  results: Result[];
};

export type MonthState =
  'visible' | 'past' | 'waiting' | 'rejected' | 'open' | 'missed';

export const monthOf = (day: string) => day.slice(0, 7);
export const shift = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
export const lastDay = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
export const daysLeft = (today: string) =>
  Number(lastDay(monthOf(today)).slice(8)) - Number(today.slice(8));

/** What clients see now: the approved result decided last. */
export const visibleOf = (l: Ledger) =>
  l.results
    .filter((r) => r.state === 'approved')
    .sort((a, b) => a.decided!.localeCompare(b.decided!))
    .at(-1);
export const waitingOf = (l: Ledger) =>
  l.results.find((r) => r.state === 'waiting');
export const resultOf = (l: Ledger, month: string) =>
  l.results.filter((r) => r.month === month).at(-1);

export function stateOf(l: Ledger, month: string, today: string): MonthState {
  const r = resultOf(l, month);
  if (!r) return month === monthOf(today) ? 'open' : 'missed';
  if (r.state === 'approved')
    return l.on && visibleOf(l)?.id === r.id ? 'visible' : 'past';
  return r.state;
}

/** The order a result is held against: what clients saw when it was (or will be) decided. */
export function beforeOf(l: Ledger, r: Result): Result | undefined {
  const approved = l.results.filter(
    (x) => x.state === 'approved' && x.id !== r.id,
  );
  return approved
    .filter((x) => !r.decided || x.decided! < r.decided)
    .sort((a, b) => a.decided!.localeCompare(b.decided!))
    .at(-1);
}

export function monthsOf(l: Ledger, today: string): string[] {
  const out: string[] = [];
  for (let m = l.since; m <= monthOf(today); m = shift(m, 1)) out.push(m);
  return out;
}

/** The names everyone sees: the first five that may be shown. Clients see them numbered 1 to 5, whatever the ranks. */
export const publicOf = (r?: Result) => {
  const five: Entry[] = [];
  for (const e of r?.entries ?? []) {
    if (e.name) five.push(e);
    if (five.length === PUBLIC) break;
  }
  return five;
};
/** The rank of the last name everyone sees. 0: nobody. */
export const edgeOf = (r?: Result) => publicOf(r).at(-1)?.rank ?? 0;

/** One client's rank in every month up to a given one. `null` rank: there was a result, without this client. */
export function pathOf(l: Ledger, id: string, upTo: string) {
  const months = new Map<string, Result>();
  for (const r of l.results)
    if (r.month <= upTo && (r.state !== 'rejected' || r.month === upTo))
      months.set(r.month, r);
  const first = [...months.keys()].sort()[0];
  const out: { month: string; result?: Result; rank: number | null }[] = [];
  if (!first) return out;
  for (let m = first; m <= upTo; m = shift(m, 1)) {
    const result = months.get(m);
    out.push({
      month: m,
      result,
      rank: result?.entries.find((e) => e.id === id)?.rank ?? null,
    });
  }
  return out;
}

/* ------------------------------------------------------ across workspaces */

export type Kind = 'open' | 'wait' | 'done' | 'off';
/** Where each of the new public five stood before (0 to 4, null: outside), and the old places nobody kept. */
export type Moves = { from: (number | null)[]; lost: number[]; had: number };
export type Look = {
  id: string;
  kind: Kind;
  /** The month clients see now. */
  seen?: string;
  waiting?: { month: string; prepared: string };
  moves: Moves;
};
export function movesOf(now: readonly string[], old: readonly string[]): Moves {
  return {
    from: now.map((id) => {
      const i = old.indexOf(id);
      return i < 0 ? null : i;
    }),
    lost: old.flatMap((id, i) => (now.includes(id) ? [] : [i])),
    had: old.length,
  };
}
/** The same summary from a full ledger. */
export function lookOf(id: string, l: Ledger, today: string): Look {
  const wait = waitingOf(l),
    seen = visibleOf(l),
    ids = (r?: Result) => publicOf(r).map((e) => e.id);
  const kind: Kind = !l.on
    ? 'off'
    : wait
      ? 'wait'
      : seen?.month === monthOf(today)
        ? 'done'
        : 'open';
  return {
    id,
    kind,
    seen: seen?.month,
    waiting: wait && { month: wait.month, prepared: wait.prepared },
    moves: wait
      ? movesOf(ids(wait), ids(seen))
      : movesOf(ids(seen), ids(seen && beforeOf(l, seen))),
  };
}

export function changeOf(r: Result, before?: Result) {
  const now = publicOf(r),
    old = publicOf(before);
  return {
    enter: before ? now.filter((e) => !old.some((o) => o.id === e.id)) : [],
    leave: old.filter((o) => !now.some((e) => e.id === o.id)),
  };
}

/* ------------------------------------------------------------ the rows on screen */

export type Slot =
  | { kind: 'row'; rank: number; y: number; h: number }
  | { kind: 'line'; y: number; h: number }
  | { kind: 'fold'; from: number; to: number; y: number; h: number };
export type Sizes = { top: number; row: number; line: number; fold: number };

/** Which places are drawn, and where. `edge` is the rank of the last public name: the threshold follows it. Both orders use the same places, so a line that is level means "did not move". */
export function layout(
  count: number,
  open: readonly (readonly [number, number])[],
  s: Sizes,
  edge = PUBLIC,
  /** Nobody is in the newer order yet: there is nothing to draw a threshold under. */
  bare = false,
) {
  const slots: Slot[] = [];
  const at = new Map<number, number>();
  let y = 0;
  const shown = (n: number) => open.some(([a, b]) => n >= a && n <= b);
  let n = 1;
  while (n <= count) {
    if (shown(n)) {
      const h = n <= edge ? s.top : s.row;
      slots.push({ kind: 'row', rank: n, y, h });
      at.set(n, y + h / 2);
      y += h;
      if (n === edge && !bare) {
        slots.push({ kind: 'line', y, h: s.line });
        y += s.line;
      }
      n++;
      continue;
    }
    const from = n;
    while (n <= count && !shown(n)) n++;
    slots.push({ kind: 'fold', from, to: n - 1, y, h: s.fold });
    for (let k = from; k < n; k++) at.set(k, y + s.fold / 2);
    y += s.fold;
  }
  return { slots, at, height: y };
}
