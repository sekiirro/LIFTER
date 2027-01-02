/** The database's answers about money, turned into what the money pages read. No sums are made here. */
import { figureFor } from '../../components/po/people/figure';
import {
  pointsMonthOf,
  round,
  type Client,
  type Cur,
  type Due,
  type Group,
  type PastMoney,
  type PastPay,
  type Pay,
  type Payment,
  type Points,
  type Price,
  type Purchase,
  type Refund,
  type Staff,
  type Step,
  type Why,
  type Workspace,
} from '../../components/po/finance/model';
import type { Found, Month, Slice } from '../../components/po/finance/port';
import { finishOf } from '../../components/po/deck/core';
import { parseLook } from './look';

type Raw = Record<string, unknown>;
const list = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : []);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const maybe = (v: unknown): string | null =>
  typeof v === 'string' && v ? v : null;
const num = (v: unknown): number =>
  v === null || v === undefined ? 0 : Number(v);
const cur = (v: unknown): Cur => (v === 'USD' || v === 'SAR' ? v : 'EGP');
const cairo = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
/** The Cairo day of a moment, as 2026-12-25. */
export const cairoDay = (at: string | number | Date = Date.now()) =>
  cairo.format(new Date(at));
/** EGP for one unit, times 10,000. */
const rate = (v: unknown) => (maybe(v) === null ? null : Number(v) * 10_000);

/* ------------------------------------------------------------ money */

export function clientsFrom(v: unknown): Record<string, Client> {
  return Object.fromEntries(
    Object.entries((v ?? {}) as Record<string, Raw>).map(([id, c]) => [
      id,
      {
        id,
        name: text(c.name),
        ws: text(c.ws),
        pack: '',
        since: text(c.since),
      },
    ]),
  );
}
export function plansFrom(v: unknown): Record<string, Step[]> {
  return Object.fromEntries(
    Object.entries((v ?? {}) as Record<string, Raw[]>).map(([id, steps]) => [
      id,
      steps.map((s) => ({
        seq: num(s.seq),
        minor: num(s.minor),
        due: maybe(s.due),
        paid: maybe(s.paid),
      })),
    ]),
  );
}
const partFrom = (l: Raw) => ({
  client: text(l.client),
  ws: text(l.ws),
  why: (l.why === 'next' || l.why === 'renewal' || l.why === 'upgrade'
    ? l.why
    : 'new') as Why,
  seq: num(l.seq) || 1,
  of: num(l.of) || 1,
  cur: cur(l.cur),
  ...(maybe(l.pack) ? { pack: text(l.pack) } : {}),
  ...(maybe(l.plan) ? { plan: text(l.plan) } : {}),
});
/** A month's lines. What went back is positive here, and taken off by whoever adds up. */
export function linesFrom(v: unknown): {
  payments: Payment[];
  refunds: Refund[];
} {
  const payments: Payment[] = [];
  const refunds: Refund[] = [];
  for (const l of list(v)) {
    const on = text(l.on);
    const at = rate(l.rate);
    if (l.k === 'in') {
      const paid = maybe(l.paid);
      payments.push({
        ...partFrom(l),
        /* The latest word about an instalment keeps the instalment's own name, so it is the same one before and after. */
        id: maybe(l.ob)
          ? `p-${text(l.ob)}${l.last ? '' : `-${num(l.rev)}`}`
          : `p-${text(l.id)}`,
        minor: num(l.minor),
        share: num(l.share),
        rate: at,
        ...(at === null
          ? { day: on, ...(l.type ? {} : { bankMay: true }) }
          : { egp: num(l.egp), mine: num(l.mine) }),
        ...(maybe(l.typed) ? { typed: text(l.typed) } : {}),
        on,
        ...(paid && paid !== on ? { paidOn: paid } : {}),
        due: maybe(l.due),
        ...(l.can ? {} : { kept: true }),
        ref: {
          ob: text(l.ob),
          sub: text(l.sub),
          raw: num(l.raw),
          rev: num(l.rev),
          tail: text(l.id),
        },
      });
    } else
      refunds.push({
        id: text(l.id),
        pay: text(l.ob),
        sub: text(l.sub),
        ...(maybe(l.op) ? { op: text(l.op) } : {}),
        ...(maybe(l.said) ? { said: text(l.said) } : {}),
        ...(maybe(l.moved) ? { moved: text(l.moved) } : {}),
        ...(maybe(l.coach)
          ? {
              coach: text(l.coach),
              points: Math.round(Number(l.points) * 100),
            }
          : {}),
        client: text(l.client),
        ws: text(l.ws),
        minor: -num(l.minor),
        share: -num(l.share),
        cur: cur(l.cur),
        rate: at,
        ...(at === null
          ? l.type
            ? {}
            : { bankMay: true }
          : { egp: -num(l.egp), mine: -num(l.mine) }),
        ...(maybe(l.typed) ? { typed: text(l.typed) } : {}),
        on,
        ...(maybe(l.pack) ? { pack: text(l.pack) } : {}),
        ...(l.k === 'undo' ? { undo: true } : {}),
      });
  }
  return { payments, refunds };
}
export const ratesFrom = (v: unknown): Partial<Record<Cur, number>> =>
  Object.fromEntries(
    Object.entries((v ?? {}) as Raw).map(([k, r]) => [cur(k), Number(r)]),
  );
export const duesFrom = (v: unknown): Due[] =>
  list(v).map((d) => ({
    ...partFrom(d),
    id: `d-${text(d.id)}`,
    minor: num(d.minor),
    share: num(d.share),
    on: maybe(d.on),
    ...(d.can ? {} : { waits: d.back ? 'back' : 'plan' }),
    ref: {
      ob: text(d.id),
      sub: text(d.sub),
      raw: num(d.raw),
      rev: num(d.rev),
      tail: maybe(d.tail),
    },
  }));
/** What can be done about one purchase. */
export function purchaseFrom(v: Raw): Purchase {
  const r = (v.refund ?? {}) as Raw,
    u = (v.upgrade ?? {}) as Raw,
    why = text(u.why);
  return {
    cur: cur(v.cur),
    pack: text(v.pack),
    days: num(v.days),
    refund: {
      left: num(r.left),
      back: num(r.back),
      rev: num(r.rev),
      owes: num(r.owes),
      unpaid: num(r.unpaid),
      renewed: num(r.renewed),
      ended: r.ended === true,
      coaches: list(r.coaches).map((c) => ({
        id: text(c.id),
        name: text(c.name),
        own: c.own === true,
      })),
    },
    upgrade: {
      rev: num(u.rev),
      owes: num(u.owes),
      why:
        why === 'owes' ||
        why === 'frozen' ||
        why === 'expired' ||
        why === 'none'
          ? why
          : why
            ? 'closed'
            : null,
      back: num(u.back),
      offers: list(u.offers).map((o) => ({
        id: text(o.id),
        name: text(o.name),
        days: num(o.days),
        price: num(o.price),
        add: num(o.add),
        share: num(o.share),
        until: maybe(o.until),
      })),
    },
  };
}
export const foundFrom = (v: unknown): Found[] =>
  list(v).map((q) => ({
    client: text(q.client),
    name: text(q.name),
    ws: text(q.ws),
    on: text(q.on),
    open: text(q.open),
  }));
export const workspacesFrom = (v: unknown): Workspace[] =>
  list(v).map((w) => ({
    id: text(w.id),
    name: text(w.name),
    finish: finishOf(text(w.id)),
    share: num(w.rate),
  }));

/** Twelve months of totals. Rounded once for each currency, like the report. */
export function yearFrom(v: Raw): NonNullable<Slice['year']> {
  const money = new Map<string, PastMoney>();
  for (const m of list(v.months)) {
    const id = `${text(m.month)}|${text(m.ws)}`;
    const at = money.get(id) ?? {
      month: text(m.month),
      ws: text(m.ws),
      net: 0,
      share: 0,
      count: 0,
    };
    at.net += round(num(m.egp));
    at.share += round(num(m.mine));
    at.count += num(m.n);
    money.set(id, at);
  }
  return {
    first: text(v.first),
    money: [...money.values()],
    pay: list(v.salaries).map((s): PastPay => ({
      person: text(s.person),
      month: text(s.month),
      minor: s.minor === null ? null : num(s.minor),
      cur: cur(s.cur),
      paid: maybe(s.paid),
    })),
  };
}

/* ---------------------------------------------------------- salaries */

const KIND: Record<string, string> = {
  activation: 'start',
  plan_nutrition: 'planNutrition',
  plan_workout: 'planWorkout',
  checkin_coverage: 'cover',
  coverage_clawback: 'coverBack',
  coverage_restore: 'coverRestore',
  acquisition: 'signup',
  results: 'results',
  manual: 'hand',
  plan_delay: 'latePlan',
  checkin_delay: 'lateCheck',
  refund: 'refund',
  dispute: 'given',
};
/** One person's points by what they were given for. Corrections of an older month stand together under that month. */
function groupsFrom(rows: Raw[], month: string): Group[] {
  const by = new Map<string, Group>();
  for (const r of rows) {
    const from = text(r.from);
    const id =
      from && from !== month ? `old:${from}` : (KIND[text(r.kind)] ?? 'hand');
    const g = by.get(id) ?? { id, c: 0, n: 0 };
    g.c += num(r.c);
    g.n += num(r.n);
    by.set(id, g);
  }
  return [...by.values()].filter((g) => g.c).sort((a, b) => b.c - a.c);
}
const hundredths = (v: unknown) => Math.round(num(v) * 100);
export function pointsFrom(
  p: Raw | undefined,
  rows: Raw[],
  salaryMonth: string,
  pointsMonth?: string,
): Points | null {
  const month = pointsMonth ?? pointsMonthOf(salaryMonth);
  const groups = groupsFrom(rows, month);
  const value =
    p && maybe(p.value_minor)
      ? { minor: num(p.value_minor), cur: cur(p.currency) }
      : null;
  const minor = num(p?.incentive_minor);
  const open = p && Array.isArray(p.waits) ? (p.waits as string[]) : [];
  /* No points and nothing to wait for: there is no such part in this salary. */
  if (
    !p ||
    (!minor && !groups.length && !num(p.net) && !(value && open.length))
  )
    return null;
  return {
    month,
    net: hundredths(p.net),
    own: hundredths(p.own),
    older: list(p.older).map((o) => ({
      month: text(o.month).slice(0, 7),
      net: hundredths(o.net),
      minor: num(o.amount_minor),
    })),
    value,
    minor,
    open,
    groups,
    results: rows.some((r) => r.kind === 'results'),
  };
}
export function payFrom(r: Raw): Pay {
  const salary = r.salary as Raw | null;
  const last = r.last_salary as Raw | null;
  const approval = r.approval as Raw | null;
  return {
    base: salary ? num(salary.amount_minor) : null,
    ...(salary
      ? { cur: cur(salary.currency), market: text(salary.market) }
      : {}),
    rev: salary ? num(salary.revision) : 0,
    lines: list(r.inputs).map((i) => {
      const minor = num(i.amount_minor) * (i.category === 'deduction' ? -1 : 1);
      return {
        id: text(i.id),
        kind: minor < 0 ? ('cut' as const) : ('extra' as const),
        minor: Math.abs(minor),
        why: text(i.reason),
        on: cairoDay(text(i.created_at)),
      };
    }),
    paid: approval ? cairoDay(text(approval.approved_at)) : null,
    total: r.total_minor === null ? null : num(r.total_minor),
    last: last
      ? {
          month: text(last.month).slice(0, 7),
          minor: num(last.amount_minor),
          cur: cur(last.currency),
          market: text(last.market),
        }
      : null,
    ...(r.blocked === 'currency'
      ? { clash: cur((r.points as Raw | null)?.currency) }
      : {}),
  };
}
export const pricesFrom = (v: unknown): Price[] =>
  list(v).map((p) => ({
    person: text(p.person),
    from: text(p.from),
    minor: num(p.minor),
    cur: cur(p.cur),
    rev: num(p.rev),
  }));

/** One salary month: who belongs to it, what each salary is made of, and last month's points. */
export function salariesFrom(
  month: string,
  payroll: Raw,
  points: Raw,
  people: Raw,
  today = '',
): Pick<Month, 'pay' | 'points' | 'reviews'> {
  const coaches = (people.coach ?? {}) as Record<string, Raw>;
  const who = new Map(list(people.people).map((p) => [text(p.id), p]));
  const worth = new Map(list(points.rows).map((p) => [text(p.user_id), p]));
  const lines = new Map<string, Raw[]>();
  for (const l of list(people.points)) {
    const id = text(l.person);
    lines.set(id, [...(lines.get(id) ?? []), l]);
  }
  const pay: Month['pay'] = {};
  const facts: Month['points'] = {};
  for (const r of list(payroll.rows)) {
    const id = text(r.user_id);
    const p = who.get(id);
    const some = !!r.salary || !!r.approval || list(r.inputs).length > 0;
    /* Whoever was not in the team yet, or has left, only appears in a month that has something to show for them. */
    /* Somebody who had a salary before this month is asked about here, as Priorities asks. */
    if (
      !p ||
      (!some && (p.gone === true || (text(p.joined) > month && !r.last_salary)))
    )
      continue;
    const c = coaches[id],
      own = c ? text(c.points_month) : undefined;
    pay[id] = {
      ...payFrom(r),
      ...(own
        ? {
            pointsMonth: own,
            closesOn: text(c!.closes_on),
            valuesFrom: c!.values_from ? text(c!.values_from) : null,
            ...(r.blocked === 'points_month_open' &&
            today &&
            own >= today.slice(0, 7)
              ? { running: true }
              : {}),
          }
        : {}),
    };
    /* Another salary took these points: the total leaves them out, so no part of them is drawn here. */
    const f =
      (r.points as Raw | null)?.status === 'elsewhere'
        ? null
        : pointsFrom(worth.get(id), lines.get(id) ?? [], month, own);
    if (f) facts[id] = f;
  }
  return {
    pay,
    points: facts,
    reviews: Object.fromEntries(
      list(people.reviews).map((q) => [text(q.ws), num(q.n)]),
    ),
  };
}
/** The people themselves. Their currency is the one of the newest salary known here. */
export function peopleFrom(
  people: Raw,
  months: Record<string, Month>,
): Omit<Staff, 'pay'>[] {
  const newest = Object.keys(months).sort().reverse();
  const prices = pricesFrom(people.values);
  return list(people.people).map((p, i) => {
    const id = text(p.id);
    const known = newest
      .map((m) => months[m]!.pay[id])
      .map((q) => q?.cur ?? q?.last?.cur)
      .find((c) => c);
    return {
      id,
      name: text(p.name),
      role: p.role === 'sales' ? ('sales' as const) : ('coach' as const),
      ws: p.gone === true ? [] : (p.ws as string[]),
      cur: known ?? prices.find((q) => q.person === id)?.cur ?? 'EGP',
      joined: text(p.joined),
      look: parseLook(p.look) ?? figureFor(id, i),
    };
  });
}
