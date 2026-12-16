/*
 * WO Leaderboard (P15W, W9 from scratch): flat page. Header (title, approved-results month, PO-only review action),
 * C55 rank rows (rank + username only, Top 5), the "N qualify so far" note when fewer than 5, honest empty state.
 * No period selector: spec 024 has one approved monthly result and no history (PDN-P15W-2).
 */
import { PageHeader } from '../../ds/PageHeader';
import { Trophy } from 'lucide-react';
import Link from 'next/link';
import type { Locale } from '../../../lib/design/preferences';
import type { Messages } from '../../../lib/i18n';
import {
  formatQualifyingCount,
  formatResultsMonth,
} from '../../../lib/leaderboard/format';
import type { LeaderboardEntryView } from '../../../lib/leaderboard/projection';
import { buttonVariants } from '../../ds/Button';
import { EmptyState } from '../../ui/States';
import { RankRows } from './RankRows';
import { WorkspaceSelectNav } from './WorkspaceSelectNav';

export function WoLeaderboardView({
  locale,
  messages: m,
  workspaceName,
  picker,
  list,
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
  } | null;
  /** Present only for the Platform Owner (FR-028). */
  reviewHref: string | null;
}) {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const hasControls = Boolean(picker || reviewHref);
  return (
    <main
      style={{ maxWidth: 'var(--readable-width)' }}
      className="mx-auto flex w-full min-w-0 flex-col gap-6 px-4 py-6 md:px-6 md:py-8"
    >
      <PageHeader
        icon={<Trophy />}
        title={m['leaderboard.title']}
        subtitle={
          <>
            <bdi>{workspaceName}</bdi>
            {list ? (
              <>
                {' · '}
                {formatResultsMonth(
                  list.periodMonth,
                  m['leaderboard.resultsMonthLabel'],
                  locale,
                )}
              </>
            ) : null}
          </>
        }
        actions={
          hasControls ? (
            <div className="flex min-w-0 flex-wrap items-center gap-3">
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
                  {m['leaderboard.publish.action']}
                </Link>
              ) : null}
            </div>
          ) : null
        }
      />
      {list ? (
        <section className="min-w-0">
          <RankRows
            entries={list.entries}
            locale={locale}
            messages={m}
            label={m['leaderboard.title']}
          />
          {list.entries.length < 5 ? (
            <p className="m-0 pt-3 text-footnote text-label-secondary">
              {formatQualifyingCount(
                list.entries.length,
                m['leaderboard.fewerThanFive'],
                locale,
              )}
            </p>
          ) : null}
        </section>
      ) : (
        <EmptyState
          title={m['leaderboard.empty']}
          headingLevel="h2"
          align="start"
        />
      )}
    </main>
  );
}
