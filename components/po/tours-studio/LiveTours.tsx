'use client';

/** The studio on the platform's own tours. What it writes, and who may, is decided on the server. */
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import {
  discardTourDraftAction,
  readTourAction,
  removeTourAction,
  storeTourAction,
  storeTourDraftAction,
} from '../../../app/(app)/(gated)/studio/tours/actions';
import type { Release } from '../../../lib/platform-owner/releases';
import { useShellCopy } from '../../shell/wo/hooks';
import { known } from './known';
import type { GivenTour, ToursPort } from './store';
import { Studio } from './Studio';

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
      save: storeTourAction,
      draft: storeTourDraftAction,
      discard: discardTourDraftAction,
      read: readTourAction,
      remove: removeTourAction,
      refresh: () => router.refresh(),
    }),
    [router],
  );
  return (
    <Studio
      locale={locale}
      tours={tours}
      releases={releases}
      load={failed ? 'error' : 'ready'}
      onReload={() => window.location.reload()}
      port={port}
      known={known}
      keep="lifter.tours.unsent"
      releasesHref="/studio/releases"
    />
  );
}
