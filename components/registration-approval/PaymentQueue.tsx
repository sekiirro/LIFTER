'use client';

/*
 * Payments queue (P13W, W9 rebuild): C28 two-value strip (workspace outstanding, this page), C35 status tabs that filter the
 * loaded page, C55 item rows with a C42 animated badge and a link to the payment detail. Money = exact minor units per currency.
 */
import Link from 'next/link';
import { useMemo } from 'react';
import {
  CircleCheck,
  CircleDashed,
  Clock3,
  ChevronRight,
  Undo2,
} from 'lucide-react';
import type { Messages } from '../../lib/i18n';
import type {
  PaymentQueueTotals,
  WorkspacePaymentQueueAmount,
  WorkspacePaymentQueueItem,
} from '../../lib/registration-approval/read';
import {
  mapPaymentStatus,
  type PaymentStatus,
} from '../../lib/owner-operations/payment-status';
import type { Locale } from '../../lib/design/preferences';
import { StatsCardAdapter } from '../home/StatsCardAdapter';
import '../home/home.css';
import { AnimatedBadge } from '../ui/AnimatedBadge';
import { AnimatedNavTabs } from '../ui/AnimatedNavTabs';
import { Bidi } from '../ui/Bidi';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '../ui/Item';
import { EmptyState } from '../ui/States';
import { StatusBadge } from './StatusBadge';
import { fillText, moneyText } from '../revenue/common';

export type PaymentQueueFilter = 'all' | PaymentStatus;
const FILTERS: PaymentQueueFilter[] = [
  'all',
  'installment',
  'paid',
  'refunded',
  'notApproved',
];
const ICON = {
  installment: Clock3,
  paid: CircleCheck,
  refunded: Undo2,
  notApproved: CircleDashed,
} as const;

export function PaymentQueue({
  items,
  totals = [],
  statusTotals,
  workspaceId,
  messages: m,
  locale = 'en',
  canOpenRevenue = false,
  initialFilter = 'all',
}: {
  items: WorkspacePaymentQueueItem[];
  /** Workspace-wide unpaid totals per currency from the queue reader. */
  totals?: WorkspacePaymentQueueAmount[];
  /** Exact workspace-wide server counts for each status. */
  statusTotals: PaymentQueueTotals;
  workspaceId: string;
  messages: Messages;
  locale?: Locale;
  /** True only for roles permitted to open /revenue (AR-P13W-6). */
  canOpenRevenue?: boolean;
  /** Initial page-local status filter restored from URL across cursor pages (S17). */
  initialFilter?: PaymentQueueFilter;
  /** Kept for call-site compatibility; amounts always use Western digits. */
  westernDigits?: boolean;
}) {
  const filter = initialFilter;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const statuses = useMemo(
    () => items.map((item) => mapPaymentStatus(item)),
    [items],
  );
  const counts = useMemo(() => statusTotals, [statusTotals]);
  if (!items.length)
    return <EmptyState title={m['registrationApproval.paymentEmpty']} />;
  const visible = items.filter(
    (_, index) => filter === 'all' || statuses[index] === filter,
  );
  const label: Record<PaymentQueueFilter, string> = {
    all: m['s93.pay.all'],
    installment: m['s93.pay.installment'],
    paid: m['s93.pay.paid'],
    refunded: m['s93.pay.refunded'],
    notApproved: m['s93.pay.notApproved'],
  };
  const outstanding = totals.length
    ? totals
        .map((total) => moneyText(total.unpaid_minor, total.currency, locale))
        .join(' · ')
    : m['s93.rev.none'];
  const owing = items.filter(
    (item) => mapPaymentStatus(item) === 'installment',
  ).length;

  const handleFilterChange = (next: PaymentQueueFilter) => {
    if (typeof window !== 'undefined') {
      const current = new URL(window.location.href);
      if (next === 'all') current.searchParams.delete('status');
      else current.searchParams.set('status', next);
      current.searchParams.delete('cursor');
      window.location.assign(current.pathname + current.search);
    }
  };

  const list = visible.length ? (
    <ItemGroup aria-label={m['s93.pay.list']} className="w-full min-w-0">
      {visible.map((item) => {
        const status = mapPaymentStatus(item);
        const Icon = ICON[status];
        const content = (
          <>
            <ItemMedia variant="icon" aria-hidden>
              <Icon />
            </ItemMedia>
            <ItemContent className="min-w-0 flex-1 basis-[9rem]">
              <ItemTitle className="min-w-0 max-w-full break-words [overflow-wrap:anywhere]">
                <Bidi>{item.name}</Bidi>
              </ItemTitle>
              <ItemDescription className="min-w-0 break-words">
                {item.package_name ? (
                  <>
                    <Bidi>{item.package_name}</Bidi> ·{' '}
                  </>
                ) : null}
                {fillText(m['s93.pay.packagePrice'], {
                  price: moneyText(item.price_minor, item.currency, locale),
                })}
              </ItemDescription>
            </ItemContent>
            <ItemActions className="w-full min-w-0 max-w-full shrink-0 justify-between gap-2 ps-12 sm:w-auto sm:justify-end sm:gap-3 sm:ps-0">
              <span className="grid min-w-0 justify-items-start gap-1 text-start sm:justify-items-end sm:text-end">
                {item.unpaid_by_currency.map((amount) => (
                  <bdi
                    key={amount.currency}
                    className="text-body font-semibold tabular-nums text-label"
                  >
                    {moneyText(amount.unpaid_minor, amount.currency, locale)}
                  </bdi>
                ))}
                {item.approval_state !== 'approved' ? (
                  <StatusBadge status={item.approval_state} messages={m} />
                ) : (
                  <AnimatedBadge
                    size="sm"
                    status={
                      status === 'paid'
                        ? 'success'
                        : status === 'refunded'
                          ? 'neutral'
                          : 'warning'
                    }
                  >
                    {label[status]}
                  </AnimatedBadge>
                )}
              </span>
              {item.subscription_id ? (
                <ChevronRight
                  aria-hidden
                  className="size-4 shrink-0 text-label-tertiary rtl:-scale-x-100"
                />
              ) : null}
            </ItemActions>
          </>
        );
        return (
          <li
            key={item.subscription_id ?? item.client_id}
            className="min-w-0 list-none"
          >
            <Item
              asChild
              className="w-full min-w-0 max-w-full justify-between hover:bg-fill-quaternary"
            >
              {item.subscription_id ? (
                <Link
                  href={`/payments/${item.subscription_id}?workspace=${encodeURIComponent(workspaceId)}&client=${encodeURIComponent(item.client_id)}`}
                  data-payment-status={status}
                  className="text-inherit no-underline"
                >
                  {content}
                </Link>
              ) : (
                <div className="flex w-full items-center justify-between">
                  {content}
                </div>
              )}
            </Item>
          </li>
        );
      })}
    </ItemGroup>
  ) : (
    <div className="flex flex-wrap items-center gap-3 py-4">
      <p className="m-0 text-subheadline text-label-secondary">
        {m['s93.pay.noMatch']}
      </p>
      {filter !== 'all' ? (
        <button
          type="button"
          onClick={() => handleFilterChange('all')}
          className="inline-flex min-h-11 items-center border-0 bg-transparent p-0 text-subheadline font-medium text-[var(--tint-text)] underline-offset-4 hover:underline"
        >
          {m['s93.pay.resetFilter']}
        </button>
      ) : null}
    </div>
  );
  return (
    <div className="grid min-w-0 gap-6">
      <section
        aria-label={m['s93.pay.outstanding']}
        className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2"
      >
        {canOpenRevenue ? (
          <StatsCardAdapter
            as="link"
            href={`/revenue?workspace=${encodeURIComponent(workspaceId)}`}
            title={m['s93.pay.outstanding']}
            finalDisplay={outstanding}
            valueIsText={totals.length === 0}
            description={m['s93.pay.outstandingNote']}
          />
        ) : (
          <StatsCardAdapter
            as="static"
            title={m['s93.pay.outstanding']}
            finalDisplay={outstanding}
            valueIsText={totals.length === 0}
            description={m['s93.pay.outstandingNote']}
          />
        )}
        <StatsCardAdapter
          as="static"
          title={m['s93.pay.onPage']}
          finalDisplay={String(owing)}
          description={
            owing > 0
              ? fillText(m['s93.pay.onPageNote'], { count: owing })
              : m['s93.pay.onPageNone']
          }
        />
      </section>
      <div id="pay-queue" className="min-w-0 scroll-mt-24">
        <AnimatedNavTabs
          dir={dir}
          label={m['s93.pay.filter']}
          value={filter}
          onValueChange={(value) =>
            handleFilterChange(value as PaymentQueueFilter)
          }
          items={FILTERS.map((id) => ({
            id,
            label: `${label[id]} (${counts[id]})`,
          }))}
          panelContent={list}
        />
      </div>
    </div>
  );
}
