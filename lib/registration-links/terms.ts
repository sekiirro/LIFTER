import {
  exactAmount,
  parsePaymentTerms,
  parseSchedule,
  type Installment,
  type PaymentTerms,
} from './validation';

/** Payment-terms modes of the issue form. `full` issues the legacy null schedule. */
export type TermsMode = 'full' | 'split' | 'custom';
export type CustomRow = { amount: string; offset: string };

export type UpfrontFieldError =
  'required' | 'invalid_amount' | 'exceeds_price' | null;

export type CustomRowError = {
  amount: 'required' | 'invalid_amount' | null;
  offset:
    | 'required'
    | 'invalid_offset'
    | 'first_must_be_zero'
    | 'must_increase'
    | null;
};

/** Default split: upfront now, the remainder 30 Cairo days after activation. */
export function defaultSplitSchedule(
  priceMinor: string,
  upfront: string,
): Installment[] | null {
  const trimmed = upfront.trim();
  if (!trimmed) return null;
  if (!exactAmount(trimmed))
    return [{ seq: 1, amountMinor: trimmed, dueOffsetDays: 0 }];
  if (BigInt(trimmed) >= BigInt(priceMinor))
    return [{ seq: 1, amountMinor: trimmed, dueOffsetDays: 0 }];
  return [
    { seq: 1, amountMinor: trimmed, dueOffsetDays: 0 },
    {
      seq: 2,
      amountMinor: (BigInt(priceMinor) - BigInt(trimmed)).toString(),
      dueOffsetDays: 30,
    },
  ];
}

export function customSchedule(
  rows: readonly CustomRow[],
): Installment[] | null {
  return rows.length
    ? rows.map((r, i) => ({
        seq: i + 1,
        amountMinor: r.amount.trim(),
        dueOffsetDays: /^[0-9]+$/.test(r.offset.trim())
          ? Number(r.offset.trim())
          : NaN,
      }))
    : null;
}

export type DerivedTerms = {
  schedule: Installment[] | null;
  valid: boolean;
  /** v2 payment terms; null = legacy full price. undefined = invalid. */
  flexible: PaymentTerms | null | undefined;
  /** exact minor-unit total of the entered rows (price when full mode). */
  total: string;
  paymentCount: number;
  upfrontError: UpfrontFieldError;
  rowErrors: CustomRowError[];
  sumMismatch: boolean;
  sequenceError: boolean;
};

export function deriveTerms(input: {
  mode: TermsMode;
  priceMinor: string;
  upfront: string;
  rows: readonly CustomRow[];
}): DerivedTerms {
  const { mode, priceMinor, upfront, rows } = input;
  const price = exactAmount(priceMinor) ? BigInt(priceMinor) : 0n;

  if (mode === 'full') {
    return {
      schedule: null,
      valid: parseSchedule(null, priceMinor) !== undefined,
      flexible: null,
      total: priceMinor,
      paymentCount: 1,
      upfrontError: null,
      rowErrors: [],
      sumMismatch: false,
      sequenceError: false,
    };
  }

  if (mode === 'split') {
    const trimmed = upfront.trim();
    if (!trimmed) {
      return {
        schedule: null,
        valid: false,
        flexible: undefined,
        total: '0',
        paymentCount: 0,
        upfrontError: 'required',
        rowErrors: [],
        sumMismatch: false,
        sequenceError: false,
      };
    }
    const schedule = defaultSplitSchedule(priceMinor, trimmed);
    let upfrontError: UpfrontFieldError = null;
    if (!exactAmount(trimmed) || BigInt(trimmed) <= 0n) {
      upfrontError = 'invalid_amount';
    } else if (BigInt(trimmed) > price) {
      upfrontError = 'exceeds_price';
    }
    const valid =
      schedule !== null && parseSchedule(schedule, priceMinor) !== undefined;
    const flexible =
      schedule === null
        ? undefined
        : parsePaymentTerms(
            {
              upfrontAmountMinor: schedule[0]?.amountMinor,
              totalPaymentCount: schedule.length,
              installments: schedule,
            },
            priceMinor,
          );
    const total = schedule
      ? schedule
          .reduce(
            (sum, r) =>
              exactAmount(r.amountMinor) ? sum + BigInt(r.amountMinor) : sum,
            0n,
          )
          .toString()
      : '0';
    return {
      schedule,
      valid,
      flexible,
      total,
      paymentCount: schedule?.length ?? 0,
      upfrontError,
      rowErrors: [],
      sumMismatch: false,
      sequenceError: false,
    };
  }

  // mode === 'custom'
  if (rows.length === 0) {
    return {
      schedule: null,
      valid: false,
      flexible: undefined,
      total: '0',
      paymentCount: 0,
      upfrontError: null,
      rowErrors: [],
      sumMismatch: false,
      sequenceError: false,
    };
  }

  const schedule = customSchedule(rows)!;
  let prevOffset: number | null = null;
  let allAmountsValid = true;
  let sequenceError = false;
  const rowErrors: CustomRowError[] = rows.map((row, idx) => {
    const amt = row.amount.trim();
    const off = row.offset.trim();
    let amountErr: CustomRowError['amount'] = null;
    if (!amt) {
      amountErr = 'required';
      allAmountsValid = false;
    } else if (!exactAmount(amt) || BigInt(amt) <= 0n) {
      amountErr = 'invalid_amount';
      allAmountsValid = false;
    }

    let offsetErr: CustomRowError['offset'] = null;
    if (!off) {
      offsetErr = 'required';
    } else if (!/^[0-9]+$/.test(off) || !Number.isSafeInteger(Number(off))) {
      offsetErr = 'invalid_offset';
    } else {
      const n = Number(off);
      if (idx === 0 && n !== 0) {
        offsetErr = 'first_must_be_zero';
        sequenceError = true;
      } else if (idx > 0 && prevOffset !== null && n <= prevOffset) {
        offsetErr = 'must_increase';
        sequenceError = true;
      }
      prevOffset = n;
    }

    return { amount: amountErr, offset: offsetErr };
  });

  const totalBig = schedule.reduce(
    (sum, r) =>
      exactAmount(r.amountMinor) ? sum + BigInt(r.amountMinor) : sum,
    0n,
  );
  const sumMismatch = allAmountsValid && totalBig !== price;
  const valid = parseSchedule(schedule, priceMinor) !== undefined;
  const flexible = parsePaymentTerms(
    {
      upfrontAmountMinor: schedule[0]?.amountMinor,
      totalPaymentCount: schedule.length,
      installments: schedule,
    },
    priceMinor,
  );

  return {
    schedule,
    valid,
    flexible,
    total: totalBig.toString(),
    paymentCount: schedule.length,
    upfrontError: null,
    rowErrors,
    sumMismatch,
    sequenceError,
  };
}

export const PAGE_SIZE = 8;

export type LinkFilter = 'all' | 'valid' | 'opened' | 'consumed' | 'expired';

export function filterLinks<T extends { status: string }>(
  links: readonly T[],
  filter: LinkFilter,
): T[] {
  return filter === 'all'
    ? [...links]
    : links.filter((l) => l.status === filter);
}

export function countByStatus(
  links: readonly { status: string }[],
): Record<LinkFilter, number> {
  const counts: Record<LinkFilter, number> = {
    all: links.length,
    valid: 0,
    opened: 0,
    consumed: 0,
    expired: 0,
  };
  for (const l of links)
    if (l.status in counts && l.status !== 'all')
      counts[l.status as LinkFilter] += 1;
  return counts;
}
