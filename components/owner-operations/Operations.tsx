import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  CalendarClock,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  FileUp,
  Repeat2,
  Timer,
  UserRoundCheck,
} from 'lucide-react';
import type { Locale } from '../../lib/design/preferences';
import type { Messages } from '../../lib/i18n';
import type { PriorityEvent, loadTeam } from '../../lib/owner-operations/read';
import { Alert } from '../ui/Alert';

export const surface =
  'mx-auto w-full min-w-0 max-w-6xl px-4 py-7 sm:px-8 sm:py-10';
export const rowLink =
  'inline-flex min-h-11 items-center gap-2 rounded-lg px-2 font-medium text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';
export const heading = 'm-0 text-balance text-2xl font-semibold sm:text-3xl';
export const sectionHeading = 'm-0 text-balance text-xl font-semibold';

export function WorkspacePage({
  title,
  children,
}: {
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <main className={surface}>
      <header className="mb-6 border-b border-input pb-5">
        <h1 className={heading}>{title}</h1>
      </header>
      {children}
    </main>
  );
}

export function RetryNotice({
  href,
  messages: m,
}: {
  href: string;
  messages: Messages;
}) {
  return (
    <div className="grid gap-1">
      <Alert tone="error" title={m['wo.ops.partial']} />
      <a href={href} className={rowLink + ' justify-self-start'}>
        {m['packages.retry']}
      </a>
    </div>
  );
}

export function operationDate(value: string, locale: Locale) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: day ? 'UTC' : 'Africa/Cairo',
    },
  ).format(new Date(day ? value + 'T00:00:00Z' : value));
}

const eventIcons = {
  approval: UserRoundCheck,
  payment: CreditCard,
  clientDelay: CalendarClock,
  trainerDelay: Timer,
  followup: ClipboardCheck,
  replacement: Repeat2,
  plan: FileUp,
};

export function AttentionList({
  events,
  messages: m,
  locale,
}: {
  events: PriorityEvent[];
  messages: Messages;
  locale: Locale;
}) {
  return (
    <ul
      className="m-0 list-none divide-y divide-input rounded-2xl border border-input bg-surface p-0"
      role="list"
    >
      {events.map((event) => {
        const Icon = eventIcons[event.kind];
        const tone =
          event.kind === 'clientDelay'
            ? 'text-warning'
            : event.kind === 'trainerDelay'
              ? 'text-destructive'
              : 'text-foreground';
        return (
          <li key={event.key}>
            <Link
              href={event.href}
              className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl p-3 text-foreground no-underline transition-colors hover:bg-muted sm:px-4"
            >
              <span
                className={`grid size-10 place-items-center rounded-xl bg-muted ${tone}`}
              >
                <Icon aria-hidden size={19} />
              </span>
              <span className="min-w-0">
                <span className={`block font-semibold ${tone}`}>
                  {m[`wo.ops.${event.kind}`]}
                </span>
                <span className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                  {event.name && (
                    <bdi className="[overflow-wrap:anywhere]">{event.name}</bdi>
                  )}
                  {event.date && (
                    <time dateTime={event.date}>
                      {operationDate(event.date, locale)}
                    </time>
                  )}
                </span>
              </span>
              <ChevronRight data-icon-mirror aria-hidden size={16} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function WorkloadList({
  rows,
  messages: m,
}: {
  rows: NonNullable<Awaited<ReturnType<typeof loadTeam>>>;
  messages: Messages;
}) {
  return (
    <ul
      className="m-0 list-none divide-y divide-input rounded-2xl border border-input bg-surface p-0"
      role="list"
    >
      {rows.map((row) => (
        <li
          key={row.id}
          className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(7rem,1fr)_minmax(0,2fr)] sm:items-center"
        >
          <bdi className="font-semibold [overflow-wrap:anywhere]">
            {row.name ?? m['wo.ops.staffMember']}
          </bdi>
          <dl className="m-0 grid grid-cols-3 gap-2 text-sm">
            {(['assignments', 'pending', 'overdue'] as const).map((metric) => (
              <div key={metric} className="min-w-0">
                <dt className="text-muted-foreground">
                  {
                    m[
                      metric === 'assignments'
                        ? 'wo.ops.assignments'
                        : metric === 'pending'
                          ? 'wo.ops.pendingFollowups'
                          : 'wo.ops.overdueFollowups'
                    ]
                  }
                </dt>
                <dd className="m-0 mt-1 text-lg font-semibold tabular-nums">
                  {row[metric] ?? (
                    <span className="text-sm font-normal">
                      {m['wo.ops.unavailable']}
                    </span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}
