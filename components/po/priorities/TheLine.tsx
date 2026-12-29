'use client';

import { pageKeyAllowed, tellPageKeys } from '../deck/pageKeys';

/**
 * The Line, refined. Rows follow the approved order of priorities; along each row, time runs left to right into now,
 * in both languages. Colour is a place in time: every bar is a window onto the same cloth, deep where it is old.
 */
import {
  AlertTriangle,
  ChevronRight,
  CircleCheck,
  Hourglass,
  Info,
  ListOrdered,
  UsersRound,
  X,
  Undo2,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useSearchParams } from 'next/navigation';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type SyntheticEvent,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { useCompactViewport } from '../../shell/wo/hooks';
import { When, type AxisHandle } from './Axis';
import { Card } from './cards';
import { usePriorities } from './context';
import type { LineCopy } from './copy';
import { Find } from './Find';
import { Fresh } from './Fresh';
import { useGlide } from './glide';
import { Hints } from './Hints';
import { Mark } from './Mark';
import { countOf, DAY, heldUp, type Item, type Kind } from './model';
import { gather, type By, type Group } from './order';
import { days, dayText, dueDay, timeText, useParts } from './parts';
import type { Bead, LinePlan, Look } from './plan';
import { Name, Tile } from './Place';
import { Segments } from './Segments';
import { Sheet } from './Sheet';
import { bright, Unroll } from './Unroll';
import { useLine } from './use';
import './priorities.css';

const FAR = 30;
/** Share of the past still to the left of a moment. Recent days get more room than old ones. */
const at = (d: number) => 1 - Math.sqrt(Math.min(d, FAR) / FAR);
const TICKS = [30, 14, 7, 3, 1];
const PER_GROUP = 6;
const forget = (name: string) => keep(name, null);
const keep = (name: string, value: string | null) => {
  const url = new URL(location.href);
  if (value) url.searchParams.set(name, value);
  else url.searchParams.delete(name);
  window.history.replaceState(null, '', url);
};

/** Room a label needs before it may sit inside its own bar. Erring wide keeps every word readable. */
const needs = (text: string, wait: string) =>
  text.length * 8.4 + wait.length * 7.4 + 64;

function waitText(
  i: Item,
  now: number,
  l: Locale,
  t: LineCopy,
  plan: LinePlan,
) {
  const d = days(i, now);
  const aside = plan.aside?.(i, now, l);
  if (aside) return aside;
  if (i.kind === 'release')
    return `${dueDay(i.at, now, l)} ${timeText(i.at, l)}`;
  return d === null ? t.full : t.waited(d);
}

export function TheLine() {
  const { shell, locale } = useParts();
  const { t } = useLine();
  const data = usePriorities();
  const { items, now, plan } = data;
  const compact = useCompactViewport();
  const still = !!useReducedMotion();
  const params = useSearchParams();
  const named = params.get('item');
  const asked = named && data.placeOf ? data.placeOf(named) : named;
  const group = params.get('group');

  const { remember } = data;
  const [only, keepOnly] = useState<Kind | 'all'>(
    () => (remember && (params.get('kind') as Kind | null)) || 'all',
  );
  const [by, keepBy] = useState<By>(() => {
    const had = remember && params.get('by');
    return had === 'kind' || had === 'place' ? had : plan.by;
  });
  const setOnly = (next: Kind | 'all') => {
    keepOnly(next);
    if (remember) keep('kind', next === 'all' ? null : next);
  };
  const setBy = (next: By) => {
    keepBy(next);
    if (remember) keep('by', next === plan.by ? null : next);
  };
  const [wide, setWide] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<string | null>(
    asked ?? data.back?.key ?? null,
  );
  const [seen, setSeen] = useState(asked);
  const [closing, setClosing] = useState(false);
  /* The card the reader left through, until it is closed or another one is chosen. */
  const [there, setThere] = useState(() => data.back?.key ?? null);
  if (seen !== asked) {
    setSeen(asked);
    setOpen(asked);
    setClosing(false);
  }
  /* What is open stays on the board until it has folded back, even when it has just been finished. */
  const live = items.find((i) => i.key === open);
  const [kept, setKept] = useState<Item | null>(null);
  if (live && live !== kept) setKept(live);
  const opened = live ?? (open && kept?.key === open ? kept : null);
  const finished = !!opened && !live;
  const view = useMemo(
    () => (finished && opened ? [...items, opened] : items),
    [items, finished, opened],
  );

  const page = useRef<HTMLElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const pastRef = useRef<HTMLDivElement>(null);
  const axis = useRef<AxisHandle>(null);
  const [lines, setLines] = useState<HTMLElement | null>(null);
  const [past, setPast] = useState(0);
  const ready = data.status === 'ready';
  useLayoutEffect(() => {
    const el = pastRef.current;
    if (!el) return;
    const read = () => setPast(el.offsetWidth);
    read();
    const seen = new ResizeObserver(read);
    seen.observe(el);
    return () => seen.disconnect();
  }, [ready, compact]);
  /* The bars grow out of now once, when the page first has them. */
  const [entering, setEntering] = useState(!open);
  useEffect(() => {
    if (!ready || !entering) return;
    const id = setTimeout(() => setEntering(false), 1000);
    return () => clearTimeout(id);
  }, [ready, entering]);

  const kinds = plan.chips.filter((k) => view.some((i) => i.kind === k));
  const filter =
    only !== 'all' && (kinds as Kind[]).includes(only) ? only : 'all';
  const groups = useMemo(
    () =>
      gather(
        view.filter((i) => filter === 'all' || i.kind === filter),
        by,
        plan,
      ),
    [view, filter, by, plan],
  );
  const cut = (g: Group) =>
    wide.has(g.key) || g.items.length <= PER_GROUP + 1
      ? g.items
      : g.items.filter((i, n) => n < PER_GROUP || i.key === open);
  const line = groups.flatMap(cut);
  const place = line.findIndex((i) => i.key === open);
  /* With little or nothing waiting, the line also says what was checked and is fine. */
  const calm =
    filter === 'all' && line.filter((i) => plan.look(i) !== 'ahead').length <= 3
      ? plan.chips.filter((k) => !view.some((i) => i.kind === k))
      : [];
  const [told, setTold] = useState(0);
  /* While somebody types, the board answers instead of travelling. */
  const sought = useRef(-Infinity);
  const search = `${data.find?.text ?? ''}|${data.news?.on ?? ''}`;
  const searched = useRef(search);
  useLayoutEffect(() => {
    if (searched.current === search) return;
    searched.current = search;
    sought.current = performance.now();
  }, [search]);
  useGlide(
    board,
    'data-glide',
    still,
    [line.map((i) => i.key).join(), by, wide, ready, compact, calm.join()],
    ground,
    () => (performance.now() - sought.current < 3000 ? 0.2 : 0.36),
  );
  useGlide(page, 'data-slide', still, [
    told,
    ready,
    compact,
    kinds.length > 1,
    !!data.all && items.length > 0,
  ]);

  const origin = useCallback(
    (key: string) =>
      board.current?.querySelector<HTMLElement>(
        `[data-key="${CSS.escape(key)}"] [data-from]`,
      ) ?? null,
    [],
  );
  const reveal = useCallback(
    (key: string) => {
      const r = origin(key)?.getBoundingClientRect();
      /* Any part of it in sight is enough: what was just clicked never moves. */
      if (!r || (r.bottom > 112 && r.top < innerHeight - 8)) return;
      window.scrollBy({ top: r.top - innerHeight * 0.4, behavior: 'instant' });
    },
    [origin],
  );
  const edge = useCallback(
    () => pastRef.current?.getBoundingClientRect().right ?? 0,
    [],
  );
  const show = (key: string) => {
    axis.current?.leave();
    setClosing(false);
    setOpen(key);
    /* Kept at once, or the page would have to draw itself a second time to notice. */
    setKept(items.find((i) => i.key === key) ?? null);
  };
  const close = useCallback(() => setClosing(true), []);
  const after = () => {
    const key = open;
    const gone = !items.some((i) => i.key === key);
    const bars = [
      ...(board.current?.querySelectorAll<HTMLElement>('[data-key]') ?? []),
    ];
    const n = bars.findIndex((b) => b.dataset.key === key);
    const to = gone ? (bars[n + 1] ?? bars[n - 1]) : bars[n];
    /* The pointer now rests over some other bar without having gone there. Nothing lights up until it moves. */
    const b = board.current;
    if (b) {
      b.dataset.still = '';
      const moved = (e: PointerEvent) => {
        if (!e.movementX && !e.movementY) return;
        delete b.dataset.still;
        window.removeEventListener('pointermove', moved);
      };
      window.addEventListener('pointermove', moved);
    }
    setOpen(null);
    setThere(null);
    setClosing(false);
    /* The address no longer names what is closed, so the same item can be asked for again. */
    if (named) forget('item');
    to?.focus({ preventScroll: true });
  };
  const { seen: look } = data;
  /* Opened and still open once it has settled: the owner has seen it. */
  useEffect(() => {
    if (!open || !ready) return;
    const id = setTimeout(() => look(open), 900);
    return () => clearTimeout(id);
  }, [open, ready, look]);
  /* The bell sends the owner to one of its groups: go to the first of it. */
  useEffect(() => {
    if (!group || !ready || !past) return;
    const to = [
      ...(board.current?.querySelectorAll<HTMLElement>('[data-key]') ?? []),
    ].find((b) => plan.bell(b.dataset.what as Kind) === group);
    forget('group');
    if (!to) return;
    const top = (to.closest('.ln-group') ?? to).getBoundingClientRect().top;
    window.scrollBy({ top: Math.max(0, top - 112), behavior: 'instant' });
    to.focus({ preventScroll: true });
  }, [group, ready, past, plan]);
  /* A finished decision shows its result for a moment, then folds itself away. */
  useEffect(() => {
    if (!finished || closing) return;
    const id = setTimeout(() => setClosing(true), 900);
    return () => clearTimeout(id);
  }, [finished, closing]);

  /* One listener for the board: rows stay as they are while the light moves over them. */
  const point = (e: SyntheticEvent) => {
    const row = (e.target as Element).closest<HTMLElement>('[data-row]');
    const i = row && items.find((x) => x.key === row.dataset.row);
    const d = i && plan.look(i) !== 'pin' ? days(i, now) : null;
    const bar = i && origin(i.key);
    if (!i || d === null || !bar || !lines || compact)
      return axis.current?.leave();
    axis.current?.point({
      x: at(d) * past,
      y: bar.getBoundingClientRect().top - lines.getBoundingClientRect().top,
      text:
        d > FAR
          ? t.overScale
          : d < 1
            ? timeText(i.since!, locale)
            : dayText(i.since!, locale),
    });
  };
  const arrows = (e: KeyboardEvent) => {
    const down = e.key === 'ArrowDown';
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-key]');
    if ((!down && e.key !== 'ArrowUp') || !el) return;
    const bars = [
      ...board.current!.querySelectorAll<HTMLElement>('[data-key]'),
    ];
    e.preventDefault();
    bars[bars.indexOf(el) + (down ? 1 : -1)]?.focus();
  };

  const field = useRef<HTMLInputElement>(null);
  const finds = !!data.find;
  const chips = kinds.length > 1 ? kinds.length + 1 : 0;
  const pick = useRef<(n: number) => void>(() => {});
  useEffect(() => {
    pick.current = (n) => setOnly(n ? kinds[n - 1]! : 'all');
  });
  useEffect(() => {
    if (!ready || open || closing || !(view.length || finds)) return;
    const clear = tellPageKeys(t.title, [
      [t.next, ['J']],
      [t.prev, ['K']],
      ...(chips ? ([[t.filter, ['1', String(chips)]]] as const) : []),
      ...(finds ? ([[t.find, ['/']]] as const) : []),
    ]);
    const walk = (e: globalThis.KeyboardEvent) => {
      if (e.shiftKey || !pageKeyAllowed(e)) return;
      if (finds && (e.code === 'Slash' || e.key === '/')) {
        e.preventDefault();
        field.current?.focus();
        return;
      }
      const digit = /^Digit([1-9])$/.exec(e.code);
      if (digit && +digit[1]! <= chips) {
        e.preventDefault();
        pick.current(+digit[1]! - 1);
        return;
      }
      if (!['KeyJ', 'KeyK'].includes(e.code)) return;
      const rows = Array.from(
        board.current?.querySelectorAll<HTMLElement>('.ln-row [data-key]') ??
          [],
      );
      const at = rows.findIndex((row) => row === document.activeElement);
      const next =
        e.code === 'KeyJ' ? rows[at + 1] : at < 0 ? rows.at(-1) : rows[at - 1];
      if (!next) return;
      e.preventDefault();
      next.focus();
    };
    document.addEventListener('keydown', walk);
    return () => {
      clear();
      document.removeEventListener('keydown', walk);
    };
  }, [ready, open, closing, view.length, t, chips, finds]);

  if (data.status === 'failed') return <Lost />;
  if (data.status === 'loading') return <Bones plan={plan} />;

  const sum = (list: readonly Item[]) =>
    list.reduce((n, i) => n + plan.size(i), 0);
  const whole = data.all ?? items;
  const mine = whole.filter(plan.mine);
  /* The first number is the reader's; the longest wait is anybody's, and says whose. */
  const waits = whole
    .filter((i) => plan.size(i))
    .map((i) => ({ i, d: days(i, now) }))
    .filter((x): x is { i: Item; d: number } => x.d !== null)
    .sort((a, b) => b.d - a.d);
  const oldest = waits[0];
  const others = plan.others?.(whole, locale);
  const whose = oldest && plan.names?.(oldest.i, locale);
  const hasNext =
    view.some((i) => plan.look(i) === 'ahead') &&
    (filter === 'all' || filter === view.find((i) => i.kind === filter)?.kind);
  const ticks = TICKS.map((d, n) => ({
    x: at(d),
    text: t.ticks[4 - n]!,
    /* On a phone the longer "as of" label needs the room of the date beside it. */
    thin: d === 1 || d === 14 || (d === 3 && compact && data.stale),
    far: d === FAR,
  }));

  const heading = (g: Group) => {
    const i = g.items[0]!;
    const Icon = plan.icons[i.kind]!;
    return (
      <h2
        className="ln-group-name"
        data-place={by === 'place' || undefined}
        data-glide={`head:${by}:${g.key}`}
      >
        {by === 'kind' ? (
          <>
            <Icon size={16} aria-hidden />
            {t.kinds[i.kind]}
          </>
        ) : (
          <>
            <Tile item={i} size={22} />
            <Name item={i} hint />
          </>
        )}
      </h2>
    );
  };
  const said =
    finished && data.last?.n && data.last.item.key === opened?.key
      ? t.done(data.last.item.kind, data.last.n)
      : finished && !data.settle
        ? t.done(opened.kind, 0)
        : null;
  let n = 0;

  return (
    <main
      ref={page}
      className="ln"
      data-gym={data.remember || undefined}
      style={{ '--past': `${past}px` } as CSSProperties}
      data-ready={past > 0 || undefined}
    >
      <header className="ln-head">
        <Mark waits={waits.slice(0, 3).map((x) => x.d)} />
        <div className="ln-head-says">
          <h1>{t.title}</h1>
          <div className="ln-facts-row">
            {sum(mine) ? (
              <button
                type="button"
                className="ln-fact"
                data-hint={t.counted}
                data-hint-tap
              >
                <Told look={others ? 'cloth' : null}>
                  {t.toDecide(sum(mine))}
                </Told>
                <Info size={15} aria-hidden />
              </button>
            ) : (
              <p>{t.allClear}</p>
            )}
            {others ? (
              <button
                type="button"
                className="ln-fact"
                data-hint={others.hint}
                data-hint-tap
              >
                <Told look="other">{others.text}</Told>
                <Info size={15} aria-hidden />
              </button>
            ) : null}
            {oldest ? (
              <button
                type="button"
                className="ln-fact ln-fact-go"
                data-other={!plan.mine(oldest.i) || undefined}
                data-hint={t.openIt}
                aria-haspopup="dialog"
                onClick={() => show(oldest.i.key)}
              >
                <Hourglass size={15} aria-hidden />
                <span>
                  {t.longest} <b>{t.waited(oldest.d)}</b>
                  {whose ? (
                    /* A sentence of the reader's language, even when it begins with a name of the other one. */
                    <bdi
                      dir={locale === 'ar' ? 'rtl' : 'ltr'}
                      className="ln-fact-who"
                    >
                      {whose}
                    </bdi>
                  ) : null}
                </span>
                <ChevronRight size={15} className="dk-flip" aria-hidden />
              </button>
            ) : null}
          </div>
        </div>
        <Fresh onGone={() => setTold((x) => x + 1)} />
      </header>
      {kinds.length > 1 || data.find ? (
        <div className="ln-controls" data-slide="controls">
          {kinds.length > 1 ? (
            <Segments<Kind | 'all'>
              label={t.filter}
              value={filter}
              onChange={setOnly}
              options={[
                {
                  value: 'all',
                  label: t.all,
                  count: plan.sums ? sum(items) : undefined,
                  hint: t.counted,
                },
                ...kinds.map((k) => {
                  const some = items.filter((i) => i.kind === k);
                  const people = some.reduce((n, i) => n + countOf(i), 0);
                  return {
                    value: k,
                    label: t.kinds[k],
                    /* Only decisions are counted, so these add up to All. */
                    count: sum(some) || undefined,
                    hint: t.inside[k]?.(people, some.length),
                  };
                }),
              ]}
            />
          ) : (
            <span />
          )}
          {data.find ? (
            <Find
              field={field}
              onDown={() =>
                board.current
                  ?.querySelector<HTMLElement>('.ln-row [data-key]')
                  ?.focus()
              }
            />
          ) : null}
          {/* One kind has nothing to be gathered by. */}
          {kinds.length > 1 ? (
            <Segments<By>
              quiet
              label={t.by}
              value={by}
              onChange={setBy}
              options={[
                {
                  value: 'kind',
                  label: t.byKind,
                  hint: t.byKind,
                  icon: <ListOrdered size={18} aria-hidden />,
                },
                {
                  value: 'place',
                  label: t.byPlace,
                  hint: t.byPlace,
                  icon: <plan.byIcon size={18} aria-hidden />,
                },
              ]}
            />
          ) : null}
        </div>
      ) : null}
      <Only />
      <div
        ref={board}
        className="ln-board"
        data-slide="board"
        data-enter={entering || undefined}
        onKeyDown={arrows}
        onPointerOver={(e) => e.pointerType === 'mouse' && point(e)}
        onPointerLeave={() => axis.current?.leave()}
        onFocus={(e) => e.target.matches(':focus-visible') && point(e)}
        onBlur={() => axis.current?.leave()}
        onClick={(e) => {
          const row = (e.target as Element).closest<HTMLElement>('[data-row]');
          if (row) show(row.dataset.row!);
        }}
      >
        <div ref={ground} className="ln-ground" aria-hidden />
        <div className="ln-axis" aria-hidden>
          <span />
          <div ref={pastRef} dir="ltr">
            <When
              ref={axis}
              past={past}
              dir={shell.dir}
              ticks={ticks}
              lines={lines}
            />
            <b data-old={data.stale || undefined}>
              <bdi>{data.stale ? t.asOf(timeText(now, locale)) : t.now}</bdi>
            </b>
          </div>
          <div dir="ltr">{hasNext ? <span>{t.coming}</span> : null}</div>
        </div>
        <div className="ln-lines" ref={setLines} aria-hidden dir="ltr">
          {TICKS.map((d) => (
            <i key={d} style={{ left: `${at(d) * 100}%` }} />
          ))}
          <b />
        </div>
        {!view.length && data.find && (data.find.text || data.news?.on) ? (
          <Nobody />
        ) : null}
        {groups.map((g) => {
          const shown = cut(g);
          const rest = g.items.length - shown.length;
          return (
            <section key={`${by}-${g.key}`} className="ln-group">
              {heading(g)}
              <ul>
                {shown.map((i) => (
                  <RowOf
                    key={i.key}
                    item={i}
                    by={by}
                    past={past}
                    now={now}
                    compact={compact}
                    n={Math.min(9, n++)}
                    blocked={i.kind === 'registration' && !!heldUp(i, view)}
                  />
                ))}
              </ul>
              {rest > 0 || wide.has(g.key) ? (
                <button
                  type="button"
                  className="ln-text ln-rest"
                  data-glide={`rest:${by}:${g.key}`}
                  onClick={() => {
                    const next = new Set(wide);
                    if (!next.delete(g.key)) next.add(g.key);
                    setWide(next);
                  }}
                >
                  {rest > 0 ? t.moreOf(rest) : t.fewer}
                </button>
              ) : null}
            </section>
          );
        })}
        {!whole.length && plan.Empty ? (
          <plan.Empty />
        ) : calm.length && !data.all ? (
          <ul className="ln-calm">
            {calm.map((k, n) => (
              <li
                key={k}
                data-glide={`calm:${k}`}
                style={{ '--n': n } as CSSProperties}
              >
                <CircleCheck size={20} aria-hidden />
                {t.clear[k]}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <Snack onSeats={(key) => show(key)} />
      <Hints dir={shell.dir} />

      {!compact && opened && past > 0 ? (
        <Unroll
          item={opened}
          origin={origin}
          reveal={reveal}
          past={past}
          edge={edge}
          tile={<Tile item={opened} size={36} />}
          place={<Name item={opened} />}
          label={t.short(opened)}
          wait={waitText(opened, now, locale, t, plan)}
          done={said}
          closing={closing}
          onClose={close}
          onClosed={after}
          first={place <= 0}
          last={place === line.length - 1}
          onAim={(x, y) => {
            const row = [
              ...(board.current?.querySelectorAll<HTMLElement>('[data-row]') ??
                []),
            ].find((el) => {
              const r = el.getBoundingClientRect();
              return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
            });
            if (row) show(row.dataset.row!);
          }}
          onStep={(n) => {
            if (!line[place + n]) return;
            setThere(null);
            show(line[place + n]!.key);
          }}
          there={there === opened.key}
        >
          <Card item={opened} />
        </Unroll>
      ) : null}
      {compact && opened ? (
        <Sheet
          id={opened.key}
          there={there === opened.key}
          label={t.short(opened)}
          closing={closing}
          onClose={close}
          onClosed={after}
          head={
            <header
              className="ln-sheet-head ln-skin"
              data-look={plan.look(opened)}
              data-scope-theme={bright(plan.look(opened)) ? 'light' : undefined}
            >
              <i className="ln-cloth" />
              <i className="ln-grab" aria-hidden />
              {said ? (
                <span className="ln-done-tile" aria-hidden>
                  <CircleCheck size={24} />
                </span>
              ) : (
                <Tile item={opened} size={40} />
              )}
              <span className="ln-strip-say">
                <h2 tabIndex={-1}>
                  <bdi role={said ? 'status' : undefined}>
                    {said ?? t.short(opened)}
                  </bdi>
                </h2>
                <span className="ln-strip-sub">
                  <Name item={opened} />
                  {said ? null : (
                    <bdi className="ln-strip-wait">
                      {waitText(opened, now, locale, t, plan)}
                    </bdi>
                  )}
                </span>
              </span>
              <button
                type="button"
                className="ln-sheet-x"
                aria-label={t.close}
                onClick={close}
              >
                <X size={20} aria-hidden />
              </button>
            </header>
          }
        >
          <div className="ln-roll-in" inert={finished} key={opened.key}>
            <Card item={opened} />
          </div>
        </Sheet>
      ) : null}
    </main>
  );
}

/** A number that has bars of its own on the board wears their colour, and stands out from its words. */
function Told({ look, children }: { look: Look | null; children: string }) {
  if (!look) return children;
  const [, n, rest] = /^([\d,]+)(.*)$/.exec(children) ?? [];
  return (
    <span className="ln-told">
      <i className="ln-skin" data-look={look} aria-hidden />
      {n ? (
        <>
          <b>{n}</b>
          {rest}
        </>
      ) : (
        children
      )}
    </span>
  );
}

/** One thing waiting. It draws itself again only when it changes itself. */
const RowOf = memo(function RowOf({
  item: i,
  by,
  past,
  now,
  compact,
  blocked,
  n,
}: {
  item: Item;
  by: By;
  past: number;
  now: number;
  compact: boolean;
  blocked: boolean;
  n: number;
}) {
  const { shell, locale } = useParts();
  const { t } = useLine();
  const { plan } = usePriorities();
  const look = plan.look(i);
  const ahead = plan.ahead(i, now);
  const d = days(i, now);
  const label = t.short(i);
  const wait = waitText(i, now, locale, t, plan);
  /* A full workspace is a pin at now. Since when, where that is recorded, is said in words. */
  const bar = look === 'pin' ? null : d;
  const size = bar === null ? 0 : Math.max((1 - at(bar)) * past, 22);
  const words = needs(label, wait);
  /* Where time is narrow the seats note keeps its icon, then leaves: the card says it in full. */
  const note = !blocked
    ? 0
    : compact
      ? 118
      : ([118, 34].find((w) => words + w - 56 <= Math.max(size, past - size)) ??
        0);
  const room = words + note;
  /* Inside when it fits. Beside the bar when that fits. When neither quite does, wherever there is more room. */
  const inside = room < size || (room > past - size && size > past / 2);
  const Icon = plan.icons[i.kind]!;
  const name = (
    <span className="ln-name" aria-hidden={!compact || undefined}>
      {by === 'kind' ? (
        <Tile item={i} size={compact ? 36 : 30} />
      ) : (
        <span className="ln-kind-tile" aria-hidden>
          <Icon size={17} />
        </span>
      )}
      {i.fresh ? <i className="ln-fresh-dot" aria-hidden /> : null}
      {by === 'kind' ? <Name item={i} hint /> : <span>{t.kinds[i.kind]}</span>}
    </span>
  );
  const chip = blocked ? (
    <span className={note ? 'ln-chip' : 'sr-only'}>
      <UsersRound size={14} aria-hidden />
      <span className={note === 34 ? 'sr-only' : undefined}>{t.noSeats}</span>
    </span>
  ) : null;
  const says = (
    <span className="ln-say" dir={shell.dir}>
      <bdi data-label>{label}</bdi>
      {chip}
      <bdi className="ln-wait">{wait}</bdi>
    </span>
  );
  const common = {
    type: 'button' as const,
    'data-key': i.key,
    'data-look': look,
    'data-what': i.kind,
    'aria-haspopup': 'dialog' as const,
  };
  const seat = i.kind === 'capacity' ? i.seats[0] : undefined;
  const seats = seat ? t.seatsShort(seat.used, seat.limit) : '';
  const cap =
    i.kind === 'capacity' ? (
      <span
        className="ln-pin"
        data-from
        style={
          {
            '--w': `${Math.max(116, seats.length * 9 + 48)}px`,
          } as CSSProperties
        }
      >
        <UsersRound size={16} aria-hidden />
        <span aria-hidden dir="ltr">
          {seats}
        </span>
        <span className="sr-only">
          {seat ? `${t.seatsShortSr(seat.used, seat.limit)}. ` : null}
          {i.since === null ? t.noStart : null}
        </span>
      </span>
    ) : null;
  return (
    <li
      className="ln-row"
      data-row={i.key}
      data-glide={`row:${i.key}`}
      style={{ '--n': n } as CSSProperties}
    >
      {compact ? (
        <button {...common} className="ln-phone">
          {name}
          <span className="ln-phone-say">
            <bdi>{label}</bdi>
            {chip}
          </span>
          {cap ?? <bdi className="ln-wait">{wait}</bdi>}
          {ahead.some((b) => b.n) ? (
            <span className="ln-phone-ahead" dir="ltr" aria-hidden>
              <Beads of={ahead} />
            </span>
          ) : null}
          {bar === null ? null : (
            <span className="ln-phone-track" dir="ltr" aria-hidden>
              <i
                className="ln-fill ln-skin"
                data-look={look}
                data-scope-theme={bright(look) ? 'light' : undefined}
                style={{ inlineSize: `${Math.max(3, (1 - at(bar)) * 100)}%` }}
              >
                <i
                  className="ln-cloth"
                  style={{ width: `${100 / Math.max(0.03, 1 - at(bar))}%` }}
                />
              </i>
            </span>
          )}
        </button>
      ) : (
        <>
          {name}
          <span className="ln-past" dir="ltr">
            <button {...common} className="ln-bar">
              {inside ? null : says}
              {cap ??
                (bar === null ? (
                  <span className="ln-due-at" data-from />
                ) : (
                  <span
                    className="ln-fill ln-skin"
                    data-from
                    data-look={look}
                    data-scope-theme={bright(look) ? 'light' : undefined}
                    data-over={bar > FAR || undefined}
                    style={{ inlineSize: size }}
                  >
                    <i className="ln-cloth" />
                    <Arrivals item={i} past={past} size={size} />
                    {inside ? says : null}
                  </span>
                ))}
              <span className="sr-only" dir={shell.dir}>
                <Name item={i} />
                {i.fresh ? `. ${t.news(i.fresh)}` : null}
              </span>
            </button>
          </span>
          <span className="ln-future" dir="ltr" aria-hidden>
            <Beads of={ahead} />
          </span>
        </>
      )}
    </li>
  );
});

/** What is still to come, on the far side of now. Never a bar: nothing there has waited. */
function Beads({ of }: { of: readonly Bead[] }) {
  if (of.every((b) => b.n === undefined))
    return of.map((b) => (
      <i key={b.to} style={{ '--to': b.to } as CSSProperties} />
    ));
  const most = Math.max(...of.map((b) => b.n ?? 0));
  const last = of.findLast((b) => b.n);
  return (
    <span
      className="ln-beads"
      style={{ '--to': last?.to ?? 0 } as CSSProperties}
    >
      {of.map((b) =>
        b.n ? (
          <b
            key={b.to}
            data-hot={b.hot || undefined}
            style={
              { '--at': b.to, '--d': Math.sqrt(b.n / most) } as CSSProperties
            }
          />
        ) : null,
      )}
    </span>
  );
}

/**
 * Inside a bar, each later arrival lies over the ones before it, like cards on a deck. You can see whether three
 * payments all slipped at once or one after another.
 */
function Arrivals({
  item,
  past,
  size,
}: {
  item: Item;
  past: number;
  size: number;
}) {
  const { now } = usePriorities();
  const each =
    'rows' in item
      ? item.kind === 'payroll'
        ? []
        : item.rows.map((r) => r.days)
      : 'spread' in item && item.spread
        ? /* Everybody in it, not only the first few who came along. */
          item.spread.flatMap((n, d) => (n ? [d + 0.5] : []))
        : 'people' in item && item.kind !== 'smaller' && item.kind !== 'ending'
          ? item.people.map((p) => (now - (p.at ?? now)) / DAY)
          : [];
  /* The first to arrive is the bar itself. */
  const all = [...new Set(each)]
    .sort((a, b) => b - a)
    .slice(1)
    .map((d) => Math.round((1 - at(d)) * past));
  const starts = [...new Set(all)].filter((x) => x < size - 10 && x > 14);
  const step = Math.max(1, Math.ceil(starts.length / 5));
  return (
    <>
      {starts
        .filter((_, i) => i % step === 0)
        .map((x) => (
          <i key={x} className="ln-layer" style={{ width: x }} />
        ))}
    </>
  );
}

/** The board shows a part of what waits: which part, how many, and everything again in one press. */
function Only() {
  const { t } = useLine();
  const { find, news, items, all } = usePriorities();
  const n = items.reduce((x, i) => x + countOf(i), 0);
  if (!all || !find || find.failed || !n) return null;
  return (
    <p className="ln-only" role="status" data-slide="only">
      {find.busy ? null : <span>{t.only(find.text, !!news?.on, n)}</span>}
      <button
        type="button"
        className="ln-text"
        onClick={() => {
          find.set('');
          news?.set(false);
        }}
      >
        {t.showAll}
      </button>
    </p>
  );
}

/** Looked for and not found. It says so on the board, and the way back is under it. */
function Nobody() {
  const { t } = useLine();
  const { find, news } = usePriorities();
  return (
    <div className="ln-nobody" role="status">
      <p>
        {find?.failed ? t.findFailed : find?.text ? t.findNone : t.newsNone}
      </p>
      <button
        type="button"
        className="ln-second"
        onClick={() => {
          if (find?.failed) return find.set(find.text);
          find?.set('');
          news?.set(false);
        }}
      >
        <span>{find?.failed ? t.retry : t.showAll}</span>
      </button>
    </div>
  );
}

/** What just happened, out of the way of the board, with the way back when there is one. */
function Snack({ onSeats }: { onSeats: (key: string) => void }) {
  const { t } = useLine();
  const { last, dismiss, items } = usePriorities();
  const stays = !!last?.undo || !!last?.missed;
  const bye = useRef(dismiss);
  useEffect(() => {
    bye.current = dismiss;
  });
  useEffect(() => {
    if (!last || stays) return;
    const id = setTimeout(() => bye.current(), 6000);
    return () => clearTimeout(id);
  }, [last, stays]);
  const seats =
    last?.missed?.reason === 'seats' &&
    items.find((i) => i.kind === 'capacity' && i.ws === last.item.ws);
  return (
    <div className="ln-snack-slot" role="status">
      <AnimatePresence mode="popLayout">
        {last ? (
          <motion.div
            key={last.id}
            className="ln-snack"
            data-warn={last.missed ? true : undefined}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8, transition: { duration: 0.15 } }}
            transition={{ type: 'spring', duration: 0.36, bounce: 0 }}
          >
            {last.missed ? (
              <AlertTriangle size={18} aria-hidden />
            ) : (
              <CircleCheck size={18} aria-hidden />
            )}
            <p>
              {last.missed ? (
                <bdi>
                  {last.item.kind === 'capacity'
                    ? t.limitKept(last.missed.reason)
                    : t.missed(last.n, last.missed)}
                </bdi>
              ) : (
                <>
                  <b>{last.says ?? t.done(last.item.kind, last.n)}</b>{' '}
                  {last.alone ? null : (
                    <span>
                      <Name item={last.item} />
                    </span>
                  )}
                </>
              )}
            </p>
            {last.undo ? (
              <button type="button" onClick={last.undo}>
                <Undo2 size={16} className="dk-flip" aria-hidden />
                {t.undo}
              </button>
            ) : null}
            {seats ? (
              <button type="button" onClick={() => onSeats(seats.key)}>
                {t.seeSeats}
              </button>
            ) : null}
            <button
              type="button"
              className="ln-snack-x"
              aria-label={t.dismiss}
              onClick={dismiss}
            >
              <X size={16} aria-hidden />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------- quiet states */

/** Also drawn before there is any data, so it is told whose board it is. */
export function Bones({ plan }: { plan: LinePlan }) {
  const t = plan.words(useParts().locale);
  return (
    <main className="ln" aria-busy>
      <p className="sr-only" role="status">
        {t.loading}
      </p>
      <header className="ln-head">
        <Mark waits={[1, 0.6, 0.25]} />
        <div>
          <h1>{t.title}</h1>
          <div className="ln-facts-row">
            <i className="ln-bone" style={{ inlineSize: 220 }} />
          </div>
        </div>
      </header>
      <div className="ln-bone ln-bone-seg" />
      <div className="ln-board" data-bone>
        <div className="ln-lines" aria-hidden dir="ltr">
          <b />
        </div>
        {plan.order.slice(0, 5).map((k, n) => (
          <div key={k} className="ln-group">
            <h2 className="ln-group-name">{t.kinds[k]}</h2>
            {Array.from({ length: n < 2 ? 2 : 1 }, (_, i) => (
              <div key={i} className="ln-row">
                <span className="ln-name">
                  <i className="ln-bone ln-bone-tile" />
                  <i className="ln-bone" style={{ inlineSize: '58%' }} />
                </span>
                <span className="ln-past" dir="ltr">
                  <i
                    className="ln-bone ln-bone-bar"
                    style={{
                      inlineSize: `${[58, 34, 44, 26, 30][n]! - i * 13}%`,
                    }}
                  />
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </main>
  );
}

/** The line is cut: we cannot see what is waiting. Says what is safe before asking for anything. */
function Lost() {
  const { t } = useLine();
  const { busy, retry, remember } = usePriorities();
  return (
    <main className="ln" data-gym={remember || undefined}>
      <header className="ln-head">
        <Mark waits={[0.4, 0.4, 0.4]} />
        <div>
          <h1>{t.title}</h1>
        </div>
      </header>
      <section className="ln-board ln-lost-board" role="alert">
        <div className="ln-cutline" aria-hidden dir="ltr">
          <i />
          <i />
        </div>
        <h2>{t.failTitle}</h2>
        <p>{t.failBody}</p>
        <button
          type="button"
          className="ln-go"
          data-busy={busy || undefined}
          onClick={retry}
        >
          <span>{t.retry}</span>
        </button>
      </section>
    </main>
  );
}
