'use client';

/*
 * One question, both libraries. Templates and the client plans this coach may open are asked at the same time, so nobody
 * has to guess which side a plan is on. A library that refuses says nothing: no count, no word, no hint.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PAGE } from '../../lib/plan-discovery/answer';
import type {
  Answer,
  Ask,
  DiscoveryPort,
  LibrarySummary,
  Plans,
  Words,
} from '../../lib/plan-discovery/contract';
import {
  bestSplit,
  farFrom,
  wantedKcal,
} from '../../lib/plan-discovery/answer';
import type { SearchOptions, Target } from '../../lib/plan-discovery/match';
import { parseQuery } from '../../lib/plan-discovery/parse';
import type {
  Condition,
  Match,
  Part,
  SearchResult,
  Source,
} from '../../lib/plan-discovery/types';
import { splice, write } from '../../lib/plan-discovery/write';
import type { Locale } from './copy';
import { useLate } from '../../lib/nutrition-lab/use-late';

export type Ports = Record<Source, DiscoveryPort>;
export type Status = 'ready' | 'loading' | 'error' | 'denied';
export type DiscoveryInit = {
  ports: Ports;
  source: Source;
  locale: Locale;
  initialText?: string;
  target?: Target | null;
  clientName?: string | null;
};
const NO_SUMMARY: LibrarySummary = {
  total: 0,
  month: 0,
  noGoal: 0,
  archived: 0,
};
const NO_WORDS: Words = {
  words: [],
  ways: [],
  shelf: [],
  facets: {
    pool: 0,
    goals: { cut: 0, bulk: 0, maintain: 0, recomp: 0 },
    meals: {},
    foods: [],
  },
  nearest: null,
};
export const GROUPS = [
  'matches',
  'wider',
  'noGoal',
  'someDays',
  'byName',
] as const;
export const SOURCES = ['templates', 'clients'] as const;
/** While both libraries answer, each shows this many first, so the second is never a long way down. */
const FIRST = 5;

/** The answer of one library, on the device or from the server. The last answer stays until the next one is here. */
function useSide(
  port: DiscoveryPort,
  ask: Ask,
  attempt: number,
  onFirst: (source: Source) => void,
) {
  const local = useMemo(() => port.now(ask), [port, ask]);
  // Kept while a library is read again: its last answer stays on screen until the new one is here.
  const [remote, setRemote] = useState<{
    ask: Ask | null;
    answer: Answer | null;
    status: Status;
    attempt: number;
  }>({ ask: null, answer: null, status: 'loading', attempt });
  useEffect(() => {
    if (local) return;
    const controller = new AbortController();
    port
      .ask(ask, controller.signal)
      .then((answer) => {
        if (controller.signal.aborted) return;
        onFirst(port.source);
        setRemote({ ask, answer, status: 'ready', attempt });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setRemote({
            ask,
            answer: null,
            status:
              (error as Error)?.message === 'not_permitted'
                ? 'denied'
                : 'error',
            attempt,
          });
      });
    return () => controller.abort();
  }, [port, ask, local, attempt, onFirst]);
  const [later, setLater] = useState<{ found: Plans; words: Words } | null>(
    () =>
      local && port.words
        ? { found: local, words: port.words(ask, local) }
        : null,
  );
  const first = !later;
  useEffect(() => {
    if (!local || !port.words || later?.found === local) return;
    const run = () => {
      const words = port.words!(ask, local);
      setLater({ found: local, words });
    };
    if (first) return void run();
    const timer = setTimeout(run, 110);
    return () => clearTimeout(timer);
  }, [port, ask, local, first, later]);
  const answer = useMemo(
    (): Answer | null =>
      local
        ? {
            ...local,
            ...(later?.words ?? NO_WORDS),
            ...(later?.found === local ? null : { ways: [], nearest: null }),
          }
        : remote.answer,
    [local, later, remote],
  );
  // Trying again says so, instead of standing on the last failure.
  const status: Status = local
    ? 'ready'
    : remote.status === 'error' && remote.attempt !== attempt
      ? 'loading'
      : remote.status;
  return {
    answer,
    status,
    late: !local && remote.ask !== ask && status !== 'denied',
    count: answer
      ? Object.values(answer.counts).reduce((sum, n) => sum + n, 0)
      : 0,
  };
}

/** Words and counts of both, added up. Only sides that answered are in it. */
function together(answers: Answer[], kcal: number | null): Answer | null {
  if (!answers.length) return null;
  if (answers.length === 1) return answers[0]!;
  const sum = <T, K>(
    lists: T[][],
    key: (x: T) => K,
    add: (a: T, b: T) => T,
  ) => {
    const out = new Map<K, T>();
    for (const list of lists)
      for (const x of list) {
        const known = out.get(key(x));
        out.set(key(x), known ? add(known, x) : x);
      }
    return [...out.values()];
  };
  const add = <K extends PropertyKey>(lists: Record<K, number>[]) => {
    const out = { ...lists[0]! };
    for (const list of lists.slice(1))
      for (const key in list) out[key] = (out[key] ?? 0) + list[key];
    return out;
  };
  const none = answers.every((a) => !Object.values(a.counts).some(Boolean));
  const pool = answers.reduce((n, a) => n + a.facets.pool, 0);
  return {
    result: Object.fromEntries(
      GROUPS.map((g) => [g, answers.flatMap((a) => a.result[g])]),
    ) as SearchResult,
    counts: Object.fromEntries(
      GROUPS.map((g) => [g, answers.reduce((n, a) => n + a.counts[g], 0)]),
    ) as Answer['counts'],
    total: answers.reduce((n, a) => n + a.total, 0),
    words: sum(
      answers.map((a) => a.words),
      (w) => w.id,
      (a, b) => ({ ...a, count: a.count + b.count }),
    ),
    ways: none
      ? sum(
          answers.map((a) => a.ways),
          (w) => w.drop.join(),
          (a, b) => ({ ...a, count: a.count + b.count }),
        )
          .sort((a, b) => a.drop.length - b.drop.length || b.count - a.count)
          .slice(0, 4)
      : [],
    shelf: sum(
      answers.map((a) => a.shelf),
      (x) => x.value,
      (a, b) => ({ ...a, count: a.count + b.count }),
    ),
    facets: {
      pool,
      goals: add(answers.map((a) => a.facets.goals)),
      meals: add(answers.map((a) => a.facets.meals)),
      foods: bestSplit(
        sum(
          answers.map((a) => a.facets.foods),
          (f) => f.food,
          (a, b) => ({ ...a, n: a.n + b.n }),
        ),
        pool,
      ),
    },
    nearest:
      none && kcal !== null
        ? (answers
            .flatMap((a) => a.nearest ?? [])
            .sort((a, b) => farFrom(a, kcal) - farFrom(b, kcal))[0] ?? null)
        : null,
  };
}

export type SideView = {
  source: Source;
  status: Status;
  late: boolean;
  count: number;
  total: number;
  groups: { key: (typeof GROUPS)[number]; list: Match[] }[];
  hidden: number;
};

export function useUnified(init: DiscoveryInit) {
  const { ports, locale, target = null, clientName = null } = init;
  const [tab, setTab] = useState<Source>(init.source);
  /** Only one side, because the coach pressed it while searching. The next words ask both again. */
  const [only, setOnly] = useState<Source | null>(null);
  const [whole, setWhole] = useState<Source | null>(null);
  const [text, setTextNow] = useState(init.initialText ?? '');
  const [literal, setLiteral] = useState<string[]>([]);
  const [sort, setSort] =
    useState<NonNullable<SearchOptions['sort']>>('closest');
  const [inArchive, setArchived] = useState(false);
  const summary = ports.templates.summary ?? NO_SUMMARY;
  // The archive closes by itself when the last one leaves it.
  const archived = inArchive && summary.archived > 0;
  const [active, setActive] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [limit, setLimit] = useState(PAGE);
  // Food words of a library are only known here once it has answered this coach.
  const [heard, setHeard] = useState<readonly Source[]>([]);
  const onFirst = useCallback(
    (source: Source) =>
      setHeard((old) => (old.includes(source) ? old : [...old, source])),
    [],
  );

  const port = useMemo((): DiscoveryPort => {
    const open = SOURCES.filter(
      (s) => s === 'templates' || heard.includes(s),
    ).map((s) => ports[s]);
    return {
      source: 'templates',
      foods: new Map(open.flatMap((p) => [...p.foods])),
      tags: [...new Set(open.flatMap((p) => p.tags))],
      now: () => null,
      ask: () => Promise.reject(new Error('unavailable')),
      document: (entry, version) =>
        ports[entry.source].document(entry, version),
    };
  }, [ports, heard]);
  const query = useMemo(
    () =>
      parseQuery(text, {
        foods: port.foods,
        tags: port.tags,
        clientName,
        literal,
      }),
    [text, port, clientName, literal],
  );
  const conditions = useMemo(
    () => query.parts.map((part) => part.condition),
    [query],
  );
  const asked = JSON.stringify(conditions);
  // A number is not finished while its digits are still coming: 1, 18 and 180 are not questions on the way to 1800.
  const [settled, setSettled] = useState(asked);
  const half = /\d$/.test(text) && asked !== settled;
  useEffect(() => {
    if (asked === settled) return;
    const timer = setTimeout(() => setSettled(asked), half ? 260 : 0);
    return () => clearTimeout(timer);
  }, [asked, settled, half]);
  const deferred = useLate(half ? settled : asked, 30);
  const options = useMemo(
    (): SearchOptions => ({ target, sort, archived }),
    [target, sort, archived],
  );
  const ask = useMemo(
    (): Ask => ({
      conditions: JSON.parse(deferred) as Condition[],
      options,
      lang: locale,
      limit,
    }),
    [deferred, options, locale, limit],
  );
  const templates = useSide(ports.templates, ask, attempt, onFirst);
  const clients = useSide(ports.clients, ask, attempt, onFirst);
  const by = useMemo(() => ({ templates, clients }), [templates, clients]);

  const searching = ask.conditions.length > 0;
  const other: Source = tab === 'templates' ? 'clients' : 'templates';
  const order = useMemo((): Source[] => {
    if (!searching) return [tab];
    if (only) return [only];
    // The side being browsed comes first, unless only the other one has what was asked for.
    const real = (s: Source) => by[s].answer?.counts.matches ?? 0;
    return !real(tab) && real(other) ? [other, tab] : [tab, other];
  }, [searching, only, tab, other, by]);
  const sides = useMemo((): SideView[] => {
    const shared = order.length > 1 && order.every((s) => by[s].count > 0);
    return order.map((source) => {
      const side = by[source];
      let room = shared && whole !== source ? FIRST : Infinity;
      const groups = GROUPS.flatMap((key) => {
        const list = (side.answer?.result[key] ?? []).slice(
          0,
          Math.max(0, room),
        );
        room -= list.length;
        return list.length ? [{ key, list }] : [];
      });
      return {
        source,
        status: side.status,
        late: side.late,
        count: side.count,
        total: side.answer?.total ?? 0,
        groups,
        hidden: side.count - groups.reduce((n, g) => n + g.list.length, 0),
      };
    });
  }, [order, by, whole]);

  const answer = useMemo(
    () =>
      together(
        (searching ? (only ? [only] : [...SOURCES]) : [tab]).flatMap(
          (s) => by[s].answer ?? [],
        ),
        wantedKcal(ask.conditions, target),
      ),
    [searching, only, tab, by, ask, target],
  );
  const list = useMemo(
    (): Match[] => sides.flatMap((side) => side.groups.flatMap((g) => g.list)),
    [sides],
  );
  const current = list.find((m) => m.entry.id === active) ?? list[0] ?? null;
  const count = sides.reduce((n, side) => n + side.count, 0);
  const status: Status = sides.some((s) => s.status === 'ready')
    ? 'ready'
    : sides.some((s) => s.status === 'loading')
      ? 'loading'
      : sides[0]!.status;

  const typed = useRef(true);
  const typing = useCallback(() => typed.current, []);
  const change = useCallback((next: string | ((old: string) => string)) => {
    setTextNow(next);
    setActive(null);
    setLimit(PAGE);
    setOnly(null);
    setWhole(null);
    if (next === '') setLiteral([]);
  }, []);
  const setText = useCallback(
    (next: string) => {
      typed.current = true;
      change(next);
    },
    [change],
  );
  const press = useCallback(
    (next: (old: string) => string) => {
      typed.current = false;
      change(next);
    },
    [change],
  );
  const add = useCallback(
    (condition: Condition) =>
      press((old) =>
        splice(old, old.length, old.length, write(condition, locale)),
      ),
    [press, locale],
  );
  const remove = useCallback(
    (...parts: Part[]) =>
      press((old) =>
        [...parts]
          .sort((a, b) => b.start - a.start)
          .reduce((t, part) => splice(t, part.start, part.end, ''), old),
      ),
    [press],
  );
  const replace = useCallback(
    (part: Part, condition: Condition) =>
      press((old) =>
        splice(old, part.start, part.end, write(condition, locale)),
      ),
    [press, locale],
  );
  const asPlainText = useCallback(
    (part: Part) =>
      setLiteral((old) => [...old, text.slice(part.start, part.end)]),
    [text],
  );
  /** The archive is browsed on its own: what was asked before belongs to the plans in use. */
  const openArchive = useCallback(
    (open: boolean) => {
      setArchived(open);
      change('');
      setTab('templates');
    },
    [change],
  );
  /** Browsing, it opens the other library. Searching, it narrows to one side, and the same press again brings both back. */
  const setSource = useCallback(
    (next: Source) => {
      setActive(null);
      setLimit(PAGE);
      setWhole(null);
      if (searching) setOnly((old) => (old === next ? null : next));
      else setTab(next);
    },
    [searching],
  );
  const move = useCallback(
    (step: number) => {
      if (!list.length) return;
      const at = list.findIndex((m) => m.entry.id === current?.entry.id);
      setActive(
        list[Math.min(list.length - 1, Math.max(0, at + step))]!.entry.id,
      );
    },
    [list, current],
  );
  const more = useCallback(() => setLimit((old) => old + PAGE), []);
  const retry = useCallback(() => setAttempt((old) => old + 1), []);

  return {
    source: tab,
    setSource,
    port,
    text,
    setText,
    typing,
    query,
    conditions,
    add,
    remove,
    replace,
    asPlainText,
    sort,
    setSort,
    archived,
    openArchive,
    answer,
    status,
    retry,
    list,
    count,
    more,
    current,
    setActive,
    move,
    waiting:
      asked !== deferred || sides.some((s) => s.late && s.status === 'loading'),
    target,
    clientName,
    locale,
    searching,
    only,
    sides,
    by,
    setWhole,
    summary,
    /** The templates are still on their way: what will stand here keeps its place. */
    opening: by.templates.status === 'loading' && !by.templates.answer,
    /** Whether there is anything to look for at all. Not known yet counts as yes, so the question never blinks away. */
    some: SOURCES.some(
      (s) =>
        by[s].status !== 'denied' &&
        (!ports[s].summary ||
          ports[s].summary.total + ports[s].summary.archived > 0),
    ),
  };
}
export type Unified = ReturnType<typeof useUnified>;
export type Discovery = Unified;
