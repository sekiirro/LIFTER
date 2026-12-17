/*
 * Payment detail summary (P13W): C53 key-value list over the subscription schedule. Exact per-currency integer sums;
 * commission rows are passed only for PO/WO (Sales never receives them, FR-031).
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Locale } from '../../lib/design/preferences';
import type { Messages } from '../../lib/i18n';
import { formatDay } from '../../lib/registration-approval/cairo-date';
import { fillText, moneyText } from '../../lib/revenue/format';
import {
  scheduleSummary,
  toMoney,
  type Money,
  type ScheduleObligation,
} from '../../lib/revenue/model';
import { KeyValueList } from '../ui/KeyValueList';

function amounts(list: readonly Money[], locale: Locale, empty: string) {
  if (list.length === 0) return empty;
  return (
    <span className="grid justify-items-start gap-0.5 text-start tabular-nums">
      {list.map((amount) => (
        <bdi key={amount.currency}>
          {moneyText(amount.amountMinor, amount.currency, locale)}
        </bdi>
      ))}
    </span>
  );
}

export type CommissionEvent = {
  installment_seq: number;
  commission_minor: string;
};

export type CommissionReadStatus =
  'ok' | 'unavailable' | 'not_permitted' | 'hidden';

export function PaymentSummary({
  obligations,
  commissionEvents,
  commissionStatus = 'hidden',
  retryHref,
  messages: m,
  locale,
}: {
  obligations: readonly ScheduleObligation[];
  /** undefined for roles that must not see commission (Sales) or when reader failed. */
  commissionEvents?: readonly CommissionEvent[];
  /** Distinguishes success-empty vs unavailable vs denied vs hidden (Sales) (S09). */
  commissionStatus?: CommissionReadStatus;
  /** Retry link shown inline when commissionStatus === 'unavailable'. */
  retryHref?: string;
  messages: Messages;
  locale: Locale;
}) {
  const summary = scheduleSummary(obligations);
  const zero = moneyText('0', obligations[0]?.currency ?? 'EGP', locale);
  const items: { label: ReactNode; value: ReactNode }[] = [
    {
      label: m['s93.pd.planTotal'],
      value: amounts(summary.total, locale, zero),
    },
    {
      label: m['s93.pd.collected'],
      value: amounts(summary.collected, locale, zero),
    },
    ...(summary.refunded.length > 0
      ? [
          {
            label: m['s93.pd.refunded'],
            value: amounts(summary.refunded, locale, zero),
          },
        ]
      : []),
    {
      label: m['s93.pd.remaining'],
      value: amounts(summary.remaining, locale, zero),
    },
    {
      label: m['s93.pd.progress'],
      value: fillText(m['s93.pd.progressValue'], {
        paid: summary.paid,
        total: summary.count,
      }),
    },
    {
      label: m['s93.pd.nextDue'],
      value: summary.next ? (
        summary.next.due_on ? (
          <time dateTime={summary.next.due_on}>
            {formatDay(summary.next.due_on, locale)}
          </time>
        ) : (
          m['s93.pd.nextDuePending']
        )
      ) : (
        m['s93.pd.nextDueNone']
      ),
    },
  ];
  if (commissionStatus === 'ok' && commissionEvents) {
    const currencyOf = new Map(obligations.map((o) => [o.seq, o.currency]));
    const net = new Map<string, bigint>();
    for (const event of commissionEvents) {
      const currency = currencyOf.get(event.installment_seq);
      if (!currency) continue;
      net.set(
        currency,
        (net.get(currency) ?? 0n) + BigInt(event.commission_minor),
      );
    }
    items.push({
      label: m['s93.pd.commission'],
      value: amounts(toMoney(net), locale, zero),
    });
  } else if (commissionStatus === 'unavailable') {
    items.push({
      label: m['s93.pd.commission'],
      value: (
        <span
          role="alert"
          className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-footnote font-normal text-red-text"
        >
          <span>{m['s93.pd.commissionUnavailable']}</span>
          {retryHref ? (
            <Link
              href={retryHref}
              className="font-medium text-[var(--tint-text)] underline-offset-4 hover:underline"
            >
              {m['s93.pd.commissionRetry']}
            </Link>
          ) : null}
        </span>
      ),
    });
  } else if (commissionStatus === 'not_permitted') {
    items.push({
      label: m['s93.pd.commission'],
      value: (
        <span className="text-footnote font-normal text-label-secondary">
          {m['registrationApproval.notPermitted']}
        </span>
      ),
    });
  }
  return <KeyValueList aria-label={m['s93.pd.summary']} items={items} />;
}
