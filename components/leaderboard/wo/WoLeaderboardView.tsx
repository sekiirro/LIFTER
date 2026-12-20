'use client';

/*
 * Platform Owner & WO Leaderboard:
 * - Standardized PageHeader with Leaderboard title, workspace switcher & review CTA
 * - Elevated Top 3 Podium (#2 left, #1 center elevated, #3 right; gold/silver/bronze)
 * - Compact distinguished #4 and #5 Runner-Up Pair beneath the podium
 * - Complete remaining eligible ranking from #6 onward in a searchable paginated table
 *   reusing shared MorphingPageDots (preserving absolute rank positions on search)
 * - Preserves privacy (rank + @username only) and Top 5 award cutoff
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Trophy } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import type { Messages } from '../../../lib/i18n';
import { formatNumber } from '../../../lib/i18n/format';
import { formatResultsMonth } from '../../../lib/leaderboard/format';
import type { LeaderboardEntryView } from '../../../lib/leaderboard/projection';
import { PageHeader } from '../../ds/PageHeader';
import { buttonVariants } from '../../ds/Button';
import { EmptyState } from '../../ui/States';
import {
  LeaderboardPodium,
  LeaderboardStatusPill,
  RankedEntriesTable,
  RunnerUpPair,
} from './LeaderboardShowcase';
import { WorkspaceSelectNav } from './WorkspaceSelectNav';

const PAGE_SIZE = 15;

export function WoLeaderboardView({
  locale,
  messages: m,
  workspaceName,
  picker,
  list,
  fullEntries,
  pendingStatus = 'none',
  reviewHref,
}: {
  locale: Locale;
  messages: Messages;
  workspaceName: string;
  picker: {
    workspaces: readonly { id: string; name: string }[];
    selectedId: string;
  } | null;
  list: {
    periodMonth: string;
    entries: readonly LeaderboardEntryView[];
    totalParticipants?: number;
  } | null;
  fullEntries?: readonly LeaderboardEntryView[];
  pendingStatus?: 'pending' | 'none';
  /** Present only for the Platform Owner (FR-028). */
  reviewHref: string | null;
}) {
  const ar = locale === 'ar';
  const dir = ar ? 'rtl' : 'ltr';
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const entries = useMemo(() => {
    if (fullEntries && fullEntries.length > 0) return fullEntries;
    return list?.entries ?? [];
  }, [fullEntries, list]);

  const approvedTopFiveCount = Math.min(5, entries.length);
  const isApproved = Boolean(list && list.entries.length > 0);
  const totalParticipants = list?.totalParticipants ?? entries.length;

  const trimmedQuery = query.trim().toLocaleLowerCase().replace(/^[@#]/, '');

  // When searching, search across ALL ranks (#1..#N) preserving absolute rank pills.
  // When not searching, #1-#3 occupy the podium and #4-#5 occupy runner-up cards, so table shows #6+.
  const tableEntries = useMemo(() => {
    if (trimmedQuery) {
      return entries.filter(
        (e) =>
          e.username.toLocaleLowerCase().includes(trimmedQuery) ||
          String(e.rank) === trimmedQuery,
      );
    }
    return entries.filter((e) => e.rank > 5);
  }, [entries, trimmedQuery]);

  const statusBadge = isApproved ? (
    <LeaderboardStatusPill tone="success">
      {ar ? 'ترتيب معتمد' : 'Approved ranking'}
    </LeaderboardStatusPill>
  ) : pendingStatus === 'pending' ? (
    <LeaderboardStatusPill tone="warning">
      {ar ? 'في انتظار الاعتماد' : 'Pending approval'}
    </LeaderboardStatusPill>
  ) : (
    <LeaderboardStatusPill tone="neutral">
      {ar ? 'غير منشور بعد' : 'Not published yet'}
    </LeaderboardStatusPill>
  );

  return (
    <main
      dir={dir}
      className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-6 px-4 py-6 md:px-6 md:py-8"
    >
      <PageHeader
        icon={<Trophy />}
        title={m['leaderboard.title']}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <bdi>{workspaceName}</bdi>
            {list ? (
              <>
                <span aria-hidden>·</span>
                <span>
                  {formatResultsMonth(
                    list.periodMonth,
                    m['leaderboard.resultsMonthLabel'],
                    locale,
                  )}
                </span>
                {totalParticipants > 0 ? (
                  <>
                    <span aria-hidden>·</span>
                    <span className="tabular-nums">
                      {ar
                        ? `${formatNumber(totalParticipants, locale)} مشارك`
                        : `${formatNumber(totalParticipants, locale)} participants`}
                    </span>
                  </>
                ) : null}
              </>
            ) : null}
            {reviewHref || isApproved ? statusBadge : null}
          </span>
        }
        actions={
          picker || reviewHref ? (
            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
              {picker ? (
                <WorkspaceSelectNav
                  workspaces={picker.workspaces}
                  selectedId={picker.selectedId}
                  label={m['registrationApproval.workspace']}
                  closeLabel={m['auth.close']}
                  searchPlaceholder={m['s93.lb.searchWorkspaces']}
                  showingCountTemplate={m['s93.lb.showingWorkspaces']}
                  noMatchesLabel={m['s93.lb.noWorkspaceMatch']}
                  locale={locale}
                  dir={dir}
                />
              ) : null}
              {reviewHref ? (
                <Link
                  href={reviewHref}
                  className={buttonVariants({ variant: 'filled', size: 'lg' })}
                >
                  {pendingStatus === 'pending'
                    ? ar
                      ? 'مراجعة واعتماد الترتيب'
                      : 'Review pending ranking'
                    : m['leaderboard.publish.action']}
                </Link>
              ) : null}
            </div>
          ) : null
        }
      />

      {entries.length === 0 ? (
        <div className="rounded-2xl bg-[var(--bg-grouped-secondary)] p-8 ring-1 ring-[var(--separator)]">
          <EmptyState
            title={m['leaderboard.empty']}
            headingLevel="h2"
            align="center"
          >
            {reviewHref ? (
              <Link
                href={reviewHref}
                className={buttonVariants({ variant: 'filled', size: 'lg' })}
              >
                {m['leaderboard.publish.action']}
              </Link>
            ) : null}
          </EmptyState>
        </div>
      ) : (
        <>
          {entries.length < 5 ? (
            <p className="m-0 text-footnote text-[var(--label-2)]">
              {m['leaderboard.fewerThanFive'].replace(
                '{count}',
                formatNumber(entries.length, locale),
              )}
            </p>
          ) : null}

          {!trimmedQuery ? (
            <>
              <LeaderboardPodium
                entries={entries}
                locale={locale}
                messages={m}
                label={ar ? 'منصة الأوائل' : 'Top 3 Podium'}
                approvedCount={approvedTopFiveCount}
                variant="live"
              />
              <RunnerUpPair
                entries={entries}
                locale={locale}
                messages={m}
                variant="live"
              />
            </>
          ) : null}

          {trimmedQuery || tableEntries.length > 0 ? (
            <RankedEntriesTable
              entries={tableEntries}
              locale={locale}
              messages={m}
              heading={
                trimmedQuery
                  ? ar
                    ? 'نتائج البحث في الترتيب'
                    : 'Matching rankings'
                  : ar
                    ? 'باقي المتسابقين (من المركز 6)'
                    : 'Remaining rankings (#6+)'
              }
              query={query}
              onQueryChange={(next) => {
                setQuery(next);
                setPage(1);
              }}
              page={page}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          ) : null}
        </>
      )}
    </main>
  );
}
