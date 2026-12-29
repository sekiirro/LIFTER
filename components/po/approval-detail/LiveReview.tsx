'use client';

/** The review on real data. The person is read by the server; moving on to others happens here, without leaving the page. */
import { usePathname } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import type {
  Detail,
  Ways,
} from '../../../lib/platform-owner/registration-approvals';
import { queryFrom } from '../../../lib/platform-owner/registration-approvals';
import { ApprovalsContext } from '../approvals/store';
import { useDeckPage } from '../deck/context';
import { ApprovalDetail } from './ApprovalDetail';
import { liveVisit } from './live';
import { Sure } from './Return';

export function LiveReview({
  who,
  ways,
  ws,
  story,
}: {
  who: string;
  /** What this account can do besides deciding. */
  ways: Ways;
  ws: string;
  /** null: it could not be read. */
  story: Detail | null;
}) {
  const { refresh } = useDeckPage();
  const tell = useCallback(() => void refresh(), [refresh]);
  const [visit] = useState(() => {
    const visit = liveVisit(who, ws, ways);
    if (story) visit.stories.learn([story]);
    return visit;
  });
  const path = usePathname() ?? '';
  const id = path.split('/').at(-1)!;
  const value = useMemo(
    () => ({
      ws,
      port: visit.port,
      stories: visit.stories,
      query: queryFrom(() => null),
      first: null,
      old: false,
      tell,
    }),
    [ws, visit, tell],
  );
  return (
    <ApprovalsContext value={value}>
      <Sure key={`s${id}`} here={id} />
      <ApprovalDetail key={id} id={id} />
    </ApprovalsContext>
  );
}
