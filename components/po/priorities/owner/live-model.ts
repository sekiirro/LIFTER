/**
 * What the database answers for one gym's board (20270330005000), turned into what the page draws. An answer that is not
 * exactly what was agreed is no answer: nothing is filled in here.
 */
import { figureFor } from '../../people/figure';
import { parseLook } from '../../../../lib/platform-owner/look';
import type { Locale } from '../../../../lib/design/preferences';
import {
  DAY,
  type Hands,
  type Item,
  type LastDay,
  type Person,
} from '../model';
import type { Coach } from './ownerPlan';
import type { Board } from './store';

type Raw = Record<string, unknown>;
class Unexpected extends Error {}
const no = (what: string): never => {
  throw new Unexpected(what);
};
const object = (x: unknown): x is Raw =>
  x !== null && typeof x === 'object' && !Array.isArray(x);
const row = (x: unknown): Raw => (object(x) ? x : no('row'));
const rows = (x: unknown): Raw[] =>
  Array.isArray(x) ? x.map(row) : no('rows');
const text = (x: unknown): string =>
  typeof x === 'string' && x ? x : no('text');
const maybe = (x: unknown): string | undefined =>
  x === null || x === undefined ? undefined : text(x);
const count = (x: unknown): number =>
  Number.isSafeInteger(x) && (x as number) >= 0 ? (x as number) : no('count');
const time = (x: unknown): number => {
  const at = Date.parse(text(x));
  return Number.isFinite(at) ? at : no('time');
};
const one = <T extends string>(all: readonly T[], x: unknown): T =>
  all.includes(x as T) ? (x as T) : no('one');

const KINDS = [
  'registration',
  'overdue',
  'checkin',
  'plan',
  'swap',
  'unsent',
  'ended',
  'ending',
] as const;
type Kind = (typeof KINDS)[number];
const HANDS = ['you', 'coach', 'client'] as const satisfies readonly Hands[];

export type Asked = { ws: string; locale: Locale };

/** The exact record behind one line. `from` brings the way back; whoever does not know it yet leaves it alone. */
export function hrefFor(kind: Kind, p: Raw, ws: string): string {
  const id = text(p.id);
  const ref = text(p.ref);
  const at = (path: string, more: Record<string, string> = {}) =>
    `${path}?${new URLSearchParams({ workspace: ws, ...more, from: 'priority' })}`;
  const client = (more: Record<string, string>) => at(`/clients/${id}`, more);
  switch (kind) {
    case 'registration':
      return at(`/registration-approvals/${id}`);
    case 'overdue':
      return at(`/payments/${text(p.subscription_id)}`, { client: id });
    case 'checkin':
    case 'unsent':
      return client({ tab: 'checkins', checkin: ref });
    case 'plan':
      /* The half that is missing; with both missing, the workout first. */
      return client({ tab: p.workout === true ? 'nutrition' : 'workout' });
    case 'swap':
      return client({ tab: 'nutrition', request: ref });
    default:
      return client({ tab: 'subscription' });
  }
}

const HALVES = (p: Raw): Person['missing'] =>
  p.workout === true ? 'nutrition' : p.nutrition === true ? 'workout' : 'both';
const handleOf = (x: unknown) => {
  const name = maybe(x);
  return name ? { handle: name.startsWith('@') ? name : `@${name}` } : {};
};

export function personFrom(
  kind: Kind,
  p: Raw,
  { ws, locale }: Asked,
  coaches?: ReadonlyMap<string, Coach>,
): Person {
  const food = object(p.food)
    ? (maybe(p.food[locale]) ?? maybe(p.food.en) ?? maybe(p.food.ar))
    : undefined;
  const pack = maybe(p.pack);
  const says = maybe(p.says);
  const coach = maybe(p.coach_id);
  return {
    id: text(p.id),
    event: text(p.event),
    name: text(p.name),
    ...handleOf(p.handle),
    href: hrefFor(kind, p, ws),
    at: time(p.at),
    ...(p.fresh === true ? { fresh: true } : {}),
    ...(kind === 'plan' ? { missing: HALVES(p) } : {}),
    ...(food ? { food } : {}),
    ...(says ? { says } : {}),
    ...(pack ? { pack } : {}),
    ...(coach && coaches?.has(coach)
      ? { coach: coaches.get(coach)!.name }
      : {}),
  };
}

function weekFrom(raw: unknown, today: string): LastDay[] {
  const n = row(raw);
  const start = Date.parse(today);
  return Array.from({ length: 7 }, (_, left) => {
    const day = new Date(start + left * DAY).toISOString().slice(0, 10);
    /* The three last days are the last 72 hours. */
    return { day, left, urgent: left < 3, n: day in n ? count(n[day]) : 0 };
  });
}

function itemFrom(
  x: Raw,
  asked: Asked,
  now: number,
  today: string,
  coaches: ReadonlyMap<string, Coach>,
): Item {
  const kind = one(KINDS, x.kind);
  const hands = one(HANDS, x.hands);
  const base = {
    key: text(x.key),
    ws: hands === 'coach' ? text(x.coach) : hands,
    hands,
    since: time(x.since),
    fresh: count(x.fresh),
    n: count(x.n),
  };
  const people = rows(x.people);
  if (kind === 'registration' || kind === 'overdue')
    return {
      ...base,
      kind,
      rows: people.map((p) => {
        const at = time(p.at);
        return {
          id: kind === 'overdue' ? text(p.ref) : text(p.id),
          event: text(p.event),
          name: text(p.name),
          ...handleOf(p.handle),
          detail: maybe(p.pack) ?? '',
          minor: maybe(p.minor) ?? '',
          currency: maybe(p.currency) ?? '',
          days: Math.max(0, (now - at) / DAY),
          ...(maybe(p.due_on) ? { due: maybe(p.due_on) } : {}),
          href: hrefFor(kind, p, asked.ws),
          fresh: p.fresh === true,
        };
      }),
      owed:
        x.owed === undefined
          ? []
          : rows(x.owed).map((o) => ({
              currency: text(o.currency),
              minor: text(o.minor),
            })),
    };
  const list = people.map((p) => personFrom(kind, p, asked, coaches));
  if (kind === 'ending')
    return {
      ...base,
      kind,
      since: null,
      people: list,
      days: weekFrom(x.days, today),
    };
  const spread = Array.from({ length: 31 }, () => 0);
  if (x.spread !== undefined)
    for (const [d, n] of Object.entries(row(x.spread))) {
      const at = Number(d);
      if (!Number.isInteger(at) || at < 0 || at > 30) no('spread');
      spread[at] = count(n);
    }
  return { ...base, kind, people: list, spread };
}

/** The board, or null when the answer is not one. */
export function boardFrom(raw: unknown, asked: Asked): Board | null {
  if (!object(raw) || raw.status !== 'ok') return null;
  try {
    const asOf = time(raw.as_of);
    const today = text(raw.today);
    const coaches = rows(raw.coaches).map((c, i): Coach => {
      const id = text(c.id);
      return {
        id,
        name: text(c.name),
        /* The face Home and the team page draw for them. */
        figure: parseLook(c.look) ?? figureFor(id, i),
      };
    });
    const by = new Map(coaches.map((c) => [c.id, c]));
    const named = raw.asked;
    return {
      asOf,
      coaches,
      fresh: count(raw.unread),
      rows: rows(raw.rows).map((x) => itemFrom(x, asked, asOf, today, by)),
      ...(named === undefined || named === null
        ? {}
        : {
            asked: {
              key: text(row(named).key),
              person: personFrom(
                one(KINDS, text(row(named).key).split(':')[0]),
                row(row(named).person),
                asked,
                by,
              ),
            },
          }),
    };
  } catch (error) {
    if (error instanceof Unexpected) return null;
    throw error;
  }
}

/** More people of one row, or null when the answer is not one. */
export function peopleFrom(
  raw: unknown,
  key: string,
  asked: Asked,
): Person[] | null {
  if (!object(raw) || raw.status !== 'ok') return null;
  try {
    const kind = one(KINDS, key.split(':')[0]);
    return rows(raw.people).map((p) => personFrom(kind, p, asked));
  } catch (error) {
    if (error instanceof Unexpected) return null;
    throw error;
  }
}

/** The page every one of a row is on. */
export function listHref(item: Item, ws: string): string {
  const at = (path: string, more: Record<string, string> = {}) =>
    `${path}?${new URLSearchParams({ workspace: ws, ...more })}`;
  switch (item.kind) {
    case 'registration':
      return at('/registration-approvals');
    case 'overdue':
      return at('/payments');
    case 'checkin':
    case 'unsent':
      return at('/trainer-check-ins');
    case 'ending':
      return at('/clients', { expiry: 'expiring' });
    case 'ended':
      return at('/clients', { expiry: 'expired' });
    default:
      return at('/clients');
  }
}
