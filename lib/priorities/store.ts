'use client';

/*
 * Shared Priorities client store (spec 033 T010/T011/T012). ONE workspace-keyed store feeds both
 * the bell compact panel and the /priority full view: same canonical feed
 * (readPrioritiesAction), same mutation boundary (setPriorityReadStateAction), same exact unread
 * count. No second feed, no duplicated business logic. Same-tab sync is by construction (one
 * module state); cross-tab/session drift is reconciled by revalidation on open and focus.
 */
import { useEffect, useSyncExternalStore } from 'react';
import {
  markAllPrioritiesReadAction,
  readPrioritiesAction,
  setPriorityReadStateAction,
} from './actions';
import type { PriorityItem } from './contract';
import {
  invalidatePriorities,
  subscribePrioritiesInvalidation,
} from './invalidate';

export { invalidatePriorities };

export type PrioritiesStatus = 'loading' | 'ready' | 'error';

export type PrioritiesState = {
  workspaceId: string | null;
  status: PrioritiesStatus;
  items: PriorityItem[];
  /** Exact open count across the whole feed (not loaded rows). */
  totalCount: number;
  /** Exact unread-open count across the whole feed (not loaded rows). */
  unreadCount: number;
  nextCursor: string | null;
  loadingMore: boolean;
  loadMoreFailed: boolean;
  /** A silent revalidation or a mutation failed while data is on screen. */
  stale: boolean;
  busy: boolean;
  /** Live progress while workspace-wide mark-all is paging/updating (P08W-01). */
  markAllProgress: { done: number; total: number } | null;
  /** Bumped per read-state change so views can announce it. */
  announcement: {
    seq: number;
    kind: 'read' | 'unread' | 'all' | 'all-partial';
    key?: string;
    failedCount?: number;
  };
  /** Time of the last successful read; null before the first one. */
  updatedAt: number | null;
  /** Keys that appeared in the latest refresh of an already loaded feed. */
  arrivals: { seq: number; keys: string[] };
};

const PAGE_SIZE = 50;
const INITIAL: PrioritiesState = {
  workspaceId: null,
  status: 'loading',
  items: [],
  totalCount: 0,
  unreadCount: 0,
  nextCursor: null,
  loadingMore: false,
  loadMoreFailed: false,
  stale: false,
  busy: false,
  markAllProgress: null,
  announcement: { seq: 0, kind: 'read' },
  updatedAt: null,
  arrivals: { seq: 0, keys: [] },
};

/* The views group, count and search the whole feed, so they drain every cursor page. */
const MAX_PAGES = 40;
const drain = new Set<string>();

const entries = new Map<string, PrioritiesState>();
const refs = new Map<string, number>();
const listeners = new Set<() => void>();
const seqs = new Map<string, number>();
const inflight = new Set<string>();

function emit() {
  for (const listener of listeners) listener();
}
function get(workspaceId: string): PrioritiesState {
  return entries.get(workspaceId) ?? INITIAL;
}
function set(
  workspaceId: string,
  patch: Partial<PrioritiesState> | ((s: PrioritiesState) => PrioritiesState),
) {
  const prev = entries.get(workspaceId) ?? { ...INITIAL, workspaceId };
  const next =
    typeof patch === 'function' ? patch(prev) : { ...prev, ...patch };
  entries.set(workspaceId, next);
  emit();
}
function mutating(workspaceId: string) {
  for (const id of inflight) if (id.startsWith(workspaceId + '|')) return true;
  return get(workspaceId).busy;
}
function nextSeq(workspaceId: string) {
  const value = (seqs.get(workspaceId) ?? 0) + 1;
  seqs.set(workspaceId, value);
  return value;
}

/** Fetches the first page (and as many following pages as were already loaded). */
export async function loadPriorities(
  workspaceId: string,
  options: { silent?: boolean } = {},
): Promise<void> {
  const seq = nextSeq(workspaceId);
  const previous = get(workspaceId);
  const keep = options.silent && previous.status === 'ready';
  if (!keep) set(workspaceId, { status: 'loading', stale: false });
  const want = drain.has(workspaceId)
    ? MAX_PAGES * PAGE_SIZE
    : previous.items.length;
  let items: PriorityItem[] = [];
  let cursor: string | null = null;
  let unreadCount = 0;
  let totalCount = 0;
  try {
    do {
      const result = await readPrioritiesAction({
        workspaceId,
        cursor,
        pageSize: PAGE_SIZE,
      });
      if (seq !== seqs.get(workspaceId)) return;
      if (result.status !== 'ok') throw new Error(result.status);
      items = items.concat(result.page.items);
      cursor = result.page.nextCursor;
      unreadCount = result.page.unreadCount;
      totalCount = result.page.totalCount;
    } while (cursor && items.length < want);
  } catch {
    if (seq !== seqs.get(workspaceId)) return;
    if (keep) set(workspaceId, { stale: true });
    else set(workspaceId, { status: 'error', items: [], stale: false });
    return;
  }
  // A read overlapping an in-flight mutation may predate it: drop it, the mutation reconciles.
  if (mutating(workspaceId)) {
    if (!keep) set(workspaceId, { status: 'ready' });
    return;
  }
  const seen = new Set<string>();
  const before = get(workspaceId);
  const known = new Set(before.items.map((item) => item.key));
  const arrived =
    before.status === 'ready' && before.updatedAt !== null
      ? items.filter((item) => !known.has(item.key)).map((item) => item.key)
      : [];
  set(workspaceId, {
    updatedAt: Date.now(),
    arrivals: arrived.length
      ? { seq: before.arrivals.seq + 1, keys: arrived }
      : before.arrivals,
    status: 'ready',
    items: items.filter((item) =>
      seen.has(item.key) ? false : (seen.add(item.key), true),
    ),
    totalCount,
    unreadCount,
    nextCursor: cursor,
    stale: false,
    loadMoreFailed: false,
    workspaceId,
  });
}

export async function loadMorePriorities(workspaceId: string): Promise<void> {
  const state = get(workspaceId);
  if (!state.nextCursor || state.loadingMore) return;
  const seq = seqs.get(workspaceId);
  set(workspaceId, { loadingMore: true, loadMoreFailed: false });
  const result = await readPrioritiesAction({
    workspaceId,
    cursor: state.nextCursor,
    pageSize: PAGE_SIZE,
  });
  if (seq !== seqs.get(workspaceId)) {
    set(workspaceId, { loadingMore: false });
    return;
  }
  if (result.status !== 'ok') {
    set(workspaceId, { loadingMore: false, loadMoreFailed: true });
    throw new Error(result.status);
  }
  set(workspaceId, (s) => {
    const have = new Set(s.items.map((item) => item.key));
    return {
      ...s,
      items: [...s.items, ...result.page.items.filter((i) => !have.has(i.key))],
      nextCursor: result.page.nextCursor,
      totalCount: result.page.totalCount,
      unreadCount: result.page.unreadCount,
      loadingMore: false,
    };
  });
}

function applyRead(
  s: PrioritiesState,
  keys: Set<string>,
  isRead: boolean,
): PrioritiesState {
  const now = new Date().toISOString();
  let delta = 0;
  const items = s.items.map((item) => {
    if (!keys.has(item.key)) return item;
    if (isRead && item.readState === 'unread') delta -= 1;
    if (!isRead && item.readState === 'read') delta += 1;
    return {
      ...item,
      readAt: isRead ? (item.readAt ?? now) : null,
      readState: isRead ? ('read' as const) : ('unread' as const),
    };
  });
  return {
    ...s,
    items,
    unreadCount: Math.max(0, s.unreadCount + delta),
  };
}

/** Optimistic read/unread with rollback to persisted truth on failure. */
export async function setPriorityRead(
  workspaceId: string,
  key: string,
  isRead: boolean,
): Promise<boolean> {
  const id = workspaceId + '|' + key;
  const current = get(workspaceId).items.find((item) => item.key === key);
  if (!current || inflight.has(id)) return false;
  if ((current.readState === 'read') === isRead) return true;
  inflight.add(id);
  // A read that started before this mutation must never overwrite the optimistic state.
  nextSeq(workspaceId);
  set(workspaceId, (s) => applyRead(s, new Set([key]), isRead));
  let ok = false;
  try {
    const result = await setPriorityReadStateAction({
      workspaceId,
      eventKey: key,
      isRead,
    });
    ok = result.status === 'ok';
  } catch {
    ok = false;
  }
  inflight.delete(id);
  if (!mutating(workspaceId))
    void loadPriorities(workspaceId, { silent: true });
  if (ok) {
    set(workspaceId, (s) => ({
      ...s,
      stale: false,
      announcement: {
        seq: s.announcement.seq + 1,
        kind: isRead ? 'read' : 'unread',
        key,
      },
    }));
  } else {
    set(workspaceId, (s) => applyRead(s, new Set([key]), !isRead));
    set(workspaceId, { stale: true });
  }
  return ok;
}

/**
 * Marks every unread priority with the atomic server RPC, then reconciles exact server counts.
 * Never announces all-done when the RPC fails.
 */
export async function markAllPrioritiesRead(
  workspaceId: string,
): Promise<boolean> {
  const initial = get(workspaceId);
  if (initial.busy || initial.unreadCount === 0) return true;
  nextSeq(workspaceId);
  set(workspaceId, {
    busy: true,
    stale: false,
    markAllProgress: { done: 0, total: initial.unreadCount },
  });

  try {
    const result = await markAllPrioritiesReadAction({ workspaceId });
    if (result.status !== 'ok') throw new Error(result.status);
    set(workspaceId, (s) => ({
      ...s,
      items: s.items.map((item) =>
        item.readState === 'unread'
          ? { ...item, readAt: new Date().toISOString(), readState: 'read' }
          : item,
      ),
      unreadCount: Math.max(0, s.unreadCount - result.affectedCount),
      busy: false,
      stale: false,
      markAllProgress: null,
      announcement: { seq: s.announcement.seq + 1, kind: 'all' },
    }));
    await loadPriorities(workspaceId, { silent: true });
    return true;
  } catch {
    set(workspaceId, (s) => ({
      ...s,
      busy: false,
      stale: true,
      markAllProgress: null,
      announcement: {
        seq: s.announcement.seq + 1,
        kind: 'all-partial',
        failedCount: initial.unreadCount,
      },
    }));
    void loadPriorities(workspaceId, { silent: true });
    return false;
  }
}

function refreshWorkspace(workspaceId?: string): void {
  if (workspaceId) {
    if (entries.has(workspaceId) && !mutating(workspaceId)) {
      void loadPriorities(workspaceId, { silent: true });
    }
    return;
  }
  for (const id of entries.keys()) {
    if (!mutating(id)) void loadPriorities(id, { silent: true });
  }
}

subscribePrioritiesInvalidation(refreshWorkspace);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Subscribes a view to the shared store for a workspace. Loads on mount, revalidates on focus
 * and visibility, and evicts the workspace data when its last consumer leaves (workspace switch
 * never shows W1 data as W2).
 */
export function usePriorities(workspaceId: string | undefined) {
  const state = useSyncExternalStore(
    subscribe,
    () => (workspaceId ? get(workspaceId) : INITIAL),
    () => INITIAL,
  );
  useEffect(() => {
    if (!workspaceId) return;
    refs.set(workspaceId, (refs.get(workspaceId) ?? 0) + 1);
    drain.add(workspaceId);
    // Server actions run as router transitions: one started during hydration holds
    // the page's Suspense boundary un-hydrated until every read returns. Start on
    // the browser's next idle period, after React has hydrated.
    const idle =
      window.requestIdleCallback ?? ((run) => window.setTimeout(run, 200));
    const cancel = window.cancelIdleCallback ?? window.clearTimeout;
    const first = idle(() => {
      const existing = get(workspaceId);
      void loadPriorities(workspaceId, {
        silent: existing.status === 'ready' && existing.items.length > 0,
      });
    });
    const revalidate = () => {
      if (document.visibilityState === 'visible')
        void loadPriorities(workspaceId, { silent: true });
    };
    window.addEventListener('focus', revalidate);
    document.addEventListener('visibilitychange', revalidate);
    return () => {
      cancel(first);
      window.removeEventListener('focus', revalidate);
      document.removeEventListener('visibilitychange', revalidate);
      const left = (refs.get(workspaceId) ?? 1) - 1;
      if (left <= 0) {
        refs.delete(workspaceId);
        entries.delete(workspaceId);
        seqs.set(workspaceId, (seqs.get(workspaceId) ?? 0) + 1);
        emit();
      } else refs.set(workspaceId, left);
    };
  }, [workspaceId]);
  return state;
}

/** Snapshot read for event handlers (not reactive). */
export function peekPriorities(workspaceId: string): PrioritiesState {
  return get(workspaceId);
}
