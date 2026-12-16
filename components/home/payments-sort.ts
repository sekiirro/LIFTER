import type { Locale } from '../../lib/design/preferences';
import type { PaymentStatus } from '../../lib/owner-operations/payment-status';

export type PaymentSortKey = 'client' | 'amount' | 'status';

export type SortablePaymentRow = {
  id: string;
  client: string;
  currency: string;
  minor: bigint;
  status: PaymentStatus;
  originalIndex: number;
};

function currencyRank(currency: string): string {
  // EGP groups first as the primary workspace currency; other currencies follow alphabetically.
  return currency.toUpperCase() === 'EGP'
    ? '0_EGP'
    : `1_${currency.toUpperCase()}`;
}

/**
 * Stable comparator for Home payment rows (P03-03 / architect ruling 4):
 * amount sort groups by currency first (no invented FX rates) and sorts by minor units within each currency.
 */
export function comparePaymentRows(
  a: SortablePaymentRow,
  b: SortablePaymentRow,
  sort: { key: PaymentSortKey; dir: 'asc' | 'desc' },
  locale: Locale,
  statusLabel: Record<PaymentStatus, string>,
): number {
  const sign = sort.dir === 'asc' ? 1 : -1;
  let result = 0;

  if (sort.key === 'client') {
    result = a.client.localeCompare(b.client, locale) * sign;
  } else if (sort.key === 'amount') {
    const currencyOrder = currencyRank(a.currency).localeCompare(
      currencyRank(b.currency),
    );
    if (currencyOrder !== 0) return currencyOrder;
    result = (a.minor < b.minor ? -1 : a.minor > b.minor ? 1 : 0) * sign;
  } else {
    result =
      statusLabel[a.status].localeCompare(statusLabel[b.status], locale) * sign;
  }

  return result !== 0 ? result : a.originalIndex - b.originalIndex;
}
