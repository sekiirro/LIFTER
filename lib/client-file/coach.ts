/**
 * What a coach's page holds of one client (20270331010400-010500): the owners' page model without the gym's money and without
 * colleagues. Every field is named here, so a new field of the owners' `Client` does not reach a coach by itself.
 */
import {
  peopleFrom,
  plainClientFrom,
  plainTermPageFrom,
  list,
  readingPageFrom,
  rec,
  str,
  type Raw,
} from '../../components/po/clients/live';
import { rowsFrom, type RowFacts } from '../../components/po/clients/rows';
import type {
  Client,
  Past,
  Person,
  ReadingPage,
  Term,
  TermPage,
} from '../../components/po/clients/model';

export type CoachTerm = Omit<Term, 'minor' | 'cur' | 'payments'>;
export type CoachPerson = Omit<Person, 'role'>;
type Planned = NonNullable<NonNullable<Client['sub']>['next']>;
export type CoachSub = Omit<NonNullable<Client['sub']>, 'next'> & {
  /** A smaller package already agreed: what it is and from when. Never what goes back. */
  next: Pick<
    Planned,
    'id' | 'offer' | 'name' | 'minor' | 'cur' | 'state' | 'on' | 'days'
  > | null;
};
export type CoachClient = Pick<
  Client,
  | 'id'
  | 'ws'
  | 'wsName'
  | 'name'
  | 'username'
  | 'telegram'
  | 'code'
  | 'joined'
  | 'now'
  | 'today'
  | 'life'
  | 'approved'
  | 'closed'
  | 'me'
  | 'goal'
  | 'near'
  | 'from'
  | 'metrics'
  | 'asked'
  | 'notes'
  | 'moreNotes'
  | 'notesFailed'
  | 'workout'
  | 'nutrition'
  | 'plansFailed'
  | 'intake'
  | 'events'
  | 'twins'
> & {
  /** `me` when this coach is the client's coach, else null. A colleague is never named here. */
  coach: string | null;
  assigned: boolean;
  phone: string | null;
  drawing: string | null;
  /** The asker, and whoever wrote a note, a reading or a correction. */
  people: Record<string, CoachPerson>;
  terms: CoachTerm[];
  /** `by` is `me` or null; `mark` and `why` only for my own report or my own client; `open` is always false. */
  weeks: CoachWeek[];
  past: Omit<Past, 'money' | 'pays'>;
  refund: { on: string } | null;
  sub: CoachSub | null;
  /** The plan events could not be read: `events` is empty then, which is not "nothing happened". */
  eventsFailed: boolean;
};
/** `due`: on a week that was sent and not reviewed, the same moment as on Today and in the queue. `idle`: sent, and nobody's work now. */
export type CoachWeek = Client['weeks'][number];
export type CoachTermPage = Omit<TermPage, 'terms'> & {
  terms: Omit<CoachTerm, 'cells' | 'checkins'>[];
};
export type CoachReadingPage = ReadingPage & {
  people: Record<string, CoachPerson>;
};
export type CoachMore = Pick<
  Client,
  | 'goal'
  | 'near'
  | 'notes'
  | 'moreNotes'
  | 'notesFailed'
  | 'workout'
  | 'nutrition'
  | 'plansFailed'
  | 'intake'
  | 'events'
> & { sub: CoachSub | null; eventsFailed: boolean };

/**
 * Fails closed: should money ever come in a coach's answer again, nothing of it is cleaned away in silence. The file is not opened,
 * and the server's log names the key.
 */
const MONEY = ['price', 'cur', 'minor', 'payments', 'parts', 'money', 'pays'];
function moneyIn(d: Raw): boolean {
  const found = [d.past, d.refund, ...list(d.terms)].flatMap((x) =>
    MONEY.filter((key) => key in rec(x)),
  );
  if (found.length)
    console.error('a coach’s answer holds money:', [...new Set(found)].join());
  return found.length > 0;
}
const byMe = (weeks: unknown, me: string) =>
  list(weeks).map((w) => ({
    ...w,
    by: w.by_me === true ? me : null,
    /* Sent, unreviewed and without a deadline: nobody has to review it now (T02-B, 20270331011000). Never "a day after sending". */
    ...(w.sent && !w.seen && !w.due ? { idle: true } : {}),
  }));
export function coachFileFrom(
  raw: unknown,
  me: string,
  more: CoachMore,
): CoachClient | null {
  const f = rec(raw),
    who = rec(f.coach),
    client = rec(f.client);
  if (moneyIn(f)) return null;
  const whole = plainClientFrom(
    {
      ...f,
      coach: who.mine === true ? me : null,
      weeks: byMe(f.weeks, me),
    },
    me,
    { ...more, sub: null },
  );
  if (!whole || typeof who.mine !== 'boolean') return null;
  return {
    id: whole.id,
    ws: whole.ws,
    wsName: whole.wsName,
    name: whole.name,
    username: whole.username,
    telegram: whole.telegram,
    code: whole.code,
    joined: whole.joined,
    now: whole.now,
    today: whole.today,
    life: whole.life,
    approved: whole.approved,
    closed: whole.closed,
    me,
    coach: whole.coach,
    assigned: who.assigned === true,
    phone: str(client.phone),
    drawing: str(client.drawing),
    goal: whole.goal,
    near: whole.near,
    from: whole.from,
    metrics: whole.metrics,
    asked: whole.asked,
    notes: whole.notes,
    moreNotes: whole.moreNotes,
    notesFailed: whole.notesFailed,
    workout: whole.workout,
    nutrition: whole.nutrition,
    plansFailed: whole.plansFailed,
    intake: whole.intake,
    events: whole.events,
    eventsFailed: more.eventsFailed,
    twins: whole.twins,
    people: whole.people,
    terms: whole.terms,
    weeks: whole.weeks,
    past: whole.past,
    refund: whole.refund,
    sub: more.sub,
  };
}

export function coachTermPageFrom(
  raw: unknown,
  me: string,
): CoachTermPage | null {
  const d = rec(raw);
  if (moneyIn(d)) return null;
  return plainTermPageFrom({ ...d, weeks: byMe(d.weeks, me) });
}

export function coachReadingPageFrom(raw: unknown): CoachReadingPage | null {
  const page = readingPageFrom(raw);
  return page && { ...page, people: peopleFrom(rec(raw).people) };
}

export type CoachRowFacts = Omit<RowFacts, 'rows'> & {
  rows: Record<
    string,
    {
      picture: RowFacts['rows'][string]['picture'];
      mine: boolean;
      assigned: boolean;
    }
  >;
};
export function coachRowsFrom(raw: unknown): CoachRowFacts | null {
  const d = rec(raw),
    rows = list(d.rows);
  const facts = rowsFrom({
    ...d,
    rows: rows.map((r) => ({ ...r, weeks: byMe(r.weeks, '') })),
  });
  if (!facts) return null;
  return {
    today: facts.today,
    now: facts.now,
    rows: Object.fromEntries(
      rows.map((r) => [
        String(r.id),
        {
          picture: facts.rows[String(r.id)]?.picture ?? null,
          mine: r.mine === true,
          assigned: r.assigned === true,
        },
      ]),
    ),
  };
}
