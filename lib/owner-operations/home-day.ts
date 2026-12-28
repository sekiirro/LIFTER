/**
 * What the database answers for the owner's Home, turned into what the page draws. Everything that is not exactly what was
 * agreed (W03, 20270330000000) makes its part missing; nothing is filled in or worked out here.
 */
import { figureFor } from '../../components/po/people/figure';
import type {
  Answer,
  Coach,
  Day,
  Ending,
  Ends,
  Item,
  Kind,
  Money,
  Packs,
  Part,
  Team,
  Work,
} from '../../components/home/day/model';
import { parseLook } from '../platform-owner/look';

type Raw = Record<string, unknown>;
const object = (x: unknown): x is Raw =>
  x !== null && typeof x === 'object' && !Array.isArray(x);
class Unexpected extends Error {}
const no = (what: string): never => {
  throw new Unexpected(what);
};
const row = (x: unknown): Raw => (object(x) ? x : no('row'));
const rows = (x: unknown): Raw[] =>
  Array.isArray(x) ? x.map(row) : no('rows');
const text = (x: unknown): string =>
  typeof x === 'string' && x ? x : no('text');
const maybe = (x: unknown): string | null =>
  x === null || x === undefined ? null : typeof x === 'string' ? x : no('text');
const count = (x: unknown): number =>
  Number.isSafeInteger(x) && (x as number) >= 0 ? (x as number) : no('count');
const minor = (x: unknown): string =>
  typeof x === 'string' && /^-?\d{1,18}$/.test(x) ? x : no('minor');
const day = (x: unknown): string =>
  typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : no('day');
const sum = (all: readonly string[]) =>
  all.reduce((n, x) => n + BigInt(x), BigInt(0));
const handle = (x: unknown) => {
  const name = maybe(x);
  return name ? { username: name.startsWith('@') ? name : `@${name}` } : {};
};
const WORK: readonly Kind[] = ['checkin', 'plan', 'swap'];
const kind = (x: unknown): Kind =>
  WORK.includes(x as Kind) ? (x as Kind) : no('kind');

/** An answer that is right, or null. `not_permitted` is null as well: the caller has been checked before. */
function answered(raw: unknown): Raw | null {
  return object(raw) && raw.status === 'ok' ? raw : null;
}
function read<T>(raw: unknown, how: (x: Raw) => T): T | null {
  const x = answered(raw);
  if (!x) return null;
  try {
    return how(x);
  } catch (e) {
    if (e instanceof Unexpected) return null;
    throw e;
  }
}

const registration = (x: Raw): Item => ({
  id: text(x.client_id),
  client: text(x.client_id),
  name: text(x.name),
  ...handle(x.username),
  kind: 'approval',
  days: count(x.days),
  since: day(x.signed_up_on),
  ...(maybe(x.amount_minor) === null
    ? {}
    : { amountMinor: minor(x.amount_minor), currency: text(x.currency) }),
  pack: maybe(x.package_name) ?? '',
});
const instalment = (x: Raw): Item => {
  const part = Array.isArray(x.part) ? x.part : no('part');
  return {
    id: text(x.id),
    client: text(x.client_id),
    name: text(x.name),
    ...handle(x.username),
    kind: 'payment',
    days: count(x.days),
    since: day(x.due_on),
    amountMinor: minor(x.amount_minor),
    currency: text(x.currency),
    pack: maybe(x.package_name) ?? '',
    part: [count(part[0]), count(part[1])],
    pay: {
      subscription: text(x.subscription_id),
      seq: count(x.seq),
      revision: count(x.revision),
      event: maybe(x.tail_event_id),
    },
  };
};
const own = (x: Raw): Item => ({
  id: `${text(x.client_id)}:${kind(x.kind)}`,
  client: text(x.client_id),
  name: text(x.name),
  ...handle(x.username),
  kind: kind(x.kind),
  days: count(x.days),
  since: day(x.since),
  pack: '',
});
const work = (x: Raw): Work => ({
  client: text(x.client_id),
  name: text(x.name),
  kind: kind(x.kind),
  days: count(x.days),
});
const coach = (x: Raw, i: number): Coach => {
  const id = text(x.id);
  return {
    id,
    name: text(x.name),
    /* The same face the Platform Owner sees: the one that was chosen, or the one their id draws. */
    figure: parseLook(x.look) ?? figureFor(id, i),
    clients: count(x.clients),
    waiting: count(x.waiting_count),
    oldest: x.oldest_days === null ? null : count(x.oldest_days),
    work: rows(x.oldest_items).map(work),
  };
};

export type Turns = { today: string; you: NonNullable<Day['you']>; team: Team };
export const parseTurns = (raw: unknown): Turns | null =>
  read(raw, (x) => {
    const you = row(x.you);
    const team = row(x.coaches);
    const more = row(team.more);
    return {
      today: day(x.today),
      you: {
        items: [
          ...rows(you.registrations).map(registration),
          ...rows(you.installments).map(instalment),
          ...rows(you.own_work).map(own),
        ],
        /* Somebody without that right is not asked for it. */
        approvals: you.approvals === null ? 0 : count(you.approvals),
        payments: you.payments === null ? 0 : count(you.payments),
        works: count(you.works),
      },
      team: {
        list: rows(team.items).map(coach),
        waiting: count(team.waiting_total),
        rest: count(more.coaches),
        unled: count(team.unassigned_clients),
      },
    };
  });

/** `money` is null when this person may not see it; the answer as a whole is null when it could not be read. */
export const parseMonth = (
  raw: unknown,
): { today: string; money: Money | null } | null =>
  read(raw, (x) => {
    if (x.month === null) return { today: day(x.today), money: null };
    const m = row(x.month);
    const list = (y: unknown) => (Array.isArray(y) ? y.map(minor) : no('days'));
    const paid = minor(m.paid_minor);
    const share = minor(m.share_minor);
    const stays = minor(m.stays_minor);
    if (BigInt(share) + BigInt(stays) !== BigInt(paid)) no('sum');
    const previous = m.previous_minor === null ? null : minor(m.previous_minor);
    const days = list(m.days);
    const before = list(m.before);
    return {
      today: day(x.today),
      money: {
        paid,
        share,
        stays,
        back: minor(m.back_minor),
        previous,
        unrated: rows(m.unrated).map((u) => ({
          currency: text(u.currency),
          minor: minor(u.amount_minor),
        })),
        /* A line that does not end where the figure says is not drawn. */
        ...(days.length && sum(days) === BigInt(paid) ? { days } : {}),
        ...(previous !== null &&
        before.length &&
        sum(before) === BigInt(previous)
          ? { before }
          : {}),
      },
    };
  });

export const parseClients = (
  raw: unknown,
): { today: string; total: number; ends: Ends; packs: Packs } | null =>
  read(raw, (x) => {
    const ends = row(x.ends);
    const packs = row(x.packs);
    const days = rows(ends.by_day);
    if (days.length !== 7) no('week');
    return {
      today: day(x.today),
      total: count(packs.total_active),
      ends: {
        count: count(ends.count),
        urgent: count(ends.urgent_count),
        days: days.map((d) => ({
          day: day(d.day),
          left: count(d.days_left),
          urgent: d.urgent === true,
          count: count(d.count),
          people: rows(d.people).map((p): Ending => ({
            id: text(p.client_id),
            name: text(p.name),
            ...handle(p.username),
            pack: maybe(p.package_name) ?? '',
          })),
        })),
      },
      packs: {
        /* Package names stay as they were written, in both languages. */
        list: rows(packs.items).map((p) => ({
          id: text(p.package_id),
          name: text(p.name_en),
          clients: count(p.count),
        })),
        rest: count(packs.other_count),
        others: count(packs.other_packages),
      },
    };
  });

/** One page out of three answers. Each may be missing without taking the others along. */
export function joinDay(
  gym: string,
  asOf: string,
  today: string,
  raw: { turns: unknown; month: unknown; clients: unknown },
): Day {
  const turns = parseTurns(raw.turns);
  const month = parseMonth(raw.month);
  const clients = parseClients(raw.clients);
  const missing: Part[] = [];
  if (!turns) missing.push('approvals', 'payments', 'coaches');
  if (!month) missing.push('month');
  if (!clients) missing.push('clients');
  return {
    gym: { id: gym },
    asOf,
    today: turns?.today ?? month?.today ?? clients?.today ?? today,
    total: clients?.total ?? null,
    you: turns?.you ?? null,
    team: turns?.team ?? null,
    ends: clients?.ends ?? null,
    money: month?.money ?? null,
    packs: clients?.packs ?? null,
    missing,
  };
}

/** What the existing commands answer, in the page's words. `stale_state` has to be looked at before it can be said. */
export function answerOf(status: unknown): Answer | 'stale' {
  switch (status) {
    case 'ok':
      return 'done';
    case 'stale_state':
      return 'stale';
    case 'invalid_input':
    case 'key_conflict':
      return 'changed';
    case 'not_permitted':
    case 'workspace_suspended':
      return 'denied';
    case 'capacity_reached':
      return 'full';
    case 'missing_intake':
    case 'invalid_translation':
      return 'open';
    default:
      return 'lost';
  }
}
