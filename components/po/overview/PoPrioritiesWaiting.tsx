'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  readPoPrioritiesAction,
  markPoPriorityReadAction,
} from '../../../app/(app)/po-priorities-actions';
import { PrioritiesDirectory } from '../../priorities/PrioritiesView';
import { useNow } from '../../priorities/shared';
import { useShellCopy } from '../../shell/wo/hooks';
import {
  mapPoPrioritiesToRows,
  poPriorityCopy,
} from '../../../lib/platform-owner/priority-rows';
import type { PoPriorityPage } from '../../../lib/platform-owner/priorities.server';

const emptyPage: PoPriorityPage = {
  items: [],
  totalCount: 0,
  unreadCount: 0,
  nextCursor: null,
};

export function PoPrioritiesWaiting({
  preview = false,
}: {
  preview?: boolean;
}) {
  const { locale } = useShellCopy();
  const ar = locale === 'ar';
  const now = useNow();
  const [page, setPage] = useState<PoPriorityPage | null>(
    preview ? emptyPage : null,
  );
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef(false);

  const refresh = useCallback(async (cursor: string | null = null) => {
    const result = await readPoPrioritiesAction({ limit: 50, cursor });
    if (!result.ok) return false;
    setPage((old) => {
      if (!cursor || !old) return result.data;
      const merged = new Map(old.items.map((item) => [item.eventKey, item]));
      for (const item of result.data.items) merged.set(item.eventKey, item);
      return { ...result.data, items: [...merged.values()] };
    });
    setUpdatedAt(Date.now());
    return true;
  }, []);

  const run = useCallback(async (operation: () => Promise<boolean>) => {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    try {
      const ok = await operation();
      setError(!ok);
      return ok;
    } catch {
      setError(true);
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!preview) queueMicrotask(() => void run(() => refresh()));
  }, [preview, refresh, run]);

  const copy = useMemo(() => poPriorityCopy(locale), [locale]);

  const rows = useMemo(
    () => mapPoPrioritiesToRows(page?.items ?? [], ar),
    [page, ar],
  );

  const setRead = useCallback(
    (key: string, read: boolean) =>
      run(async () => {
        const result = await markPoPriorityReadAction({ eventKey: key, read });
        if (!result.ok) return false;
        setPage((old) => {
          const before = old?.items.find((item) => item.eventKey === key);
          if (!old || !before || before.read === read) return old;
          return {
            ...old,
            unreadCount: Math.max(0, old.unreadCount + (read ? -1 : 1)),
            items: old.items.map((item) =>
              item.eventKey === key ? { ...item, read } : item,
            ),
          };
        });
        return true;
      }),
    [run],
  );

  const markAll = () =>
    run(async () => {
      let cursor: string | null = null;
      const keys: string[] = [];
      do {
        const result = await readPoPrioritiesAction({ limit: 100, cursor });
        if (!result.ok) return false;
        keys.push(
          ...result.data.items
            .filter((item) => !item.read)
            .map((item) => item.eventKey),
        );
        cursor = result.data.nextCursor;
      } while (cursor);
      for (let i = 0; i < keys.length; i += 8) {
        const results = await Promise.all(
          keys
            .slice(i, i + 8)
            .map((eventKey) =>
              markPoPriorityReadAction({ eventKey, read: true }),
            ),
        );
        if (results.some((result) => !result.ok)) {
          await refresh();
          return false;
        }
      }
      return refresh();
    });

  return (
    <PrioritiesDirectory
      rows={rows}
      now={now}
      copy={copy}
      scopeName={ar ? 'كل مساحات العمل' : 'All workspaces'}
      emptyHref={preview ? '/showcase/platform' : '/'}
      store={{
        status: page ? 'ready' : error ? 'error' : 'loading',
        totalCount: page?.totalCount ?? 0,
        unreadCount: page?.unreadCount ?? 0,
        busy,
        stale: error,
        updatedAt,
      }}
      getUnread={() => page?.unreadCount ?? 0}
      onRead={setRead}
      onMarkAll={markAll}
      onRetry={() => run(() => refresh())}
      onRefresh={() => run(() => refresh())}
      onLoadMore={
        page?.nextCursor ? () => run(() => refresh(page.nextCursor)) : undefined
      }
    />
  );
}
