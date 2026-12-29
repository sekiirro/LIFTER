'use client';

/* Workout program discovery. One question, one set of conditions, one program on the stage. */
import { Plus, Search, X } from 'lucide-react';
import { AlertDialog, Dialog } from 'radix-ui';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { EXERCISES, INDEX } from '../../workout-lab/data/library';
import { useDeckContext } from '../../po/deck/context';
import { DeckDialog, Kbd } from '../../po/deck/shared';
import { keptFor, readNote, writeNote } from '../../../lib/device/kept';
import type { Api } from './api';
import { Assign } from './Assign';
import { Share } from './Share';
import { shareWords } from './share-words';
import { wordsOf } from './words';
import type { Ex, Locale, Rec } from './program';
import { Ask } from './Ask';
import {
  condsFrom,
  drawn,
  keyOf,
  lexiconOf,
  merge,
  read,
  unripe,
  type Cond,
} from './conds';
import { Air, BACK_AT, Figure, Print, W, calm } from './Body';
import { factsOf, type Fact } from './facts';
import './discover.css';
import { answer, gaps, relax, sum, type Found } from './rank';
import { condText, gapText, num, part, sayOf, type Say } from './say';
import { Num, Stage, valuesOf, type Does } from './Stage';

/** The page's own mark: a week with its rests, one session standing out. */
function Sign() {
  const up = [22, 16, 0, 26, 19, 0, 12];
  return (
    <svg viewBox="0 0 56 56" width="56" height="56" aria-hidden>
      {up.map((h, i) => (
        <rect
          key={i}
          x={9.5 + i * 5.5}
          y={h ? 41 - h : 38}
          width="3.5"
          height={h || 3}
          rx={1.5}
          fill="currentColor"
          opacity={i === 3 ? 1 : h ? 0.62 : 0.4}
        />
      ))}
    </svg>
  );
}
type Note = { text: string; bad?: boolean; undo?: () => void } | null;
const OURS = ['c', 'q', 'selected', 'with', 'day'];
const KEPT = 'lifter.wt.place';
const ROW = 78,
  PAGE = 60;
const store = {
  get: (k: string, where: Storage) => {
    try {
      return where.getItem(k);
    } catch {
      return null;
    }
  },
  drop: (k: string, where: Storage) => {
    try {
      where.removeItem(k);
    } catch {
      /* private window */
    }
  },
  set: (k: string, v: string, where: Storage) => {
    try {
      where.setItem(k, v);
    } catch {
      /* private window */
    }
  },
};
/** How much room there is, whatever the shell leaves of the window. */
function useRoom(root: React.RefObject<HTMLElement | null>) {
  const [wide, set] = useState(1600);
  useLayoutEffect(() => {
    const el = root.current!;
    const on = () => set(el.clientWidth);
    on();
    const watch = new ResizeObserver(on);
    watch.observe(el);
    return () => watch.disconnect();
  }, [root]);
  return wide;
}

/** A few programs are worked out at once. A great many are worked out in short turns, so the page never stands still. */
function useFacts(records: Rec[] | null, l: Locale): [Fact[], boolean] {
  const now = useMemo(
    () => (records && records.length <= 200 ? factsOf(records, l) : null),
    [records, l],
  );
  const [slow, setSlow] = useState<{
    of: Rec[];
    l: Locale;
    facts: Fact[];
  } | null>(null);
  useEffect(() => {
    if (!records || now) return;
    let at = 0,
      id: ReturnType<typeof setTimeout>;
    const facts: Fact[] = [];
    const turn = () => {
      const end = performance.now() + 9;
      while (at < records.length && performance.now() < end)
        facts.push(...factsOf(records.slice(at, ++at), l));
      if (at < records.length) id = setTimeout(turn);
      else setSlow({ of: records, l, facts });
    };
    id = setTimeout(turn);
    return () => clearTimeout(id);
  }, [records, now, l]);
  const done = slow && slow.of === records && slow.l === l;
  return [now ?? (done ? slow.facts : NONE), Boolean(now || done)];
}
const NONE: Fact[] = [];
type Kept = { search: string; top: number };
type Place = {
  conds: readonly Cond[];
  text: string;
  chosen: string | null;
  withId: string | null;
  day: number | null;
};
const addressOf = (p: Place): [string, string | null][] => [
  ['c', p.conds.length ? JSON.stringify(p.conds) : null],
  ['q', p.text.trim() || null],
  ['selected', p.chosen],
  ['with', p.withId],
  ['day', p.day === null ? null : String(p.day)],
];

export function Discover({
  records,
  failed,
  now,
  locale: l,
  links,
  api,
  retry,
  said,
  unread = 0,
  sendFrom,
  person = '',
  gym = '',
}: {
  /** null while they are on their way. */ records: Rec[] | null;
  failed?: boolean;
  now: number;
  locale: Locale;
  links: {
    fresh: string;
    /** What was sent to other workspaces. Only the platform owner has it. */
    sent?: string;
    one: (id: string) => string;
    draft: (client: string, draft: string) => string;
  };
  api: Api;
  retry: () => void;
  said?: string;
  /** Saved, and in a form this version cannot open. */ unread?: number;
  /** The workspace whose templates may be sent to others. Only the platform owner sends. */ sendFrom?: string;
  /** Who is signed in, and where: their last searches are kept for them alone. Without a person nothing is kept. */
  person?: string;
  gym?: string;
}) {
  const recent = `program-searches:${gym}`;
  const t = sayOf(l),
    w = wordsOf(l);
  const [all, indexed] = useFacts(records, l);
  const people = useMemo(
    () => [...new Set((records ?? []).flatMap((r) => r.by ?? []))].sort(),
    [records],
  );
  const lex = useMemo(
    () =>
      lexiconOf(
        people,
        (records ?? []).map((r) => r.title),
      ),
    [people, records],
  );
  const [conds, setConds] = useState<Cond[]>([]);
  const [text, setText] = useState('');
  /** null: the first one, whichever it is. */
  const [chosen, setChosen] = useState<string | null>(null);
  const [withId, setWithId] = useState<string | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const [preview, setPreview] = useState<Cond | null>(null);
  const [point, setPoint] = useState<string | null>(null);
  const [filter, setFilter] = useState(false);
  const [keys, setKeys] = useState(false);
  const [naming, setNaming] = useState(false);
  const [recents, setRecents] = useState<string[]>([]);
  const [assign, setAssign] = useState<Fact | null>(null);
  const [sending, setSending] = useState<Fact | null>(null);
  const [removing, setRemoving] = useState<Fact | null>(null);
  const [replacing, setReplacing] = useState<{ f: Fact; x: Ex } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(said ? { text: said } : null);
  const shell = useDeckContext();
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLElement>(null);
  const wide = useRoom(root),
    stacked = wide < 900,
    small = wide < 600;
  const list = useRef<HTMLDivElement>(null);
  const known = useRef(false);

  /* ---- the address is the state: a reload, Back and the way home from the editor all land here ---- */
  const readAddress = useCallback((search: string) => {
    const q = new URLSearchParams(search);
    setConds(condsFrom(q.get('c')));
    setText((q.get('q') ?? '').slice(0, 200));
    setChosen(q.get('selected'));
    setWithId(q.get('with'));
    const d = q.get('day');
    setDay(d !== null && /^\d{1,2}$/.test(d) ? Number(d) : null);
  }, []);
  const scrolled = useRef(0);
  const keptAt = useRef<{ it: Kept | null } | null>(null);
  const place = useRef<Place>({ conds, text, chosen, withId, day });
  useEffect(() => {
    place.current = { conds, text, chosen, withId, day };
  });
  useLayoutEffect(() => {
    const here = new URLSearchParams(window.location.search);
    /* Read once: a page that is mounted twice still finds it. */
    keptAt.current ??= {
      it: JSON.parse(store.get(KEPT, sessionStorage) ?? 'null') as Kept | null,
    };
    const kept = keptAt.current.it;
    store.drop(KEPT, sessionStorage);
    let use = window.location.search;
    if (
      kept &&
      new URLSearchParams(kept.search).get('workspace') ===
        here.get('workspace') &&
      OURS.every((k) => k === 'selected' || !here.has(k))
    ) {
      const was = new URLSearchParams(kept.search);
      const now = here.get('selected');
      if (now) was.set('selected', now);
      use = `?${was}`;
    }
    readAddress(use);
    /* Back in the browser: the address is the place already, and only the row it stood at is missing. */
    scrolled.current =
      kept && (use !== window.location.search || kept.search === use)
        ? kept.top
        : 0;
    keptFor(person);
    setRecents(JSON.parse(readNote(person, recent) ?? '[]') as string[]);
    known.current = true;
    root.current!.dataset.ready = '';
    const back = () => readAddress(window.location.search);
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [readAddress, person, recent]);
  useEffect(() => {
    if (!known.current) return;
    const at = setTimeout(() => {
      const url = new URL(window.location.href);
      for (const [k, v] of addressOf({ conds, text, chosen, withId, day }))
        if (v) url.searchParams.set(k, v);
        else url.searchParams.delete(k);
      if (url.href !== window.location.href)
        window.history.replaceState(window.history.state, '', url);
    }, 160);
    return () => clearTimeout(at);
  }, [conds, text, chosen, withId, day]);
  const leave = useCallback(() => {
    /* The address follows a moment later than the page: what is kept is written from the page itself. */
    const q = new URLSearchParams(window.location.search);
    for (const [k, v] of addressOf(place.current))
      if (v) q.set(k, v);
      else q.delete(k);
    store.set(
      KEPT,
      JSON.stringify({
        search: `?${q}`,
        top: list.current?.scrollTop ?? 0,
      }),
      sessionStorage,
    );
  }, []);

  /* ---- the question ---- */
  /* While someone writes, the answer waits for a breath. What is chosen or kept is answered at once. */
  const [slow, setSlow] = useState('');
  useEffect(() => {
    const at = setTimeout(() => setSlow(text), text.trim() ? 170 : 0);
    return () => clearTimeout(at);
  }, [text]);
  const live = useMemo(() => {
    const half = unripe(slow, lex);
    const said = half ? slow.slice(0, -half.length) : slow;
    return said.trim() ? merge(conds, read(said, lex).conds) : conds;
  }, [conds, slow, lex]);
  const { found, unsaid, order } = useMemo(
    () => answer(all, live),
    [all, live],
  );
  const ways = useMemo(
    () =>
      found.length || !live.length
        ? []
        : relax(
            all,
            live.filter((c) => !unsaid.has(keyOf(c))),
          ),
    [found, live, all, unsaid],
  );
  const full = useMemo(() => {
    const top = all
      .flatMap((f) => [...f.muscles.values()].map((m) => m.sets))
      .sort((a, b) => a - b);
    return Math.max(
      10,
      Math.min(24, Math.round(top[Math.floor(top.length * 0.95)] ?? 16)),
    );
  }, [all]);
  const base = withId ? (all.find((f) => f.p.id === withId) ?? null) : null;
  const f = found.find((x) => x.f.p.id === chosen)?.f ?? found[0]?.f ?? null;
  const at = f ? found.findIndex((x) => x.f === f) : -1;
  /* Looked at in passing: a pointer that rests, a row that has the focus, a finger that stays. The chosen one comes back. */
  const [glance, setGlance] = useState<string | null>(null);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Whether one is being looked at now: the next one then answers sooner, and a quick sweep over the list shows none. */
  const looking = useRef(false);
  const look = useCallback((id: string | null, after: number | 'rest' = 0) => {
    clearTimeout(waiting.current);
    waiting.current = setTimeout(
      () => {
        looking.current = id !== null;
        setGlance(id);
      },
      after === 'rest' ? (looking.current ? 130 : 300) : after,
    );
  }, []);
  useEffect(() => () => clearTimeout(waiting.current), []);
  const looked =
    glance && day === null && !naming && !text && glance !== f?.p.id
      ? (found.find((x) => x.f.p.id === glance)?.f ?? null)
      : null;
  const before = useRef<Cond[][]>([]);
  /* A new question has a new answer: the best one is on the stage, whatever was there before. */
  const anew = useCallback(() => {
    if (!withId) setChosen(null);
    setDay(null);
  }, [withId]);
  const change = useCallback(
    (next: Cond[]) => {
      before.current = [...before.current.slice(-20), conds];
      setConds(next);
      anew();
    },
    [conds, anew],
  );
  const write = useCallback(
    (s: string) => {
      setText(s);
      if (s.trim()) anew();
    },
    [anew],
  );
  const undo = () => {
    const was = before.current.pop();
    if (!was) return;
    setConds(was);
    anew();
  };
  const commit = useCallback(
    (s: string, more: Cond[] = []) => {
      const got = read(s, lex).conds;
      change(merge(merge(conds, got), more));
      setText('');
      const said = s.trim();
      if (got.length > 1 || said.length > 8)
        setRecents((r) => {
          const next = [said, ...r.filter((x) => x !== said)].slice(0, 5);
          writeNote(person, recent, JSON.stringify(next));
          return next;
        });
    },
    [lex, conds, change, person, recent],
  );
  const askFor = useCallback(
    (c: Cond, on: boolean) => {
      const out = conds.filter((x) => keyOf(x) !== keyOf(c));
      const i = conds.findIndex((x) => keyOf(x) === keyOf(c));
      if (on) out.splice(i < 0 ? out.length : i, 0, c);
      change(out);
    },
    [conds, change],
  );
  const clear = () => {
    if (!conds.length && !text) return;
    change([]);
    setText('');
    setNote({ text: t.clear, undo });
  };

  /* ---- choosing ---- */
  const choose = useCallback((id: string | null, hand = false) => {
    clearTimeout(waiting.current);
    looking.current = false;
    setGlance(null);
    setChosen(id);
    setDay(null);
    setNaming(false);
    if (hand && root.current?.dataset.size === 'stacked')
      root.current?.querySelector('.wd-stage')?.scrollIntoView({
        block: 'start',
        behavior: calm() ? 'auto' : 'smooth',
      });
  }, []);
  const walk = (by: number) => {
    if (!found.length) return;
    const n = Math.max(0, Math.min(found.length - 1, at + by));
    choose(found[n]!.f.p.id);
    const row = list.current?.querySelector<HTMLElement>(`[data-n="${n}"]`);
    /* Who stands in the list walks with it: one place is marked, not two. */
    if (row && list.current?.contains(document.activeElement))
      (row.matches('button')
        ? row
        : row.querySelector<HTMLElement>('button')
      )?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest' });
  };
  const compare = () => {
    if (withId) {
      setWithId(null);
      return;
    }
    if (f) {
      setWithId(f.p.id);
      setChosen(f.p.id);
      setDay(null);
    }
  };
  const does: Does = {
    assign: setAssign,
    ...(sendFrom ? { send: setSending } : {}),
    remove: setRemoving,
    leave,
    compare,
    swap: () => {
      if (!f || !base) return;
      setWithId(f.p.id);
      setChosen(base.p.id);
    },
    edit: links.one,
    replace: (f, x) => setReplacing({ f, x }),
    async duplicate(f) {
      const id = await api.duplicate(f.p.id, w.copyOf(f.p.title));
      if (!id) return setNote({ text: w.failedCopy, bad: true });
      setNote({ text: w.copied });
      choose(id);
    },
    async rename(f, title) {
      const r = await api.rename(f.p.id, title);
      if (r !== 'ok') return r === 'stale' ? w.stale : w.failedName;
      setNote({ text: w.renamed });
      setChosen(f.p.id);
      return null;
    },
  };
  useEffect(() => {
    if (!note) return;
    const at = setTimeout(
      () => setNote(null),
      note.bad || note.undo ? 7000 : 3600,
    );
    return () => clearTimeout(at);
  }, [note]);
  useLayoutEffect(() => {
    if (all.length && scrolled.current && list.current) {
      list.current.scrollTop = scrolled.current;
      scrolled.current = 0;
    }
  }, [all]);

  /* ---- the keyboard: places on it, not letters, so an Arabic layout works too ---- */
  const go = (sel: string) => {
    const el = root.current?.querySelector<HTMLElement>(sel);
    el?.click();
    return !!el;
  };
  useKeys(
    (code, e) => {
      if ((code === 'KeyH' && !e.shiftKey) || e.key === '؟' || e.key === '?')
        return (setKeys(true), true);
      if (code === 'Slash') {
        if (e.shiftKey) setKeys(true);
        else input.current?.focus();
        return true;
      }
      if (e.shiftKey) return false;
      /* A key works on the chosen program, never on one that is only looked at: the chosen one is back before it acts. */
      if (looked && ['KeyE', 'KeyA', 'KeyD', 'KeyR'].includes(code)) {
        clearTimeout(waiting.current);
        looking.current = false;
        flushSync(() => setGlance(null));
      }
      switch (code) {
        case 'KeyJ':
          return (walk(1), true);
        case 'KeyK':
          return (walk(-1), true);
        case 'KeyF':
          return (setFilter(true), true);
        case 'KeyB': {
          const el = root.current?.querySelector<HTMLElement>('.wd-spot');
          el?.focus();
          return !!el;
        }
        case 'KeyT':
          return go('[data-turn]');
        case 'KeyC':
          return f ? (compare(), true) : false;
        case 'KeyE':
          return f ? go('[data-edit]') : false;
        case 'KeyA':
          return f ? go('[data-assign]') : false;
        case 'KeyD':
          return f && !base ? (void does.duplicate(f), true) : false;
        case 'KeyR':
          return f && !base ? (setNaming(true), true) : false;
        case 'KeyN':
          return go('[data-new]');
        case 'KeyZ':
          return (undo(), true);
        case 'Digit0':
          return (clear(), true);
        default:
          return false;
      }
    },
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
      const el = (
        e.target instanceof HTMLElement ? e.target : document.body
      ) as HTMLElement;
      if (el.matches('input, textarea, select, [contenteditable=true]'))
        return false;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const by = e.key === 'ArrowDown' ? 1 : -1;
        if (el.matches('.wd-spot')) {
          const same = [
            ...root.current!.querySelectorAll<HTMLElement>('.wd-spot'),
          ];
          same[(same.indexOf(el) + by + same.length) % same.length]?.focus();
          return true;
        }
        return (walk(by), true);
      }
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && f && !base) {
        const train = f.p.days.flatMap((x, i) => (x.rest ? [] : [i]));
        if (!train.length) return false;
        const by = (e.key === 'ArrowRight') === (l === 'en') ? 1 : -1;
        const i =
          day === null
            ? by > 0
              ? 0
              : train.length - 1
            : train.indexOf(day) + by;
        setDay(train[i] ?? null);
        return true;
      }
      if (e.key === 'Escape') {
        if (day !== null) return (setDay(null), true);
        if (withId) return (setWithId(null), true);
        if (el.matches('.wd-spot')) return (el.blur(), true);
      }
      return false;
    },
  );

  const showConds = useMemo(
    () => (preview ? merge(live, [preview]) : live),
    [preview, live],
  );
  const asked = useMemo(
    () => new Set(live.flatMap((c) => (c.k === 'muscle' ? drawn(c.m) : []))),
    [live],
  );
  const relaxTo = useCallback(
    (key: string, to: Cond | null) => {
      const next = live.flatMap((c) =>
        keyOf(c) === key ? (to ? [to] : []) : [c],
      );
      setText('');
      change(next);
    },
    [live, change],
  );
  const why = (
    <>
      <i aria-hidden />
      <span data-tip={t.key}>{t.scale(full)}</span>
    </>
  );
  const head = (
    <header className="wd-top">
      <span className="wd-sign">
        <Sign />
      </span>
      <div>
        <h1>{t.title}</h1>
        {(all.length > 0 || unread > 0) && (
          <p>
            {all.length > 0 && t.found(all.length)}
            {unread > 0 && (
              <span className="wd-unread">{w.unread(unread)}</span>
            )}
          </p>
        )}
      </div>
      {links.sent && (
        <Link className="wd-sent" href={links.sent} onClick={leave}>
          {shareWords(l).shared}
        </Link>
      )}
      {(all.length > 0 || small) && (
        <Link
          className="wd-new"
          href={links.fresh}
          data-new
          data-tip={t.fresh}
          data-tip-key="N"
          aria-label={t.fresh}
          onClick={leave}
        >
          <Plus size={18} aria-hidden />
          <span>{t.fresh}</span>
        </Link>
      )}
    </header>
  );

  const wait = (!records || !indexed) && !failed;
  return (
    <main
      className="wd"
      ref={root}
      onPointerOver={(e) => {
        /* The Deck shows these itself. In the other portals the browser does. */
        if (shell) return;
        const el = (e.target as Element).closest<HTMLElement>('[data-tip]');
        if (el && !el.title) el.title = el.dataset.tip!;
      }}
      data-size={stacked ? 'stacked' : wide < 1240 ? 'mid' : undefined}
    >
      {head}
      {wait || failed || !all.length ? (
        <Bare asked={new Set()} wait={wait} small={small} full={full}>
          {wait ? (
            <p role="status">{t.loading}</p>
          ) : (
            <>
              <h2>{failed ? w.failTitle : w.firstTitle}</h2>
              <p>{failed ? w.failSay : w.firstSay}</p>
              {failed ? (
                <button type="button" className="wd-main" onClick={retry}>
                  {w.again}
                </button>
              ) : (
                <Link
                  className="wd-main"
                  href={links.fresh}
                  data-new={small ? undefined : ''}
                  onClick={leave}
                >
                  <Plus size={18} aria-hidden />
                  {t.fresh}
                </Link>
              )}
            </>
          )}
        </Bare>
      ) : (
        <div className="wd-room">
          <Ask
            {...{
              l,
              t,
              text,
              setText: write,
              conds,
              live,
              unsaid,
              change,
              commit,
              all,
              lex,
              recents,
              input,
              filter,
              setFilter,
              people,
            }}
            left={found.length}
            forget={() => (setRecents([]), writeNote(person, recent, '[]'))}
            onPreview={setPreview}
            onOpen={(id) => {
              if (!found.some((x) => x.f.p.id === id)) change([]);
              setText('');
              /* After the question has changed, or the first one would be shown. */
              setTimeout(() => choose(id));
            }}
          />
          {stacked && found.length > 1 && (
            <Quick
              {...{ found, l, t, full, live, asked, look }}
              on={f?.p.id ?? null}
              choose={choose}
            />
          )}
          <div className="wd-both">
            <List
              {...{ found, l, t, full }}
              small={stacked}
              all={all.length}
              on={f?.p.id ?? null}
              base={base}
              live={live}
              order={order}
              box={list}
              choose={choose}
              ways={ways}
              relaxTo={relaxTo}
              asked={asked}
              look={look}
            />
            {f ? (
              <Stage
                {...{
                  f: looked ?? f,
                  base,
                  day,
                  setDay,
                  full,
                  l,
                  t,
                  now,
                  does,
                  point,
                  setPoint,
                  why,
                  naming,
                  setNaming,
                  small,
                  stacked,
                }}
                conds={showConds}
                fresh={!!base && base === (looked ?? f)}
                glance={!!looked}
                ask={askFor}
              />
            ) : (
              <Bare
                asked={
                  new Set(
                    showConds.flatMap((c) =>
                      c.k === 'muscle' ? drawn(c.m) : [],
                    ),
                  )
                }
                small={small}
                full={full}
              />
            )}
          </div>
        </div>
      )}

      {assign && (
        <Assign
          p={assign.p}
          l={l}
          t={w}
          api={api}
          draftHref={links.draft}
          onLeave={leave}
          onClose={() => setAssign(null)}
        />
      )}
      {sending && sendFrom && (
        <Share
          workspaceId={sendFrom}
          template={sending.p.id}
          name={sending.p.title}
          l={l}
          close={w.close}
          onLeave={leave}
          onClose={() => setSending(null)}
        />
      )}
      {replacing && (
        <Replace
          {...replacing}
          l={l}
          t={t}
          w={w}
          onClose={() => setReplacing(null)}
          onEdit={links.one(replacing.f.p.id)}
          leave={leave}
          onPick={async (id) => {
            const r = await api.replace(replacing.f.p.id, replacing.x.key, id);
            if (r === 'ok') {
              setReplacing(null);
              setNote({ text: t.replaced });
              setChosen(replacing.f.p.id);
              return true;
            }
            return false;
          }}
        />
      )}
      <AlertDialog.Root
        open={!!removing}
        onOpenChange={(o) => !o && !busy && setRemoving(null)}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="sp-veil" />
          <AlertDialog.Content
            className="sp-window sp-small"
            lang={l}
            dir={l === 'ar' ? 'rtl' : 'ltr'}
          >
            <AlertDialog.Title>
              <bdi>{removing ? w.removeTitle(removing.p.title) : ''}</bdi>
            </AlertDialog.Title>
            <AlertDialog.Description>{w.removeSay}</AlertDialog.Description>
            <div className="sp-window-do">
              <AlertDialog.Cancel className="sp-soft" disabled={busy}>
                {w.keep}
              </AlertDialog.Cancel>
              <button
                type="button"
                className="sp-danger"
                disabled={busy}
                onClick={async () => {
                  if (!removing) return;
                  setBusy(true);
                  const next =
                    found[at + 1]?.f.p.id ?? found[at - 1]?.f.p.id ?? null;
                  const ok = await api.remove(removing.p.id);
                  setBusy(false);
                  setRemoving(null);
                  if (withId === removing.p.id) setWithId(null);
                  if (ok) setChosen(next);
                  setNote(
                    ok
                      ? { text: w.removed }
                      : { text: w.failedRemove, bad: true },
                  );
                }}
              >
                {w.remove}
              </button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
      <Keys open={keys} onClose={() => setKeys(false)} l={l} t={t} w={w} />
      <p className="wd-note" role="status" data-bad={note?.bad || undefined}>
        {note && (
          <span key={note.text}>
            {note.text}
            {note.undo && (
              <button
                type="button"
                onClick={() => (note.undo!(), setNote(null))}
              >
                {t.undo}
              </button>
            )}
          </span>
        )}
      </p>
      <span className="sr-only" aria-live="polite">
        {f && t.selected(f.p.title, at + 1, found.length)}
      </span>
    </main>
  );
}

/* ---------------------------------------------------------------- the list */
const List = memo(function List({
  found,
  all,
  on,
  base,
  live,
  order,
  l,
  t,
  full,
  small,
  box,
  choose,
  ways,
  relaxTo,
  asked,
  look,
}: {
  asked: ReadonlySet<string>;
  look: (id: string | null, after?: number | 'rest') => void;
  found: readonly Found[];
  all: number;
  on: string | null;
  base: Fact | null;
  live: readonly Cond[];
  order: string;
  l: Locale;
  t: Say;
  full: number;
  small: boolean;
  box: React.RefObject<HTMLDivElement | null>;
  choose: (id: string, hand?: boolean) => void;
  ways: ReturnType<typeof relax>;
  relaxTo: (key: string, to: Cond | null) => void;
}) {
  const [limit, setLimit] = useState(PAGE);
  const rows = useRef<HTMLOListElement>(null);
  /** The row the pointer is on. After the first one the others answer sooner. */
  const over = useRef<string | null>(null);
  /* Who moved, moves: each row goes from where it was to where it is, and only the ones that are seen. */
  const was = useRef(new Map<string, number>());
  const ids = found.map((x) => x.f.p.id).join();
  useLayoutEffect(() => {
    const now = new Map<string, number>();
    found.slice(0, limit).forEach((x, i) => now.set(x.f.p.id, i));
    const old = was.current;
    was.current = now;
    if (!old.size || calm() || !rows.current) return;
    const top = Math.floor((small ? 0 : (box.current?.scrollTop ?? 0)) / ROW);
    rows.current.querySelectorAll<HTMLElement>('.wd-row').forEach((el, i) => {
      if (i < top - 1 || i > top + 12) return;
      const from = old.get(el.dataset.id!);
      const press = el.firstElementChild as HTMLElement;
      /* A long way is not travelled across the others: it leaves there and is here. */
      if (from === undefined || Math.abs(from - i) > 2)
        press.animate([{ opacity: 0.3 }, { opacity: 1 }], {
          duration: 180,
          easing: 'ease-out',
        });
      else if (from !== i)
        press.animate(
          [
            {
              transform: `translateY(${(from - i) * ROW}px)`,
            },
            { transform: 'none' },
          ],
          { duration: 420, easing: 'cubic-bezier(0.32,0.72,0,1)' },
        );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new order moves anything
  }, [ids]);
  const at = found.findIndex((x) => x.f.p.id === on);
  const muscles = live.filter((c) => c.k === 'muscle').slice(0, 3);
  return (
    <section
      className="wd-list"
      aria-label={t.list}
      data-none={!found.length || undefined}
    >
      <header>
        <h2>
          <Num>{live.length ? t.of(found.length, all) : t.found(all)}</Num>
        </h2>
        {found.length > 1 && (
          <p
            data-tip={
              order === 'match'
                ? t.why.match +
                  (live.some((c) => c.k === 'order') ? t.why.plus : '')
                : undefined
            }
          >
            {t.order[order as keyof Say['order']]}
          </p>
        )}
      </header>
      {found.length ? (
        <div
          ref={box}
          className="wd-scroll"
          onScroll={(e) => {
            /* The rows went on under a pointer that did not: nothing is being looked at. */
            if (over.current) {
              over.current = null;
              look(null);
            }
            const el = e.currentTarget;
            if (
              limit < found.length &&
              el.scrollTop + el.clientHeight > el.scrollHeight - 600
            )
              setLimit((n) => n + PAGE);
          }}
        >
          <ol
            ref={rows}
            style={{ '--on': at } as CSSProperties}
            onPointerLeave={() => {
              over.current = null;
              look(null, 110);
            }}
          >
            <span
              className="wd-on"
              aria-hidden
              data-hide={at < 0 || undefined}
            />
            {found.slice(0, limit).map(({ f }, i) => {
              const lit = f.p.id === on;
              const far = base && base !== f ? gaps(base, f, live) : null;
              return (
                <li
                  key={f.p.id}
                  className="wd-row"
                  data-id={f.p.id}
                  data-n={i}
                  data-on={lit || undefined}
                  data-base={base === f || undefined}
                >
                  <button
                    type="button"
                    aria-current={lit || undefined}
                    onClick={() => choose(f.p.id, true)}
                    onPointerMove={(e) => {
                      /* Only a pointer that moves is looking: a list that scrolls under it is not. */
                      if (
                        e.pointerType !== 'mouse' ||
                        small ||
                        over.current === f.p.id ||
                        !(e.movementX || e.movementY)
                      )
                        return;
                      look(f.p.id, 'rest');
                      over.current = f.p.id;
                    }}
                    onFocus={(e) =>
                      e.currentTarget.matches(':focus-visible') && look(f.p.id)
                    }
                    onBlur={() => look(null, 60)}
                  >
                    <Print values={valuesCache(f)} full={full} asked={asked} />
                    <span>
                      <span className="wd-title">
                        <bdi>{f.p.title}</bdi>
                      </span>
                      <small>
                        {base === f && (
                          <span className="wd-role">{t.reference}</span>
                        )}
                        {far ? (
                          far.length ? (
                            far
                              .slice(0, 2)
                              .map((g) => (
                                <span key={g.m}>{gapText(g, l)}</span>
                              ))
                          ) : (
                            t.same
                          )
                        ) : (
                          <>
                            {muscles.map((c) => (
                              <span key={c.m} data-key="">
                                {part(c.m, l)} <b>{num(sum(f, c.m).sets)}</b>
                              </span>
                            ))}
                            <span>
                              {f.days
                                ? condText(
                                    {
                                      k: 'days',
                                      v: { min: f.days, max: f.days },
                                    },
                                    l,
                                  )
                                : wordsOf(l).noDays}
                            </span>
                            {f.average > 0 && (
                              <span>
                                {live.some(
                                  (c) => c.k === 'time' && c.per === 'each',
                                )
                                  ? t.longestShort(f.longest)
                                  : t.minutes(f.average)}
                              </span>
                            )}
                            {f.p.days.some((d) =>
                              d.exs.some((e) => e.gone),
                            ) && <span data-warn="">{t.goneTitle}</span>}
                            {f.p.empty.length > 0 && (
                              <span data-warn="">
                                {t.empties(f.p.empty.length)}
                              </span>
                            )}
                          </>
                        )}
                      </small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          {small && limit < found.length && (
            <button
              type="button"
              className="wd-more"
              onClick={() => setLimit((n) => n + PAGE)}
            >
              {t.showMore}
            </button>
          )}
        </div>
      ) : (
        <div className="wd-nothing">
          <h3>{t.noneTitle}</h3>
          <p>{ways.length ? t.noneSay : t.noneOf}</p>
          <ul>
            {ways.map((r) => {
              const c = live.find((x) => keyOf(x) === r.key)!;
              return (
                <li key={`${r.key}.${r.to ? 'near' : 'out'}`}>
                  <button type="button" onClick={() => relaxTo(r.key, r.to)}>
                    <span>
                      {r.to
                        ? t.instead(condText(r.to, l))
                        : t.without(condText(c, l))}
                    </span>
                    <small>{t.found(r.count)}</small>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
});
const kept = new WeakMap<Fact, ReturnType<typeof valuesOf>>();
const valuesCache = (f: Fact) => {
  let v = kept.get(f);
  if (!v) kept.set(f, (v = valuesOf(f)));
  return v;
};

/** The page before anything is known: its name, and the unlit body. */
export function Waiting({ locale: l }: { locale: Locale }) {
  const t = sayOf(l);
  const root = useRef<HTMLElement>(null);
  const wide = useRoom(root);
  return (
    <main
      className="wd"
      ref={root}
      data-size={wide < 900 ? 'stacked' : wide < 1240 ? 'mid' : undefined}
    >
      <header className="wd-top">
        <span className="wd-sign">
          <Sign />
        </span>
        <div>
          <h1>{t.title}</h1>
        </div>
      </header>
      <Bare asked={new Set()} wait small={wide < 600} full={10}>
        <p role="status">{t.loading}</p>
      </Bare>
    </main>
  );
}
/** The room without a program: waiting, empty, or nothing that fits. */
function Bare({
  asked,
  wait,
  small,
  full,
  children,
}: {
  asked: ReadonlySet<string>;
  wait?: boolean;
  small: boolean;
  full: number;
  children?: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [[wide, tall], setSize] = useState([0, 0]);
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setSize([el.clientWidth, el.clientHeight]);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const k = Math.min(tall / 1010, wide / (small ? 700 : 1180));
  const none = useMemo(() => new Map<string, number>(), []);
  return (
    <section
      className="wd-stage wd-bare"
      data-wait={wait || undefined}
      data-words={children ? '' : undefined}
    >
      <Air body={wide ? [wide / 2, 470 * k, 680 * k, 560 * k] : null} />
      <div className="wd-scene" dir="ltr" ref={ref}>
        <div
          className="wd-cam"
          data-placed={wide ? '' : undefined}
          style={{
            transform: `translate3d(${wide / 2 - ((W + BACK_AT) / 2) * k}px, ${-118 * k}px, 0) scale(${k})`,
          }}
        >
          {(['front', 'back'] as const).map((v) => (
            <div
              key={v}
              className="wd-place"
              style={{
                transform: `translateX(${v === 'back' ? BACK_AT : 0}px)`,
              }}
            >
              <Figure view={v} values={none} full={full} asked={asked} />
            </div>
          ))}
        </div>
      </div>
      {children && <div className="wd-words">{children}</div>}
    </section>
  );
}

/** Without a list beside the stage, the best answers stand above it. */
function Quick({
  found,
  on,
  live,
  l,
  t,
  full,
  choose,
  asked,
  look,
}: {
  asked: ReadonlySet<string>;
  look: (id: string | null, after?: number | 'rest') => void;
  found: readonly Found[];
  on: string | null;
  live: readonly Cond[];
  l: Locale;
  t: Say;
  full: number;
  choose: (id: string) => void;
}) {
  const box = useRef<HTMLUListElement>(null);
  /* A finger that stays looks; when it lets go the chosen one is back. A short tap chooses. */
  const held = useRef(0);
  const off = () => {
    if (held.current) look(null);
  };
  const muscles = live.filter((c) => c.k === 'muscle').slice(0, 2);
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('[aria-current]');
    if (el && box.current)
      box.current.scrollTo({
        left: el.offsetLeft - (box.current.clientWidth - el.offsetWidth) / 2,
        behavior: calm() ? 'auto' : 'smooth',
      });
  }, [on]);
  return (
    <ul className="wd-quick" ref={box} aria-label={t.list}>
      {found.slice(0, 12).map(({ f }) => (
        <li key={f.p.id}>
          <button
            type="button"
            aria-current={f.p.id === on || undefined}
            onPointerDown={(e) => {
              held.current = e.pointerType === 'touch' ? e.timeStamp : 0;
              if (held.current) look(f.p.id, 260);
            }}
            onPointerUp={off}
            onPointerCancel={off}
            onContextMenu={(e) => held.current && e.preventDefault()}
            onClick={(e) => {
              if (held.current && e.timeStamp - held.current > 280) return;
              choose(f.p.id);
            }}
          >
            <Print values={valuesCache(f)} full={full} asked={asked} />
            <span>
              <bdi>{f.p.title}</bdi>
              <small>
                {muscles.length
                  ? muscles.map((c) => (
                      <span key={c.m}>
                        {part(c.m, l)} <b>{num(sum(f, c.m).sets)}</b>
                      </span>
                    ))
                  : condText({ k: 'days', v: { min: f.days, max: f.days } }, l)}
                <span>{t.minutes(f.average)}</span>
              </small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------- an exercise that is gone */
function Replace({
  f,
  x,
  l,
  t,
  w,
  onClose,
  onPick,
  onEdit,
  leave,
}: {
  f: Fact;
  x: Ex;
  l: Locale;
  t: Say;
  w: ReturnType<typeof wordsOf>;
  onClose: () => void;
  onPick: (id: string) => Promise<boolean>;
  onEdit: string;
  leave: () => void;
}) {
  /* The old name only helps when the library knows a word of it. */
  const [q, setQ] = useState(() =>
    INDEX.search(x.name, { limit: 1 }).matches.length ? x.name : '',
  );
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const id = useId();
  const options = useMemo(() => {
    if (!q.trim()) return EXERCISES.slice(0, 40);
    const hits = INDEX.search(q, { limit: 8 });
    const list = hits.matches.length
      ? hits.matches
      : (hits.near?.matches ?? []);
    const byId = new Map(EXERCISES.map((e) => [e.id, e]));
    return list.flatMap((m) => byId.get(m.exercise.id) ?? []).slice(0, 7);
  }, [q]);
  return (
    <Dialog.Root open onOpenChange={(o) => !o && state !== 'busy' && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="sp-veil" />
        <Dialog.Content
          className="sp-window wd-replace"
          lang={l}
          dir={l === 'ar' ? 'rtl' : 'ltr'}
          aria-describedby={`${id}-say`}
        >
          <header>
            <Dialog.Title>
              <bdi>{x.name}</bdi>
            </Dialog.Title>
            <Dialog.Close className="wd-x" aria-label={w.close}>
              <X size={18} aria-hidden />
            </Dialog.Close>
          </header>
          <p id={`${id}-say`}>{t.goneSay}</p>
          <label className="wd-replace-find">
            <Search size={17} aria-hidden />
            <input
              value={q}
              dir="auto"
              onChange={(e) => setQ(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              aria-label={t.askLabel}
            />
          </label>
          <ul>
            {options.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  disabled={state === 'busy'}
                  onClick={async () => {
                    setState('busy');
                    if (!(await onPick(e.id))) setState('failed');
                  }}
                >
                  <bdi>{e[l]}</bdi>
                  <small>{part(e.primary, l)}</small>
                </button>
              </li>
            ))}
            {!options.length && <li className="wd-none">{t.noExercise}</li>}
          </ul>
          {state === 'failed' && <p role="alert">{t.replaceFailed}</p>}
          <Link href={onEdit} onClick={leave} className="wd-link">
            {t.openEditor}
          </Link>
          <span hidden>{f.p.title}</span>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/* ----------------------------------------------------------------- the keys */
/** The page's keys, in the shell's manner (Registration approvals): on the document, so the page answers before the shell;
    never while something is written, composed or open; and quiet when single keys are turned off. */
function useKeys(
  run: (code: string, e: KeyboardEvent) => boolean,
  always: (e: KeyboardEvent) => boolean,
) {
  const shell = useDeckContext();
  const latest = useRef({ run, always });
  useEffect(() => {
    latest.current = { run, always };
  });
  const single = shell?.single ?? true,
    hinting = shell?.hinting ?? false;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229 ||
        (e.repeat && !/Arrow/.test(e.code))
      )
        return;
      if (
        document.querySelector(
          'dialog[open], [role=menu], [role=dialog][data-state=open], [role=alertdialog][data-state=open], .dk-sel[data-open]',
        )
      )
        return;
      if (latest.current.always(e)) return e.preventDefault();
      if (!single || hinting || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = (
        e.target instanceof HTMLElement ? e.target : document.body
      ) as HTMLElement;
      if (
        el.isContentEditable ||
        el.matches(
          'input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select',
        )
      )
        return;
      if (latest.current.run(e.code, e)) e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [single, hinting]);
}
function Keys({
  open,
  onClose,
  l,
  t,
  w,
}: {
  open: boolean;
  onClose: () => void;
  l: Locale;
  t: Say;
  w: ReturnType<typeof wordsOf>;
}) {
  const shell = useDeckContext();
  const ar = l === 'ar';
  const rows: [string, string[]][] = [
    [t.askLabel, ['/']],
    [
      ar ? 'البرنامج اللي بعده أو اللي قبله' : 'Next or previous program',
      ['↓', '↑'],
    ],
    [
      ar ? 'أيام البرنامج' : 'Days of the program',
      ar ? ['←', '→'] : ['→', '←'],
    ],
    [ar ? 'العضلات على الجسم' : 'Muscles on the body', ['B']],
    [t.compare, ['C']],
    [t.turn, ['T']],
    [t.edit, ['E']],
    [t.assign, ['A']],
    [t.duplicate, ['D']],
    [t.rename, ['R']],
    [t.fresh, ['N']],
    [t.filter, ['F']],
    [ar ? 'ارجع في آخر شرط' : 'Undo the last condition', ['Z']],
    [t.clear, ['0']],
    [ar ? 'اقفل أو ارجع خطوة' : 'Close or step back', ['Esc']],
  ];
  return (
    <DeckDialog
      open={open}
      onClose={onClose}
      label={t.keys}
      className="wd-keys"
    >
      <header>
        <h2>{t.keys}</h2>
        <button
          type="button"
          className="wd-x"
          aria-label={w.close}
          onClick={onClose}
        >
          <X size={18} aria-hidden />
        </button>
      </header>
      <dl>
        {rows.map(([label, k]) => (
          <div
            key={label}
            data-off={
              (shell && !shell.single && /^[A-Z0-9/]$/.test(k[0]!)) || undefined
            }
          >
            <dt>{label}</dt>
            <dd dir="ltr">
              {k.map((x) => (
                <Kbd key={x}>{x}</Kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      {shell && (
        <>
          <label className="dk-switch">
            <span>
              <strong>{t.keysSingle}</strong>
              <span>{t.keysSingleSub}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={shell.single}
              onChange={(e) => shell.setSingle(e.target.checked)}
            />
          </label>
          <button
            type="button"
            className="wd-link"
            onClick={() => {
              onClose();
              shell.setHelp(true);
            }}
          >
            {t.keysAll}
          </button>
        </>
      )}
    </DeckDialog>
  );
}
