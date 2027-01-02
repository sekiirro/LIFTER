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
  readPrioritiesSummaryAction,
  setPriorityReadStateAction,
} from './actions';
import type { PriorityItem } from './contract';
import {
  invalidatePriorities,
  readMarksChanged,
  subscribePrioritiesInvalidation,
} from './invalidate';

export { invalidatePriorities };

export type PrioritiesStatus = 'loading' | 'ready' | 'error';

export type PriorityQuery = {
  unreadOnly?: boolean;
  kind?: string | null;
  search?: string | null;
};

export type PrioritiesState = {
  workspaceId: string | null;
  status: PrioritiesStatus;
  items: PriorityItem[];
  /** Exact open count across the whole feed (not loaded rows). */
  totalCount: number;
  /** Exact unread-open count across the whole feed (not loaded rows). */
  unreadCount: number;
  /** Exact count matching the active server filter/search (equals totalCount when unfiltered). */
  matchedCount: number | null;
  /** Active server-side filter/search query. */
  query: PriorityQuery;
  /** Exact server counts per event kind across the whole feed. */
  kindCounts: Record<string, number>;
  /** What waits for the owner personally; null when the database does not say. */
  ownerKindCounts: Record<string, number> | null;
  /** Exact server unread counts per event kind across the whole feed. */
  unreadKindCounts: Record<string, number>;
  /** The last question for the counts alone went unanswered; what is shown is older, or nothing. */
  countsFailed: boolean;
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
  matchedCount: null,
  query: {},
  kindCounts: {},
  ownerKindCounts: null,
  unreadKindCounts: {},
  countsFailed: false,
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

const entries = new Map<string, PrioritiesState>();
const summaryRefs = new Map<string, number>();
const fullRefs = new Map<string, number>();
const listeners = new Set<() => void>();
const seqs = new Map<string, number>();
const summarySeqs = new Map<string, number>();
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

/* Several views ask on the same load (the frame, the page, a focus that comes with it). One question answers them all;
   anything that may have changed the numbers asks again. */
const REUSE_MS = 3_000;
const asked = new Map<
  string,
  { at: number; answer: ReturnType<typeof readPrioritiesSummaryAction> }
>();
function askSummary(workspaceId: string, reuse?: boolean) {
  const had = asked.get(workspaceId);
  if (reuse && had && Date.now() - had.at < REUSE_MS) return had.answer;
  const answer = Promise.resolve(readPrioritiesSummaryAction({ workspaceId }));
  const mine = { at: Date.now(), answer };
  asked.set(workspaceId, mine);
  const forget = () => {
    if (asked.get(workspaceId) === mine) asked.delete(workspaceId);
  };
  /* Only a good answer is worth keeping. */
  answer.then((r?: { status: string }) => {
    if (r?.status !== 'ok') forget();
  }, forget);
  return answer;
}

/** Fetches only exact unread/total/kind counts (<300 B) for the closed notification bell. */
export async function loadPrioritiesSummary(
  workspaceId: string,
  options: { reuse?: boolean } = {},
): Promise<void> {
  if (mutating(workspaceId)) return;
  const seq = (summarySeqs.get(workspaceId) ?? 0) + 1;
  summarySeqs.set(workspaceId, seq);
  try {
    const result = await askSummary(workspaceId, options.reuse);
    if (seq !== summarySeqs.get(workspaceId) || mutating(workspaceId)) return;
    if (result.status !== 'ok') throw new Error(result.status);
    set(workspaceId, (prev) => ({
      ...prev,
      workspaceId,
      countsFailed: false,
      totalCount: result.summary.totalCount,
      unreadCount: result.summary.unreadCount,
      kindCounts: result.summary.kindCounts,
      ownerKindCounts: result.summary.ownerKindCounts ?? null,
      unreadKindCounts:
        result.summary.unreadKindCounts ?? prev.unreadKindCounts,
    }));
  } catch {
    // Next focus/open retries. An owner acts on that number, so not knowing it is said.
    if (seq === summarySeqs.get(workspaceId))
      set(workspaceId, { countsFailed: true });
  }
}

/** Fetches the first page (50 items) for the active query without auto-draining the entire workspace feed. */
export async function loadPriorities(
  workspaceId: string,
  options: { silent?: boolean; query?: PriorityQuery; reuse?: boolean } = {},
): Promise<void> {
  const seq = nextSeq(workspaceId);
  const previous = get(workspaceId);
  const query = options.query ?? previous.query ?? {};
  const keep = options.silent && previous.status === 'ready';
  if (!keep) set(workspaceId, { status: 'loading', stale: false, query });
  else set(workspaceId, { query });
  let items: PriorityItem[] = [];
  let cursor: string | null = null;
  let unreadCount = 0;
  let totalCount = 0;
  let matchedCount: number | null = null;
  try {
    const [result, summaryRes] = await Promise.all([
      readPrioritiesAction({
        workspaceId,
        cursor: null,
        pageSize: PAGE_SIZE,
        ...(query.unreadOnly ? { unreadOnly: true } : {}),
        ...(query.kind ? { kind: query.kind } : {}),
        ...(query.search ? { search: query.search } : {}),
      }),
      (async () => {
        try {
          return await askSummary(workspaceId, options.reuse);
        } catch {
          return null;
        }
      })(),
    ]);
    if (seq !== seqs.get(workspaceId)) return;
    if (result.status !== 'ok') throw new Error(result.status);
    items = result.page.items;
    cursor = result.page.nextCursor;
    unreadCount = result.page.unreadCount;
    totalCount = result.page.totalCount;
    matchedCount =
      typeof result.page.matchedCount === 'number'
        ? result.page.matchedCount
        : null;
    if (summaryRes && summaryRes.status === 'ok') {
      set(workspaceId, (prev) => ({
        ...prev,
        countsFailed: false,
        kindCounts: summaryRes.summary.kindCounts,
        ownerKindCounts: summaryRes.summary.ownerKindCounts ?? null,
        unreadKindCounts:
          summaryRes.summary.unreadKindCounts ?? prev.unreadKindCounts,
      }));
    }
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
    matchedCount,
    query,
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
  const query = state.query ?? {};
  set(workspaceId, { loadingMore: true, loadMoreFailed: false });
  const result = await readPrioritiesAction({
    workspaceId,
    cursor: state.nextCursor,
    pageSize: PAGE_SIZE,
    ...(query.unreadOnly ? { unreadOnly: true } : {}),
    ...(query.kind ? { kind: query.kind } : {}),
    ...(query.search ? { search: query.search } : {}),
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
  if (!mutating(workspaceId)) {
    void loadPriorities(workspaceId, { silent: true });
    readMarksChanged(workspaceId);
  }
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
    readMarksChanged(workspaceId);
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
    /* An answer that was lost may still have been saved. */
    readMarksChanged(workspaceId);
    void loadPriorities(workspaceId, { silent: true });
    return false;
  }
}

function refreshWorkspace(workspaceId?: string): void {
  const refreshOne = (id: string) => {
    if (mutating(id)) return;
    if (
      (fullRefs.get(id) ?? 0) > 0 ||
      (entries.has(id) && (summaryRefs.get(id) ?? 0) === 0)
    ) {
      void loadPriorities(id, { silent: true });
    } else if ((summaryRefs.get(id) ?? 0) > 0) {
      void loadPrioritiesSummary(id);
    }
  };
  if (workspaceId) {
    if (entries.has(workspaceId) || (summaryRefs.get(workspaceId) ?? 0) > 0) {
      refreshOne(workspaceId);
    }
    return;
  }
  const allIds = new Set([...entries.keys(), ...summaryRefs.keys()]);
  for (const id of allIds) refreshOne(id);
}

subscribePrioritiesInvalidation(refreshWorkspace);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Subscribes a view to the shared store for a workspace.
 * - `mode: 'count'` (closed bell): fetches only exact counts via `read_priorities_summary` (<300 B).
 * - `mode: 'full'` (open bell / `/priority`): fetches page 1 (50 items) immediately and supports on-demand `loadMorePriorities`.
 */
export function usePriorities(
  workspaceId: string | undefined,
  options: { mode?: 'count' | 'full' } = {},
) {
  const mode = options.mode ?? 'full';
  const state = useSyncExternalStore(
    subscribe,
    () => (workspaceId ? get(workspaceId) : INITIAL),
    () => INITIAL,
  );
  useEffect(() => {
    if (!workspaceId) return;
    const map = mode === 'count' ? summaryRefs : fullRefs;
    map.set(workspaceId, (map.get(workspaceId) ?? 0) + 1);
    const loadNow = () => {
      if (mode === 'count') {
        void loadPrioritiesSummary(workspaceId, { reuse: true });
      } else {
        const existing = get(workspaceId);
        void loadPriorities(workspaceId, {
          silent: existing.status === 'ready' && existing.items.length > 0,
          reuse: true,
        });
      }
    };
    loadNow();
    const revalidate = () => {
      if (document.visibilityState !== 'visible') return;
      if (mode === 'count')
        void loadPrioritiesSummary(workspaceId, { reuse: true });
      else void loadPriorities(workspaceId, { silent: true, reuse: true });
    };
    window.addEventListener('focus', revalidate);
    document.addEventListener('visibilitychange', revalidate);
    return () => {
      window.removeEventListener('focus', revalidate);
      document.removeEventListener('visibilitychange', revalidate);
      const left = (map.get(workspaceId) ?? 1) - 1;
      if (left <= 0) map.delete(workspaceId);
      else map.set(workspaceId, left);
      const totalLeft =
        (summaryRefs.get(workspaceId) ?? 0) + (fullRefs.get(workspaceId) ?? 0);
      if (totalLeft <= 0) {
        entries.delete(workspaceId);
        asked.delete(workspaceId);
        seqs.set(workspaceId, (seqs.get(workspaceId) ?? 0) + 1);
        summarySeqs.set(workspaceId, (summarySeqs.get(workspaceId) ?? 0) + 1);
        emit();
      }
    };
  }, [workspaceId, mode]);
  return state;
}

/** Snapshot read for event handlers (not reactive). */
export function peekPriorities(workspaceId: string): PrioritiesState {
  return get(workspaceId);
}
