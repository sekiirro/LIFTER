/**
 * The coach's Check-ins page as the database tells it (20270330033000). Safe for the browser. The whole gym or the coach's own
 * clients, a page at a time: every total comes with the page, never from the rows that happen to be loaded. An answer that is
 * not exactly what was agreed is no answer.
 */
import {
  bucketOf,
  slotOf,
  SLOTS,
  sortRows,
  type BoardRow,
  type Bucket,
  type Slot,
  type Sort,
} from '../workforce/checkin-board-model';
import type { FollowupStatus, FormStatus } from '../workforce/types';

export const PAGE = 8;
export const TABS = ['review', 'waiting', 'done', 'disputed'] as const;
export type Tab = (typeof TABS)[number];
export type State = Bucket | 'disputed';
const STATES: readonly State[] = [
  'onTime',
  'late',
  'overdue',
  'awaiting',
  'missing',
  'disputed',
];
export type View = Tab | 'all' | Bucket | Slot;
export const isTab = (v: View): v is Tab | 'all' =>
  v === 'all' || (TABS as readonly string[]).includes(v);
export const isSlot = (v: View): v is Slot =>
  (SLOTS as readonly string[]).includes(v);
export const VIEWS: readonly View[] = [
  ...TABS,
  'all',
  'onTime',
  'late',
  'overdue',
  'awaiting',
  'missing',
  ...SLOTS,
];
export const SORTS: readonly Sort[] = ['urgent', 'newest', 'oldest', 'name'];

export type Query = {
  /** Only clients whose coach I am now. */
  mine: boolean;
  view: View;
  search: string;
  sort: Sort;
  /** From 1. */
  page: number;
};
export const FIRST: Query = {
  mine: false,
  view: 'review',
  search: '',
  sort: 'urgent',
  page: 1,
};

/** One check-in in the list. Its answers come when it is opened. */
export type Line = {
  assignmentId: string;
  clientId: string;
  clientName: string;
  telegram: string | null;
  mine: boolean;
  scheduledAt: string;
  submittedAt: string | null;
  followupAt: string | null;
  formStatus: FormStatus;
  tab: Tab;
  /** Why the platform owner did not accept the review, if they did not. */
  rejected: string | null;
};
export type Cell = {
  id: string;
  name: string;
  slot: Slot;
  submittedAt: string;
  mine: boolean;
};
export type Board = {
  /** What waits for a review now: the gym's, and that of my own clients. Whatever is chosen. */
  open: { gym: number; mine: number };
  buckets: Record<State, number>;
  /** With the search. */
  tabs: Record<Tab, number>;
  /** Of the chosen view. */
  total: number;
  slots: Record<Slot, number>;
  /** The first twelve of every column of the chart. */
  cells: Cell[];
  rows: Line[];
};
export type Answers = Record<string, unknown>;
export type Opened = {
  row: Line;
  answers: Answers | null;
  previous: { assignmentId: string; answers: Answers } | null;
  history: Line[];
  next: { id: string; name: string } | null;
};

const DAY = 86_400_000;
export const dueOf = (r: { submittedAt: string | null }) =>
  r.submittedAt && new Date(Date.parse(r.submittedAt) + DAY).toISOString();
export const followupOf = (r: Line, now: number): FollowupStatus =>
  r.tab === 'disputed'
    ? 'Disputed'
    : r.tab === 'done'
      ? 'Followed Up'
      : r.submittedAt && now > Date.parse(dueOf(r)!)
        ? 'Late'
        : 'Pending';
export const toBoardRow = (r: Line): BoardRow => ({
  assignmentId: r.assignmentId,
  clientId: r.clientId,
  name: r.clientName,
  username: null,
  telegram: r.telegram,
  phone: null,
  trainerId: null,
  trainerName: null,
  scheduledAt: r.scheduledAt,
  submittedAt: r.submittedAt,
  dueAt: dueOf(r),
  reviewedAt: r.followupAt,
  reviewerName: null,
  formStatus: r.formStatus,
  rejected: r.rejected,
});

type Raw = Record<string, unknown>;
const isRaw = (x: unknown): x is Raw =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const text = (x: unknown): x is string => typeof x === 'string' && x !== '';
const stamp = (x: unknown): x is string =>
  text(x) && !Number.isNaN(Date.parse(x));
const orNull = (x: unknown, ok: (x: unknown) => boolean) => x === null || ok(x);
const count = (x: unknown): x is number =>
  typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const FORMS: readonly unknown[] = [
  'Scheduled',
  'Client Overdue',
  'Awaiting Client',
  'Submitted',
];

function lineFrom(x: unknown, of?: Line): Line | null {
  if (!isRaw(x)) return null;
  const name = of?.clientName ?? x.name;
  const client = of?.clientId ?? x.client_id;
  if (
    !text(x.id) ||
    !text(client) ||
    typeof name !== 'string' ||
    !stamp(x.scheduled_at) ||
    !orNull(x.submitted_at, stamp) ||
    !orNull(x.reviewed_at, stamp) ||
    !FORMS.includes(x.form_status) ||
    !(TABS as readonly unknown[]).includes(x.tab) ||
    !orNull(x.rejected, (r) => typeof r === 'string') ||
    (!of &&
      (typeof x.mine !== 'boolean' ||
        !orNull(x.telegram, (v) => typeof v === 'string')))
  )
    return null;
  return {
    assignmentId: x.id,
    clientId: client,
    clientName: name,
    telegram: of ? of.telegram : (x.telegram as string | null),
    mine: of ? of.mine : (x.mine as boolean),
    scheduledAt: x.scheduled_at,
    submittedAt: x.submitted_at as string | null,
    followupAt: x.reviewed_at as string | null,
    formStatus: x.form_status as FormStatus,
    tab: x.tab as Tab,
    rejected: x.rejected as string | null,
  };
}
function countsFrom<K extends string>(
  x: unknown,
  keys: readonly K[],
): Record<K, number> | null {
  if (!isRaw(x)) return null;
  const out = {} as Record<K, number>;
  for (const k of keys) out[k] = 0;
  for (const [k, n] of Object.entries(x)) {
    if (!(keys as readonly string[]).includes(k) || !count(n)) return null;
    out[k as K] = n;
  }
  return out;
}
const all = <T>(list: unknown, read: (x: unknown) => T | null): T[] | null => {
  if (!Array.isArray(list)) return null;
  const out = list.map(read);
  return out.includes(null) ? null : (out as T[]);
};

export function boardFrom(x: unknown): Board | null {
  if (!isRaw(x) || x.status !== 'ok' || !isRaw(x.open)) return null;
  const buckets = countsFrom(x.buckets, STATES);
  const tabs = countsFrom(x.tabs, TABS);
  const slots = countsFrom(x.slots, SLOTS);
  const rows = all(x.rows, (r) => lineFrom(r));
  const cells = all(x.cells, (c): Cell | null =>
    isRaw(c) &&
    text(c.id) &&
    typeof c.name === 'string' &&
    (SLOTS as readonly unknown[]).includes(c.slot) &&
    stamp(c.submitted_at) &&
    typeof c.mine === 'boolean'
      ? {
          id: c.id,
          name: c.name,
          slot: c.slot as Slot,
          submittedAt: c.submitted_at,
          mine: c.mine,
        }
      : null,
  );
  const { gym, mine } = x.open;
  if (!buckets || !tabs || !slots || !rows || !cells) return null;
  if (!count(gym) || !count(mine) || !count(x.total)) return null;
  return {
    open: { gym, mine },
    buckets,
    tabs,
    total: x.total,
    slots,
    cells,
    rows,
  };
}

export function openedFrom(x: unknown): Opened | 'gone' | null {
  if (isRaw(x) && x.status === 'gone') return 'gone';
  if (!isRaw(x) || x.status !== 'ok') return null;
  const row = lineFrom(x.row);
  if (!row) return null;
  const history = all(x.history, (h) => lineFrom(h, row));
  if (!history || !orNull(x.answers, isRaw)) return null;
  const { previous: p, next: n } = x;
  if (n !== null && !(isRaw(n) && text(n.id) && typeof n.name === 'string'))
    return null;
  if (p !== null && !(isRaw(p) && text(p.id))) return null;
  return {
    row,
    answers: x.answers as Answers | null,
    previous:
      isRaw(p) && isRaw(p.answers)
        ? { assignmentId: p.id as string, answers: p.answers }
        : null,
    history,
    next: isRaw(n) ? { id: n.id as string, name: n.name as string } : null,
  };
}

/* ---- the same answers from made-up rows, for the preview of the page */
export type Sample = Line & { answers: Answers | null };
const matches = (r: Line, search: string) => {
  const q = search.trim().toLocaleLowerCase().replace(/^@/, '');
  return (
    !q ||
    [r.clientName, r.telegram].some((v) => v?.toLocaleLowerCase().includes(q))
  );
};
const stateOf = (r: Line, now: number): State =>
  r.tab === 'disputed' ? 'disputed' : bucketOf(toBoardRow(r), now);
const slotIn = (r: Line, now: number) =>
  r.tab === 'review' ? slotOf(toBoardRow(r), now) : null;
const tally = <K extends string>(keys: readonly K[], of: (K | null)[]) => {
  const out = {} as Record<K, number>;
  for (const k of keys) out[k] = 0;
  for (const k of of) if (k) out[k] += 1;
  return out;
};
export function sampleBoard(rows: Sample[], q: Query, now: number): Board {
  const scope = rows.filter((r) => !q.mine || r.mine);
  const found = scope.filter((r) => matches(r, q.search));
  const chosen = found.filter(
    (r) =>
      q.view === 'all' ||
      q.view === r.tab ||
      q.view === stateOf(r, now) ||
      q.view === slotIn(r, now),
  );
  const byId = new Map(chosen.map((r) => [r.assignmentId, r]));
  const open = rows.filter((r) => r.tab === 'review');
  return {
    open: { gym: open.length, mine: open.filter((r) => r.mine).length },
    buckets: tally(
      STATES,
      scope.map((r) => stateOf(r, now)),
    ),
    tabs: tally(
      TABS,
      found.map((r) => r.tab),
    ),
    total: chosen.length,
    slots: tally(
      SLOTS,
      scope.map((r) => slotIn(r, now)),
    ),
    cells: scope
      .flatMap((r) => {
        const slot = slotIn(r, now);
        return slot
          ? [
              {
                id: r.assignmentId,
                name: r.clientName,
                slot,
                submittedAt: r.submittedAt!,
                mine: r.mine,
              },
            ]
          : [];
      })
      .sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt)),
    rows: sortRows(chosen.map(toBoardRow), q.sort, now)
      .slice((q.page - 1) * PAGE, q.page * PAGE)
      .map((r) => byId.get(r.assignmentId)!),
  };
}
export function sampleOpened(
  rows: Sample[],
  id: string,
  q: Pick<Query, 'mine' | 'search'>,
): Opened | 'gone' {
  const row = rows.find((r) => r.assignmentId === id);
  if (!row) return 'gone';
  const time = (v: string | null) => Date.parse(v ?? '') || 0;
  const history = rows
    .filter((r) => r.clientId === row.clientId && r !== row)
    .sort((a, b) => time(b.scheduledAt) - time(a.scheduledAt));
  const before = history.find(
    (r) =>
      r.submittedAt && r.answers && time(r.scheduledAt) < time(row.scheduledAt),
  );
  const queue = rows
    .filter(
      (r) =>
        r !== row &&
        r.tab === 'review' &&
        (!q.mine || r.mine) &&
        matches(r, q.search),
    )
    .sort((a, b) => time(a.submittedAt) - time(b.submittedAt));
  const next =
    (row.tab === 'review' &&
      queue.find((r) => time(r.submittedAt) > time(row.submittedAt))) ||
    queue[0];
  return {
    row,
    answers: row.answers,
    previous:
      row.submittedAt && before
        ? { assignmentId: before.assignmentId, answers: before.answers! }
        : null,
    history: history.slice(0, 6),
    next: next ? { id: next.assignmentId, name: next.clientName } : null,
  };
}
