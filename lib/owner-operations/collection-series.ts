export type CollectionFact = {
  day: string;
  amount_minor: string;
  currency: string;
};

export type CollectionTotal = {
  currency: string;
  amountMinor: string;
};

export type DailyCollectionPoint = {
  day: string;
  value: number;
  amountMinor: string;
};

export function totalsByCurrency(
  rows: readonly CollectionFact[],
): CollectionTotal[] {
  const totals = new Map<string, bigint>();
  for (const row of rows) {
    totals.set(
      row.currency,
      (totals.get(row.currency) ?? 0n) + BigInt(row.amount_minor),
    );
  }
  return [...totals]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, amountMinor]) => ({
      currency,
      amountMinor: amountMinor.toString(),
    }));
}

/** A point for every Cairo calendar day, with only observed collections summed. */
export function dailyCollectionSeries(
  rows: readonly CollectionFact[],
  start: string,
  end: string,
  currency: string,
): DailyCollectionPoint[] {
  const amounts = new Map<string, bigint>();
  for (const row of rows) {
    if (row.currency !== currency || row.day < start || row.day > end) continue;
    amounts.set(
      row.day,
      (amounts.get(row.day) ?? 0n) + BigInt(row.amount_minor),
    );
  }
  if (amounts.size === 0) return [];

  const max = [...amounts.values()].reduce(
    (largest, amount) => (amount > largest ? amount : largest),
    0n,
  );
  const result: DailyCollectionPoint[] = [];
  for (let day = start; day <= end; day = nextIsoDay(day)) {
    const amount = amounts.get(day) ?? 0n;
    result.push({
      day,
      value: max === 0n ? 0 : Number((amount * 1_000_000n) / max) / 1_000_000,
      amountMinor: amount.toString(),
    });
  }
  return result;
}

export function formatMoneyMinor(
  amountMinor: string,
  currency: string,
  locale: 'en' | 'ar',
): string {
  const formatter = new Intl.NumberFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    { style: 'currency', currency, currencyDisplay: 'code' },
  );
  const places = formatter.resolvedOptions().maximumFractionDigits ?? 0;
  const amount = BigInt(amountMinor);
  const absolute = amount < 0n ? -amount : amount;
  const divisor = 10n ** BigInt(places);
  const whole = absolute / divisor;
  const signedWhole = amount < 0n ? (whole === 0n ? -0 : -whole) : whole;
  return formatter
    .formatToParts(signedWhole)
    .map((part) =>
      part.type === 'fraction'
        ? String(absolute % divisor).padStart(places, '0')
        : part.value,
    )
    .join('');
}

function nextIsoDay(day: string): string {
  const date = new Date(`${day}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
