/** Turns what the database answers into what the leaderboard page draws. Anything malformed is refused as a whole. */
import {
  monthOf,
  movesOf,
  type Entry,
  type Ledger,
  type Look,
  type Out,
  type OutReason,
  type Result,
  type Tie,
} from '../../components/po/leaderboard/model';
import { AHEAD_BY } from '../leaderboard/scoring';
import { LEFT_OUT } from '../leaderboard/candidate';

export type LedgerRead = { today: string; ledger: Ledger };
export type OverviewRow = Look & { name: string };
export type OverviewRead = { today: string; rows: OverviewRow[] };

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : null;
const DAY = /^\d{4}-\d{2}-\d{2}$/u,
  MONTH = /^\d{4}-\d{2}$/u,
  AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/u;
const is = (v: unknown, r: RegExp): v is string =>
  typeof v === 'string' && r.test(v);
const STATES = {
  pending: 'waiting',
  approved: 'approved',
  rejected: 'rejected',
} as const;

function resultFrom(
  v: unknown,
  people: readonly (readonly [string, string | null])[],
): Result | null {
  const r = obj(v),
    state = STATES[r?.state as keyof typeof STATES];
  if (
    !r ||
    !state ||
    typeof r.id !== 'string' ||
    !is(r.month, MONTH) ||
    !is(r.prepared, AT) ||
    (state !== 'waiting' && !is(r.decided, AT)) ||
    !Array.isArray(r.people) ||
    !Array.isArray(r.ranks) ||
    !Array.isArray(r.rules) ||
    r.people.length !== r.ranks.length ||
    r.people.length !== r.rules.length
  )
    return null;
  const entries: Entry[] = [];
  for (const [k, at] of r.people.entries()) {
    const person = people[at as number],
      rank = r.ranks[k] as number,
      rule = r.rules[k] as string | null;
    if (!person || !Number.isSafeInteger(rank) || rank <= entries.length)
      return null;
    if (rule !== null && !(AHEAD_BY as readonly string[]).includes(rule))
      return null;
    /* A client whose record was erased leaves a place without a name. */
    while (entries.length < rank - 1)
      entries.push({
        id: `gone-${entries.length + 1}`,
        name: null,
        rank: entries.length + 1,
      });
    entries.push({
      id: person[0],
      name: person[1],
      rank,
      ...(rule && rule !== 'score' ? { tie: rule as Tie } : {}),
    });
  }
  const out: Out[] = [];
  for (const o of (r.out as unknown[] | null) ?? []) {
    const x = obj(o);
    if (
      !x ||
      typeof x.id !== 'string' ||
      !(LEFT_OUT as readonly unknown[]).includes(x.why)
    )
      return null;
    out.push({
      id: x.id,
      name: typeof x.name === 'string' ? x.name : null,
      why: x.why as OutReason,
      ...(typeof x.days === 'number' ? { days: x.days } : {}),
    });
  }
  return {
    id: r.id,
    month: r.month,
    state,
    prepared: r.prepared,
    ...(state === 'waiting' ? {} : { decided: r.decided as string }),
    entries,
    out: r.kept === true ? out : null,
    reasons: entries.length < 2 || r.rules.some((x) => x !== null),
  };
}

export function ledgerFrom(v: unknown): LedgerRead | null {
  const r = obj(v);
  if (
    r?.status !== 'ok' ||
    !is(r.today, DAY) ||
    typeof r.on !== 'boolean' ||
    !Array.isArray(r.people) ||
    !Array.isArray(r.results)
  )
    return null;
  const people = (r.people as unknown[]).map((p) =>
    Array.isArray(p) && typeof p[0] === 'string'
      ? ([p[0], typeof p[1] === 'string' ? p[1] : null] as const)
      : null,
  );
  if (people.includes(null)) return null;
  const results = r.results.map((x) =>
    resultFrom(x, people as (readonly [string, string | null])[]),
  );
  if (results.includes(null)) return null;
  const list = results as Result[],
    first = list.map((x) => x.month).sort()[0],
    here = monthOf(r.today);
  return {
    today: r.today,
    ledger: {
      since: first && first < here ? first : here,
      on: r.on,
      results: list,
    },
  };
}

const ids = (v: unknown): string[] | null =>
  Array.isArray(v) && v.every((x) => typeof x === 'string')
    ? (v as string[])
    : null;
export function overviewFrom(v: unknown): OverviewRead | null {
  const r = obj(v);
  if (!r || !is(r.today, DAY) || !Array.isArray(r.workspaces)) return null;
  const today = r.today,
    rows: OverviewRow[] = [];
  for (const w of r.workspaces) {
    const x = obj(w),
      wait = obj(x?.waiting),
      seen = obj(x?.seen);
    if (
      !x ||
      typeof x.id !== 'string' ||
      typeof x.name !== 'string' ||
      typeof x.on !== 'boolean' ||
      (wait && (!is(wait.month, MONTH) || !is(wait.prepared, AT))) ||
      (seen && !is(seen.month, MONTH))
    )
      return null;
    const now = ids(wait?.five ?? seen?.five ?? []),
      old = ids((wait ? seen?.five : x.before) ?? []);
    if (!now || !old) return null;
    rows.push({
      id: x.id,
      name: x.name,
      kind: !x.on
        ? 'off'
        : wait
          ? 'wait'
          : seen?.month === monthOf(today)
            ? 'done'
            : 'open',
      seen: seen?.month as string | undefined,
      waiting: wait
        ? { month: wait.month as string, prepared: wait.prepared as string }
        : undefined,
      moves: movesOf(now, old),
    });
  }
  return { today, rows };
}
