/*
 * Payments (Workspace Owner) metrics. Every figure derives from the complete ledger snapshot,
 * in integer minor units, one currency at a time.
 *  - outstanding: unpaid, non-cancelled obligations of approved registrations
 *  - collected:   collected obligations and upgrade payments of approved registrations, minus refunded principal
 *  - progress:    collected / (collected + outstanding), per currency
 *  - overdue:     unpaid obligation due before today (Cairo)
 *  - due soon:    unpaid obligation due from today through today + 14 days
 *  - no due date: money left and no unpaid obligation has a date
 * Pending and rejected registrations are never receivable and have no progress.
 */
import type {
  LedgerObligation,
  LedgerRow,
} from '../../lib/registration-approval/ledger';

export const SOON_DAYS = 14;
export const HORIZON_DAYS = 30;
export const PAGE_SIZE = 20;

export type Status = 'installment' | 'paid' | 'refunded' | 'notApproved';
export type Tab = 'all' | Status;
export type Quick = 'overdue' | 'soon' | 'noDue' | 'pending' | 'rejected';
export type Sort = 'newest' | 'nextDue' | 'outstanding' | 'recent' | 'name';

export type Filters = {
  tab: Tab;
  quick: Quick | null;
  query: string;
  pack: string;
  currency: string;
  balance: '' | 'with' | 'without';
  /** A day on the timeline: records with an unpaid installment due then. */
  day: string | null;
  sort: Sort;
  page: number;
};

export const noFilters: Filters = {
  tab: 'all',
  quick: null,
  query: '',
  pack: '',
  currency: '',
  balance: '',
  day: null,
  sort: 'newest',
  page: 1,
};

export type Item = {
  key: string;
  row: LedgerRow;
  status: Status;
  price: bigint;
  paid: bigint;
  outstanding: bigint;
  overdue: bigint;
  /** Whole percent, or null when there is nothing to measure. */
  percent: number | null;
  nextDue: string | null;
  next: LedgerObligation | null;
  isOverdue: boolean;
  isSoon: boolean;
  isNoDue: boolean;
  lastPayment: string | null;
};

export const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** Floors, so 99.9% never reads as done. */
export const percentOf = (part: bigint, whole: bigint) =>
  whole > 0n ? Number((part * 100n) / whole) : null;

const open = (o: LedgerObligation) => !o.paid && !o.cancelled;

export function toItem(row: LedgerRow, today: string): Item {
  const approved = row.approval_state === 'approved';
  const live = approved ? row.obligations : [];
  let paid = 0n;
  let outstanding = 0n;
  let overdue = 0n;
  const dates: string[] = [];
  for (const o of live) {
    if (o.paid) paid += BigInt(o.amount_minor) - BigInt(o.refunded_minor);
    if (!open(o)) continue;
    outstanding += BigInt(o.amount_minor);
    if (!o.due_on) continue;
    dates.push(o.due_on);
    if (o.due_on < today) overdue += BigInt(o.amount_minor);
  }
  let back = live.some((o) => o.paid && BigInt(o.refunded_minor) > 0n);
  for (const u of approved ? (row.upgrades ?? []) : []) {
    paid += BigInt(u.amount_minor) - BigInt(u.refunded_minor);
    back ||= BigInt(u.refunded_minor) > 0n;
  }
  // Nothing owed, nothing kept, and money went back out: never shown as paid.
  const fullyRefunded = outstanding === 0n && paid === 0n && back;
  dates.sort();
  const soonEnd = addDays(today, SOON_DAYS);
  const payments = [
    ...row.events.filter((e) => e.kind === 'collection'),
    ...(row.upgrades ?? []),
  ]
    .map((e) => e.recorded_at)
    .sort();
  return {
    key: row.subscription_id ?? row.client_id,
    row,
    // Same classification as workspace_payment_queue.
    status: !approved
      ? 'notApproved'
      : outstanding > 0n
        ? 'installment'
        : fullyRefunded
          ? 'refunded'
          : 'paid',
    price: BigInt(row.price_minor),
    paid,
    outstanding,
    overdue,
    percent: approved ? percentOf(paid, paid + outstanding) : null,
    nextDue: dates[0] ?? null,
    next: live.find((o) => o.payable) ?? null,
    isOverdue: overdue > 0n,
    isSoon: dates.some((d) => d >= today && d <= soonEnd),
    isNoDue: outstanding > 0n && dates.length === 0,
    lastPayment: payments.at(-1) ?? null,
  };
}

export type CurrencyTotals = {
  currency: string;
  outstanding: bigint;
  overdue: bigint;
  collected: bigint;
  clients: number;
  overdueClients: number;
  percent: number | null;
};

const order = (a: string, b: string) =>
  (a === 'EGP' ? 0 : a === 'USD' ? 1 : 2) -
    (b === 'EGP' ? 0 : b === 'USD' ? 1 : 2) || a.localeCompare(b);

export function summarize(items: Item[], today: string) {
  const money = new Map<
    string,
    Omit<
      CurrencyTotals,
      'clients' | 'overdueClients' | 'percent' | 'currency'
    > & {
      clients: Set<string>;
      overdueClients: Set<string>;
    }
  >();
  const slot = (currency: string) => {
    let found = money.get(currency);
    if (!found) {
      found = {
        outstanding: 0n,
        overdue: 0n,
        collected: 0n,
        clients: new Set(),
        overdueClients: new Set(),
      };
      money.set(currency, found);
    }
    return found;
  };
  // EGP and USD always shown: a missing currency is a true zero.
  slot('EGP');
  slot('USD');
  const horizon = addDays(today, HORIZON_DAYS);
  const days = new Map<string, number>();
  let overdueCount = 0;
  let soonCount = 0;
  for (const item of items) {
    if (item.status === 'notApproved') continue;
    for (const u of item.row.upgrades ?? [])
      slot(u.currency).collected +=
        BigInt(u.amount_minor) - BigInt(u.refunded_minor);
    for (const o of item.row.obligations) {
      const total = slot(o.currency);
      if (o.paid)
        total.collected += BigInt(o.amount_minor) - BigInt(o.refunded_minor);
      if (!open(o)) continue;
      total.outstanding += BigInt(o.amount_minor);
      total.clients.add(item.row.client_id);
      if (!o.due_on) continue;
      if (o.due_on < today) {
        total.overdue += BigInt(o.amount_minor);
        total.overdueClients.add(item.row.client_id);
        overdueCount += 1;
        continue;
      }
      if (o.due_on <= addDays(today, SOON_DAYS)) soonCount += 1;
      if (o.due_on <= horizon)
        days.set(o.due_on, (days.get(o.due_on) ?? 0) + 1);
    }
  }
  const count = (test: (item: Item) => boolean) => items.filter(test).length;
  const approved = count((i) => i.status !== 'notApproved');
  const fullyPaid = count((i) => i.status === 'paid');
  return {
    currencies: [...money.entries()]
      .sort(([a], [b]) => order(a, b))
      .map(([currency, t]): CurrencyTotals => ({
        currency,
        outstanding: t.outstanding,
        overdue: t.overdue,
        collected: t.collected,
        clients: t.clients.size,
        overdueClients: t.overdueClients.size,
        percent: percentOf(t.collected, t.collected + t.outstanding),
      })),
    approved,
    fullyPaid,
    installments: approved - fullyPaid,
    paidShare: percentOf(BigInt(fullyPaid), BigInt(approved)),
    overdueCount,
    soonCount,
    /** Index 0 is today, index 30 is today + 30. */
    timeline: Array.from(
      { length: HORIZON_DAYS + 1 },
      (_, i) => days.get(addDays(today, i)) ?? 0,
    ),
    tabs: {
      all: items.length,
      installment: count((i) => i.status === 'installment'),
      paid: fullyPaid,
      refunded: count((i) => i.status === 'refunded'),
      notApproved: items.length - approved,
    } satisfies Record<Tab, number>,
    quick: {
      overdue: count((i) => i.isOverdue),
      soon: count((i) => i.isSoon),
      noDue: count((i) => i.isNoDue),
      pending: count((i) => i.row.approval_state === 'pending-approval'),
      rejected: count((i) => i.row.approval_state === 'rejected'),
    } satisfies Record<Quick, number>,
  };
}
export type Summary = ReturnType<typeof summarize>;

/** Case, Arabic hamza/taa-marbuta/yaa forms and diacritics do not matter when searching. */
export const normalize = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[̀-ًͯ-ٰٟـ]/g, '')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();

const quickTest: Record<Quick, (item: Item) => boolean> = {
  overdue: (i) => i.isOverdue,
  soon: (i) => i.isSoon,
  noDue: (i) => i.isNoDue,
  pending: (i) => i.row.approval_state === 'pending-approval',
  rejected: (i) => i.row.approval_state === 'rejected',
};

const newest = (a: Item, b: Item) =>
  b.row.registered_at.localeCompare(a.row.registered_at) ||
  a.key.localeCompare(b.key);

/** Missing values go last; amounts are only ranked within their own currency. */
const compare: Record<Sort, (a: Item, b: Item) => number> = {
  newest,
  nextDue: (a, b) =>
    (a.nextDue ?? '9999').localeCompare(b.nextDue ?? '9999') || newest(a, b),
  outstanding: (a, b) =>
    order(a.row.currency, b.row.currency) ||
    (a.outstanding === b.outstanding
      ? newest(a, b)
      : a.outstanding > b.outstanding
        ? -1
        : 1),
  recent: (a, b) =>
    (b.lastPayment ?? '').localeCompare(a.lastPayment ?? '') || newest(a, b),
  name: (a, b) => a.row.name.localeCompare(b.row.name) || newest(a, b),
};

export function applyFilters(items: Item[], f: Filters) {
  const needle = normalize(f.query);
  return items
    .filter(
      (i) =>
        (f.tab === 'all' || i.status === f.tab) &&
        (!f.quick || quickTest[f.quick](i)) &&
        (!needle ||
          normalize(`${i.row.name} ${i.row.package_name ?? ''}`).includes(
            needle,
          )) &&
        (!f.pack || i.row.package_name === f.pack) &&
        (!f.currency || i.row.currency === f.currency) &&
        (!f.balance || (f.balance === 'with') === i.outstanding > 0n) &&
        (!f.day ||
          (i.status !== 'notApproved' &&
            i.row.obligations.some((o) => open(o) && o.due_on === f.day))),
    )
    .sort(compare[f.sort]);
}

export function paginate<T>(list: T[], page: number) {
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const index = Math.min(Math.max(page, 1), pages);
  return {
    index,
    pages,
    rows: list.slice((index - 1) * PAGE_SIZE, index * PAGE_SIZE),
  };
}

export function outstandingByCurrency(items: Item[]) {
  const sums = new Map<string, bigint>();
  for (const i of items)
    for (const o of i.status === 'notApproved' ? [] : i.row.obligations)
      if (open(o))
        sums.set(
          o.currency,
          (sums.get(o.currency) ?? 0n) + BigInt(o.amount_minor),
        );
  return [...sums.entries()].sort(([a], [b]) => order(a, b));
}
