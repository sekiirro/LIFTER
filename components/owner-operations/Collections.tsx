import type { Locale } from '../../lib/design/preferences';
import type { Messages } from '../../lib/i18n';
import {
  collectionGroups,
  revenuePeriods,
  type loadCollections,
  type RevenuePeriod,
} from '../../lib/owner-operations/finance';
import { ownerUrl } from '../../lib/owner-operations/read';
import { addCairoDays, cairoDateAt } from '../../lib/time/cairo-calendar';
import { EmptyState } from '../ui/States';
import { RouteControl } from './Controls';
import { operationDate, RetryNotice, sectionHeading } from './Operations';

type Collections = Awaited<ReturnType<typeof loadCollections>>;

export function operationMoney(
  amount: bigint | string,
  currency: string,
  locale: Locale,
) {
  const exact = BigInt(amount);
  const formatter = new Intl.NumberFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
    },
  );
  const places = formatter.resolvedOptions().maximumFractionDigits ?? 0;
  const absolute = exact < 0n ? -exact : exact;
  const divisor = 10n ** BigInt(places);
  const whole = absolute / divisor;
  const sign = exact < 0n ? (whole === 0n ? -0 : -whole) : whole;
  return formatter
    .formatToParts(sign)
    .map((part) =>
      part.type === 'fraction'
        ? String(absolute % divisor).padStart(places, '0')
        : part.value,
    )
    .join('');
}

export function Amounts({
  values,
  locale,
}: {
  values: Map<string, bigint>;
  locale: Locale;
}) {
  return (
    <span className="inline-flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
      {[...values]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([currency, amount]) => (
          <bdi key={currency}>{operationMoney(amount, currency, locale)}</bdi>
        ))}
    </span>
  );
}

export function CollectionsOverview({
  rows,
  period,
  workspace,
  pathname,
  messages: m,
  locale,
}: {
  rows: Collections;
  period: RevenuePeriod;
  workspace: string;
  pathname: string;
  messages: Messages;
  locale: Locale;
}) {
  const totals =
    rows &&
    collectionGroups(
      rows,
      () => 'total',
      (row) => row,
    ).get('total');
  return (
    <section aria-labelledby="collections-overview" className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="collections-overview" className={sectionHeading}>
          {m['wo.ops.collected']}
        </h2>
        <RouteControl
          options={revenuePeriods.map((value) => ({
            value,
            href: ownerUrl(pathname, workspace, { period: value }),
            label:
              m[
                value === 'month'
                  ? 'wo.ops.periodMonth'
                  : (`wo.ops.period${value}` as const)
              ],
          }))}
          value={period}
          label={m['wo.ops.period']}
          loadingLabel={m['wo.ops.pending']}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
        />
      </div>
      {rows === null ? (
        <RetryNotice
          href={ownerUrl(pathname, workspace, { period })}
          messages={m}
        />
      ) : !totals ? (
        <div className="border-b border-input py-4">
          <EmptyState title={m['reports.collections.empty']} />
        </div>
      ) : (
        <>
          <div className="mb-4 text-3xl font-semibold sm:text-5xl">
            <Amounts values={totals} locale={locale} />
          </div>
          <DailyTrend
            rows={rows}
            period={period}
            messages={m}
            locale={locale}
          />
        </>
      )}
      <p className="mt-4 text-sm text-muted-foreground">
        {m['wo.ops.netUnavailable']}
      </p>
    </section>
  );
}

function DailyTrend({
  rows,
  period,
  messages: m,
  locale,
}: {
  rows: NonNullable<Collections>;
  period: RevenuePeriod;
  messages: Messages;
  locale: Locale;
}) {
  const today = cairoDateAt(new Date());
  const start =
    period === 'month'
      ? today.slice(0, 7) + '-01'
      : addCairoDays(today, 1 - Number(period));
  const daily = collectionGroups(
    rows,
    (row) => row.day,
    (row) => row,
  );
  const days: string[] = [];
  for (let day = start; day <= today; day = addCairoDays(day, 1))
    days.push(day);
  const currencies = [...new Set(rows.map((row) => row.currency))].sort();
  return (
    <div className="mt-5 grid gap-4">
      {currencies.map((currency) => {
        const values = days.map((day) => daily.get(day)?.get(currency) ?? 0n);
        const max = values.reduce(
          (highest, value) => (value > highest ? value : highest),
          1n,
        );
        return (
          <figure
            key={currency}
            className="m-0 rounded-2xl border border-input bg-surface p-4"
          >
            <figcaption className="mb-2 text-sm font-medium">
              {m['wo.ops.dailyTrend']} <bdi>{currency}</bdi>
            </figcaption>
            <div
              dir="ltr"
              className="grid h-24 items-end gap-px border-b border-input"
              aria-hidden
              style={{
                gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
              }}
            >
              {values.map((value, i) => (
                <span
                  key={days[i]}
                  className="w-full max-w-7 justify-self-center rounded-t-sm bg-ring"
                  style={{
                    height:
                      value === 0n
                        ? 0
                        : `max(2px, ${Number((value * 1000n) / max) / 10}%)`,
                  }}
                />
              ))}
            </div>
            <div
              dir="ltr"
              className="mt-2 flex justify-between gap-2 text-xs text-muted-foreground"
              aria-hidden
            >
              <bdi>{operationDate(start, locale)}</bdi>
              {today !== start && <bdi>{operationDate(today, locale)}</bdi>}
            </div>
            <details className="mt-2">
              <summary className="min-h-11 cursor-pointer rounded-md py-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:opacity-80">
                {m['wo.ops.dateBreakdown']}
              </summary>
              <dl className="m-0 divide-y divide-input">
                {days
                  .filter((day) => daily.get(day)?.has(currency))
                  .map((day) => (
                    <div
                      key={day}
                      className="flex flex-wrap justify-between gap-2 py-2"
                    >
                      <dt>
                        <time dateTime={day}>{operationDate(day, locale)}</time>
                      </dt>
                      <dd className="m-0 tabular-nums">
                        <bdi>
                          {operationMoney(
                            daily.get(day)!.get(currency)!,
                            currency,
                            locale,
                          )}
                        </bdi>
                      </dd>
                    </div>
                  ))}
              </dl>
            </details>
          </figure>
        );
      })}
    </div>
  );
}
