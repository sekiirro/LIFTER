'use client';

/*
 * What's New in one of the four apps: knows how many are new, opens the panel when somebody asks, and lets at most one
 * update open by itself in a visit. The panel itself is only fetched when it is needed.
 */
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import type { Portal } from '../../lib/platform-owner/releases';
import { opensNow, unread } from '../../lib/releases/model';
import { windowHost } from '../tours/TourRunner';
import { tellNews, whenAsked, type Asked } from './whats-new/bus';
import { useNewsFeed } from './whats-new/feed';
import './whats-new/entry.css';

const load = () => import('./whats-new/WhatsNew').then((m) => m.WhatsNew);
/** The light of the first message is made while nothing moves. */
const warm = () =>
  void import('./light/shader').then((m) =>
    (
      window.requestIdleCallback ??
      ((f: () => void) => window.setTimeout(f, 200))
    )(() => m.warmLight()),
  );
const WhatsNew = dynamic(load, { ssr: false });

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
  portal: Portal | 'platform_owner';
  workspaceId: string | null;
  locale: 'en' | 'ar';
}) {
  const app = portal === 'platform_owner' ? null : portal;
  const router = useRouter();
  const path = usePathname() ?? '/';
  const { feed, record, retry } = useNewsFeed(app, workspaceId);
  const [asked, setAsked] = useState<Asked | null>(null);
  const count =
    feed.state === 'ready' ? feed.releases.filter(unread).length : 0;
  // A client's workspace may have switched this off: nothing shows until that is known.
  const on =
    app !== null &&
    feed.state !== 'denied' &&
    !(feed.state === 'loading' && app === 'client');
  const waits = feed.state === 'ready' && opensNow(feed.releases) !== null;
  useEffect(() => {
    if (!waits) return;
    const t = window.setTimeout(warm, 300);
    return () => window.clearTimeout(t);
  }, [waits]);
  const [used, setUsed] = useState(false);
  if ((asked || waits) && !used) setUsed(true);

  useEffect(() => {
    if (!app) return;
    tellNews({ on, count });
    return () => tellNews({ on: false, count: 0 });
  }, [app, on, count]);
  useEffect(
    () => (app ? whenAsked(setAsked, () => void load().then(warm)) : undefined),
    [app],
  );
  const host = useMemo(
    () =>
      windowHost((to) => (isSafeReleasePath(to) ? router.push(to) : undefined)),
    [router],
  );
  if (!app || !used) return null;
  return (
    <WhatsNew
      portal={app}
      locale={locale}
      feed={feed}
      record={record}
      host={host}
      path={path}
      asked={asked}
      onRetry={retry}
    />
  );
}
