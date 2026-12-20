'use client';

/*
 * Shared Leaderboard Showcase components (Main Leaderboard & Monthly Review):
 * - Elevated Top 3 Podium (#2 left, #1 center elevated, #3 right; gold/silver/bronze)
 * - Compact distinguished #4 and #5 Runner-Up Pair beneath the podium
 * - Borderless searchable RankedEntriesTable with shared MorphingPageDots pagination
 * Privacy invariants preserved strictly: only rank + isolated @username rendered.
 */
import { Award, Crown, Medal, Search, Sparkles, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { Locale } from '../../../lib/design/preferences';
import type { Messages } from '../../../lib/i18n';
import { formatNumber } from '../../../lib/i18n/format';
import { formatRankLabel } from '../../../lib/leaderboard/format';
import type { LeaderboardEntryView } from '../../../lib/leaderboard/projection';
import { Bidi } from '../../ui/Bidi';
import MorphingPageDots from '../../ui/MorphingPageDots';

export function LeaderboardStatusPill({
  tone,
  children,
}: {
  tone: 'success' | 'warning' | 'info' | 'neutral';
  children: React.ReactNode;
}) {
  const toneClass =
    tone === 'success'
      ? 'bg-[var(--tinted-green)] text-[var(--sys-green-text)]'
      : tone === 'warning'
        ? 'bg-[var(--tinted-orange)] text-[var(--sys-orange-text)]'
        : tone === 'info'
          ? 'bg-[var(--tinted-blue)] text-[var(--tint-text)]'
          : 'bg-[var(--fill-tertiary)] text-[var(--label-2)]';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${toneClass}`}
    >
      {children}
    </span>
  );
}

type PodiumTier = {
  slot: 'second' | 'first' | 'third';
  rank: 1 | 2 | 3;
  entry: LeaderboardEntryView | undefined;
  Icon: typeof Crown;
  pedestalClass: string;
  medalClass: string;
  ringClass: string;
  badgeLabel: { en: string; ar: string };
};

export function LeaderboardPodium({
  entries,
  locale,
  messages: m,
  label,
  approvedCount = 0,
  variant = 'live',
}: {
  entries: readonly LeaderboardEntryView[];
  locale: Locale;
  messages: Messages;
  label: string;
  approvedCount?: number;
  variant?: 'live' | 'review';
}) {
  const reduced = useReducedMotion() === true;
  const ar = locale === 'ar';
  const dir = ar ? 'rtl' : 'ltr';
  const first = entries.find((e) => e.rank === 1);
  const second = entries.find((e) => e.rank === 2);
  const third = entries.find((e) => e.rank === 3);

  const slots: PodiumTier[] = [
    {
      slot: 'second',
      rank: 2,
      entry: second,
      Icon: Medal,
      pedestalClass: 'md:mt-5 md:min-h-[144px]',
      medalClass:
        'bg-[color-mix(in_srgb,var(--sys-gray)_16%,transparent)] text-[var(--label)]',
      ringClass: 'ring-1 ring-[var(--separator-opaque)]',
      badgeLabel: { en: 'Silver', ar: 'الفضي' },
    },
    {
      slot: 'first',
      rank: 1,
      entry: first,
      Icon: Crown,
      pedestalClass: 'md:mt-0 md:min-h-[168px]',
      medalClass:
        'bg-[var(--tinted-yellow,rgba(255,204,0,0.18))] text-[var(--sys-yellow-text)]',
      ringClass:
        'ring-2 ring-[color-mix(in_srgb,var(--sys-yellow,gold)_45%,transparent)]',
      badgeLabel: { en: 'Gold · Champion', ar: 'الذهبي · الأول' },
    },
    {
      slot: 'third',
      rank: 3,
      entry: third,
      Icon: Award,
      pedestalClass: 'md:mt-8 md:min-h-[132px]',
      medalClass: 'bg-[var(--tinted-orange)] text-[var(--sys-orange-text)]',
      ringClass:
        'ring-1 ring-[color-mix(in_srgb,var(--sys-orange)_30%,transparent)]',
      badgeLabel: { en: 'Bronze', ar: 'البرونزي' },
    },
  ];

  // Physical left-to-right columns ensure #2 Left, #1 Center Elevated, #3 Right even in RTL,
  // while inner card typography maintains the active reading direction.
  return (
    <section
      aria-label={label}
      dir="ltr"
      className="grid grid-cols-1 gap-3 md:grid-cols-3 md:items-end"
    >
      {slots.map((item, idx) => {
        const Icon = item.Icon;
        const entry = item.entry;
        return (
          <motion.div
            key={item.slot}
            dir={dir}
            data-testid={entry ? 'leaderboard-row' : undefined}
            data-rank={item.rank}
            initial={
              reduced ? false : { opacity: 0, y: item.rank === 1 ? 14 : 8 }
            }
            animate={{ opacity: 1, y: 0 }}
            transition={
              reduced
                ? { duration: 0 }
                : {
                    type: 'spring',
                    stiffness: 340,
                    damping: 26,
                    delay: idx * 0.05,
                  }
            }
            className={`flex flex-col justify-between gap-4 rounded-2xl bg-[var(--bg-grouped-secondary)] p-5 transition-colors hover:bg-[var(--fill-quaternary)] ${item.pedestalClass} ${item.ringClass} ${item.slot === 'first' ? 'order-first md:order-none' : ''}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex size-10 items-center justify-center rounded-xl font-bold tabular-nums ${item.medalClass}`}
              >
                <Icon className="size-5" aria-hidden />
              </span>
              <div className="flex items-center gap-1.5">
                <span className="rounded-full bg-[var(--fill-tertiary)] px-2 py-0.5 text-xs font-medium text-[var(--label-2)]">
                  {ar ? item.badgeLabel.ar : item.badgeLabel.en}
                </span>
                <span className="rounded-full bg-[var(--fill-secondary)] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[var(--label)]">
                  #{formatNumber(item.rank, locale)}
                </span>
              </div>
            </div>

            <div className="min-w-0">
              {entry ? (
                <p className="m-0 truncate text-base font-semibold text-[var(--label)]">
                  <span className="sr-only">
                    {formatRankLabel(
                      entry.rank,
                      m['leaderboard.rankLabel'],
                      locale,
                    )}
                    {': '}
                  </span>
                  <span aria-hidden className="text-[var(--label-3)]">
                    @
                  </span>
                  <Bidi dir="ltr">{entry.username}</Bidi>
                </p>
              ) : (
                <p className="m-0 text-sm text-[var(--label-2)]">—</p>
              )}
              <p className="mt-1 m-0 text-xs text-[var(--label-2)]">
                {variant === 'review'
                  ? ar
                    ? 'مرشح ضمن أفضل 5'
                    : 'Candidate · Top 5'
                  : item.rank <= approvedCount
                    ? ar
                      ? 'فائز معتمد ضمن أفضل 5'
                      : 'Approved · Top 5'
                    : ar
                      ? 'الترتيب الحالي'
                      : 'Current standing'}
              </p>
            </div>
          </motion.div>
        );
      })}
    </section>
  );
}

export function RunnerUpPair({
  entries,
  locale,
  messages: m,
  variant = 'live',
}: {
  entries: readonly LeaderboardEntryView[];
  locale: Locale;
  messages: Messages;
  variant?: 'live' | 'review';
}) {
  const ar = locale === 'ar';
  const runners = [
    entries.find((e) => e.rank === 4),
    entries.find((e) => e.rank === 5),
  ].filter((item): item is LeaderboardEntryView => Boolean(item));

  if (runners.length === 0) return null;

  return (
    <section
      aria-label={ar ? 'المركزان الرابع والخامس' : 'Runner-ups (#4 and #5)'}
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
    >
      {runners.map((entry) => (
        <div
          key={entry.rank}
          data-testid="leaderboard-row"
          data-rank={entry.rank}
          className="flex items-center justify-between gap-3 rounded-xl bg-[var(--bg-grouped-secondary)] px-4 py-3 ring-1 ring-[var(--separator)] transition-colors hover:bg-[var(--fill-quaternary)]"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex min-w-[2.5rem] items-center justify-center rounded-lg bg-[var(--tinted-blue)] px-2.5 py-1 text-xs font-bold tabular-nums text-[var(--tint-text)]">
              #{formatNumber(entry.rank, locale)}
            </span>
            <span className="truncate text-sm font-semibold text-[var(--label)]">
              <span className="sr-only">
                {formatRankLabel(
                  entry.rank,
                  m['leaderboard.rankLabel'],
                  locale,
                )}
                {': '}
              </span>
              <span aria-hidden className="text-[var(--label-3)]">
                @
              </span>
              <Bidi dir="ltr">{entry.username}</Bidi>
            </span>
          </div>
          <LeaderboardStatusPill tone="info">
            <Sparkles className="size-3" aria-hidden />
            {variant === 'review'
              ? ar
                ? 'ضمن أفضل 5'
                : 'Top 5 Tier'
              : ar
                ? 'أفضل 5'
                : 'Top 5'}
          </LeaderboardStatusPill>
        </div>
      ))}
    </section>
  );
}

export function RankedEntriesTable({
  entries,
  locale,
  messages: m,
  heading,
  query,
  onQueryChange,
  page,
  pageSize,
  onPageChange,
  statusText,
  statusTestId,
  disabled = false,
}: {
  entries: readonly LeaderboardEntryView[];
  locale: Locale;
  messages: Messages;
  heading: string;
  query: string;
  onQueryChange: (next: string) => void;
  page: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  statusText?: string;
  statusTestId?: string;
  disabled?: boolean;
}) {
  const ar = locale === 'ar';
  const dir = ar ? 'rtl' : 'ltr';
  const totalPages = Math.max(1, Math.ceil(entries.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const pageItems = entries.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  return (
    <section
      aria-label={heading}
      className="flex flex-col gap-3 rounded-2xl bg-[var(--bg-grouped-secondary)] p-3 ring-1 ring-[var(--separator)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-2 pt-1">
        <div className="flex items-center gap-2">
          <h2 className="m-0 text-sm font-semibold text-[var(--label)]">
            {heading}
          </h2>
          <span className="rounded-full bg-[var(--fill-tertiary)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--label-2)]">
            {formatNumber(entries.length, locale)}
          </span>
        </div>

        <div className="flex h-9 w-full items-center gap-2 rounded-xl border border-[var(--separator)] bg-[var(--bg)] px-2.5 sm:w-64 focus-within:border-[var(--tint)]">
          <Search
            className="size-3.5 shrink-0 text-[var(--label-2)]"
            aria-hidden
          />
          <input
            type="text"
            inputMode="search"
            value={query}
            onChange={(e) => {
              onQueryChange(e.target.value);
            }}
            aria-label={
              ar
                ? 'ابحث باسم المستخدم أو المركز'
                : 'Search by @username or rank'
            }
            placeholder={
              ar ? 'ابحث باسم المستخدم أو المركز…' : 'Search @username or rank…'
            }
            className="w-full min-w-0 bg-transparent text-xs text-[var(--label)] placeholder:text-[var(--label-2)] focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label={ar ? 'مسح البحث' : 'Clear search'}
              className="inline-flex size-6 items-center justify-center rounded-md text-[var(--label-2)] hover:bg-[var(--fill-tertiary)] hover:text-[var(--label)]"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>

      {pageItems.length === 0 ? (
        <div className="px-4 py-10 text-center text-sm text-[var(--label-2)]">
          {ar ? 'مفيش عميل مطابق للبحث.' : 'No matching clients found.'}
        </div>
      ) : (
        <ul className="m-0 flex flex-col gap-1 p-0 list-none">
          {pageItems.map((entry) => {
            const isTopFive = entry.rank <= 5;
            return (
              <li
                key={entry.rank}
                data-testid="leaderboard-row"
                data-rank={entry.rank}
                className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-[var(--fill-quaternary)]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`inline-flex min-w-[3.25rem] justify-center rounded-lg px-2 py-1 text-xs font-semibold tabular-nums ${
                      entry.rank === 1
                        ? 'bg-[var(--tinted-yellow,rgba(255,204,0,0.18))] text-[var(--sys-yellow-text)]'
                        : entry.rank === 2
                          ? 'bg-[color-mix(in_srgb,var(--sys-gray)_18%,transparent)] text-[var(--label)]'
                          : entry.rank === 3
                            ? 'bg-[var(--tinted-orange)] text-[var(--sys-orange-text)]'
                            : isTopFive
                              ? 'bg-[var(--tinted-blue)] text-[var(--tint-text)]'
                              : 'bg-[var(--fill-tertiary)] text-[var(--label-2)]'
                    }`}
                  >
                    #{formatNumber(entry.rank, locale)}
                  </span>
                  <span className="truncate text-sm font-medium text-[var(--label)]">
                    <span className="sr-only">
                      {formatRankLabel(
                        entry.rank,
                        m['leaderboard.rankLabel'],
                        locale,
                      )}
                      {': '}
                    </span>
                    <span aria-hidden className="text-[var(--label-3)]">
                      @
                    </span>
                    <Bidi dir="ltr">{entry.username}</Bidi>
                  </span>
                </div>
                {isTopFive ? (
                  <LeaderboardStatusPill tone="info">
                    {ar ? 'أفضل 5' : 'Top 5'}
                  </LeaderboardStatusPill>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {totalPages > 1 || statusText ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-2 pt-2">
          <p
            className="m-0 text-xs text-[var(--label-2)] tabular-nums"
            role="status"
            aria-live="polite"
            data-testid={statusTestId}
          >
            {statusText ??
              (ar
                ? `صفحة ${formatNumber(safePage, locale)} من ${formatNumber(totalPages, locale)}`
                : `Page ${safePage} of ${totalPages}`)}
          </p>
          {totalPages > 1 ? (
            <MorphingPageDots
              total={totalPages}
              page={safePage - 1}
              onPageChange={(index) => onPageChange(index + 1)}
              label={m['s93.lb.pages']}
              previousLabel={m['staff.clientDirectory.previousPage']}
              nextLabel={m['staff.clientDirectory.nextPage']}
              pageLabel={(n, count) =>
                ar
                  ? `صفحة ${formatNumber(n, locale)} من ${formatNumber(count, locale)}`
                  : `Page ${n} of ${count}`
              }
              dir={dir}
              disabled={disabled}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
