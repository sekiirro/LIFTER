'use client';

/**
 * A coach's updates for the Deck (T02-C-frame). Closed, the bell asks one number: unread updates of the open gym. The
 * coach's own open work, and the unread updates of every gym, come from T02-B's one summary (R1), asked once for all
 * gyms, or handed over by a page that already has it (Today). Opened, the bell reads the updates themselves. The old
 * bell's rhythm stays: once a minute while the tab is seen, never again after the session ended, at once when the tab
 * comes back or the connection returns.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { WaitingTally } from '../../../lib/priorities/waiting';
import type { PoPriority } from '../../../lib/platform-owner/priority-types';
import {
  summaryIn,
  tallyOf,
  type CoachSummary,
  type CoachTally,
} from '../../../lib/trainer-portal/summary';
import type { DeckNews, NewsAsk } from './decisions';
import type { DeckTally } from './port';
import type { TpItem } from './tpPlan';

/** `signed_out`: the session ended; nothing is asked again until a person presses something. null: not readable. */
export type TpNewsSource = {
  count(ws: string): Promise<WaitingTally | 'signed_out' | null>;
  list(ws: string): Promise<TpItem[] | 'signed_out' | null>;
  markRead(key: string): Promise<boolean>;
  /** T02-B's R1 for all the coach's gyms, as it came; null: not readable. Left out, no gym shows work. */
  summary?(): Promise<unknown>;
};

const EVERY_MS = 60_000;
const FRESH_MS = 15_000;
/** Arriving on the page that hands over the summary, the frame waits this long for it before asking itself. */
const HANDOVER_MS = 5_000;
const NONE: readonly PoPriority[] = [];

export function trainerNews(source: TpNewsSource) {
  return function useTrainerNews({
    open,
    boot,
    place,
    plan,
    at: page,
    ws: named,
  }: NewsAsk): DeckNews {
    /* An address may name a gym that is not the coach's; nothing is asked about it. */
    const ws = boot.workspaces?.some((w) => w.id === named && !w.status)
      ? named
      : undefined;
    /* `seq`: when the number was asked, on the same clock as the marks below; `asked`: the same moment in ms. */
    const [tally, setTally] = useState<{
      ws: string;
      t: WaitingTally;
      seq: number;
      asked: number;
    } | null>(null);
    /* Updates marked read here. The server's number is the truth; from it only what was marked read here after that
       number was asked is taken away, so an answer already on its way never brings the dot back. */
    const [marks, setMarks] = useState<
      readonly { key: string; ws: string; seq: number; at: number }[]
    >([]);
    /* What a page handed over from T02-B's one answer (COORDINATION 23). Two clocks, never mixed: between summaries
       the server's `as_of` decides, so an older one never replaces a newer one; against this device's own count and
       marks only this device's moment counts, when the page started asking (`askedAt`), else when it handed over. */
    const [summary, setSummary] = useState<
      (CoachSummary & { asked: number }) | null
    >(null);
    /* When the last summary was asked or handed over, on this device's clock: a fresh one is not asked again. */
    const summaryAt = useRef(0);
    const takeSummary = useCallback((raw: unknown, askedAt?: number) => {
      const next = summaryIn(raw);
      if (!next) return;
      summaryAt.current = Math.max(summaryAt.current, Date.now());
      const asked =
        typeof askedAt === 'number' && Number.isFinite(askedAt)
          ? askedAt
          : Date.now();
      setSummary((old) => (old && old.at > next.at ? old : { ...next, asked }));
    }, []);
    const clock = useRef(0);
    const [items, setItems] = useState<{ ws: string; list: TpItem[] } | null>(
      null,
    );
    const [failed, setFailed] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const ended = useRef(false);
    const at = useRef(0);
    /* The latest question wins, so a slow answer about the last gym never lands on this one. */
    const asked = useRef(0);

    const recount = useCallback(
      async (onlyIfOld = false) => {
        if (!ws || ended.current) return;
        if (onlyIfOld && Date.now() - at.current < FRESH_MS) return;
        at.current = Date.now();
        const n = ++asked.current;
        const seq = ++clock.current;
        const when = Date.now();
        const next = await source.count(ws).catch(() => null);
        if (n !== asked.current) return;
        if (next === 'signed_out') ended.current = true;
        else if (next) {
          setTally({ ws, t: next, seq, asked: when });
          setFailed((f) => (f === ws ? null : f));
        } else setFailed(ws);
      },
      [ws],
    );
    const reread = useCallback(async () => {
      if (!ws) return;
      ended.current = false;
      const n = ++asked.current;
      setBusy(true);
      const seq = ++clock.current;
      const when = Date.now();
      const [list, count] = await Promise.all([
        source.list(ws).catch(() => null),
        source.count(ws).catch(() => null),
      ]);
      if (n !== asked.current) return;
      setBusy(false);
      at.current = Date.now();
      if (list === 'signed_out' || count === 'signed_out') {
        ended.current = true;
        return;
      }
      if (list) setItems({ ws, list });
      if (count) setTally({ ws, t: count, seq, asked: when });
      setFailed(list ? null : ws);
    }, [ws]);

    const summaryAsked = useRef(0);
    /* One question for all gyms. A failed or unreadable answer changes nothing: a gym never read has no number, never
       a zero, and the last one read stays until a newer one comes. */
    const resummarize = useCallback(
      async (onlyIfOld = false) => {
        if (!source.summary || ended.current) return;
        if (onlyIfOld && Date.now() - summaryAt.current < FRESH_MS) return;
        const n = ++summaryAsked.current;
        const when = Date.now();
        summaryAt.current = when;
        const got = await source.summary().catch(() => null);
        if (n !== summaryAsked.current) return;
        if (got === 'signed_out') ended.current = true;
        else if (got) takeSummary(got, when);
      },
      [takeSummary],
    );
    /* Arriving on the page that hands it over, the frame waits for it and asks only if none came. */
    const handsOver = !!page && plan.bell?.handsOver === page;
    useEffect(() => {
      if (!handsOver) {
        void resummarize(true);
        return;
      }
      const id = window.setTimeout(() => void resummarize(true), HANDOVER_MS);
      return () => window.clearTimeout(id);
    }, [handsOver, place, resummarize]);

    /* A new gym, or another page: ask its number again. */
    useEffect(() => {
      void recount();
    }, [recount, place]);
    useEffect(() => {
      const id = window.setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        void recount();
        void resummarize(true);
      }, EVERY_MS);
      const back = () => {
        if (document.visibilityState !== 'visible') return;
        void recount(true);
        void resummarize(true);
      };
      const online = () => {
        void recount();
        void resummarize();
      };
      document.addEventListener('visibilitychange', back);
      window.addEventListener('online', online);
      return () => {
        window.clearInterval(id);
        document.removeEventListener('visibilitychange', back);
        window.removeEventListener('online', online);
      };
    }, [recount, resummarize]);
    /* Opened (bell or search), the updates themselves are read. */
    useEffect(() => {
      if (open) void reread();
    }, [open, reread]);

    const mine = items && items.ws === ws ? items.list : null;
    const decisions = useMemo(
      () => (mine as unknown as PoPriority[] | null) ?? NONE,
      [mine],
    );
    const here = tally && tally.ws === ws ? tally : null;
    /* The coach's own live gyms: a summary never adds a gym the frame does not know. */
    const live = useMemo(
      () =>
        new Set(
          (boot.workspaces ?? []).filter((w) => !w.status).map((w) => w.id),
        ),
      [boot.workspaces],
    );
    const counted = useMemo((): DeckTally | undefined => {
      if (!ws) return undefined;
      /* Every gym's work and unread updates come from the summary; from it only what was marked read here after it
         was asked is taken away. The open gym's bell also has its own count: where that says more, it stands. Never
         capped by the loaded list. */
      const one = (
        id: string,
        own?: { t: WaitingTally; seq: number; asked: number },
      ): CoachTally | undefined => {
        const g = summary?.gyms[id];
        const later = marks.filter((m) => m.ws === id);
        const ownUnread = own
          ? Math.max(
              0,
              own.t.unread - later.filter((m) => m.seq > own.seq).length,
            )
          : undefined;
        if (!g || !summary)
          return own ? { ...own.t, unread: ownUnread! } : undefined;
        const t = tallyOf(g);
        const unread = Math.max(
          0,
          t.unread - later.filter((m) => m.at > summary.asked).length,
        );
        return { ...t, unread: Math.max(unread, ownUnread ?? 0) };
      };
      const all: Record<string, CoachTally> = {};
      for (const id of Object.keys(summary?.gyms ?? {})) {
        if (id === ws || !live.has(id)) continue;
        const t = one(id);
        if (t) all[id] = t;
      }
      const mineNow = one(ws, here ?? undefined);
      if (!mineNow) return undefined;
      all[ws] = mineNow;
      return all;
    }, [ws, here, marks, summary, live]);

    const waits = useMemo(
      () => plan.waits(decisions, counted),
      [plan, decisions, counted],
    );
    const markRead = useCallback(
      async (keys: readonly string[]) => {
        if (!ws) return;
        /* Each update counts once, and one already read in the loaded list is not taken away again. */
        const loaded = items && items.ws === ws ? items.list : null;
        const fresh = keys.filter(
          (k) =>
            !marks.some((m) => m.key === k) &&
            !loaded?.some((d) => d.eventKey === k && d.read),
        );
        const seq = ++clock.current;
        const at = Date.now();
        setMarks((old) => [
          ...old,
          ...fresh.map((key) => ({ key, ws, seq, at })),
        ]);
        setItems((old) =>
          old && old.ws === ws
            ? {
                ws,
                list: old.list.map((d) =>
                  keys.includes(d.eventKey) ? { ...d, read: true } : d,
                ),
              }
            : old,
        );
        const done = await Promise.all(
          keys.map((k) => source.markRead(k).catch(() => false)),
        );
        if (!done.every(Boolean)) {
          /* Not read on the server: it counts again, as the server says. */
          const lost = keys.filter((_, i) => !done[i]);
          setMarks((old) => old.filter((m) => !lost.includes(m.key)));
          await reread();
        }
      },
      [ws, reread, items, marks],
    );

    return {
      decisions,
      waits,
      tally: counted,
      clients: null,
      unread: counted && ws ? counted[ws]!.unread : 0,
      asOf: at.current || null,
      status: !ws
        ? 'ready'
        : failed === ws
          ? 'error'
          : mine || (!open && counted)
            ? 'ready'
            : 'loading',
      stale: failed === ws && !!mine,
      busy,
      refresh: async (onlyIfOld) => {
        if (onlyIfOld && Date.now() - at.current < FRESH_MS) return;
        await reread();
      },
      markRead,
      markAllRead: async () =>
        markRead(decisions.filter((d) => !d.read).map((d) => d.eventKey)),
      takeSummary,
    };
  };
}
