/*
 * Pure revenue / payments view-models (P13W). Integer minor units only (BigInt), one total per currency, never mixed.
 * Inputs are the rows the existing authorised readers already return; nothing here reads or writes data.
 */
export type CollectionRow = {
  event_id: string;
  day: string;
  amount_minor: string;
  currency: string;
  package_id: string;
};

export type Money = { currency: string; amountMinor: string; count?: number };

export type CurrencySeries = {
  currency: string;
  totalMinor: string;
  days: string[];
  /** Daily amounts in minor units as numbers (plot coordinates only). */
  points: number[];
  /** Exact minor-unit strings aligned 1:1 with `days` (display never loses BigInt precision). */
  exactPoints: string[];
};

export type PackageBreakdownRow = {
  id: string;
  count: number;
  /** Collection event counts kept separate by currency for currency-specific charts. */
  counts: { currency: string; count: number }[];
  amounts: Money[];
};

export type InstallmentRow = {
  installment_id: string;
  subscription_id: string;
  client_id: string;
  client_name: string | null;
  due_on: string | null;
  remaining_minor: string;
  currency: string;
};

function addTo(map: Map<string, bigint>, currency: string, value: bigint) {
  map.set(currency, (map.get(currency) ?? 0n) + value);
}

export function toMoney(map: Map<string, bigint>): Money[] {
  return [...map]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, amount]) => ({
      currency,
      amountMinor: amount.toString(),
    }));
}

export function collectionTotals(rows: readonly CollectionRow[]): Money[] {
  const totals = new Map<string, bigint>();
  for (const row of rows) addTo(totals, row.currency, BigInt(row.amount_minor));
  return toMoney(totals);
}

/** Every Cairo day from start to end (inclusive, ISO yyyy-mm-dd). */
export function dayRange(start: string, end: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${start}T12:00:00.000Z`);
  const last = new Date(`${end}T12:00:00.000Z`);
  while (cursor <= last) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

/** One series per currency with a point for every day; only observed collections are summed. */
export function currencySeries(
  rows: readonly CollectionRow[],
  days: readonly string[],
): CurrencySeries[] {
  const perCurrency = new Map<string, Map<string, bigint>>();
  for (const row of rows) {
    const perDay = perCurrency.get(row.currency) ?? new Map<string, bigint>();
    addTo(perDay, row.day, BigInt(row.amount_minor));
    perCurrency.set(row.currency, perDay);
  }
  return [...perCurrency]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, perDay]) => {
      let total = 0n;
      const exactPoints: string[] = [];
      const points = days.map((day) => {
        const amount = perDay.get(day) ?? 0n;
        total += amount;
        exactPoints.push(amount.toString());
        return Number(amount);
      });
      return {
        currency,
        totalMinor: total.toString(),
        days: [...days],
        points,
        exactPoints,
      };
    });
}

/** Up to `max` evenly spaced axis indexes, always including the first and last sample. */
export function axisIndexes(count: number, max = 7): number[] {
  if (count <= 0) return [];
  if (count <= max) return Array.from({ length: count }, (_, i) => i);
  return Array.from({ length: max }, (_, k) =>
    Math.round((k * (count - 1)) / (max - 1)),
  );
}

export function packageBreakdown(
  rows: readonly CollectionRow[],
): PackageBreakdownRow[] {
  const groups = new Map<
    string,
    { count: number; money: Map<string, bigint>; counts: Map<string, number> }
  >();
  for (const row of rows) {
    const group = groups.get(row.package_id) ?? {
      count: 0,
      money: new Map<string, bigint>(),
      counts: new Map<string, number>(),
    };
    group.count += 1;
    addTo(group.money, row.currency, BigInt(row.amount_minor));
    group.counts.set(row.currency, (group.counts.get(row.currency) ?? 0) + 1);
    groups.set(row.package_id, group);
  }
  return [...groups]
    .map(([id, group]) => ({
      id,
      count: group.count,
      counts: [...group.counts]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([currency, count]) => ({ currency, count })),
      amounts: toMoney(group.money),
    }))
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}

export function outstanding(rows: readonly InstallmentRow[]): {
  totals: Money[];
  count: number;
} {
  const totals = new Map<string, bigint>();
  const counts = new Map<string, number>();
  for (const row of rows) {
    addTo(totals, row.currency, BigInt(row.remaining_minor));
    counts.set(row.currency, (counts.get(row.currency) ?? 0) + 1);
  }
  return {
    totals: toMoney(totals).map((m) => ({
      ...m,
      count: counts.get(m.currency) ?? 0,
    })),
    count: rows.length,
  };
}

/** Earliest due first; rows without a due date last; stable by id. */
export function sortInstallments<T extends InstallmentRow>(
  rows: readonly T[],
): T[] {
  return [...rows].sort((a, b) => {
    if (a.due_on && b.due_on && a.due_on !== b.due_on)
      return a.due_on < b.due_on ? -1 : 1;
    if (a.due_on && !b.due_on) return -1;
    if (!a.due_on && b.due_on) return 1;
    return a.installment_id.localeCompare(b.installment_id);
  });
}

/** Month options for the commission picker: newest first, includes the selected month. */
export function monthOptions(
  current: string,
  selected: string,
  span = 24,
): string[] {
  const months: string[] = [];
  let year = Number(current.slice(0, 4));
  let month = Number(current.slice(5, 7));
  for (let i = 0; i < span; i += 1) {
    months.push(`${year}-${String(month).padStart(2, '0')}`);
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  if (!months.includes(selected)) months.push(selected);
  return months.sort().reverse();
}

export function shiftMonth(month: string, delta: number): string {
  const total =
    Number(month.slice(0, 4)) * 12 + (Number(month.slice(5, 7)) - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** Integer percentage share (0..100) of a single-currency amount within its currency total using BigInt math. */
export function currencySharePct(
  amountMinor: string,
  totalMinor: string,
): number | null {
  try {
    const a = BigInt(amountMinor);
    const t = BigInt(totalMinor);
    if (t <= 0n || a < 0n) return null;
    return Number((a * 100n + t / 2n) / t);
  } catch {
    return null;
  }
}

export type ScheduleObligation = {
  seq: number;
  amount_minor: string;
  currency: string;
  due_on: string | null;
  paid: boolean | null;
  canceled?: boolean | null;
  refund_state?: string | null;
  refunded_minor?: string | null;
};

/** Per-currency summary of an installment schedule (paid = true), excluding canceled obligations from remaining/next due. */
export function scheduleSummary(obligations: readonly ScheduleObligation[]) {
  const total = new Map<string, bigint>();
  const collected = new Map<string, bigint>();
  const refunded = new Map<string, bigint>();
  const remaining = new Map<string, bigint>();
  let paid = 0;
  let activeCount = 0;
  let canceledCount = 0;
  for (const row of obligations) {
    const amount = BigInt(row.amount_minor);
    const isCanceled = row.canceled === true;
    if (row.refunded_minor && /^[0-9]+$/.test(row.refunded_minor)) {
      const ref = BigInt(row.refunded_minor);
      if (ref > 0n) addTo(refunded, row.currency, ref);
    }
    if (isCanceled) {
      canceledCount += 1;
      if (row.paid === true) {
        addTo(collected, row.currency, amount);
      }
      continue;
    }
    activeCount += 1;
    addTo(total, row.currency, amount);
    if (row.paid === true) {
      addTo(collected, row.currency, amount);
      paid += 1;
    } else if (row.paid === false) {
      addTo(remaining, row.currency, amount);
    } else {
      addTo(remaining, row.currency, amount);
    }
  }
  const next = [...obligations]
    .sort((a, b) => a.seq - b.seq)
    .find(
      (row) =>
        row.paid === false &&
        row.canceled !== true &&
        row.refund_state !== 'full',
    );
  return {
    total: toMoney(total),
    collected: toMoney(collected),
    refunded: toMoney(refunded),
    remaining: toMoney(remaining),
    paid,
    count: activeCount,
    canceledCount,
    next: next ? { seq: next.seq, due_on: next.due_on } : null,
  };
}
