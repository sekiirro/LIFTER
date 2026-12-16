'use client';

/*
 * P13W shared bits for Revenue / Payments / Payment detail / Reports: exact money text, bidi amount lists,
 * the page header (flat, no card) and a client-side C42 pager over an already loaded list.
 */
import { useState, type ReactNode } from 'react';
import type { Locale } from '../../lib/design/preferences';
import type { Messages } from '../../lib/i18n';
import { moneyText } from '../../lib/revenue/format';
import type { Money } from '../../lib/revenue/model';
export { fillText, moneyText } from '../../lib/revenue/format';
import MorphingPageDots from '../ui/MorphingPageDots';

/** One bidi-isolated amount per currency, never summed across currencies. */
export function MoneyList({
  amounts,
  locale,
  className,
}: {
  amounts: readonly Money[];
  locale: Locale;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex flex-wrap justify-end gap-x-3 gap-y-0.5 tabular-nums ${className ?? ''}`}
    >
      {amounts.map((amount) => (
        <bdi key={amount.currency}>
          {moneyText(amount.amountMinor, amount.currency, locale)}
        </bdi>
      ))}
    </span>
  );
}

export { PageHeader } from '../ds/PageHeader';

export function SectionTitle({
  id,
  children,
  aside,
}: {
  id?: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="m-0 text-headline text-label">
        {children}
      </h2>
      {aside}
    </div>
  );
}

/** Slices an in-memory list into C42 pages (no pager under two pages). */
export function usePaged<T>(items: readonly T[], size: number) {
  const [page, setPage] = useState(0);
  const total = Math.max(1, Math.ceil(items.length / size));
  const safe = Math.min(page, total - 1);
  return {
    page: safe,
    total,
    setPage,
    visible: items.slice(safe * size, (safe + 1) * size),
  };
}

export function Pager({
  total,
  page,
  onPageChange,
  label,
  locale,
  m,
}: {
  total: number;
  page: number;
  onPageChange: (page: number) => void;
  label: string;
  locale: Locale;
  m: Messages;
}) {
  if (total < 2) return null;
  return (
    <div className="flex justify-center pt-4">
      <MorphingPageDots
        total={total}
        page={page}
        onPageChange={onPageChange}
        label={label}
        previousLabel={m['staff.clientDirectory.previousPage']}
        nextLabel={m['staff.clientDirectory.nextPage']}
        pageLabel={(n) => `${m['wo.page']} ${n}`}
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
      />
    </div>
  );
}
