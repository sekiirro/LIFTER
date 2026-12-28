'use client';

/* The updates of the person who is signed in: read once, again after they were away, and never in front of anything they
   press. What they do with one is kept here at once and sent on its own; a lost message is sent again. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Portal,
  Release,
  Tour,
} from '../../../lib/platform-owner/releases';
import { AWAY } from './visit';

export type NewsEvent =
  'seen' | 'dismissed' | 'finished' | 'tour_completed' | 'last_step';
export type Feed =
  | { state: 'loading' | 'failed' | 'denied' }
  | { state: 'ready'; viewer: string; releases: Release[]; tours: Tour[] };
type Kept = NonNullable<Release['viewerState']>;
type Mark = {
  id: string;
  event: NewsEvent;
  step?: number;
  /** When the server had it. */
  told?: number;
};

const NOTHING: Kept = {
  seenAt: null,
  dismissedAt: null,
  finishedAt: null,
  tourCompletedAt: null,
  lastStep: null,
};
export function marked(
  was: Release['viewerState'],
  { event, step }: Mark,
  at: string,
): Kept {
  const s: Kept = { ...NOTHING, ...was };
  s.seenAt ??= at;
  if (event === 'dismissed') s.dismissedAt = at;
  if (event === 'finished') s.finishedAt ??= at;
  if (event === 'tour_completed') s.tourCompletedAt ??= at;
  if (event === 'last_step') s.lastStep = step ?? null;
  return s;
}

const WAITS = [2_000, 10_000, 60_000];
/** Sends one, also while the page is closing. True when there is no reason to send it again. */
async function tell(m: Mark): Promise<boolean> {
  try {
    const r = await fetch('/api/whats-new', {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(m),
    });
    return r.ok || r.status < 500;
  } catch {
    return false;
  }
}

export function useNewsFeed(portal: Portal | null, workspaceId: string | null) {
  const [feed, setFeed] = useState<Feed>({ state: 'loading' });
  /** What was done here and may not be in the next answer yet. */
  const done = useRef(new Map<string, Mark[]>());
  const last = useRef(0);
  const turn = useRef(0);
  /** The part somebody is at is sent one after the other: the last one must also arrive last. */
  const steps = useRef(new Map<string, Promise<void>>());
  const at = useRef('');
  const mine = `${portal}|${workspaceId ?? ''}`;

  const load = useCallback(async () => {
    if (!portal) return;
    const now = (turn.current += 1);
    const began = Date.now();
    last.current = began;
    const q = new URLSearchParams({
      app: portal,
      ...(workspaceId ? { workspace: workspaceId } : {}),
    });
    let next: Feed;
    try {
      const r = await fetch(`/api/whats-new?${q}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      });
      const news = (await r.json()) as {
        state: string;
        viewer: string;
        releases: Release[];
        tours: Tour[];
      };
      next =
        news.state === 'ready'
          ? {
              state: 'ready',
              viewer: news.viewer,
              releases: news.releases,
              tours: news.tours,
            }
          : { state: news.state === 'failed' ? 'failed' : 'denied' };
    } catch {
      next = { state: 'failed' };
    }
    // An older answer never replaces a newer one.
    if (now !== turn.current) return;
    // What the server had before it was asked is in its answer, and may have been changed on another device since.
    if (next.state === 'ready')
      for (const [id, marks] of done.current)
        done.current.set(
          id,
          marks.filter((m) => !m.told || m.told > began),
        );
    if (next.state === 'ready')
      next.releases = next.releases.map((r) => ({
        ...r,
        viewerState: (done.current.get(r.id) ?? []).reduce(
          (s, m) => marked(s, m, new Date().toISOString()),
          r.viewerState,
        ),
      }));
    // What is on the screen stays there when only asking again failed.
    setFeed((was) =>
      next.state === 'failed' && was.state === 'ready' ? was : next,
    );
  }, [portal, workspaceId]);

  useEffect(() => {
    if (!portal) return;
    if (at.current !== mine) {
      at.current = mine;
      setFeed({ state: 'loading' });
    }
    void load();
    const back = () =>
      document.visibilityState === 'visible' &&
      Date.now() - last.current > AWAY / 3 &&
      void load();
    const online = () => void load();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', online);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', online);
    };
  }, [portal, mine, load]);

  const record = useCallback((id: string, event: NewsEvent, step?: number) => {
    const m: Mark = { id, event, step };
    done.current.set(id, [
      ...(done.current.get(id) ?? []).filter((x) => x.event !== event),
      m,
    ]);
    const now = new Date().toISOString();
    setFeed((f) =>
      f.state === 'ready'
        ? {
            ...f,
            releases: f.releases.map((r) =>
              r.id === id
                ? { ...r, viewerState: marked(r.viewerState, m, now) }
                : r,
            ),
          }
        : f,
    );
    const latest = () => (done.current.get(id) ?? []).includes(m);
    const send = async () => {
      for (let n = 0; ; n++) {
        if (await tell(m)) return void (m.told = Date.now());
        const wait = WAITS[n];
        if (wait === undefined) return;
        await new Promise((go) => window.setTimeout(go, wait));
        // Meanwhile a newer one took its place.
        if (!latest()) return;
      }
    };
    if (event !== 'last_step') return void send();
    const before = steps.current.get(id);
    steps.current.set(
      id,
      before ? before.then(() => (latest() ? send() : undefined)) : send(),
    );
  }, []);
  return useMemo(() => ({ feed, record, retry: load }), [feed, record, load]);
}
