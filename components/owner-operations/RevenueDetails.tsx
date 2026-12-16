import Link from 'next/link';
import type { Locale } from '../../lib/design/preferences';
import type { Messages } from '../../lib/i18n';
import {
  collectionGroups,
  type loadCollections,
} from '../../lib/owner-operations/finance';
import {
  ownerUrl,
  type loadInstallments,
} from '../../lib/owner-operations/read';
import { categoryLabel } from '../../lib/packages/category-label';
import type { getPackageCommissionReport } from '../../lib/packages/reporting';
import { isPackageMarket, isPackageType } from '../../lib/packages/validation';
import { EmptyState } from '../ui/States';
import { Amounts, operationMoney } from './Collections';
import {
  operationDate,
  RetryNotice,
  rowLink,
  sectionHeading,
} from './Operations';

type Labels = Map<string, string>;
type Collections = Awaited<ReturnType<typeof loadCollections>>;
type Commission = Awaited<ReturnType<typeof getPackageCommissionReport>>;

export function packageLabels(
  rows: { id: string; market: unknown; type: unknown }[],
  locale: Locale,
) {
  return new Map(
    rows.flatMap(({ id, market, type }) =>
      isPackageMarket(market) && isPackageType(type)
        ? [[id, categoryLabel(market, type, locale)] as const]
        : [],
    ),
  );
}

function PackageName({
  id,
  labels,
  messages: m,
}: {
  id: string;
  labels: Labels;
  messages: Messages;
}) {
  return labels.get(id) ?? m['wo.ops.unknownPackage'];
}

export function CollectionBreakdown({
  rows,
  labels,
  messages: m,
  locale,
}: {
  rows: Collections;
  labels: Labels;
  messages: Messages;
  locale: Locale;
}) {
  if (!rows?.length) return null;
  const byPackage = collectionGroups(
    rows,
    (row) => row.package_id,
    (row) => row,
  );
  return (
    <section
      className="mt-8 border-t border-input pt-5"
      aria-labelledby="package-breakdown"
    >
      <h2 id="package-breakdown" className={sectionHeading}>
        {m['wo.ops.packageBreakdown']}
      </h2>
      <dl className="mt-3 divide-y divide-input rounded-2xl border border-input bg-surface px-4">
        {[...byPackage].map(([id, values]) => (
          <div key={id} className="flex flex-wrap justify-between gap-2 py-3">
            <dt>
              <PackageName id={id} labels={labels} messages={m} />
            </dt>
            <dd className="m-0 font-semibold">
              <Amounts values={values} locale={locale} />
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">
        {m['wo.ops.packageNamesGap']}
      </p>
    </section>
  );
}

export function UnpaidInstallments({
  rows,
  messages: m,
  locale,
  workspace,
  href,
}: {
  rows: Awaited<ReturnType<typeof loadInstallments>>;
  messages: Messages;
  locale: Locale;
  workspace: string;
  href: string;
}) {
  return (
    <section
      id="unpaid-installments"
      className="mt-8 border-t border-input pt-5"
      aria-labelledby="unpaid-title"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="unpaid-title" className={sectionHeading}>
          {m['wo.ops.unpaid']}
        </h2>
        <Link className={rowLink} href={ownerUrl('/payments', workspace)}>
          {m['registrationApproval.paymentTitle']}
        </Link>
      </div>
      {rows === null ? (
        <RetryNotice href={href} messages={m} />
      ) : rows.length === 0 ? (
        <EmptyState title={m['reports.installments.empty']} />
      ) : (
        <ul
          className="m-0 list-none divide-y divide-input rounded-2xl border border-input bg-surface p-0"
          role="list"
        >
          {rows.map((row) => (
            <li key={row.installment_id}>
              <Link
                className="flex min-h-14 flex-wrap items-center justify-between gap-x-5 gap-y-1 rounded-xl px-4 py-3 text-foreground no-underline hover:bg-muted"
                href={ownerUrl('/payments/' + row.subscription_id, workspace, {
                  client: row.client_id,
                })}
              >
                <span className="grid min-w-0 gap-1">
                  <bdi className="font-semibold [overflow-wrap:anywhere]">
                    {row.client_name ?? m['reports.column.client']}
                  </bdi>
                  {row.due_on && (
                    <time
                      dateTime={row.due_on}
                      className="text-sm text-muted-foreground"
                    >
                      {operationDate(row.due_on, locale)}
                    </time>
                  )}
                </span>
                <bdi className="tabular-nums">
                  {operationMoney(row.remaining_minor, row.currency, locale)}
                </bdi>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PackageCommissions({
  result,
  labels,
  messages: m,
  locale,
  href,
}: {
  result: Commission;
  labels: Labels;
  messages: Messages;
  locale: Locale;
  href: string;
}) {
  return (
    <section aria-labelledby="package-commission-report" className="mt-6">
      <h2 id="package-commission-report" className={sectionHeading}>
        {m['reports.section.commissions']}
      </h2>
      {result?.status !== 'ok' ? (
        <RetryNotice href={href} messages={m} />
      ) : !result.commissions.length ? (
        <EmptyState title={m['reports.commissions.empty']} />
      ) : (
        <ul
          className="my-3 list-none divide-y divide-input rounded-2xl border border-input bg-surface px-4"
          role="list"
        >
          {result.commissions.map((row) => (
            <li
              key={row.package_id}
              className="grid gap-x-4 gap-y-1 py-4 sm:grid-cols-[minmax(0,1fr)_auto]"
            >
              <strong>
                <PackageName id={row.package_id} labels={labels} messages={m} />
              </strong>
              <Amounts
                locale={locale}
                values={
                  new Map(
                    Object.entries(row.original_commission_by_currency).map(
                      ([currency, amount]) => [currency, BigInt(amount)],
                    ),
                  )
                }
              />
              {row.pending_event_count > 0 && (
                <span className="text-sm text-muted-foreground">
                  {m['reports.column.pendingRates']}{' '}
                  <bdi>{row.pending_event_count}</bdi>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted-foreground">
        {m['wo.ops.packageNamesGap']}
      </p>
    </section>
  );
}
