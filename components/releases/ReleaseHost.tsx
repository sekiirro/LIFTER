'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  screensFor,
  shouldAutoOpen,
  type Portal,
  type Release,
  type Tour,
} from '../../lib/platform-owner/releases';
import { releasesCopy } from '../../lib/platform-owner/releases-copy';
import {
  eligibleReleasesAction,
  recordReleaseStateAction,
} from '../../app/(app)/(gated)/studio/releases/actions';
import { Announcement } from './Announcement';
import { TourRunner, windowHost } from '../tours/TourRunner';

type HostPortal = Portal | 'platform_owner';
type Eligible = { contextKey: string; releases: Release[]; tours: Tour[] };

export function newestAutomaticRelease(releases: Release[]): Release | null {
  return (
    [...releases]
      .filter(
        (release) =>
          !release.viewerState?.dismissedAt &&
          !release.viewerState?.finishedAt &&
          shouldAutoOpen(release, {
            seen: Boolean(release.viewerState?.seenAt),
            dismissed: Boolean(release.viewerState?.dismissedAt),
            finished: Boolean(release.viewerState?.finishedAt),
          }),
      )
      .sort(
        (a, b) =>
          Date.parse(b.publishAt ?? b.updatedAt) -
          Date.parse(a.publishAt ?? a.updatedAt),
      )[0] ?? null
  );
}

export function isSafeReleasePath(path: string): boolean {
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\'))
    return false;
  try {
    return (
      new URL(path, window.location.origin).origin === window.location.origin
    );
  } catch {
    return false;
  }
}

export function ReleaseHost({
  portal,
  workspaceId,
  locale,
}: {
  portal: HostPortal;
  workspaceId: string | null;
  locale: 'en' | 'ar';
}) {
  const router = useRouter();
  const [eligible, setEligible] = useState<Eligible | null>(null);
  const [tour, setTour] = useState<Tour | null>(null);
  const called = useRef<string | null>(null);
  const seen = useRef<string | null>(null);
  const contextKey = `${portal}:${workspaceId ?? ''}`;
  const copy = releasesCopy(locale);
  const labels = {
    announcement: {
      close: copy.close,
      back: copy.rtBack,
      screenOf: copy.rtScreenOf,
      compare: copy.rtCompare,
      imageMissing: copy.rtImageMissing,
      mediaPending: copy.rtMediaPending,
    },
    tour: {
      next: copy.rtNext,
      back: copy.rtBack,
      skip: copy.rtSkip,
      finish: copy.rtFinish,
      stepOf: copy.rtStepOf,
      clickHint: copy.rtClickHint,
      close: copy.close,
    },
  };
  const activeRelease = useMemo(
    () =>
      eligible?.contextKey === contextKey
        ? newestAutomaticRelease(eligible.releases)
        : null,
    [contextKey, eligible],
  );

  useEffect(() => {
    if (portal === 'platform_owner' || called.current === contextKey) return;
    called.current = contextKey;
    setTour(null);
    let cancelled = false;
    void eligibleReleasesAction(portal, workspaceId)
      .then((result) => {
        if (!cancelled && result.ok)
          setEligible({
            contextKey,
            releases: result.releases,
            tours: result.tours,
          });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [contextKey, portal, workspaceId]);

  useEffect(() => {
    if (!activeRelease || seen.current === `${contextKey}:${activeRelease.id}`)
      return;
    seen.current = `${contextKey}:${activeRelease.id}`;
    void recordReleaseStateAction(activeRelease.id, 'seen').catch(() => {});
  }, [activeRelease, contextKey]);

  if (
    portal === 'platform_owner' ||
    !activeRelease ||
    eligible?.contextKey !== contextKey
  )
    return null;

  const onAction = (
    action: { kind: 'open'; path: string } | { kind: 'tour'; tourId: string },
  ) => {
    if (action.kind === 'open') {
      if (isSafeReleasePath(action.path)) router.push(action.path);
      return;
    }
    const match = eligible.tours.find((entry) => entry.id === action.tourId);
    if (match) setTour(match);
  };

  return tour ? (
    <TourRunner
      tour={tour}
      locale={locale}
      host={windowHost((path) => router.push(path))}
      labels={labels.tour}
      onEnd={(end) => {
        if (end === 'finished')
          void recordReleaseStateAction(
            activeRelease.id,
            'tour_completed',
          ).catch(() => {});
        setTour(null);
      }}
    />
  ) : (
    <Announcement
      screens={screensFor(activeRelease, portal as Portal)}
      locale={locale}
      presentation={activeRelease.presentation}
      labels={labels.announcement}
      layer="fixed"
      initialScreen={activeRelease.viewerState?.lastStep ?? 0}
      onScreenChange={(step) => {
        void recordReleaseStateAction(
          activeRelease.id,
          'last_step',
          step,
        ).catch(() => {});
      }}
      onEnd={(end) => {
        void recordReleaseStateAction(activeRelease.id, end).catch(() => {});
        setEligible((current) =>
          current
            ? {
                ...current,
                releases: current.releases.filter(
                  (release) => release.id !== activeRelease.id,
                ),
              }
            : current,
        );
      }}
      onAction={onAction}
    />
  );
}
