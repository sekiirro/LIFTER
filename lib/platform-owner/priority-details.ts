/** What is inside each item of the priorities feed, as `po_priority_details` answers it. */
export type RegistrationLine = {
  clientId: string;
  name: string;
  package: string;
  since: string;
  amountMinor: string;
  currency: string;
};
export type OverdueLine = {
  obligationId: string;
  clientId: string;
  subscriptionId: string;
  name: string;
  package: string;
  seq: number;
  amountMinor: string;
  currency: string;
  dueOn: string;
  days: number;
  revision: number;
  previousEventId: string | null;
  /** An earlier payment of the same plan that has to be recorded first. */
  after: string | null;
};
/** Somebody whose smaller package was agreed for a day that has come. */
export type SmallerLine = {
  clientId: string;
  name: string;
  from: string;
  to: string;
  on: string;
};
export type PayrollLine = {
  employeeId: string;
  name: string;
  role: string | null;
  /** Null while no salary is set. */
  amountMinor: string | null;
  currency: string | null;
  baseMinor: string | null;
  /** Why it can't be paid yet: no salary is set, or its points have a value in another currency. */
  blocked: string | null;
};
export type SeatLine = {
  kind: 'clients' | 'trainers' | 'sales';
  used: number;
  limit: number;
};
export type PriorityDetail = {
  eventKey: string;
  /** The feed's own number. A list may be shorter. */
  quantity: number;
} & (
  | { kind: 'registration'; rows: RegistrationLine[] }
  | { kind: 'overdue'; rows: OverdueLine[] }
  | { kind: 'payroll'; rows: PayrollLine[] }
  | { kind: 'smaller'; people: SmallerLine[] }
  | { kind: 'capacity'; seats: SeatLine[] }
  | {
      kind: 'fx_pending';
      currency: string;
      lines: number;
      refunds: number;
      rates: number;
      rateDay: string | null;
      inReports: number;
    }
  | {
      kind: 'release';
      title: { en: string; ar: string };
      publishAt: string;
    }
);
export type PriorityDetails = {
  asOf: string;
  items: PriorityDetail[];
  /** Still waiting, but what is inside could not be understood. */
  damaged: string[];
};

type Raw = Record<string, unknown>;
class Unreadable extends Error {}
const fail = (): never => {
  throw new Unreadable();
};
const obj = (v: unknown): Raw =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : fail();
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : fail());
const text = (v: unknown): string => (typeof v === 'string' ? v : fail());
const maybe = (v: unknown) => (v == null ? null : text(v));
const count = (v: unknown): number =>
  Number.isSafeInteger(v) && (v as number) >= 0 ? (v as number) : fail();
const minor = (v: unknown): string => {
  const s = text(v);
  return /^-?\d{1,19}$/.test(s) ? s : fail();
};
const money = (v: unknown): string => {
  const s = text(v);
  return /^[A-Z]{3}$/.test(s) ? s : fail();
};
const instant = (v: unknown): string => {
  const s = text(v);
  return Number.isNaN(Date.parse(s)) ? fail() : s;
};

function detail(raw: Raw): PriorityDetail | null {
  const base = { eventKey: text(raw.event_key), quantity: count(raw.quantity) };
  switch (raw.kind) {
    case 'registration':
      return {
        ...base,
        kind: raw.kind,
        rows: list(raw.rows).map((v) => {
          const r = obj(v);
          return {
            clientId: text(r.client_id),
            name: text(r.name),
            package: text(r.package),
            since: instant(r.since),
            amountMinor: minor(r.amount_minor),
            currency: money(r.currency),
          };
        }),
      };
    case 'overdue':
      return {
        ...base,
        kind: raw.kind,
        rows: list(raw.rows).map((v) => {
          const r = obj(v);
          return {
            obligationId: text(r.obligation_id),
            clientId: text(r.client_id),
            subscriptionId: text(r.subscription_id),
            name: text(r.name),
            package: text(r.package),
            seq: count(r.seq),
            amountMinor: minor(r.amount_minor),
            currency: money(r.currency),
            dueOn: instant(r.due_on),
            days: count(r.days),
            revision: count(r.revision),
            previousEventId: maybe(r.previous_event_id),
            after: maybe(r.after),
          };
        }),
      };
    case 'smaller':
      return {
        ...base,
        kind: raw.kind,
        people: list(raw.rows).map((v) => {
          const r = obj(v);
          return {
            clientId: text(r.client_id),
            name: text(r.name),
            from: text(r.from),
            to: text(r.to),
            on: instant(r.on),
          };
        }),
      };
    case 'payroll':
      return {
        ...base,
        kind: raw.kind,
        rows: list(raw.rows).map((v) => {
          const r = obj(v);
          return {
            employeeId: text(r.employee_id),
            name: text(r.name),
            role: maybe(r.role),
            amountMinor: r.amount_minor == null ? null : minor(r.amount_minor),
            currency: r.currency == null ? null : money(r.currency),
            baseMinor: r.base_minor == null ? null : minor(r.base_minor),
            blocked: maybe(r.blocked),
          };
        }),
      };
    case 'capacity':
      return {
        ...base,
        kind: raw.kind,
        seats: list(raw.seats ?? []).map((v) => {
          const s = obj(v);
          const kind = s.kind;
          return kind === 'clients' || kind === 'trainers' || kind === 'sales'
            ? { kind, used: count(s.used), limit: count(s.limit) }
            : fail();
        }),
      };
    case 'fx_pending':
      return {
        ...base,
        kind: raw.kind,
        currency: money(raw.currency),
        lines: count(raw.lines),
        refunds: count(raw.refunds),
        rates: count(raw.rates),
        rateDay: raw.rate_day == null ? null : instant(raw.rate_day),
        inReports: count(raw.in_reports),
      };
    case 'release': {
      const t =
        typeof raw.title === 'string'
          ? { en: raw.title, ar: raw.title }
          : obj(raw.title ?? {});
      const en = typeof t.en === 'string' ? t.en : '';
      const ar = typeof t.ar === 'string' ? t.ar : '';
      return {
        ...base,
        kind: raw.kind,
        title: { en: en || ar, ar: ar || en },
        publishAt: instant(raw.publish_at),
      };
    }
    default:
      return null;
  }
}

/** One damaged item is left out, and its card says the details did not load. A damaged answer is no answer. */
export function parsePriorityDetails(value: unknown): PriorityDetails | null {
  try {
    const raw = obj(value);
    if (raw.status !== 'ok') return null;
    const damaged: string[] = [];
    const items = list(raw.items).flatMap((v) => {
      const item = obj(v);
      try {
        const d = detail(item);
        return d ? [d] : [];
      } catch {
        damaged.push(text(item.event_key));
        return [];
      }
    });
    return { asOf: instant(raw.as_of), items, damaged };
  } catch {
    return null;
  }
}
