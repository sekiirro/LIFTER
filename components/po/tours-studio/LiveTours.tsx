'use client';

/** The studio on the platform's own tours. What it writes, and who may, is decided on the server. */
import { useRouter } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import {
  discardTourDraftAction,
  readTourAction,
  removeTourAction,
  storeTourAction,
  storeTourDraftAction,
} from '../../../app/(app)/(gated)/studio/tours/actions';
import type { Release } from '../../../lib/platform-owner/releases';
import { openShelf } from '../../../lib/device/drafts';
import { stillHere } from '../../../lib/device/here';
import { usePerson } from '../../auth/Here';
import { useShellCopy } from '../../shell/wo/hooks';
import { known } from './known';
import type { GivenTour, Kept, Keeping, ToursPort } from './store';
import { Studio } from './Studio';

/** Tour by tour, for this person only. */
function ownShelf(person: string): Keeping {
  const shelf = openShelf(person, { kind: 'tour' });
  const seen = new Set<string>();
  return {
    open: !shelf.waits(),
    ready: shelf.ready(8_000),
    read: () => {
      const kept: Kept = {};
      for (const id of shelf.ids()) {
        const one = shelf.read<Kept[string]>(id);
        if (!one) continue;
        kept[id] = one;
        seen.add(id);
      }
      return kept;
    },
    write: (kept) => {
      for (const id of seen) if (!kept[id]) shelf.drop(id);
      seen.clear();
      for (const [id, one] of Object.entries(kept)) {
        shelf.write(id, one);
        seen.add(id);
      }
    },
    close: shelf.close,
  };
}
/** Somebody else is signed in now: nothing of this page may be saved under their name. */
const mine =
  <A extends unknown[], R>(write: (...given: A) => Promise<R>) =>
  async (...given: A) =>
    stillHere() ? write(...given) : { ok: false as const, code: 'unavailable' };

export function LiveTours({
  tours,
  releases,
  failed,
}: {
  tours: readonly GivenTour[];
  releases: Release[];
  failed: boolean;
}) {
  const { locale } = useShellCopy();
  const router = useRouter();
  const port = useMemo<ToursPort>(
    () => ({
      save: mine(storeTourAction),
      draft: mine(storeTourDraftAction),
      discard: mine(discardTourDraftAction),
      read: readTourAction,
      remove: mine(removeTourAction),
      refresh: () => router.refresh(),
    }),
    [router],
  );
  const person = usePerson() ?? '';
  const keep = useCallback(() => ownShelf(person), [person]);
  return (
    <Studio
      locale={locale}
      tours={tours}
      releases={releases}
      load={failed ? 'error' : 'ready'}
      onReload={() => window.location.reload()}
      port={port}
      known={known}
      keep={keep}
      releasesHref="/studio/releases"
    />
  );
}
