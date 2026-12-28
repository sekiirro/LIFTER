'use client';

/*
 * The Day, refined. A plan is drawn as the day the client will live, in one light that moves from morning to night. What
 * is asked for is one line through all of them. Both libraries answer the same question at the same time.
 */
import { Archive, ChevronDown, Plus, RotateCw, Send } from 'lucide-react';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as Press,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import type { Match, Source } from '../../lib/plan-discovery/types';
import { pageKeyAllowed, tellPageKeys } from '../po/deck/pageKeys';
import { discoveryCopy, num } from './copy';
import type { Macros } from '../../lib/nutrition-lab/types';
import type { PickedPlan } from '../../lib/plan-discovery/contract';
import type { LibraryActions } from './actions';
import type { FieldHandle } from './Field';
import type { SideView, Unified } from './use-unified';
import { DaySign, FoodGlyph, HourGlyph, hourOf } from './art';
import { useHeld, useLit, wantedOf, writeNumbers, type Held } from './held';
import { css, firstName, foodsOf, layerNode } from './kit';
import { words } from './words';
import { Ask } from './Ask';
import { Compare } from './Compare';
import { DayTray } from './DayTray';
import { longestShown, shownPlates } from './figures';
import { bring, Choreography } from './move';
import { Roll } from './Roll';
import { Nothing, Waiting } from './Nothing';
import { Row } from './Row';
import { Locked, SeekSign, SourceSign } from './signs';
import { say } from './say';
import { shareWords } from './share-words';
import { useLate } from '../../lib/nutrition-lab/use-late';

/** The same room is the library page and, inside Nutrition Lab, the plan picker. */
export type RoomProps = {
  d: Unified;
  mode: 'library' | 'lab';
  phone: boolean;
  /** Current time, passed in so that "three days ago" is the same on the server and here. */
  now: number;
  target: Macros | null;
  client: { name: string; dislikes?: readonly string[]; meals?: number } | null;
  draftIsEmpty: boolean;
  examples: readonly string[];
  actions?: LibraryActions;
  onApply?: (picked: PickedPlan) => void;
  pending?: boolean;
  onClose?: () => void;
  onDetails: (m: Match, from: DOMRect | null) => void;
};
export type RoomState = RoomProps & {
  held: Held;
  day: number;
  setDay: (i: number) => void;
  toggle: (id: string) => void;
  /** A meal leaves from the box it was in; the client's day asks where it came from. */ depart: (
    meal: Flight,
  ) => void;
  arrive: () => Flight | null;
};
type Flight = { key: string; from: DOMRect };
const STEP = 500;
/** Plans drawn at first, and with every step down the page. The rest is known and counted, and drawn before it comes into view. */
const DRAWN = 24;
/** What stays at the top of the page while it scrolls: the shell's bar, or the client's day in the lab. */
const topOf = (mode: 'library' | 'lab', root: HTMLElement) =>
  mode === 'lab'
    ? // On a phone the day stands in more lines, and more again once it holds a meal.
      Math.max(
        84,
        root.querySelector<HTMLElement>('.d3-tray')?.offsetHeight ?? 0,
      )
    : 68;

export function Room(props: RoomProps) {
  const { d, mode, phone, client, onApply, onClose } = props;
  const c = discoveryCopy(d.locale);
  const w = words(d.locale);
  const held = useHeld({ d, onApply });
  const root = useRef<HTMLElement>(null);
  const field = useRef<FieldHandle>(null);
  useEffect(() => {
    if (mode !== 'library' || !root.current?.closest('[data-platform-shell]'))
      return;
    const clear = tellPageKeys(c.title, [[c.fieldLabel, ['/']]]);
    const search = (e: globalThis.KeyboardEvent) => {
      if (
        e.code !== 'Slash' ||
        e.shiftKey ||
        !field.current ||
        !pageKeyAllowed(e)
      )
        return;
      e.preventDefault();
      field.current.focus();
    };
    document.addEventListener('keydown', search);
    return () => {
      clear();
      document.removeEventListener('keydown', search);
    };
  }, [mode, c.title, c.fieldLabel]);
  const flight = useRef<Flight | null>(null);
  const depart = useCallback((meal: Flight) => {
    flight.current = meal;
  }, []);
  const arrive = useCallback(() => {
    const meal = flight.current;
    flight.current = null;
    return meal;
  }, []);
  const lit = useLit(d);
  const wanted = wantedOf(d);
  const [keys, setKeys] = useState(false);
  const [day, setDay] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  // The day pours over the library once, when the page is first seen. Afterwards rows that come and go do it their own way.
  const [arriving, setArriving] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setArriving(false), 1300);
    return () => clearTimeout(timer);
  }, []);
  const [first, second] = [held.pinned, held.facing?.other ?? null];
  // A plan being compared is in the comparison, not in the list: it cannot be compared with itself.
  const away = useMemo(
    () => new Set([first?.entry.id, second?.entry.id]),
    [first, second],
  );
  // What was pressed answers at once; the list follows as soon as it is drawn, and never holds the press back.
  const page = useLate(
    useMemo(
      () => ({ sides: d.sides, source: d.source, searching: d.searching }),
      [d.sides, d.source, d.searching],
    ),
  );
  const sides = useMemo(
    () =>
      page.sides.map((side) => ({
        ...side,
        groups: side.groups
          .map((g) => ({
            ...g,
            list: g.list.filter((m) => !away.has(m.entry.id)),
          }))
          .filter((g) => g.list.length),
      })),
    [page, away],
  );
  const biggest = Math.max(
    1500,
    longestShown(d.list.map((m) => m.version.days[0]!.all.kcal)),
    ...[first, second].map((m) => m?.version.days[0]!.all.kcal ?? 0),
    (wanted.kcal ?? 0) * 1.06,
  );
  const max = Math.ceil((biggest * 1.02) / STEP) * STEP;
  const lineAt =
    drag ?? (first ? Math.round(first.version.days[0]!.all.kcal) : wanted.kcal);
  const { openId, setOpenId } = held;
  // A new question starts from the top again. Whatever is open or reached with the arrows is always drawn.
  const question = `${page.source}|${page.searching}|${d.archived}|${d.sort}|${JSON.stringify(d.conditions)}`;
  const [reach, setReach] = useState({ question, rows: DRAWN });
  if (reach.question !== question) setReach({ question, rows: DRAWN });
  const further = useCallback(
    () => setReach((old) => ({ ...old, rows: old.rows + DRAWN })),
    [],
  );
  useEffect(() => {
    if (openId && d.answer && !d.list.some((m) => m.entry.id === openId))
      setOpenId(null);
  }, [d.answer, d.list, openId, setOpenId]);

  const toggle = useCallback(
    (id: string) => {
      setOpenId((old) => (old === id ? null : id));
      setDay(0);
    },
    [setOpenId],
  );
  // What opens below the fold is brought into view while it opens, in one movement with it.
  useLayoutEffect(() => {
    if (openId && root.current)
      bring(root.current, openId, topOf(mode, root.current));
  }, [openId, mode]);
  const { pinned, setPinned, setFacing } = held;
  const stopComparing = useCallback(() => {
    setFacing(null);
    setPinned(null);
  }, [setFacing, setPinned]);
  // The comparison comes to the top when it needs the room; trading places never moves the page.
  const stage = second ? 2 : pinned ? 1 : 0;
  useLayoutEffect(() => {
    if (stage && root.current)
      bring(root.current, 'compare', topOf(mode, root.current), stage === 2);
  }, [stage, mode]);
  useEffect(() => {
    if (!pinned) return;
    const away_ = (e: globalThis.KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !document.querySelector('.nt-window, .d3-filter')
      ) {
        e.preventDefault();
        if (held.facing) setFacing(null);
        else stopComparing();
      }
    };
    document.addEventListener('keydown', away_);
    return () => document.removeEventListener('keydown', away_);
  }, [pinned, held.facing, setFacing, stopComparing]);

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setKeys(true);
      d.move(e.key === 'ArrowDown' ? 1 : -1);
    }
    if (e.key === 'Enter' && d.current) {
      e.preventDefault();
      toggle(d.current.entry.id);
    }
    if (e.key === 'Escape' && openId) {
      e.preventDefault();
      setOpenId(null);
    } else if (e.key === 'Escape' && !d.text && !pinned) onClose?.();
  };
  const state: RoomState = {
    ...props,
    held,
    day,
    setDay,
    toggle,
    depart,
    arrive,
  };
  const listed = sides
    .map(
      (s) =>
        `${s.source}${s.hidden}:${s.groups.map((g) => `${g.key}(${g.list.map((m) => m.entry.id).join()})`).join()}`,
    )
    .join('|');
  const sign = `${page.source}|${openId}|${openId ? `${day}.${d.list.find((m) => m.entry.id === openId)?.version.version}` : ''}|${first?.entry.id}|${second?.entry.id}|${max}|${listed}`;
  const nothing = d.answer && !d.count && !d.waiting;
  const boards = sides.filter((s) => s.count > 0 || s.status !== 'ready');
  const nameOf = (side: SideView) =>
    page.searching
      ? side.source === 'templates'
        ? say(d.locale).inTemplates
        : say(d.locale).inClients
      : null;
  return (
    <main
      ref={root}
      className="nt d3"
      data-mode={mode}
      data-phone={phone || undefined}
      data-arriving={arriving || undefined}
      onKeyDown={(e) => {
        if (
          e.key === 'Escape' &&
          openId &&
          (e.target as Element).closest('.d3-row')
        ) {
          e.stopPropagation();
          const row = (e.target as Element).closest('.d3-row')!;
          setOpenId(null);
          row.querySelector<HTMLElement>('[data-go]')?.focus();
        }
      }}
    >
      <Choreography
        sign={sign}
        why={page.searching ? 'plans' : 'tab'}
        root={root}
      />
      {mode === 'library' && <Head state={state} />}
      {mode === 'lab' && client && (
        <DayTray
          state={state}
          name={client.name}
          target={d.target?.kcal ?? null}
        />
      )}
      <div className="d3-top">
        {(d.some || d.text) && (
          <Ask state={state} field={field} onKey={onKey} />
        )}
        <Tabs d={d} />
      </div>
      {first && (
        <Compare
          a={first}
          b={second}
          state={state}
          max={max}
          onClose={stopComparing}
        />
      )}
      <p className="sr-only" role="status">
        {d.waiting ? '' : say(d.locale).plansN(d.count)}
      </p>
      {d.status !== 'ready' && !d.answer ? (
        <Waiting d={d} />
      ) : nothing ? (
        <Nothing state={state} />
      ) : (
        boards.map((side, i) => (
          <section
            key={i}
            className="d3-board"
            data-board={i ? 'second' : 'first'}
            data-side={side.source}
            data-waiting={d.waiting || undefined}
            data-line={lineAt !== null || undefined}
            data-named={page.searching || undefined}
            aria-label={nameOf(side) ?? c.results}
          >
            <header data-item={`head-${side.source}`}>
              {nameOf(side) && (
                <h2>
                  <SourceSign source={side.source} />
                  {nameOf(side)}
                  <b>
                    <Roll value={side.count} />
                  </b>
                </h2>
              )}
            </header>
            {side.status !== 'ready' && side.status !== 'loading' ? (
              <p className="d3-side-note">
                {side.status === 'denied' ? (
                  <>
                    <Locked />
                    {say(d.locale).locked}
                  </>
                ) : (
                  <>
                    {say(d.locale).failSide}
                    <button type="button" onClick={d.retry}>
                      <RotateCw size={15} aria-hidden />
                      {c.retry}
                    </button>
                  </>
                )}
              </p>
            ) : (
              <>
                <Scale
                  show={i === 0}
                  max={max}
                  at={lineAt}
                  near={drag || first ? 0 : wanted.near}
                  label={
                    first
                      ? say(d.locale).A
                      : wanted.mine && client
                        ? w.target(firstName(client.name))
                        : null
                  }
                  fixed={Boolean(first) || mode === 'lab'}
                  onDrag={setDrag}
                  onDrop={(v) => {
                    setDrag(null);
                    writeNumbers(d, { kcal: v });
                  }}
                  title={w.dragLine}
                />
                {drawn(
                  side.groups,
                  Math.max(
                    reach.rows,
                    2 +
                      side.groups
                        .flatMap((g) => g.list)
                        .findIndex(
                          (m) =>
                            m.entry.id === openId ||
                            (keys && m.entry.id === d.current?.entry.id),
                        ),
                  ),
                ).map((group) => {
                  const label = {
                    matches: null,
                    wider: wanted.mine ? c.widerTarget : c.widerPlain,
                    noGoal: c.noGoal,
                    someDays: c.someDays,
                    byName: c.byName,
                  }[group.key];
                  return (
                    <div
                      key={group.key}
                      role="group"
                      aria-label={label ?? undefined}
                    >
                      {label && (
                        <h3 data-item={`${side.source}-${group.key}`}>
                          {label}
                        </h3>
                      )}
                      <ul>
                        {group.list.map((m, n) => (
                          <Row
                            key={m.entry.id}
                            place={n}
                            m={m}
                            version={held.versionOf(m)}
                            open={openId === m.entry.id}
                            choosing={Boolean(first)}
                            max={max}
                            lit={lit}
                            wanted={
                              first
                                ? Math.round(first.version.days[0]!.all.kcal)
                                : wanted.kcal
                            }
                            near={first ? 0 : wanted.near}
                            active={keys && d.current?.entry.id === m.entry.id}
                            state={state}
                          />
                        ))}
                      </ul>
                    </div>
                  );
                })}
                {side.groups.reduce((n, g) => n + g.list.length, 0) >
                  reach.rows && <Further key={reach.rows} onSeen={further} />}
                {side.hidden > 0 && (
                  <button
                    type="button"
                    className="d3-more"
                    data-item={`more-${side.source}`}
                    onClick={() =>
                      d.searching && boards.length > 1
                        ? d.setWhole(side.source)
                        : d.more()
                    }
                  >
                    {say(d.locale).showAll(side.hidden)}
                    <ChevronDown size={16} aria-hidden />
                  </button>
                )}
              </>
            )}
          </section>
        ))
      )}
      <Tips area={root} matches={d.list} d={d} />
    </main>
  );
}

/** The first `rows` of all groups together. */
function drawn<T extends { list: Match[] }>(groups: T[], rows: number): T[] {
  let room = rows;
  return groups.flatMap((g) => {
    const list =
      room >= g.list.length ? g.list : g.list.slice(0, Math.max(0, room));
    room -= g.list.length;
    return list.length ? [{ ...g, list }] : [];
  });
}
/** The end of what is drawn. Long before it is reached, more is. */
function Further({ onSeen }: { onSeen: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const watch = new IntersectionObserver(
      (seen) => {
        if (seen.some((x) => x.isIntersecting)) onSeen();
      },
      { root: end.current!.closest('.d3-window-in'), rootMargin: '900px' },
    );
    watch.observe(end.current!);
    return () => watch.disconnect();
  }, [onSeen]);
  return <div ref={end} aria-hidden />;
}

function Head({ state }: { state: RoomState }) {
  const { d, actions } = state;
  const c = discoveryCopy(d.locale);
  const t = say(d.locale);
  const { total, month, noGoal: loose, archived } = d.summary;
  const part = d.query.parts.find(
    (p) => p.condition.kind === 'goal' && p.condition.goal === null,
  );
  return (
    <header className="nt-head" data-opening={d.opening || undefined}>
      <DaySign />
      <div>
        <h1>{c.title}</h1>
        <p>
          {total > 0 && <span>{words(d.locale).templatesN(total)}</span>}
          {month > 0 && <span>{t.usedMonth(month)}</span>}
          {(loose > 0 || part) && (
            <button
              type="button"
              className="d3-loose"
              aria-pressed={Boolean(part)}
              onClick={() =>
                part ? d.remove(part) : d.add({ kind: 'goal', goal: null })
              }
            >
              <SeekSign size={19} />
              {t.noGoalN(loose)}
            </button>
          )}
          {archived > 0 && (
            <button
              type="button"
              className="d3-loose"
              data-short
              aria-pressed={d.archived}
              onClick={() => d.openArchive(!d.archived)}
            >
              <Archive size={17} aria-hidden />
              <b>{num(archived)}</b> <span>{t.inArchive}</span>
            </button>
          )}
          {actions?.shared && (
            <Link className="d3-loose" href={actions.shared}>
              <Send size={17} aria-hidden />
              {shareWords(d.locale).shared}
            </Link>
          )}
        </p>
      </div>
      {actions && (
        <button
          type="button"
          className="nt-go d3-new"
          aria-label={c.newTemplate}
          onClick={actions.create}
        >
          <Plus size={18} aria-hidden />
          <span>{c.newTemplate}</span>
        </button>
      )}
    </header>
  );
}

/** Browsing, one library is open. The moment there is a question, the mark widens over both, and both count what they have. */
function Tabs({ d }: { d: Unified }) {
  const c = discoveryCopy(d.locale);
  const t = say(d.locale);
  const at = d.searching ? (d.only ?? 'both') : d.source;
  const row = useRef<HTMLDivElement>(null);
  const pick = (source: Source) => {
    d.setSource(source);
    row.current?.querySelector<HTMLElement>(`[data-source=${source}]`)?.focus();
  };
  return (
    <div
      ref={row}
      className="d3-tabs"
      data-at={at}
      role="group"
      aria-label={d.searching ? t.both : c.title}
      onKeyDown={(e) => {
        if (!d.searching && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
          e.preventDefault();
          pick(d.source === 'templates' ? 'clients' : 'templates');
        }
      }}
    >
      <i aria-hidden />
      {(['templates', 'clients'] as const).map((source) => {
        const side = d.by[source];
        const on = at === 'both' || at === source;
        const n = d.searching ? side.count : (side.answer?.total ?? 0);
        return (
          <button
            key={source}
            type="button"
            data-source={source}
            data-big={n > 999 || undefined}
            aria-pressed={on}
            onClick={() => pick(source)}
          >
            {side.status === 'denied' ? (
              <Locked size={18} />
            ) : (
              <SourceSign source={source} size={19} />
            )}
            <span>{source === 'templates' ? c.templates : c.clients}</span>
            {side.status === 'ready' && (
              <b data-none={(d.searching && !side.count) || undefined}>
                <Roll value={n} />
              </b>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** The one line that matters. In the library it is a handle: pull it and the question changes. */
function Scale({
  show,
  max,
  at,
  near,
  label,
  fixed,
  onDrag,
  onDrop,
  title,
}: {
  show: boolean;
  max: number;
  at: number | null;
  near: number;
  label: string | null;
  fixed: boolean;
  onDrag: (v: number) => void;
  onDrop: (v: number) => void;
  title: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const moving = useRef<number | null>(null);
  const [pulling, setPulling] = useState(false);
  const step = max > 3200 ? 1000 : 500;
  const ticks = Array.from(
    { length: Math.floor((max - 1) / step) },
    (_, i) => (i + 1) * step,
  );
  const read = (e: Press) => {
    const box = track.current!.getBoundingClientRect();
    const rtl = getComputedStyle(track.current!).direction === 'rtl';
    return Math.max(
      800,
      Math.min(
        max,
        Math.round(
          (((rtl ? box.right - e.clientX : e.clientX - box.left) / box.width) *
            max) /
            10,
        ) * 10,
      ),
    );
  };
  const end = () => {
    if (moving.current !== null) onDrop(moving.current);
    moving.current = null;
    setPulling(false);
  };
  return (
    <div className="d3-scale" data-pulling={pulling || undefined}>
      <div ref={track}>
        {show &&
          ticks.map((v) => (
            <span
              key={v}
              style={css({ '--v': v / max })}
              data-under={
                (at !== null && Math.abs(v - at) < max * 0.075) || undefined
              }
            >
              <bdi>{num(v)}</bdi>
            </span>
          ))}
        {at !== null && near > 0 && (
          <em
            style={css({
              '--v': (at - near) / max,
              '--wide': (near * 2) / max,
            })}
          />
        )}
        {at !== null && (
          <button
            type="button"
            className="d3-line"
            style={css({ '--v': at / max })}
            disabled={fixed}
            title={fixed ? undefined : title}
            aria-label={`${label ?? title} ${num(at)}`}
            onPointerDown={(e) => {
              if (fixed) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              moving.current = at;
              setPulling(true);
            }}
            onPointerMove={(e) => {
              if (moving.current === null) return;
              moving.current = read(e);
              onDrag(moving.current);
            }}
            onPointerUp={end}
            onPointerCancel={end}
            onKeyDown={(e) => {
              const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
              const by = {
                ArrowLeft: rtl ? 50 : -50,
                ArrowRight: rtl ? -50 : 50,
                ArrowUp: 50,
                ArrowDown: -50,
              }[e.key];
              if (by) {
                e.preventDefault();
                onDrop(at + by);
              }
            }}
          >
            {show && (
              <span data-letter={(label?.length ?? 9) < 2 || undefined}>
                {label && <small>{label}</small>}{' '}
                <bdi>{pulling ? num(at) : <Roll value={at} />}</bdi>
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

/** One card that glides from meal to meal while the pointer reads along the days. */
function Tips({
  area,
  matches,
  d,
}: {
  area: RefObject<HTMLElement | null>;
  matches: readonly Match[];
  d: Unified;
}) {
  const c = discoveryCopy(d.locale);
  const [at, setAt] = useState<{
    id: string;
    plate: number;
    box: DOMRect;
  } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{
    x: number;
    y: number;
    nib: number;
    above: boolean;
  } | null>(null);
  useEffect(() => {
    const node = area.current;
    if (!node || !window.matchMedia('(hover: hover)').matches) return;
    let timer = 0;
    const move = (e: PointerEvent) => {
      const block = (e.target as Element).closest<HTMLElement>(
        '.d3-row:not([data-open]) .d3-plate',
      );
      window.clearTimeout(timer);
      if (!block)
        return void (timer = window.setTimeout(() => {
          setAt(null);
          setSpot(null);
        }, 90));
      const id = block.closest<HTMLElement>('[data-figure]')!.dataset.figure!;
      const plate = Number(block.dataset.plate);
      timer = window.setTimeout(
        () =>
          setAt((old) =>
            old?.id === id && old.plate === plate
              ? old
              : { id, plate, box: block.getBoundingClientRect() },
          ),
        card.current ? 24 : 180,
      );
    };
    const leave = () => {
      window.clearTimeout(timer);
      setAt(null);
      setSpot(null);
    };
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerleave', leave);
    node.addEventListener('pointerdown', leave);
    window.addEventListener('scroll', leave, true);
    return () => {
      leave();
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerleave', leave);
      node.removeEventListener('pointerdown', leave);
      window.removeEventListener('scroll', leave, true);
    };
  }, [area]);
  useLayoutEffect(() => {
    if (!at || !card.current) return;
    const { offsetWidth: wide, offsetHeight: tall } = card.current;
    const above = at.box.top - tall - 12 > 64;
    const mid = at.box.left + at.box.width / 2;
    const x = Math.max(
      12,
      Math.min(window.innerWidth - wide - 12, mid - wide / 2),
    );
    setSpot({
      x,
      y: above ? at.box.top - 10 : at.box.bottom + 10,
      nib: mid - x,
      above,
    });
  }, [at]);
  const m = at && matches.find((x) => x.entry.id === at.id);
  if (!at || !m) return null;
  const plates = shownPlates(m.version);
  const plate = plates[at.plate];
  if (!plate) return null;
  return createPortal(
    <div
      className="d3-tip"
      data-hour={hourOf(plates, at.plate)}
      data-on={spot ? '' : undefined}
      data-above={spot?.above || undefined}
      style={
        spot
          ? {
              transform: `translate(${spot.x}px, ${spot.y}px)`,
              ...css({ '--nib': `${spot.nib}px` }),
            }
          : undefined
      }
      role="presentation"
    >
      <div ref={card}>
        <div key={`${at.id}${at.plate}`}>
          <header>
            <HourGlyph hour={hourOf(plates, at.plate)} size={17} />
            <b>{plate.name[d.locale] || plate.name.ar}</b>
            <span>
              <bdi>{num(plate.kcal)}</bdi> {c.kcal}
            </span>
          </header>
          <ul>
            {foodsOf(m.version, plate).map((food) => (
              <li key={food.id}>
                <FoodGlyph food={food} size={16} />
                {food[d.locale]}
              </li>
            ))}
          </ul>
          <footer>
            {(['protein', 'carbs', 'fat'] as const).map((k) => (
              <span key={k}>
                {c[k]} <bdi>{num(plate.all[k])}</bdi>
              </span>
            ))}
          </footer>
        </div>
      </div>
    </div>,
    layerNode(),
  );
}
