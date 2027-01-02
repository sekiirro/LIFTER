'use client';

/** The shell's state: place, workspace, wallet, recents, what is waiting, shortcuts. */
import { typing, layerOpen } from './pageKeys';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from 'react';
import { useShellCopy } from '../../shell/wo/hooks';
import { keepFrom, type DeckKey, type DeckWorkspace, type Place } from './core';
import { useDecisions } from './decisions';
import { platformPlan, type DeckPlan } from './plan';
import {
  DECK_SIZE,
  prefsCookie,
  serializePrefs,
  type DeckBoot,
  type DeckPort,
} from './port';
import { beforeSignOut } from '../../../lib/device/here';
import { useUnsaved } from './unsaved';

const SEQUENCE_MS = 1600;
const SLOW_MS = 15_000;
const NO_WORKSPACES: readonly DeckWorkspace[] = [];
const NO_PLACES: readonly Place[] = [];

const STAYS =
  /^\/(workforce\/[\w-]+|trainer-check-ins|(food|exercise)-library\/new|workspace-leaderboard\/review)$/;

/** The workspace selector. `intent` is the page that asked; choosing continues straight to it. */
export type Selecting = { intent?: Place; drag?: boolean };
/** A short line above the page. `again` repeats what did not work. */
export type Notice = {
  text: string;
  again?: () => void;
  to?: Place;
  /** What the button says, when it is not "try again". Then the line also leaves by itself. */
  act?: string;
};

/** Addresses of pages that moved. Their own filters mean nothing where they moved to. */
const RETIRED = /^\/(studio\/themes|branding)(\/|$)/;

/** Shortcut preference and recents: ids only, one entry per person, never a name. */
const memoryKey = (userId: string) => `lifter.po.deck:${userId}`;
type Memory = { recents: Place[]; single: boolean };
function recall(userId: string, keys: readonly DeckKey[]): Memory {
  try {
    const v = JSON.parse(
      window.localStorage.getItem(memoryKey(userId)) ?? '{}',
    ) as { recents?: unknown; single?: unknown };
    const recents = Array.isArray(v.recents) ? (v.recents as Place[]) : [];
    return {
      recents: recents
        .filter(
          (r) =>
            keys.includes(r?.key) &&
            (r.ws === undefined || typeof r.ws === 'string'),
        )
        .map(({ key, ws }) => ({ key, ws }))
        .slice(0, 6),
      single: v.single !== false,
    };
  } catch {
    return { recents: [], single: true };
  }
}
function remember(userId: string, memory: Memory) {
  try {
    window.localStorage.setItem(memoryKey(userId), JSON.stringify(memory));
  } catch {
    // Storage blocked or full: a convenience, not a promise.
  }
}

export function useDeck(
  boot: DeckBoot,
  port: DeckPort,
  base = '',
  plan: DeckPlan = platformPlan,
) {
  const { locale, dir } = useShellCopy();
  const c = plan.words(locale);
  const { hrefOf } = plan;
  const { altitude, keys: ALL_KEYS } = plan.find;
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const params = useSearchParams();
  const { userId } = boot;

  /* -------------------------------------------------- workspaces */

  /* Workspaces met along the way: found by search, or named by an address past the first page. */
  const [met, setMet] = useState<ReadonlyMap<string, DeckWorkspace>>(
    () => new Map(),
  );
  const learn = useCallback((some: readonly DeckWorkspace[]) => {
    if (some.length)
      setMet(
        (old) => new Map([...old, ...some.map((w) => [w.id, w] as const)]),
      );
  }, []);
  const named = plan.placeFrom(pathname, params, base);
  const committed =
    named.ws || !boot.home ? named : { ...named, ws: boot.home };
  const place = `${pathname}?${params.toString()}`;
  const [command, setCommand] = useState(false);
  const [inbox, setInbox] = useState(false);
  /* An address that asks for the bell (`plan.bell.opensOn`) opens it once per arrival. The word then leaves the address,
     so neither a reload nor a step back opens it again; an arrival by reload or by a step back does not open it either.
     The panel takes the focus as it opens. Plans without it ignore the address. */
  const opensOn = plan.bell.opensOn;
  const wantsBell = !!opensOn && params.get('view') === opensOn;
  /* The address a step back or forward went to. A step the frame holds while it asks, or one that only moves the hash,
     changes no place; it is compared, not kept as a flag, so it never stops a later arrival by a link. */
  const steppedTo = useRef<string | null>(null);
  const arrivedBefore = useRef(false);
  useEffect(() => {
    const step = () => {
      steppedTo.current = window.location.pathname + window.location.search;
    };
    window.addEventListener('popstate', step);
    return () => window.removeEventListener('popstate', step);
  }, []);
  useEffect(() => {
    const first = !arrivedBefore.current;
    arrivedBefore.current = true;
    const byStep =
      steppedTo.current === window.location.pathname + window.location.search;
    steppedTo.current = null;
    if (!wantsBell) return;
    const loaded = first
      ? (
          performance.getEntriesByType?.('navigation')[0] as
            PerformanceNavigationTiming | undefined
        )?.type
      : undefined;
    if (!byStep && loaded !== 'reload' && loaded !== 'back_forward')
      setInbox(true);
    const rest = new URLSearchParams(window.location.search);
    rest.delete('view');
    const q = rest.toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${q ? `?${q}` : ''}${window.location.hash}`,
    );
  }, [place, wantsBell]);
  const useNews = port.useNews ?? useDecisions;
  const news = useNews({
    boot,
    port,
    place,
    at: named.key,
    plan,
    ws: committed.ws,
    open: command || inbox,
  });
  const { clients } = news;
  const listed = boot.workspaces ?? NO_WORKSPACES;
  const workspaces = useMemo(() => {
    const ids = new Set(listed.map((w) => w.id));
    const all = [...listed, ...[...met.values()].filter((w) => !ids.has(w.id))];
    return clients
      ? all.map((w) => ({ ...w, clients: clients[w.id] ?? w.clients ?? 0 }))
      : all;
  }, [listed, met, clients]);
  const byId = useMemo(
    () => new Map(workspaces.map((w) => [w.id, w])),
    [workspaces],
  );
  const total = Math.max(
    boot.total,
    workspaces.filter((w) => w.status !== 'archived').length,
  );

  /* The shell answers a press at once; the page follows when it is ready. */
  const [to, setPlace] = useOptimistic<Place>(committed);
  const { key, ws: wsId } = to;
  const [pending, startTransition] = useTransition();
  const asked = altitude(key) === 'never' ? undefined : wsId;
  const ws = asked ? byId.get(asked) : undefined;
  /** What the page on screen was loaded for. Anything else on screen would be another workspace's data. */
  const shownWs =
    altitude(committed.key) === 'never' ? undefined : committed.ws;
  const switching = asked !== shownWs;
  /** How the page on screen came: opened, or the same person changing workspace. Its entrance may differ. */
  const [came, setCame] = useState({
    place,
    ws: shownWs,
    by: 'open' as 'open' | 'switch',
  });
  if (came.place !== place)
    setCame({
      place,
      ws: shownWs,
      by: came.ws && shownWs && came.ws !== shownWs ? 'switch' : 'open',
    });
  /** Something to switch to. */
  const several = plan.whole || total > 1;

  const [lost, setLost] = useState<Record<string, 'missing' | 'failed'>>({});
  const scope = !asked ? 'none' : ws ? 'ready' : (lost[asked] ?? 'resolving');
  useEffect(() => {
    if (!asked || scope !== 'resolving') return;
    let live = true;
    port.resolveWorkspace(asked).then(
      (found) => {
        if (!live) return;
        if (found && found !== 'missing') learn([found]);
        else setLost((old) => ({ ...old, [asked]: found ?? 'failed' }));
      },
      () => live && setLost((old) => ({ ...old, [asked]: 'failed' })),
    );
    return () => {
      live = false;
    };
  }, [asked, scope, port, learn]);

  /* -------------------------------------------------- moving */

  const href = useCallback((next: Place) => hrefOf(next, base), [hrefOf, base]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const go = useCallback(
    (next: Place) => {
      setNotice(null);
      startTransition(() => {
        setPlace(next);
        router.push(hrefOf(next, base), { scroll: true });
      });
    },
    [router, base, setPlace, hrefOf],
  );
  const push = useCallback(
    (address: string) => startTransition(() => router.push(address)),
    [router],
  );
  const reload = useCallback(
    () => startTransition(() => router.refresh()),
    [router],
  );
  const { leaving, setLeaving, guard } = useUnsaved(place);
  const [selecting, setSelecting] = useState<Selecting | null>(null);
  /** Every way of moving goes through here, so no route can skip a question. True when it set off at once. */
  const visit = useCallback(
    (next: Place): boolean => {
      if (altitude(next.key) === 'needs' && !next.ws) {
        setSelecting({ intent: next });
        return false;
      }
      /* A suspended workspace can be seen by its owner, not entered. */
      const paused =
        !plan.whole && next.ws !== committed.ws && next.ws
          ? byId.get(next.ws)
          : undefined;
      if (paused?.status) {
        setNotice({ text: c.cantOpen.replace('{name}', paused.label) });
        return false;
      }
      if (!navigator.onLine) {
        setNotice({ text: c.offline, to: next });
        return false;
      }
      let left = false;
      guard(() => {
        left = true;
        go(next);
      });
      return left;
    },
    [guard, go, c, altitude, plan.whole, committed.ws, byId],
  );
  /** The page you are on, in another workspace, or that workspace's overview when the page has no such view. */
  const query = params.toString();
  const inWorkspace = useCallback(
    (id: string, intent?: Place): Place => {
      const target = intent?.key ?? (altitude(key) === 'never' ? 'home' : key);
      const next: Place = { key: target, ws: id };
      if (intent?.keep) next.keep = intent.keep;
      if (
        target === committed.key &&
        !intent?.keep &&
        !RETIRED.test(committed.path)
      ) {
        next.keep = keepFrom(new URLSearchParams(query));
        // Pages under a destination that belong to a workspace too stay the same page.
        const own = STAYS.test(committed.path);
        const scope = new URLSearchParams(query).get('scope');
        if (own && !(committed.path === '/exercise-library/new' && !scope))
          next.href = `${committed.path}?${new URLSearchParams({ workspace: id, ...(scope ? { scope } : {}) })}`;
      }
      return next;
    },
    [key, committed.key, committed.path, query, altitude],
  );
  /** Changed by a pull, which can happen by mistake: said, with the way back beside it. */
  const swap = useCallback(
    (id: string): boolean => {
      const back = ws && inWorkspace(ws.id);
      const left = visit(inWorkspace(id));
      if (left && back)
        setNotice({
          text: c.nowIn.replace('{name}', byId.get(id)?.label ?? ''),
          to: back,
          act: c.undo,
        });
      return left;
    },
    [ws, inWorkspace, visit, byId, c],
  );
  /** Still waiting for the other workspace: the page that was here has only been put aside. */
  const stay = () => {
    setNotice(null);
    startTransition(() => {
      setPlace(committed);
      router.push(`${pathname}${query ? `?${query}` : ''}`, { scroll: false });
    });
  };
  useEffect(() => {
    if (!notice?.act) return;
    const gone = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(gone);
  }, [notice]);
  useEffect(() => {
    if (!pending) return;
    const late = window.setTimeout(
      () =>
        setNotice({
          text: 'slow',
          again: () => window.location.assign(hrefOf(to, base)),
        }),
      SLOW_MS,
    );
    return () => {
      window.clearTimeout(late);
      setNotice((n) => (n?.text === 'slow' ? null : n));
    };
  }, [pending, to, base, hrefOf]);
  useEffect(() => {
    const back = () => setNotice(null);
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);

  /* -------------------------------------------------- recents, wallet */

  const [memory, setMemory] = useState<Memory | null>(null);
  const recents = memory?.recents ?? NO_PLACES;
  const single = memory?.single ?? true;
  const setSingle = useCallback(
    (on: boolean) =>
      setMemory((old) => ({
        ...(old ?? recall(userId, ALL_KEYS)),
        single: on,
      })),
    [userId, ALL_KEYS],
  );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this browser's memory is only known in the browser
    setMemory((old) => old ?? recall(userId, ALL_KEYS));
  }, [userId, ALL_KEYS]);
  useEffect(() => {
    if (memory) remember(userId, memory);
  }, [userId, memory]);
  const here = `${key}:${ws?.id ?? ''}`;
  const lastPlace = useRef<Place>({ key, ws: ws?.id });
  useEffect(() => {
    const prev = lastPlace.current;
    lastPlace.current = { key, ws: ws?.id };
    if (`${prev.key}:${prev.ws ?? ''}` === here || prev.key === 'overview')
      return;
    if (!ALL_KEYS.includes(prev.key)) return;
    if (altitude(prev.key) === 'needs' && !prev.ws) return;
    setMemory((old) => {
      const all = old ?? recall(userId, ALL_KEYS);
      return {
        ...all,
        recents: [
          prev,
          ...all.recents.filter((r) => r.key !== prev.key || r.ws !== prev.ws),
        ].slice(0, 6),
      };
    });
  }, [here, key, ws?.id, userId, ALL_KEYS, altitude]);

  const [pins, setPins] = useState<readonly string[]>(() =>
    boot.prefs.pins.filter((id) => byId.has(id)),
  );
  const [slots, setSlots] = useState<readonly string[]>(() =>
    [
      ...new Set([
        ...boot.prefs.slots.filter((id) => byId.has(id)),
        /* An own workspace that is suspended is still one's own: it is shown, and says why it cannot be opened. */
        ...listed.filter((w) => !plan.whole || !w.status).map((w) => w.id),
      ]),
    ].slice(0, DECK_SIZE),
  );
  const [used, setUsed] = useState<readonly string[]>([]);
  /* A workspace from outside the deck takes the slot nobody has used longest. No other card moves. */
  if (ws && used[0] !== ws.id) {
    setUsed([ws.id, ...used.filter((id) => id !== ws.id)].slice(0, 12));
    if (!slots.includes(ws.id)) {
      const free = [...slots]
        .filter((id) => !pins.includes(id))
        .sort(
          (a, b) =>
            (used.indexOf(b) + 1 || 99) - (used.indexOf(a) + 1 || 99) ||
            slots.indexOf(b) - slots.indexOf(a),
        )[0];
      setSlots(
        slots.length < DECK_SIZE
          ? [...slots, ws.id]
          : slots.map((id) => (id === free ? ws.id : id)),
      );
    }
  }
  const deck = useMemo(
    () => slots.flatMap((id) => byId.get(id) ?? []),
    [slots, byId],
  );
  const togglePin = useCallback(
    (id: string) => {
      const on = !pins.includes(id);
      setPins(
        on
          ? [...pins, id].slice(-(DECK_SIZE - 1))
          : pins.filter((p) => p !== id),
      );
      if (on && !slots.includes(id)) {
        const free = [...slots]
          .reverse()
          .find((s) => !pins.includes(s) && s !== ws?.id);
        setSlots(
          slots.length < DECK_SIZE
            ? [...slots, id]
            : slots.map((s) => (s === free ? id : s)),
        );
      }
    },
    [pins, slots, ws?.id],
  );
  const [rail, setRail] = useState(boot.prefs.rail);
  const saved = useRef(serializePrefs(boot.prefs));
  useEffect(() => {
    const next = serializePrefs({ rail, slots: [...slots], pins: [...pins] });
    if (next === saved.current) return;
    saved.current = next;
    document.cookie = `${prefsCookie(userId)}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, [userId, rail, slots, pins]);

  /* -------------------------------------------------- panels, account */

  const [help, setHelp] = useState(false);
  const [account, setAccount] = useState(false);
  const [hinting, setHinting] = useState(false);

  const [signing, setSigning] = useState<'no' | 'busy' | 'failed'>('no');
  const signOut = useCallback(() => {
    if (signing === 'busy') return;
    const run = () => {
      setSigning('busy');
      port.signOut().then(
        (done) => {
          if (!done) return setSigning('failed');
          setMemory({ recents: [], single });
          remember(userId, { recents: [], single });
          router.replace('/login');
        },
        () => setSigning('failed'),
      );
    };
    void beforeSignOut().then((standing) =>
      standing ? setLeaving({ run, signOut: standing }) : run(),
    );
  }, [signing, setLeaving, port, userId, single, router]);

  /* -------------------------------------------------- keys */

  const goLetter = useCallback(
    (next: DeckKey) =>
      visit({ key: next, ws: altitude(next) === 'never' ? undefined : ws?.id }),
    [visit, ws?.id, altitude],
  );
  /** Previous / next card in the deck, same page. */
  const step = useCallback(
    (by: 1 | -1) => {
      const open = plan.whole ? deck : deck.filter((w) => !w.status);
      if (!ws || open.length < 2) return;
      const i = open.findIndex((w) => w.id === ws.id);
      visit(inWorkspace(open[(i + by + open.length) % open.length]!.id));
    },
    [visit, inWorkspace, deck, ws, plan.whole],
  );

  const timer = useRef<number | null>(null);
  const stop = useCallback(() => {
    if (timer.current === null) return;
    window.clearTimeout(timer.current);
    timer.current = null;
    setHinting(false);
  }, []);
  useEffect(() => {
    window.addEventListener('blur', stop);
    window.addEventListener('pointerdown', stop, true);
    return () => {
      stop();
      window.removeEventListener('blur', stop);
      window.removeEventListener('pointerdown', stop, true);
    };
  }, [stop, place, single]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented)
        return stop();
      const mod = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
      if (mod && e.code === 'KeyK') {
        if (!command && !help && layerOpen()) return stop();
        e.preventDefault();
        stop();
        setCommand((o) => !o);
        return;
      }
      if (mod && e.code === 'KeyB') {
        /* In an editor this is Bold, and stays so. */
        if (typing(e.target) || layerOpen()) return stop();
        stop();
        e.preventDefault();
        setRail((o) => !o);
        return;
      }
      if (!single || e.metaKey || e.ctrlKey || e.altKey) return stop();
      if (typing(e.target) || layerOpen()) return stop();
      if (timer.current !== null) {
        const next =
          !e.shiftKey &&
          ALL_KEYS.find((k) => e.code === `Key${plan.letters[k]}`);
        if (e.key !== 'Shift') stop();
        if (next) {
          e.preventDefault();
          goLetter(next);
        }
        return;
      }
      if (
        e.key === '?' ||
        e.key === '؟' ||
        (e.code === 'KeyH' && !e.shiftKey)
      ) {
        e.preventDefault();
        setHelp(true);
      } else if (e.shiftKey) return;
      else if (e.code === 'KeyG') {
        e.preventDefault();
        setHinting(true);
        timer.current = window.setTimeout(stop, SEQUENCE_MS);
      } else if (e.key === '/' || e.code === 'Slash') {
        e.preventDefault();
        setCommand(true);
      } else if (!several) return;
      else if (e.code === 'KeyW') {
        e.preventDefault();
        setSelecting({});
      } else if (e.code === 'BracketLeft') step(-1);
      else if (e.code === 'BracketRight') step(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [single, goLetter, step, command, help, stop, several, plan, ALL_KEYS]);

  return {
    c,
    plan,
    several,
    locale,
    dir,
    port,
    profile: boot.profile,
    ...news,
    lastUsed: used[0],
    key,
    ws,
    scope,
    switching,
    shownWs,
    committedKey: committed.key,
    pending,
    workspaces,
    byId,
    total,
    unreadable: boot.workspaces === null,
    learn,
    deck,
    pins,
    togglePin,
    href,
    visit,
    push,
    reload,
    guard,
    inWorkspace,
    step,
    swap,
    stay,
    arrival: came.by,
    selecting,
    setSelecting,
    leaving,
    setLeaving,
    notice,
    setNotice,
    recents,
    /** What an address without a workspace asked its page to open with. */
    wanted: committed.keep,
    command,
    setCommand,
    help,
    setHelp,
    inbox,
    setInbox,
    account,
    setAccount,
    rail,
    setRail,
    single,
    setSingle,
    hinting,
    signing,
    signOut,
  };
}
export type Deck = ReturnType<typeof useDeck>;
