/*
 * Financial Reports (owner portal): pure view model. Money is summed exactly in
 * scaled BigInt; EGP values only come from the rate recorded on the record, and
 * a total that misses any of them is Partial, never complete.
 */

export type Collection = {
  id: string;
  clientId: string;
  clientName: string;
  packageId: string;
  amountMinor: string;
  currency: string;
  recordedAt: string;
  /** Day of month in Cairo. */
  day: number;
  rate: string | null;
  provider: string | null;
  rateDate: string | null;
  egpExact: string | null;
  commissionMinor: string | null;
  commissionEgpExact: string | null;
};

export type Commission = {
  packageId: string;
  byCurrency: Record<string, string>;
  egpMinor: string | null;
  pending: number;
};

export type Installment = {
  id: string;
  clientId: string;
  clientName: string;
  packageId: string;
  seq: number;
  dueOn: string | null;
  amountMinor: string;
  paidMinor: string;
  remainingMinor: string;
  currency: string;
  isPlanClient: boolean;
};

export type ReportKind = 'collections' | 'commissions' | 'installments';
export const INSTALLMENT_STATUSES = [
  'overdue',
  'partial',
  'unpaid',
  'nodue',
  'paid',
] as const;
export type InstallmentStatus = (typeof INSTALLMENT_STATUSES)[number];
export const PAGE_SIZE = 20;

const SCALE = 100_000_000n;

/** Exact decimal string ("123.45") to a scaled integer. */
export function toScaled(decimal: string): bigint {
  const negative = decimal.startsWith('-');
  const [whole = '0', fraction = ''] = decimal.replace(/^-/, '').split('.');
  const value =
    BigInt(whole) * SCALE + BigInt(fraction.slice(0, 8).padEnd(8, '0'));
  return negative ? -value : value;
}

/** Half away from zero, the rounding the reporting RPCs apply. */
export function roundScaled(value: bigint): bigint {
  const absolute = value < 0n ? -value : value;
  const rounded = (absolute + SCALE / 2n) / SCALE;
  return value < 0n ? -rounded : rounded;
}

export const egpMinor = (exact: string | null): bigint | null =>
  exact === null ? null : roundScaled(toScaled(exact));

/** EGP first, then the rest alphabetically. */
export const currencyOrder = (a: string, b: string) =>
  a === b ? 0 : a === 'EGP' ? -1 : b === 'EGP' ? 1 : a.localeCompare(b);

export const isMissingRate = (row: Collection) =>
  row.currency !== 'EGP' && row.egpExact === null;

export type CurrencyBucket = { currency: string; count: number; sum: bigint };

function bucket(
  map: Map<string, CurrencyBucket>,
  currency: string,
  amount: bigint,
) {
  const entry = map.get(currency) ?? { currency, count: 0, sum: 0n };
  entry.count += 1;
  entry.sum += amount;
  map.set(currency, entry);
}

const sorted = (map: Map<string, CurrencyBucket>) =>
  [...map.values()].sort((a, b) => currencyOrder(a.currency, b.currency));

export function summarizeCollections(rows: Collection[]) {
  const byCurrency = new Map<string, CurrencyBucket>();
  const missingByCurrency = new Map<string, CurrencyBucket>();
  const packages = new Map<
    string,
    { packageId: string; currency: string; count: number; sum: bigint }
  >();
  const days = new Map<string, Map<number, { sum: bigint; count: number }>>();
  let exact = 0n;
  let converted = 0;
  for (const row of rows) {
    const amount = BigInt(row.amountMinor);
    bucket(byCurrency, row.currency, amount);
    const key = `${row.packageId}:${row.currency}`;
    const pack = packages.get(key) ?? {
      packageId: row.packageId,
      currency: row.currency,
      count: 0,
      sum: 0n,
    };
    pack.count += 1;
    pack.sum += amount;
    packages.set(key, pack);
    const perDay = days.get(row.currency) ?? new Map();
    const day = perDay.get(row.day) ?? { sum: 0n, count: 0 };
    perDay.set(row.day, { sum: day.sum + amount, count: day.count + 1 });
    days.set(row.currency, perDay);
    if (row.egpExact === null) bucket(missingByCurrency, row.currency, amount);
    else {
      exact += toScaled(row.egpExact);
      converted += 1;
    }
  }
  const missing = sorted(missingByCurrency);
  return {
    count: rows.length,
    byCurrency: sorted(byCurrency),
    convertedMinor: roundScaled(exact),
    convertedCount: converted,
    missing,
    missingCount: missing.reduce((total, item) => total + item.count, 0),
    packages: [...packages.values()].sort(
      (a, b) => currencyOrder(a.currency, b.currency) || Number(b.sum - a.sum),
    ),
    days,
  };
}

export function summarizeCommissions(rows: Commission[]) {
  const byCurrency = new Map<string, CurrencyBucket>();
  let converted = 0n;
  let convertedRows = 0;
  let pending = 0;
  for (const row of rows) {
    for (const [currency, amount] of Object.entries(row.byCurrency))
      bucket(byCurrency, currency, BigInt(amount));
    if (row.egpMinor !== null) {
      converted += BigInt(row.egpMinor);
      convertedRows += 1;
    }
    pending += row.pending;
  }
  return {
    byCurrency: sorted(byCurrency),
    convertedMinor: converted,
    convertedRows,
    pending,
  };
}

export function installmentStatus(
  row: Installment,
  today: string,
): InstallmentStatus {
  if (BigInt(row.remainingMinor) === 0n) return 'paid';
  if (row.dueOn === null) return 'nodue';
  if (row.dueOn < today) return 'overdue';
  return BigInt(row.paidMinor) > 0n ? 'partial' : 'unpaid';
}

export function summarizeInstallments(rows: Installment[], today: string) {
  const totals = new Map<
    string,
    {
      currency: string;
      total: bigint;
      paid: bigint;
      remaining: bigint;
      overdue: bigint;
    }
  >();
  const counts: Record<InstallmentStatus, number> = {
    overdue: 0,
    partial: 0,
    unpaid: 0,
    nodue: 0,
    paid: 0,
  };
  for (const row of rows) {
    const status = installmentStatus(row, today);
    counts[status] += 1;
    const total = totals.get(row.currency) ?? {
      currency: row.currency,
      total: 0n,
      paid: 0n,
      remaining: 0n,
      overdue: 0n,
    };
    total.total += BigInt(row.amountMinor);
    total.paid += BigInt(row.paidMinor);
    total.remaining += BigInt(row.remainingMinor);
    if (status === 'overdue') total.overdue += BigInt(row.remainingMinor);
    totals.set(row.currency, total);
  }
  return {
    count: rows.length,
    totals: [...totals.values()].sort((a, b) =>
      currencyOrder(a.currency, b.currency),
    ),
    counts,
  };
}

/** Unsettled instalments falling due in the selected month, grouped by date. */
export function dueInMonth(rows: Installment[], month: string, today: string) {
  const days = new Map<number, { overdue: number; upcoming: number }>();
  for (const row of rows) {
    if (!row.dueOn?.startsWith(month) || BigInt(row.remainingMinor) === 0n)
      continue;
    const day = Number(row.dueOn.slice(8, 10));
    const entry = days.get(day) ?? { overdue: 0, upcoming: 0 };
    if (row.dueOn < today) entry.overdue += 1;
    else entry.upcoming += 1;
    days.set(day, entry);
  }
  return days;
}

export type Filters = {
  query: string;
  currency: string;
  packageId: string;
  missing: boolean;
  day: number | null;
  status: 'all' | InstallmentStatus;
  sort: { key: SortKey; direction: 'asc' | 'desc' };
  page: number;
};
export type SortKey =
  'client' | 'package' | 'date' | 'amount' | 'egp' | 'paid' | 'remaining';

export const defaultFilters = (kind: ReportKind): Filters => ({
  query: '',
  currency: 'all',
  packageId: 'all',
  missing: false,
  day: null,
  status: 'all',
  sort:
    kind === 'collections'
      ? { key: 'date', direction: 'desc' }
      : kind === 'commissions'
        ? { key: 'package', direction: 'asc' }
        : { key: 'date', direction: 'asc' },
  page: 0,
});

export const hasActiveFilters = (filters: Filters) =>
  filters.query !== '' ||
  filters.currency !== 'all' ||
  filters.packageId !== 'all' ||
  filters.missing ||
  filters.day !== null ||
  filters.status !== 'all';

const matches = (query: string, ...values: string[]) => {
  const needle = query.trim().toLocaleLowerCase();
  return (
    needle === '' ||
    values.some((value) => value.toLocaleLowerCase().includes(needle))
  );
};

type Labels = Map<string, string>;
const compareBig = (a: bigint, b: bigint) => (a < b ? -1 : a > b ? 1 : 0);

export function filterCollections(
  rows: Collection[],
  filters: Filters,
  labels: Labels,
): Collection[] {
  const { key, direction } = filters.sort;
  const sign = direction === 'asc' ? 1 : -1;
  const label = (row: Collection) => labels.get(row.packageId) ?? '';
  return rows
    .filter(
      (row) =>
        matches(filters.query, row.clientName, label(row)) &&
        (filters.currency === 'all' || row.currency === filters.currency) &&
        (filters.packageId === 'all' || row.packageId === filters.packageId) &&
        (!filters.missing || isMissingRate(row)) &&
        (filters.day === null || row.day === filters.day),
    )
    .sort((a, b) => {
      // Amounts in different currencies are never compared with each other.
      if (key === 'amount')
        return (
          currencyOrder(a.currency, b.currency) ||
          sign * compareBig(BigInt(a.amountMinor), BigInt(b.amountMinor))
        );
      if (key === 'egp') {
        const left = egpMinor(a.egpExact);
        const right = egpMinor(b.egpExact);
        if (left === null || right === null)
          return left === right ? 0 : left === null ? 1 : -1;
        return sign * compareBig(left, right);
      }
      if (key === 'client')
        return sign * a.clientName.localeCompare(b.clientName);
      if (key === 'package') return sign * label(a).localeCompare(label(b));
      return sign * a.recordedAt.localeCompare(b.recordedAt);
    });
}

export function filterCommissions(
  rows: Commission[],
  filters: Filters,
  labels: Labels,
): Commission[] {
  const { key, direction } = filters.sort;
  const sign = direction === 'asc' ? 1 : -1;
  const label = (row: Commission) => labels.get(row.packageId) ?? '';
  const currency = (row: Commission) =>
    Object.keys(row.byCurrency).sort(currencyOrder)[0] ?? '';
  return rows
    .filter(
      (row) =>
        matches(filters.query, label(row)) &&
        (filters.currency === 'all' || filters.currency in row.byCurrency) &&
        (filters.packageId === 'all' || row.packageId === filters.packageId) &&
        (!filters.missing || row.pending > 0),
    )
    .sort((a, b) => {
      if (key === 'amount')
        return (
          currencyOrder(currency(a), currency(b)) ||
          sign *
            compareBig(
              BigInt(a.byCurrency[currency(a)] ?? 0),
              BigInt(b.byCurrency[currency(b)] ?? 0),
            )
        );
      if (key === 'egp') {
        if (a.egpMinor === null || b.egpMinor === null)
          return a.egpMinor === b.egpMinor ? 0 : a.egpMinor === null ? 1 : -1;
        return sign * compareBig(BigInt(a.egpMinor), BigInt(b.egpMinor));
      }
      return sign * label(a).localeCompare(label(b));
    });
}

export function filterInstallments(
  rows: Installment[],
  filters: Filters,
  labels: Labels,
  today: string,
): Installment[] {
  const { key, direction } = filters.sort;
  const sign = direction === 'asc' ? 1 : -1;
  const label = (row: Installment) => labels.get(row.packageId) ?? '';
  return rows
    .filter(
      (row) =>
        matches(filters.query, row.clientName, label(row)) &&
        (filters.currency === 'all' || row.currency === filters.currency) &&
        (filters.packageId === 'all' || row.packageId === filters.packageId) &&
        (filters.status === 'all' ||
          installmentStatus(row, today) === filters.status) &&
        (filters.day === null ||
          (row.dueOn !== null &&
            Number(row.dueOn.slice(8, 10)) === filters.day &&
            BigInt(row.remainingMinor) > 0n)),
    )
    .sort((a, b) => {
      if (key === 'amount' || key === 'paid' || key === 'remaining') {
        const field =
          key === 'amount'
            ? 'amountMinor'
            : key === 'paid'
              ? 'paidMinor'
              : 'remainingMinor';
        return (
          currencyOrder(a.currency, b.currency) ||
          sign * compareBig(BigInt(a[field]), BigInt(b[field]))
        );
      }
      if (key === 'client')
        return sign * a.clientName.localeCompare(b.clientName);
      if (key === 'package') return sign * label(a).localeCompare(label(b));
      // Date: what is still owed first, undated last.
      const open = (row: Installment) =>
        BigInt(row.remainingMinor) === 0n ? 1 : 0;
      if (open(a) !== open(b)) return open(a) - open(b);
      if (a.dueOn === null || b.dueOn === null)
        return a.dueOn === b.dueOn ? 0 : a.dueOn === null ? 1 : -1;
      return sign * a.dueOn.localeCompare(b.dueOn);
    });
}

export function pageOf<T>(rows: T[], page: number) {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const index = Math.min(Math.max(page, 0), pages - 1);
  const start = index * PAGE_SIZE;
  return {
    pages,
    index,
    start,
    rows: rows.slice(start, start + PAGE_SIZE),
  };
}

export function shiftMonth(month: string, amount: number): string {
  const [year, value] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year!, value! - 1 + amount, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export const daysInMonth = (month: string) => {
  const [year, value] = month.split('-').map(Number);
  return new Date(Date.UTC(year!, value!, 0)).getUTCDate();
};
