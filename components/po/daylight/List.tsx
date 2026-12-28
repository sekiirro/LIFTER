'use client';

/** Every workspace on its own sheet of light. The name is always in the same place; the figure rides where the light ends. */
import { Hourglass, PackageOpen, PenLine } from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  asks,
  closed,
  type Draft,
  type Workspace,
} from '../../../lib/platform-owner/directory';
import { Face } from './People';
import { Pie } from './glyphs';
import { Said } from './Said';
import type { Sheet } from './light';
import type { Sun } from './Sky';
import { useDay } from './store';
import { css, Logo } from './ui';
import {
  arabic,
  cash,
  dayMonth,
  monthYear,
  num,
  part,
  whole,
  type Shows,
} from './words';

/** `v` is how far the light reaches, 0 to 1; `all` how far it could. `open` has no end, `dark` has no light, `over` is so much more than the rest that it leaves the page, a `hole` is on its way. */
export type Row = {
  id: string;
  kind: 'lit' | 'open' | 'dark' | 'draft' | 'hole';
  v: number;
  all: number;
  over?: boolean;
  w?: Workspace;
  s?: Draft;
};
export type Geo = {
  W: number;
  pad: number;
  pitch: number;
  name: number;
  from: number;
  to: number;
  size: 'xl' | 'l' | 'm' | 's' | 'xs';
  phone: boolean;
};
export function geometry(W: number, n: number, shows: Shows): Geo {
  const phone = W < 720;
  const pad = phone ? 20 : Math.max(32, (W - 1560) / 2);
  const size =
    n <= 3 ? 'xl' : n <= 6 ? 'l' : n <= 12 ? 'm' : n <= 40 ? 's' : 'xs';
  const pitch = phone
    ? { xl: 148, l: 96, m: 84, s: 80, xs: 72 }[size]
    : { xl: n === 1 ? 300 : n === 2 ? 248 : 206, l: 112, m: 76, s: 60, xs: 48 }[
        size
      ];
  const name = phone ? 0 : { xl: 520, l: 430, m: 380, s: 350, xs: 320 }[size];
  const from = phone ? pad + 46 : pad + Math.min(name, W * 0.34);
  /* The longest thing that can be said after the light always has its room. */
  const say =
    { brought: 236, seats: 268, clients: 214, age: 352 }[shows] *
    (size === 'xl' ? 1.24 : size === 'l' ? 1.1 : 1);
  return {
    W,
    pad,
    pitch,
    name: from,
    from,
    to: phone ? W - 34 : W - pad - Math.min(say, W * 0.42),
    size,
    phone,
  };
}
export const ageOf = (opened: string, today: string) =>
  Math.max(0, (Date.parse(today) - Date.parse(opened)) / (30.44 * 864e5));
/** Packages that do not agree stand between their two ends. */
export const shareOf = (w: Workspace) => w.share ?? (w.low + w.high) / 2;

export function sheetOf(
  x: Row,
  i: number,
  g: Geo,
  top: number,
  share: number,
): Sheet {
  const y =
    top +
    (i + 1) * g.pitch -
    (g.phone ? 8 : g.size === 'xl' ? g.pitch * 0.23 : g.pitch * 0.12);
  const at = (v: number) =>
    g.from + (v > 0 ? Math.max(24, v * (g.to - g.from)) : 0);
  const none = x.kind === 'dark' || x.kind === 'draft' || x.kind === 'hole';
  /* Ready, and nothing yet: a first line of light, so it is never taken for one nobody can join. */
  const first = x.kind === 'lit' && x.v <= 0;
  const tip = x.over ? g.W + 260 : first ? g.from + 30 : at(x.v);
  return {
    y,
    h: g.pitch * (first ? 0.3 : g.size === 'xl' && !g.phone ? 1.16 : 1.02),
    tip,
    reach: x.kind === 'open' ? g.W + 260 : Math.max(tip, x.all ? at(x.all) : 0),
    hem: none
      ? 0
      : Math.max(share ? 1.3 : 0, Math.min(0.5, share / 100) * g.pitch * 0.82),
    gain: none ? 0 : first ? 0.62 : 1,
    open: x.kind === 'open' ? 0.35 : 0,
    lit: 0,
    from: g.phone ? 0 : g.from,
  };
}

/** The light lands once, the most first. Coming back or changing what it shows is a movement, never a second entrance. */
let landed = false;
const NOBODY: ReadonlySet<string> = new Set();
export function List({
  rows,
  shows,
  geo: g,
  sun,
  away,
  land,
  today,
  onOpen,
}: {
  /** On its way back to its line. */ land: string | null;
  rows: Row[];
  shows: Shows;
  geo: Geo;
  sun: Sun;
  away: string | null;
  today: string;
  onOpen: (id: string) => void;
}) {
  const { locale, n, held, need, want } = useDay();
  const box = useRef<HTMLUListElement>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [first, setFirst] = useState(0);
  const hand = useRef<number | null>(null);
  const where = useRef<HTMLSpanElement>(null);
  const long = rows.length > 40;
  const span = long ? Math.ceil(1200 / g.pitch) + 14 : rows.length;
  const back = land && long ? rows.findIndex((x) => x.id === land) : -1;
  /* The one that comes back is drawn even if the list was left somewhere else. */
  const start =
    back >= 0 && (back < first || back >= first + span - 6) ? back - 12 : first;
  const a = long ? Math.max(0, Math.min(rows.length - span, start)) : 0;
  const seen = useMemo(() => rows.slice(a, a + span), [rows, a, span]);
  const [arriving, setArriving] = useState(() => !landed);
  /* Until the page has its real width nothing slides into place, it is simply there. */
  const [laid, setLaid] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setLaid(true), 120);
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => {
    const id = window.setTimeout(() => setArriving(false), 1300);
    return () => window.clearTimeout(id);
  }, []);

  /* The page moves under a still hand: what is under it changes. */
  useEffect(() => {
    const see = () => {
      if (hand.current === null || !box.current) return;
      const k = Math.floor(
        (hand.current - box.current.getBoundingClientRect().top) / g.pitch,
      );
      setHot(rows[k]?.id ?? null);
    };
    window.addEventListener('scroll', see, { passive: true });
    return () => window.removeEventListener('scroll', see);
  }, [rows, g.pitch]);
  useEffect(() => {
    if (!long) return;
    const see = () => {
      const top = box.current?.getBoundingClientRect().top ?? 0;
      setFirst(Math.floor(((-top + 60) / g.pitch - 6) / 6) * 6);
      const from = Math.min(
        rows.length,
        Math.max(1, Math.round((150 - top) / g.pitch) + 1),
      );
      const to = Math.max(
        from,
        Math.min(rows.length, Math.floor((window.innerHeight - top) / g.pitch)),
      );
      if (where.current)
        where.current.textContent = n.where(from, to, rows.length);
      need(from - 1, to);
    };
    see();
    window.addEventListener('scroll', see, { passive: true });
    return () => window.removeEventListener('scroll', see);
  }, [long, g.pitch, rows.length, n, need]);

  /* What has left the list steps back and is gone; what stays travels by itself. */
  const [gone, setGone] = useState<{ x: Row; i: number }[]>([]);
  const [had, setHad] = useState(rows);
  /* In another order they pass each other, so for that moment only their light is seen. */
  const [passing, setPassing] = useState<ReadonlySet<string>>(NOBODY);
  if (had !== rows) {
    const here = new Set(rows.map((x) => x.id));
    const was = new Map(had.map((x, i) => [x.id, i]));
    const stay = rows.filter((x) => was.has(x.id));
    if (
      !away &&
      stay.some((x, i) => i > 0 && was.get(x.id)! < was.get(stay[i - 1]!.id)!)
    )
      setPassing(
        new Set(rows.flatMap((x, i) => (was.get(x.id) === i ? [] : [x.id]))),
      );
    setGone(
      long
        ? []
        : had
            .map((x, i) => ({ x, i }))
            .filter(({ x }) => !here.has(x.id))
            .slice(0, 30),
    );
    setHad(rows);
  }
  useEffect(() => {
    if (!passing.size) return;
    const id = window.setTimeout(() => setPassing(NOBODY), 330);
    return () => window.clearTimeout(id);
  }, [passing]);
  useEffect(() => {
    if (!gone.length) return;
    const id = window.setTimeout(() => setGone([]), 260);
    return () => window.clearTimeout(id);
  }, [gone]);

  /* The light follows. While one is open its own page moves its sheet, and the others are drawn back to the side. */
  const last = useRef<{ rows: Row[]; away: string | null; g: Geo } | null>(
    null,
  );
  useLayoutEffect(() => {
    const light = sun.current;
    const el = box.current;
    if (!light || !el || away) {
      if (last.current) last.current = { ...last.current, away };
      return;
    }
    const was = last.current;
    const root = el.closest<HTMLElement>('.dl')!;
    const top =
      el.getBoundingClientRect().top - root.getBoundingClientRect().top;
    const scrolling = !!was && was.rows === rows && was.g === g && !was.away;
    const back = !!was?.away;
    const here = new Set<string>();
    const first = !landed && !light.ids().some((id) => !id.startsWith('wait'));
    landed = true;
    seen.forEach((x, k) => {
      if (x.kind === 'hole') return;
      const to = sheetOf(x, a + k, g, top, x.w ? shareOf(x.w) : 0);
      if (hot && !g.phone)
        Object.assign(to, x.id === hot ? { lit: 1 } : { gain: to.gain * 0.62 });
      here.add(x.id);
      if (light.has(x.id))
        light.set(x.id, to, back ? 'open' : scrolling ? 'quick' : 'calm');
      else if (scrolling && long) light.place(x.id, to);
      else if (first)
        light.set(
          x.id,
          to,
          'calm',
          { ...to, tip: g.from * 0.5, reach: g.from * 0.5, hem: 0, gain: 0 },
          Math.min(k, 16) * 0.036,
        );
      else light.set(x.id, to, back ? 'open' : 'calm');
    });
    for (const id of light.ids())
      if (!here.has(id))
        light.drop(id, scrolling && long ? 'hand' : back ? 'open' : 'quick');
    last.current = { rows, away: null, g };
  }, [seen, rows, a, g, hot, away, sun, long]);

  /* What is known about the one that is looked at is ready before it is opened, and its figure makes room for three words more. */
  useEffect(() => {
    if (!hot || away) return;
    const id = window.setTimeout(() => want(hot), 110);
    return () => window.clearTimeout(id);
  }, [hot, away, want]);
  useLayoutEffect(() => {
    if (g.phone) return;
    const wide = g.size === 'xl';
    const all = [
      ...box.current!.querySelectorAll<HTMLElement>(
        wide ? 'li' : `li[data-id="${CSS.escape(hot ?? '')}"]`,
      ),
    ].flatMap((el) => {
      const facts = el.querySelector<HTMLElement>('.dl-facts');
      if (!facts) return [];
      const width = (what: string) =>
        el.querySelector<HTMLElement>(what)?.offsetWidth ?? 0;
      const most = g.W - g.pad - width('.dl-fig') - 12;
      /* The words that would leave no room for the figure are left out, the last one first. */
      let end = g.pad + width('.wx-logo') + (wide ? 20 : 14);
      let fits = 0;
      for (const x of facts.children) {
        const next = end + (x as HTMLElement).offsetWidth + (wide ? 22 : 20);
        if (fits && next > most) break;
        end = next;
        fits++;
      }
      if (wide) end = Math.max(end, g.pad + width('.dl-who') + 20);
      const figure = parseFloat(el.style.getPropertyValue('--x')) + 46;
      const push = Math.max(0, Math.round(Math.min(end, most) + 12 - figure));
      return [{ el, push, fits }];
    });
    for (const { el, push, fits } of all) {
      el.style.setProperty('--push', `${push}px`);
      el.dataset.fits = String(fits);
    }
    return () =>
      all.forEach(({ el }) => {
        el.style.removeProperty('--push');
        delete el.dataset.fits;
      });
  }, [hot, g, rows]);

  const move = (e: PointerEvent<HTMLUListElement>) => {
    if (e.pointerType === 'touch' || away) return;
    const r = e.currentTarget
      .closest('.dl')!
      .querySelector('.dl-sky')!
      .getBoundingClientRect();
    sun.current?.point(
      locale === 'ar' ? r.right - e.clientX : e.clientX - r.left,
      e.clientY - r.top,
    );
    hand.current = e.clientY;
    const k = Math.floor(
      (e.clientY - e.currentTarget.getBoundingClientRect().top) / g.pitch,
    );
    const id = (rows[k]?.kind !== 'hole' && rows[k]?.id) || null;
    if (id !== hot) setHot(id);
  };
  const keys = (e: KeyboardEvent<HTMLUListElement>) => {
    const by = {
      ArrowDown: 1,
      ArrowUp: -1,
      Home: -1e6,
      End: 1e6,
      PageDown: 8,
      PageUp: -8,
    }[e.key];
    if (!by) return;
    e.preventDefault();
    const at = Math.max(
      0,
      rows.findIndex((x) => x.id === (cursor ?? rows[0]?.id)),
    );
    const to = Math.max(0, Math.min(rows.length - 1, at + by));
    if (rows[to]!.kind === 'hole') need(to, to);
    const id = rows[to]!.id;
    setCursor(id);
    if (long) setFirst(Math.max(0, to - 10));
    requestAnimationFrame(() => {
      const el = box.current?.querySelector<HTMLElement>(
        `[data-id="${CSS.escape(id)}"] button`,
      );
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: 'nearest' });
    });
  };
  const stop =
    cursor && rows.some((x) => x.id === cursor) ? cursor : rows[0]?.id;

  const figure = (x: Row) => {
    const w = x.w;
    if (!w) return null;
    if (w.life !== 'live')
      return {
        b: '',
        s: w.stopped
          ? (w.life === 'archived' ? n.put : n.stopped)(
              dayMonth(w.stopped, locale),
            )
          : '',
      };
    if (shows === 'brought')
      return w.brought === null ? null : { b: whole(w.brought), s: 'EGP' };
    if (shows === 'clients') return { b: num(w.clients), s: n.unit(w.clients) };
    if (shows === 'age')
      return {
        b: n.months(Math.floor(ageOf(w.opened, today))),
        s: monthYear(w.opened.slice(0, 7), locale),
      };
    const used = w.used;
    return w.limit === null
      ? { b: num(used), s: n.noLimit }
      : used >= w.limit
        ? { b: num(w.limit), s: n.isFull }
        : { b: num(used), s: n.of(used, w.limit).replace(/^\S+\s/, '') };
  };
  const line = (x: Row, i: number, out?: boolean) => {
    const w = x.w;
    const s = sheetOf(x, i, g, 0, 0);
    /* The figure stands where the light ends: after the last seat when there is a limit, after the last person when there is none. */
    const end = x.over || x.kind === 'open' ? g.to : Math.max(s.tip, s.reach);
    const f = figure(x);
    const wait = w ? asks(w) : 0;
    const none = !!w && closed(w);
    if (x.kind === 'hole')
      return (
        <li
          key={x.id}
          data-id={x.id}
          data-kind="hole"
          aria-hidden
          style={css({ '--y': `${i * g.pitch}px`, '--i': i % 7 })}
        >
          <i />
        </li>
      );
    const who = w
      ? { name: w.name, mark: w.mark }
      : { name: x.s!.name.trim() || n.unnamed, mark: x.s! };
    return (
      <li
        key={x.id}
        data-id={x.id}
        data-kind={x.kind}
        data-hot={(hot === x.id && !out) || undefined}
        data-out={out || undefined}
        inert={out}
        data-gone={away === x.id || undefined}
        data-passing={passing.has(x.id) || undefined}
        data-land={(land === x.id && !out) || undefined}
        style={css({
          '--i': Math.min(i, 16),
          '--y': `${i * g.pitch}px`,
          '--x': `${end}px`,
          '--wide': `${g.size === 'xl' ? g.W - 2 * g.pad - 210 : Math.min(680, end - g.pad - 30)}px`,
        })}
      >
        <button
          type="button"
          tabIndex={x.id === stop && !away ? 0 : -1}
          onPointerDown={() => w && want(x.id)}
          onClick={() => onOpen(x.id)}
          onFocus={(e) => {
            if (e.currentTarget.matches(':focus-visible')) {
              setCursor(x.id);
              if (e.currentTarget.parentElement!.dataset.land === undefined)
                setHot(x.id);
            }
          }}
          onBlur={() => setHot((h) => (h === x.id ? null : h))}
        >
          <span className="dl-who">
            <Logo
              {...who}
              size={{ xl: 60, l: 46, m: 38, s: 32, xs: 26 }[g.size]}
            />
            <span>
              <span className="dl-name">
                <bdi title={who.name} data-ar={arabic(who.name)}>
                  {who.name}
                </bdi>
                {held[x.id] ? (
                  <i
                    className="dl-held"
                    title={n.held}
                    role="img"
                    aria-label={n.held}
                  />
                ) : null}
                {wait ? (
                  <span
                    className="dl-ask"
                    title={w!.waiting
                      .map((q) => n.asks[q.kind](q.n))
                      .join('، ')}
                  >
                    <Hourglass
                      size={g.size === 'xl' ? 15 : 13}
                      strokeWidth={2.4}
                      aria-hidden
                    />
                    <span aria-hidden>{num(wait)}</span>
                    <span className="sr-only">{n.waits(wait)}</span>
                  </span>
                ) : null}
              </span>
              {g.size === 'xl' || g.phone ? (
                w ? (
                  <Facts w={w} short={g.phone} />
                ) : (
                  <small className="dl-soft">{n.draft}</small>
                )
              ) : null}
              {w && g.size !== 'xl' && !g.phone && hot === x.id && !out ? (
                <Facts w={w} />
              ) : null}
            </span>
          </span>
          {f && !(none && shows === 'brought') ? (
            <span className="dl-fig">
              <Said b={f.b} s={f.s} ltr={f.s === 'EGP'} />
            </span>
          ) : null}
          {none && shows === 'brought' && (g.size !== 'xl' || g.phone) ? (
            <span className="dl-fig" data-none>
              <PackageOpen size={17} strokeWidth={2} aria-hidden />
              <small>{n.noPackage}</small>
            </span>
          ) : null}
          {!w && !g.phone && g.size !== 'xl' ? (
            <span className="dl-fig" data-none>
              <PenLine size={16} strokeWidth={2} aria-hidden />
              <small>{n.draft}</small>
            </span>
          ) : null}
        </button>
      </li>
    );
  };
  return (
    <>
      <ul
        ref={box}
        className="dl-list"
        data-tour="ws-list"
        aria-hidden={away ? true : undefined}
        data-size={g.size}
        data-phone={g.phone || undefined}
        data-first={arriving || undefined}
        data-laid={laid || undefined}
        data-hot={(hot && !g.phone) || undefined}
        style={{
          blockSize: rows.length * g.pitch,
          ...css({
            '--pitch': `${g.pitch}px`,
            '--name': `${g.name - g.pad}px`,
            '--pad': `${g.pad}px`,
            '--rows': rows.length,
          }),
        }}
        onPointerMove={move}
        onPointerLeave={() => {
          hand.current = null;
          setHot(null);
          sun.current?.point(null);
        }}
        onKeyDown={keys}
      >
        {seen.map((x, k) => line(x, a + k))}
        {gone.map(({ x, i }) => line(x, i, true))}
      </ul>
      {long ? (
        <p className="dl-where" aria-hidden>
          <span ref={where} />
        </p>
      ) : null}
    </>
  );
}

/** Three things, always in the same order: who runs it, what it sells, what LIFTER keeps. */
export function Facts({ w, short }: { w: Workspace; short?: boolean }) {
  const { n } = useDay();
  return (
    <span className="dl-facts">
      <span data-none={!w.owner?.joined || undefined}>
        <Face name={w.owner?.name ?? null} size={20} />
        <bdi>{w.owner?.name ?? n.noOwner}</bdi>
        {w.owner && !w.owner.joined ? (
          <Hourglass size={13} strokeWidth={2.2} aria-label={n.notIn} />
        ) : null}
      </span>
      <span data-none={!w.offers || undefined}>
        <PackageOpen size={17} strokeWidth={1.9} aria-hidden />
        <span>
          {w.offers && w.from
            ? n.sells(w.offers, cash(w.from.amount, w.from.money))
            : n.noPackage}
        </span>
      </span>
      {short ? null : (
        <span>
          <Pie v={shareOf(w) / 100} />
          <span>
            {n.keeps(
              w.share === null
                ? n.range(part(w.low), part(w.high))
                : part(w.share),
            )}
          </span>
        </span>
      )}
    </span>
  );
}
