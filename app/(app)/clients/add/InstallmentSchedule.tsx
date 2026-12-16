'use client';

/*
 * P19W installment schedule editor. Editable payment rows (composition of ds TextField + ds Button, no-match record in
 * docs/p19w/PRE-DESIGN-AUDIT.md) with a live running total against the package price. Rules are unchanged from the contract:
 * parseSchedule (seq 1..n, exact positive minor-unit amounts, strictly increasing due-day offsets, sum equals price).
 */
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '../../../../components/ds/Button';
import { TextField } from '../../../../components/ds/TextField';
import type { Locale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n';
import {
  formatMinorUnits,
  formatSignedMinorUnits,
} from '../../../../lib/packages/money';
import {
  exactAmount,
  parseSchedule,
  type Installment,
} from '../../../../lib/registration-links/validation';

export type ScheduleRow = { amount: string; offset: string };

/** Rows -> contract schedule (undefined = invalid, null = pay in full). Pure and unit-testable. */
export function scheduleFromRows(
  mode: 'full' | 'split',
  rows: readonly ScheduleRow[],
  price: string | null,
): Installment[] | null | undefined {
  if (mode === 'full' || price === null) return null;
  return parseSchedule(
    rows.map((row, index) => ({
      seq: index + 1,
      amountMinor: row.amount,
      dueOffsetDays: /^[0-9]+$/.test(row.offset) ? Number(row.offset) : NaN,
    })),
    price,
  );
}

/** Default split helper: upfront at day 0 and the remainder 30 days later (same as the original default split). */
export function defaultSplitRows(
  price: string,
  upfront: string,
): ScheduleRow[] | null {
  if (!exactAmount(upfront) || !exactAmount(price)) return null;
  if (BigInt(upfront) > BigInt(price)) return null;
  const rest = BigInt(price) - BigInt(upfront);
  return rest > 0n
    ? [
        { amount: upfront, offset: '0' },
        { amount: rest.toString(), offset: '30' },
      ]
    : [{ amount: upfront, offset: '0' }];
}

export function InstallmentSchedule({
  price,
  currency,
  locale,
  rows,
  onRowsChange,
  upfront,
  onUpfrontChange,
  valid,
  showErrors,
}: {
  price: string;
  currency: string;
  locale: Locale;
  rows: ScheduleRow[];
  onRowsChange: (rows: ScheduleRow[]) => void;
  upfront: string;
  onUpfrontChange: (value: string) => void;
  valid: boolean;
  showErrors: boolean;
}) {
  const m = getMessages(locale);
  const display = (value: string) =>
    exactAmount(value)
      ? formatMinorUnits(value, currency, locale)
      : value === '0'
        ? formatSignedMinorUnits('0', currency, locale)
        : value;
  const total = rows
    .reduce(
      (sum, row) => (exactAmount(row.amount) ? sum + BigInt(row.amount) : sum),
      0n,
    )
    .toString();
  const update = (index: number, field: keyof ScheduleRow, value: string) =>
    onRowsChange(
      rows.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
  const nextOffset = String(
    Math.max(
      0,
      ...rows.map((row) => (/^[0-9]+$/.test(row.offset) ? +row.offset : 0)),
    ) + 30,
  );
  return (
    <div className="grid gap-5" data-installment-schedule="">
      <TextField
        label={m['s93.add.upfront']}
        hint={m['s93.add.upfrontHelp']}
        inputMode="numeric"
        dir="ltr"
        autoComplete="off"
        value={upfront}
        onChange={(event) => {
          const value = event.currentTarget.value.replace(/\D/g, '');
          onUpfrontChange(value);
          const next = defaultSplitRows(price, value);
          if (next) onRowsChange(next);
        }}
        end={
          exactAmount(upfront) ? (
            <span className="text-footnote text-label-secondary tabular-nums">
              <bdi>{display(upfront)}</bdi>
            </span>
          ) : null
        }
      />
      <ol className="m-0 grid list-none gap-3 p-0">
        {rows.map((row, index) => (
          <li
            key={index}
            className="grid gap-3 rounded-xl border border-separator-opaque p-4 continuous sm:grid-cols-[1fr_1fr_auto] sm:items-start"
            data-installment-row=""
          >
            <TextField
              label={`${m['s93.add.paymentN'].replace('{n}', String(index + 1))} · ${m['s93.add.amountLabel']}`}
              hint={
                exactAmount(row.amount)
                  ? display(row.amount)
                  : m['s93.add.amountHelp']
              }
              inputMode="numeric"
              dir="ltr"
              autoComplete="off"
              value={row.amount}
              onChange={(event) =>
                update(
                  index,
                  'amount',
                  event.currentTarget.value.replace(/\D/g, ''),
                )
              }
            />
            <TextField
              label={`${m['s93.add.paymentN'].replace('{n}', String(index + 1))} · ${m['s93.add.offsetLabel']}`}
              hint={index === 0 ? m['s93.add.offsetHelp'] : undefined}
              inputMode="numeric"
              dir="ltr"
              autoComplete="off"
              value={row.offset}
              onChange={(event) =>
                update(
                  index,
                  'offset',
                  event.currentTarget.value.replace(/\D/g, ''),
                )
              }
            />
            <Button
              variant="plain"
              size="lg"
              destructive
              className="sm:mt-[1.6rem]"
              aria-label={m['s93.add.removeRow'].replace(
                '{n}',
                String(index + 1),
              )}
              disabled={rows.length <= 1}
              onClick={() => onRowsChange(rows.filter((_, i) => i !== index))}
            >
              <Trash2 className="size-5" aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="gray"
          size="lg"
          onClick={() =>
            onRowsChange([...rows, { amount: '', offset: nextOffset }])
          }
        >
          <Plus className="size-4" aria-hidden />
          {m['s93.add.addRow']}
        </Button>
        <p
          className="m-0 text-subheadline tabular-nums text-label"
          aria-live="polite"
          data-installment-total=""
        >
          <bdi>
            {m['s93.add.totalOf']
              .replace('{total}', display(total))
              .replace('{price}', display(price))}
          </bdi>
        </p>
      </div>
      <p
        className={
          valid
            ? 'm-0 text-footnote text-green-text'
            : showErrors
              ? 'm-0 text-footnote text-red-text'
              : 'm-0 text-footnote text-label-secondary'
        }
        role={showErrors && !valid ? 'alert' : undefined}
      >
        {valid ? m['s93.add.totalMatches'] : m['s93.add.totalOff']}
      </p>
    </div>
  );
}
