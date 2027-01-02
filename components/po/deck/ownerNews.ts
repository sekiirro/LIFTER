'use client';

/** What waits in an owner's workspaces: the one in use from the Priorities store, the others as numbers. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readOwnTalliesAction } from '../../../app/(app)/wo-deck-actions';
import type { PriorityItem } from '../../../lib/priorities/contract';
import { extractPriorityClientIds } from '../../../lib/priorities/model';
import { itemHref } from '../../../lib/priorities/present';
import {
  invalidatePriorities,
  loadPriorities,
  markAllPrioritiesRead,
  setPriorityRead,
} from '../../../lib/priorities/store';
import { useWaiting } from '../../../lib/priorities/waiting';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import { useClientFacts } from '../../priorities/shared';
import type { DeckNews, NewsAsk } from './decisions';
import { withCoach, type OwnerItem } from './ownerPlan';
import type { DeckTally } from './port';

const NONE: readonly PriorityItem[] = [];
const FRESH_MS = 60_000;
const CLIENT = /\/clients\/([0-9a-f-]{36})|[?&]client=([0-9a-f-]{36})/i;

export function useOwnerNews({
  open,
  boot,
  place,
  plan,
  ws: named,
}: NewsAsk): DeckNews {
  /* An address may name a workspace that is not one's own; nothing is asked about it. */
  const ws = boot.workspaces?.some((w) => w.id === named) ? named : undefined;
  const store = useWaiting(ws, open);
  const about = useMemo(
    () => extractPriorityClientIds(store.items),
    [store.items],
  );
  const clients = useClientFacts(
    ws ?? '',
    open && ws && store.status === 'ready' ? store.arrivals.seq + 1 : 0,
    about,
  );

  /* ---- the others */
  const ids = useMemo(
    () => (boot.workspaces ?? []).filter((w) => !w.status).map((w) => w.id),
    [boot.workspaces],
  );
  const [others, setOthers] = useState<DeckTally>({});
  const at = useRef(0);
  const recount = useCallback(async () => {
    if (ids.length < 2 || Date.now() - at.current < FRESH_MS) return;
    at.current = Date.now();
    const next = await readOwnTalliesAction(ids).catch(() => null);
    if (next) setOthers(next);
  }, [ids]);
  const { facts } = boot;
  useEffect(() => {
    let live = true;
    at.current = Date.now();
    facts.then(
      (f) => live && f.tally && setOthers(f.tally),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [facts]);

  /* What was settled on the last page is gone from the bell on the next one. */
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (ws) invalidatePriorities(ws);
    void recount();
  }, [place, ws, recount]);
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible') void recount();
    };
    const online = () => {
      if (ws) invalidatePriorities(ws);
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', online);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', online);
    };
  }, [ws, recount]);

  /* ---- one shape */
  /* Kept after the bell closes: it leaves with what it showed, and has something to show at once next time. */
  const source = ws ? store.items : NONE;
  const decisions = useMemo(
    () =>
      source.map((item): PoPriority => {
        const href = itemHref(item, item.workspaceId) ?? '';
        const id = CLIENT.exec(href);
        const known = clients[id?.[1] ?? id?.[2] ?? ''];
        const mine: OwnerItem = {
          eventKey: item.key,
          kind: item.kind,
          workspaceId: item.workspaceId,
          workspaceName: '',
          createdAt: item.createdAt,
          quantity: 1,
          href,
          read: item.readState === 'read',
          who: withCoach(item.kind)
            ? { id: '', name: known?.trainer ?? '' }
            : 'you',
          person: item.display?.name ?? undefined,
          source: item,
          facts: known,
        };
        return mine as unknown as PoPriority;
      }),
    [source, clients],
  );
  const { tally: own } = store;
  const tally = useMemo(
    () => (ws && own ? { ...others, [ws]: own } : others),
    [others, ws, own],
  );
  const waits = useMemo(
    () => plan.waits(decisions, tally),
    [plan, decisions, tally],
  );
  const refresh = useCallback(async () => {
    if (ws) await loadPriorities(ws, { silent: true });
  }, [ws]);
  const markRead = useCallback(
    async (keys: readonly string[]) => {
      if (ws)
        await Promise.all(keys.map((key) => setPriorityRead(ws, key, true)));
    },
    [ws],
  );
  const markAllRead = useCallback(async () => {
    if (ws) await markAllPrioritiesRead(ws);
  }, [ws]);
  return {
    decisions,
    waits,
    tally,
    clients: null,
    unread: ws ? store.unreadCount : 0,
    asOf: store.updatedAt,
    status: ws ? store.status : 'ready',
    stale: store.stale,
    busy: store.busy,
    refresh,
    markRead,
    markAllRead,
  };
}
