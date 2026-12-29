'use client';

/** The page on real data. The first answer is streamed by the page; everything after it goes through the server actions. */
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  queryFrom,
  type Query,
  type Reading,
  type Ways,
} from '../../../lib/platform-owner/registration-approvals';
import { useDeckPage } from '../deck/context';
import { Arrival } from './Arrival';
import { liveVisit } from '../approval-detail/live';
import { Returning, Sure } from '../approval-detail/Return';
import { ApprovalsContext } from './store';

/** Answers this browser has already shown. Going back brings the same one again, from before whatever happened since. */
const shown = new WeakSet<Promise<Reading | null>>();

export function LiveApprovals({
  who,
  ways,
  ws,
  query,
  find,
  first,
}: {
  /** The account the server made this page for. */
  who: string;
  /** What this account can do besides deciding. */
  ways: Ways;
  ws: string;
  query: Query;
  /** Someone the address asked for when the page was made. */
  find: string | null;
  first: Promise<Reading | null>;
}) {
  const { refresh } = useDeckPage();
  const params = useSearchParams();
  const tell = useCallback(() => void refresh(), [refresh]);
  /* Going back restores the page as the server first made it, but the address as it was left. The address is right. */
  const [page] = useState(() => {
    const here = queryFrom((key) => params.get(key));
    const visit = liveVisit(who, ws, ways);
    return {
      ws,
      port: visit.port,
      stories: visit.stories,
      visit,
      query: here,
      shown: visit.list(here),
      first: JSON.stringify(here) === JSON.stringify(query) ? first : null,
      old: shown.has(first),
    };
  });
  useEffect(() => {
    shown.add(first);
    if (page.first)
      void Promise.resolve(first).then(
        (got) => page.visit.keep(page.query, got),
        () => {}, // The page itself says that it didn't load.
      );
  }, [first, page]);
  return (
    <ApprovalsContext value={{ ...page, tell }}>
      <Returning />
      <Sure />
      <Arrival find={params.get('review') ?? find} />
    </ApprovalsContext>
  );
}
