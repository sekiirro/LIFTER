'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import type { DeckPlan } from './plan';
import type { DeckBoot, DeckDecisions, DeckPort, DeckTally } from './port';
import type { DeckKey, Waiting } from './core';

const NONE: readonly PoPriority[] = [];
const FRESH_MS = 15_000;

export type NewsAsk = {
  boot: DeckBoot;
  port: DeckPort;
  place: string;
  /** The page on screen, as the plan names it. */
  at?: DeckKey;
  plan: DeckPlan;
  /** The workspace the page on screen belongs to. */
  ws?: string;
  /** Something that lists the items is open: the bell, or the search. */
  open: boolean;
};
export type DeckNews = {
  decisions: readonly PoPriority[];
  waits: Map<string, Waiting>;
  /** Exact numbers per workspace, where not every item is here. */
  tally?: DeckTally;
  clients: Record<string, number> | null;
  unread: number;
  /** When this copy was read, or null before the first one. */
  asOf: number | null;
  status: 'ready' | 'error' | 'loading';
  stale: boolean;
  busy: boolean;
  refresh: (onlyIfOld?: boolean) => Promise<void>;
  markRead: (keys: readonly string[]) => Promise<void>;
  /** Where the server can do it in one step. */
  markAllRead?: () => Promise<void>;
  /**
   * A coach's frame only: the totals a page already read for itself (COORDINATION 23). `askedAt`: this device's
   * `Date.now()` when the page started that request; left out, the moment it is handed over. Elsewhere absent.
   */
  takeSummary?: (summary: unknown, askedAt?: number) => void;
};

/** One copy of what is waiting, shared by the bell, the cards, the navigation and search. */
export function useDecisions({ boot, port, place, plan }: NewsAsk): DeckNews {
  const [data, setData] = useState<
    (Omit<DeckDecisions, 'asOf'> & { asOf: number }) | null
  >(null);
  const [clients, setClients] = useState<Record<string, number> | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  /* The latest question wins, however the answers arrive. */
  const asked = useRef(0);
  const at = useRef(0);
  /* Read here but maybe not yet there: an answer already on its way must not bring the dot back. */
  const mine = useRef(new Set<string>());

  const take = useCallback((next: DeckDecisions | null) => {
    if (!next) return setFailed(true);
    let hidden = 0;
    const items = next.items.map((d) => {
      if (d.read) mine.current.delete(d.eventKey);
      if (d.read || !mine.current.has(d.eventKey)) return d;
      hidden += 1;
      return { ...d, read: true };
    });
    at.current = Date.now();
    setFailed(false);
    setData({
      items,
      unread: Math.max(0, next.unread - hidden),
      asOf: next.asOf ? Date.parse(next.asOf) : at.current,
    });
  }, []);

  const { facts } = boot;
  useEffect(() => {
    let live = true;
    const n = ++asked.current;
    facts.then(
      (f) => {
        if (!live) return;
        if (f.clients) setClients(f.clients);
        if (n === asked.current) take(f.decisions);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [facts, take]);

  const refresh = useCallback(
    async (onlyIfOld = false) => {
      if (onlyIfOld && Date.now() - at.current < FRESH_MS) return;
      const n = ++asked.current;
      setBusy(true);
      const next = await port.decisions().catch(() => null);
      if (n !== asked.current) return;
      setBusy(false);
      take(next);
    },
    [port, take],
  );
  /* Coming back to the tab, back online, or to another page: what was decided elsewhere shows here too. */
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else void refresh(true);
  }, [place, refresh]);
  useEffect(() => {
    const back = () =>
      document.visibilityState === 'visible' && void refresh(true);
    const online = () => void refresh();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', online);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', online);
    };
  }, [refresh]);

  const items = data?.items ?? NONE;
  const markRead = useCallback(
    async (keys: readonly string[]) => {
      const now = items.filter((d) => !d.read && keys.includes(d.eventKey));
      if (!now.length) return;
      for (const d of now) mine.current.add(d.eventKey);
      setData(
        (old) =>
          old && {
            ...old,
            unread: Math.max(0, old.unread - now.length),
            items: old.items.map((d) =>
              keys.includes(d.eventKey) ? { ...d, read: true } : d,
            ),
          },
      );
      let ok = true;
      for (let i = 0; i < now.length; i += 8) {
        const some = now.slice(i, i + 8);
        const done = await Promise.all(
          some.map((d) => port.markRead(d.eventKey).catch(() => false)),
        );
        some.forEach((d, j) => done[j] || mine.current.delete(d.eventKey));
        ok &&= done.every(Boolean);
      }
      if (!ok) {
        /* What could not be saved shows as unread again, and the panel says it is out of date. */
        await refresh();
        setFailed(true);
      }
    },
    [items, port, refresh],
  );

  const waits = useMemo(() => plan.waits(items), [plan, items]);
  return {
    decisions: items,
    waits,
    clients,
    unread: data?.unread ?? 0,
    asOf: data?.asOf ?? null,
    status: data ? 'ready' : failed ? 'error' : 'loading',
    stale: failed && !!data,
    busy,
    refresh,
    markRead,
  };
}
