'use client';

/*
 * Where the plans on this page come from. Templates live on the device while there are few enough of them, so typing never
 * waits; everything else is asked. What the page sends first is already the answer to the first question.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  plansFrom,
  PAGE,
  summaryOf,
  wordsFrom,
} from '../../lib/plan-discovery/answer';
import { isOwnTag } from '../../lib/plan-discovery/ask';
import { foodWordsOf } from '../../lib/plan-discovery/context';
import type {
  Answer,
  Ask,
  DiscoveryPort,
  PlanDocument,
} from '../../lib/plan-discovery/contract';
import type {
  FirstSide,
  People,
  PlansFirst,
  Trouble,
} from '../../lib/plan-discovery/library.server';
import type { PlanEntry, Source } from '../../lib/plan-discovery/types';
import {
  unpackAnswer,
  unpackPlans,
  type PackedAnswer,
} from '../../lib/plan-discovery/wire';
import type { Locale } from './copy';
import type { Ports } from './use-unified';

type Side = FirstSide | Trouble | null;
const stampOf = (side: Side) =>
  side && typeof side !== 'string' ? side.stamp : null;
const NOBODY: ReadonlyMap<string, string> = new Map();
/** Coming back to the page after this long, what others changed meanwhile is read. */
const STALE = 60_000;

async function read<T>(
  workspaceId: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const reply = await fetch('/api/nutrition-plans', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspaceId, ...body }),
    cache: 'no-store',
    signal,
  });
  if (!reply.ok)
    throw new Error(
      reply.status === 403
        ? 'not_permitted'
        : reply.status === 404
          ? 'gone'
          : 'unavailable',
    );
  return (await reply.json()) as T;
}
export const readPeople = (
  workspaceId: string,
  words: string,
  page: number,
  signal: AbortSignal,
) => read<People>(workspaceId, { read: 'people', words, page }, signal);

/** For a host that has no page to stream it: the same first read, kept for a minute so the picker opens at once the second time. */
const firsts = new Map<string, { at: number; found: Promise<PlansFirst> }>();
export function readFirst(
  workspaceId: string,
  locale: Locale,
): Promise<PlansFirst> {
  const key = `${workspaceId}:${locale}`;
  const known = firsts.get(key);
  if (known && Date.now() - known.at < STALE) return known.found;
  const side = (source: Source) =>
    read<FirstSide>(workspaceId, {
      read: 'library',
      source,
      lang: locale,
      known: null,
    }).catch((error: Error): Trouble => {
      firsts.delete(key);
      return error.message === 'not_permitted' ? 'denied' : 'failed';
    });
  const found = Promise.all([side('templates'), side('clients')]).then(
    ([templates, clients]) => ({ templates, clients }),
  );
  firsts.set(key, { at: Date.now(), found });
  return found;
}

/** One template as the library knows it, read now: it may have been saved a moment ago. */
export async function readTemplateEntry(
  workspaceId: string,
  locale: Locale,
  id: string,
): Promise<PlanEntry | null> {
  const side = await read<FirstSide>(workspaceId, {
    read: 'library',
    source: 'templates',
    lang: locale,
    known: null,
  });
  /* A very large library is not sent whole. Then the host draws the day from what it has itself. */
  return 'whole' in side && side.whole
    ? (unpackPlans(side.whole).find((entry) => entry.id === id) ?? null)
    : null;
}

const later = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** One plan, asked for twice before giving up: a dropped connection should not leave a plan without its amounts. */
async function openPlan(
  workspaceId: string,
  source: Source,
  entry: PlanEntry,
  version: number,
): Promise<PlanDocument | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await read<PlanDocument>(workspaceId, {
        read: 'plan',
        source,
        plan: entry.id,
        version,
      });
    } catch (error) {
      if ((error as Error).message !== 'unavailable') return null;
      await later(700);
    }
  }
  return null;
}

/** What a page was sent, once it has been shown. */
const used = new WeakSet<Promise<PlansFirst>>();

/** A plan that did not change keeps its identity, so it is not drawn again. */
function settled(old: readonly PlanEntry[], fresh: PlanEntry[]): PlanEntry[] {
  const known = new Map(old.map((e) => [e.id, e]));
  return fresh.map((e) => {
    const was = known.get(e.id);
    return was && JSON.stringify(was) === JSON.stringify(e) ? was : e;
  });
}

export function useLibrary(
  workspaceId: string,
  locale: Locale,
  first: Promise<PlansFirst>,
) {
  const [sides, setSides] = useState<Record<Source, Side>>({
    templates: null,
    clients: null,
  });
  const [entries, setEntries] = useState<PlanEntry[] | null>(null);
  /** Which state of the library this is, until something here changes it. */
  const [stamp, setStamp] = useState<string | null>(null);
  const seen = useRef(0);
  const put = useCallback((source: Source, side: FirstSide | Trouble) => {
    if (source === 'templates') {
      if (typeof side !== 'string' && 'whole' in side) {
        setStamp(side.stamp);
        const fresh = unpackPlans(side.whole);
        setEntries((old) => settled(old ?? [], fresh));
      } else setEntries(null);
    }
    setSides((old) => ({ ...old, [source]: side }));
  }, []);
  /** Reads one library again. Nothing changed: nothing is sent, nothing is drawn. */
  const reload = useCallback(
    async (source: Source, known: string | null = null) => {
      const fresh = await read<FirstSide | null>(workspaceId, {
        read: 'library',
        source,
        lang: locale,
        known,
      });
      if (fresh) put(source, fresh);
    },
    [workspaceId, locale, put],
  );
  useEffect(() => {
    let live = true;
    seen.current = Date.now();
    // Coming back to this page brings back what it was sent the first time. It is shown at once, and read again behind it.
    const again = used.has(first);
    used.add(first);
    first.then(
      (found) => {
        if (!live) return;
        put('templates', found.templates);
        put('clients', found.clients);
        if (again)
          void Promise.all([
            reload('templates', stampOf(found.templates)),
            reload('clients', stampOf(found.clients)),
          ]).catch(() => undefined);
      },
      () => {
        if (live) {
          put('templates', 'failed');
          put('clients', 'failed');
        }
      },
    );
    return () => {
      live = false;
    };
  }, [first, put, reload]);

  /** Changes one template here at once. The server has either agreed or is being asked. */
  const patch = useCallback(
    (id: string, change: (entry: PlanEntry) => PlanEntry) => {
      setStamp(null);
      setEntries((old) => old && old.map((e) => (e.id === id ? change(e) : e)));
    },
    [],
  );

  useEffect(() => {
    const back = () => {
      if (
        document.visibilityState !== 'visible' ||
        Date.now() - seen.current < STALE
      )
        return;
      seen.current = Date.now();
      void Promise.all([
        reload('templates', stamp),
        reload('clients', stampOf(sides.clients)),
      ]).catch(() => undefined);
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [reload, stamp, sides.clients]);

  const templates = useMemo(
    () =>
      entries
        ? onDevice(workspaceId, entries)
        : portOf(workspaceId, 'templates', sides.templates, locale, reload),
    [workspaceId, entries, sides.templates, locale, reload],
  );
  const clients = useMemo(
    () => portOf(workspaceId, 'clients', sides.clients, locale, reload),
    [workspaceId, sides.clients, locale, reload],
  );
  const ports = useMemo(
    (): Ports => ({ templates, clients }),
    [templates, clients],
  );
  const wordsOf = (side: Side) =>
    side && typeof side !== 'string' ? side.words : null;
  const own = wordsOf(sides.templates)?.examples ?? [];
  return {
    ports,
    examples: own.length ? own : (wordsOf(sides.clients)?.examples ?? []),
    patch,
    reload,
    onDevice: entries !== null,
  };
}
export type Library = ReturnType<typeof useLibrary>;

function onDevice(workspaceId: string, entries: PlanEntry[]): DiscoveryPort {
  return {
    source: 'templates',
    foods: foodWordsOf(entries),
    tags: [...new Set(entries.flatMap((e) => e.tags))].filter(isOwnTag),
    summary: summaryOf(entries, Date.now()),
    now: (ask) => plansFrom(entries, ask),
    words: (ask, found) => wordsFrom(entries, ask, found),
    ask: () => Promise.reject(new Error('unavailable')),
    document: (entry, version) =>
      openPlan(workspaceId, 'templates', entry, version),
  };
}
function portOf(
  workspaceId: string,
  source: Source,
  side: Side,
  locale: Locale,
  reload: (source: Source) => Promise<void>,
): DiscoveryPort {
  const base = {
    source,
    foods: NOBODY,
    tags: [],
    now: () => null,
    document: (entry: PlanEntry, version: number) =>
      openPlan(workspaceId, source, entry, version),
  };
  // Still on its way: the question waits with it.
  if (!side) return { ...base, ask: () => new Promise(() => undefined) };
  if (typeof side === 'string') {
    const said = new Error(side === 'denied' ? 'not_permitted' : 'unavailable');
    let told = false;
    return {
      ...base,
      ask: async () => {
        // The first time it only says what happened. Asked again, it tries again, and a library that opens takes this one's place.
        if (told && side !== 'denied') await reload(source);
        told = true;
        throw said;
      },
    };
  }
  let ready: Answer | null =
    'answer' in side ? unpackAnswer(side.answer) : null;
  const plain = (ask: Ask) =>
    !ask.conditions.length &&
    !ask.options.target &&
    !ask.options.archived &&
    (ask.options.sort ?? 'closest') === 'closest' &&
    (ask.limit ?? PAGE) === PAGE &&
    ask.lang === locale;
  const until = Date.now() + STALE;
  return {
    ...base,
    foods: new Map(side.words.foods.map((word) => [word, word])),
    tags: side.words.tags,
    summary: side.words.summary,
    ask: async (ask, signal) => {
      if (ready && plain(ask)) {
        if (Date.now() < until) return ready;
        ready = null;
      }
      return unpackAnswer(
        await read<PackedAnswer>(
          workspaceId,
          { read: 'answer', source, ask },
          signal,
        ),
      );
    },
  };
}
