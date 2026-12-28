'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from 'react';
import {
  readDashboardPartsAction,
  readDueDayAction,
  readWorkspaceHistoryAction,
} from '../../../../app/(app)/po-dashboard-actions';
import {
  parsePeriod,
  type CommandCenterPeriod,
} from '../../../../lib/platform-owner/command-center';
import type { History } from '../../../../lib/platform-owner/command-center-next';
import {
  awaited,
  dayKey,
  type DueItem,
  type OverviewModel,
} from '../../../../lib/platform-owner/command-center-overview';
import type {
  LateParts,
  OverviewBase,
  OverviewPart,
  OverviewParts,
} from '../../../../lib/platform-owner/command-center-overview.server';
import { useShellCopy } from '../../../shell/wo/hooks';
import { NextPage } from '../next/NextPage';
import type { Reads } from '../next/parts';

export type DashboardData = {
  base: OverviewBase;
  /** Parts that came with the page. */
  ready: Partial<OverviewParts>;
  /** Parts still on their way. These never reject. */
  late: LateParts;
};

const itself = (route: string) => route;
const addressOf = (period: CommandCenterPeriod) =>
  period === 'this' ? '/' : `/?period=${period}`;

const failed = (parts: Partial<OverviewParts>) =>
  (Object.keys(parts) as OverviewPart[]).filter((key) =>
    key === 'reports'
      ? parts.reports?.money.status === 'unavailable'
      : parts[key]?.status === 'unavailable',
  );

function modelOf(
  base: OverviewBase,
  parts: Partial<OverviewParts>,
): OverviewModel {
  return {
    ...base,
    workspaces: [],
    byWorkspace: {},
    decisions: parts.decisions ?? awaited,
    platform: {
      clients: parts.clients ?? awaited,
      joined: parts.reports?.joined ?? awaited,
      money: parts.reports?.money ?? awaited,
      due: parts.due ?? awaited,
      coaches: parts.coaches ?? awaited,
    },
  };
}

/**
 * Holds what is on show. On the first visit each part takes its place as it arrives. After that, a refresh or
 * another period leaves the old numbers where they are until every new one is here, so nothing blinks.
 */
export function DashboardView({
  page,
  start,
}: {
  page: DashboardData;
  start?: string;
}) {
  const { locale } = useShellCopy();
  const router = useRouter();
  const [moving, move] = useTransition();
  const [period, setPeriod] = useOptimistic(page.base.period);
  const [held, setHeld] = useState({
    page,
    base: page.base,
    parts: page.ready,
  });
  const [retrying, setRetrying] = useState(false);
  if (page !== held.page && Object.keys(page.late).length === 0)
    setHeld({ page, base: page.base, parts: page.ready });

  useEffect(() => {
    let on = true;
    const late = Object.entries(page.late) as [
      OverviewPart,
      Promise<OverviewParts[OverviewPart]>,
    ][];
    if (late.length === 0) return;
    if (held.page === page)
      for (const [key, part] of late)
        void part.then(
          (data) =>
            on &&
            setHeld((now) =>
              now.page === page
                ? { ...now, parts: { ...now.parts, [key]: data } }
                : now,
            ),
        );
    else
      void Promise.all(
        late.map(async ([key, part]) => [key, await part] as const),
      ).then(
        (all) =>
          on &&
          setHeld({
            page,
            base: page.base,
            parts: { ...page.ready, ...Object.fromEntries(all) },
          }),
      );
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new page starts this once; what is held only says how
  }, [page]);

  const { base, parts } = held;
  const refresh = useCallback(
    () => move(() => router.refresh()),
    [router, move],
  );
  const retry = async () => {
    const lost = failed(parts);
    if (retrying || lost.length === 0) return;
    setRetrying(true);
    try {
      const answer = await readDashboardPartsAction({
        period: base.period,
        parts: lost,
      });
      // Signed out, or a new month began meanwhile: only the whole page is right then.
      if (
        answer.status === 'not_permitted' ||
        (answer.status === 'ok' &&
          base.month &&
          answer.base.month !== base.month)
      )
        refresh();
      else if (answer.status === 'ok')
        setHeld((now) =>
          now.page === held.page
            ? {
                ...now,
                // The page itself had not been read at all: take the new one's month and time with it.
                base: now.base.workspaceTotal === null ? answer.base : now.base,
                parts: { ...now.parts, ...answer.parts },
              }
            : now,
        );
    } catch {
      // Still offline. The message stays, and so does the button.
    } finally {
      setRetrying(false);
    }
  };

  const past = useRef(new Map<string, History>());
  const reads = useMemo<Reads>(
    () => ({
      history: async (workspaceId) => {
        const key = `${base.asOf} ${workspaceId}`;
        const known = past.current.get(key);
        if (known) return known;
        const history = await readWorkspaceHistoryAction({
          workspaceId,
          period: base.period,
        });
        if (history) past.current.set(key, history);
        return history;
      },
      day: async (day): Promise<DueItem[] | null> =>
        readDueDayAction({ day, today: dayKey(base.asOf) }),
    }),
    [base.asOf, base.period],
  );

  return (
    <main className="min-w-0">
      <NextPage
        model={useMemo(() => modelOf(base, parts), [base, parts])}
        roster={parts.roster ?? awaited}
        period={period}
        locale={locale}
        pending={moving || held.page !== page}
        retrying={retrying}
        reads={reads}
        start={start}
        href={itself}
        onPeriod={(next) =>
          move(() => {
            setPeriod(next);
            router.replace(addressOf(next), { scroll: false });
          })
        }
        onRefresh={refresh}
        onRetry={() => void retry()}
      />
    </main>
  );
}

const nothing = () => {};
/** The same page before anything is known: its title, its controls and the room for its parts. */
export function DashboardWaiting() {
  const { locale } = useShellCopy();
  const router = useRouter();
  return (
    <main className="min-w-0">
      <NextPage
        model={null}
        roster={awaited}
        period={parsePeriod(useSearchParams()?.get('period'))}
        locale={locale}
        href={itself}
        onPeriod={(next) => router.replace(addressOf(next), { scroll: false })}
        onRefresh={nothing}
      />
    </main>
  );
}
