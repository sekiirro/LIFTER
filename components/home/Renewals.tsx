'use client';

/* C33 Expiring Badge (dhxwhy): the approved badge component renders each row. */
import Link from 'next/link';
import { ChevronRight, Users } from 'lucide-react';
import {
  ExpiringBadgeAdapter,
  type ExpiringBadgeRemaining,
} from './ExpiringBadgeAdapter';
import type { Locale } from '../../lib/design/preferences';
import { fill, formatCount, numberTag } from './home-format';
import type { HomeCopy } from './home-copy';
import './home.css';
import { Card } from '../ui/Card';
import { HomeHoverSurface } from './HomeHoverSurface';

const HOUR = 60 * 60 * 1000;
const WINDOW = 72 * HOUR;
const MAX_ROWS = 5;

export type ExpiringItem = {
  subscriptionId: string;
  clientId: string;
  name: string;
  expiresAt: string;
  state: 'expiring' | 'expired';
};

type Unit = 'days' | 'hours' | 'minutes' | 'seconds';

export function Renewals({
  items,
  locale,
  workspace,
  copy,
}: {
  items: ExpiringItem[] | null;
  locale: Locale;
  workspace: string;
  copy: HomeCopy;
}) {
  const tag = numberTag(locale);
  const plural = (count: number, unit: Unit) => {
    const raw = new Intl.PluralRules(locale).select(count);
    const category = raw === 'zero' ? 'other' : raw;
    const word =
      copy.t[`s90.dash.unit.${unit}.${category}` as keyof typeof copy.t];
    return locale === 'ar' && count <= 2
      ? word
      : `${count.toLocaleString(tag)} ${word}`;
  };
  const left = (phrase: string) =>
    fill(copy.t['s90.dash.expiring.left'], { phrase });
  const label = (r: ExpiringBadgeRemaining) =>
    r.days >= 1
      ? left(plural(r.days, 'days'))
      : r.hours >= 1
        ? left(plural(r.hours, 'hours'))
        : r.minutes >= 1
          ? left(plural(r.minutes, 'minutes'))
          : left(plural(Math.max(1, r.seconds), 'seconds'));
  const exact = (iso: string) =>
    new Intl.DateTimeFormat(tag, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'Africa/Cairo',
    }).format(new Date(iso));
  const shown = (items ?? []).slice(0, MAX_ROWS);
  const more = (items?.length ?? 0) - shown.length;
  const clientsHref = `/clients?workspace=${encodeURIComponent(workspace)}`;

  return (
    <HomeHoverSurface className="h-full">
      <Card
        as="section"
        aria-labelledby="home-renewals"
        className="home-dashboard-card flex h-full min-w-0 flex-col"
        style={{ filter: 'url(#SkiperSquiCircleFilterLayout)' }}
      >
        <header className="flex items-center justify-between gap-3">
          <h2 id="home-renewals" className="home-section m-0">
            {copy.t['s90.dash.expiring.title']}
          </h2>
          <Link
            href={clientsHref}
            className="home-body home-press inline-flex min-h-[var(--control-lg)] items-center gap-1 rounded-full px-3 font-medium text-tint-text no-underline transition-colors hover:bg-fill-quaternary pointer-coarse:min-h-[var(--hit-min)]"
          >
            <Users aria-hidden className="size-4" />
            {copy.t['s90.dash.expiring.allClients']}
            <ChevronRight aria-hidden className="size-4 rtl:-scale-x-100" />
          </Link>
        </header>
        {items === null ? (
          <p className="home-body m-0 mt-3 text-label-secondary">
            {copy.t['s90.dash.expiring.unavailable']}
          </p>
        ) : items.length === 0 ? (
          <p className="home-body m-0 mt-3 text-label-secondary">
            {copy.t['s90.dash.expiring.empty']}
          </p>
        ) : (
          <>
            <ul
              className="m-0 -mx-2 mt-3 list-none space-y-0.5 p-0"
              aria-label={copy.t['s90.dash.expiring.list']}
            >
              {shown.map((item, index) => {
                const end = Date.parse(item.expiresAt);
                const expired = item.state === 'expired';
                return (
                  <li
                    key={item.subscriptionId}
                    className="home-row relative flex w-full items-center justify-between gap-3 px-2"
                  >
                    <Link
                      href={`/clients/${encodeURIComponent(item.clientId)}?workspace=${encodeURIComponent(workspace)}`}
                      className="home-row-name flex min-h-12 min-w-0 flex-1 items-center gap-2 font-medium text-label no-underline after:absolute after:inset-0 after:rounded-[var(--radius-lg)] after:content-['']"
                    >
                      <bdi className="home-row-text truncate">{item.name}</bdi>
                      <ChevronRight
                        aria-hidden
                        className="home-row-cue size-4 shrink-0 text-label-tertiary rtl:-scale-x-100"
                      />
                    </Link>
                    <span
                      dir="ltr"
                      className="relative z-10 flex w-32 shrink-0 justify-end"
                    >
                      <ExpiringBadgeAdapter
                        name={item.name}
                        expiresAt={end}
                        startedAt={end - WINDOW}
                        label={label}
                        expiredLabel={copy.t['s90.dash.expiring.expired']}
                        tooltip={fill(
                          copy.t[
                            expired
                              ? 's90.dash.expiring.expiredOn'
                              : 's90.dash.expiring.expiresOn'
                          ],
                          { date: exact(item.expiresAt) },
                        )}
                        tone={expired ? 'muted' : 'chart-1'}
                        live={!expired}
                        rim={!expired}
                        locale={tag}
                        enterDelay={index * 60}
                        className="max-w-full"
                      />
                    </span>
                  </li>
                );
              })}
            </ul>
            {more > 0 ? (
              <Link
                href={clientsHref}
                className="home-body home-press mt-auto inline-flex min-h-[var(--control-lg)] items-center gap-1 self-start rounded-full px-1 font-medium text-tint-text no-underline transition-[padding,background-color] hover:bg-fill-quaternary hover:px-3 pointer-coarse:min-h-[var(--hit-min)]"
              >
                {fill(copy.t['s90.dash.expiring.more'], {
                  count: formatCount(more, locale),
                })}
                <ChevronRight aria-hidden className="size-4 rtl:-scale-x-100" />
              </Link>
            ) : null}
          </>
        )}
      </Card>
    </HomeHoverSurface>
  );
}
