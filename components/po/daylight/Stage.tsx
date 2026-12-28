'use client';

/**
 * The deal, on the light itself. The bright part is the seats that are taken, the faint part the seats still free, and the
 * bright line underneath is what LIFTER keeps. Both are pulled by hand on the light, or typed.
 */
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Infinity as Endless,
  Lock,
} from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import type { Sketch, Workspace } from '../../../lib/platform-owner/directory';
import type { Set } from './edit';
import type { Pace } from './light';
import type { Geo } from './List';
import { Num } from './Num';
import type { Sun } from './Sky';
import { useDay } from './store';
import { Tip } from './Tip';
import { css, still } from './ui';
import { monthName, num, part, whole } from './words';

const K = 26;
const TOP = 100_000;
const STOPS = [
  10,
  20,
  40,
  100,
  200,
  500,
  1000,
  2500,
  5000,
  10_000,
  25_000,
  50_000,
  TOP,
];
/** The edge and the line move by themselves once, so it is seen that they can be moved. */
let hinted = false;
const roof = (n: number) =>
  [1000, 2500, 6000, 15_000, 40_000, TOP].find((x) => x >= n * 1.02) ?? TOP;
export const hemOf = (share: number) =>
  share <= 30 ? share * 3 : 90 + (share - 30) * 0.5;

export function Stage({
  id,
  s,
  set,
  w,
  start,
  geo: g,
  sun,
  at,
  inset,
  ready = true,
  dim,
}: {
  id: string;
  s: Sketch;
  set: Set;
  w?: Workspace;
  start?: Sketch;
  geo: Geo;
  sun: Sun;
  at: number;
  inset: number;
  ready?: boolean;
  /** Not lit yet: 0 dark, 1 full. */ dim: number;
}) {
  const { locale, n, listing } = useDay();
  const box = useRef<HTMLDivElement>(null);
  const used = w?.used ?? 0;
  /* Its packages may not agree. Then the line stands between them until one number is said. */
  const share = s.share ?? ((w?.low ?? 5) + (w?.high ?? 5)) / 2;
  const off = !!w && w.life !== 'live';
  /* The scale only grows while a hand is on it, so the edge never slides away under the finger. */
  const [most, setMost] = useState(() => roof(Math.max(s.clients ?? 0, used)));
  const need = roof(Math.max(s.clients ?? 0, used));
  const [hand, setHand] = useState<'seats' | 'share' | null>(null);
  if (!hand && need !== most) setMost(need);
  const xa = g.phone ? g.pad + 112 : inset + Math.min(380, g.W * 0.25);
  const xb = g.phone ? g.W - 46 : g.W - g.pad - 330;
  const x = (v: number) =>
    xa +
    (Math.log(1 + Math.min(v, most) / K) / Math.log(1 + most / K)) * (xb - xa);
  const back = (px: number) =>
    K * (Math.exp(((px - xa) / (xb - xa)) * Math.log(1 + most / K)) - 1);
  const [hint, setHint] = useState(0);
  const end = g.phone ? g.W - 30 : g.W - g.pad - 60;
  const reach = (s.clients === null ? xb : x(s.clients)) + hint * 18;
  /* With no limit there is nothing to stand in the light. What can be pulled in waits where it ends. */
  const edgeX = s.clients === null ? end + (g.phone ? 0 : 44) : reach;
  /* A new one has nobody yet, so its light simply reaches as far as the room it will have. */
  const tip = w
    ? Math.min(
        x(used),
        s.clients === null
          ? xb
          : Math.max(xa * 0.8, x(Math.min(used, s.clients))),
      )
    : reach;

  const pace = useRef<Pace>('open');
  const [H, setH] = useState(0);
  const base = H - (g.phone ? 62 : 46);
  /* Even all of it leaves room for what is said above it. */
  const hem =
    Math.min(hemOf(share) * (g.phone ? 0.46 : 1), Math.max(52, base - 134)) +
    hint * 7;
  /* While something is being pulled, what waits to be saved steps out of the way on a phone. */
  useLayoutEffect(() => {
    const page = box.current!.closest<HTMLElement>('.dl-in');
    if (!hand || !page) return;
    page.dataset.hand = '';
    return () => void delete page.dataset.hand;
  }, [hand]);
  useLayoutEffect(() => {
    const el = box.current!;
    const see = () => setH(el.clientHeight);
    see();
    const ro = new ResizeObserver(see);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    const light = sun.current;
    if (!light || !H || !ready) return;
    const top =
      box.current!.getBoundingClientRect().top -
      box.current!.closest('.dl')!.getBoundingClientRect().top;
    light.set(
      id,
      {
        y: top + base,
        h: g.phone ? 170 : Math.min(260, base * 0.9),
        tip,
        reach: s.clients === null ? g.W * 1.2 : reach,
        hem: off ? 0 : hem,
        gain: off ? 0.12 : (used ? 1 : 0.86) * (0.2 + 0.8 * dim),
        open: s.clients === null ? 0.75 : 0,
        lit: hand ? 0.5 : 0.12,
      },
      hand ? 'hand' : pace.current,
      { y: top + base, h: 40, tip: xa * 0.5, reach: xa * 0.5 },
    );
  }, [
    sun,
    id,
    H,
    base,
    tip,
    reach,
    hem,
    dim,
    hand,
    off,
    used,
    g,
    s.clients,
    xa,
    at,
    ready,
  ]);
  /* Arriving is calm; answering a hand is quick. */
  useEffect(() => {
    const t = window.setTimeout(() => (pace.current = 'quick'), 900);
    return () => {
      window.clearTimeout(t);
      pace.current = 'calm';
    };
  }, [id]);
  useEffect(() => {
    if (hinted || off || still()) return;
    const go = window.setTimeout(() => {
      hinted = true;
      setHint(1);
    }, 1500);
    const back = window.setTimeout(() => setHint(0), 1840);
    return () => {
      window.clearTimeout(go);
      window.clearTimeout(back);
    };
  }, [off]);

  /* --- the edge: seats --- */
  const from = useRef({ x: 0, y: 0, at: 0, v: 0 });
  const seatsTo = (v: number | null) =>
    set({ clients: v === null ? null : Math.max(used, 1, Math.min(TOP, v)) });
  const nice = (v: number, px: number) => {
    /* One pixel of the hand is worth more the further out it is; numbers land on what a person would say. */
    const per = Math.abs(back(px + 1) - back(px));
    const step =
      per < 0.6
        ? 1
        : per < 2
          ? 5
          : per < 5
            ? 10
            : per < 14
              ? 50
              : per < 60
                ? 100
                : 500;
    return Math.round(v / step) * step;
  };
  const dir = (e: PointerEvent) =>
    getComputedStyle(e.currentTarget).direction === 'rtl' ? -1 : 1;
  const edge = {
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      from.current = { x: e.clientX, y: 0, at: edgeX, v: 0 };
      setHand('seats');
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      if (hand !== 'seats') return;
      const px = from.current.at + (e.clientX - from.current.x) * dir(e);
      if (Math.abs(e.clientX - from.current.x) < 2) return;
      seatsTo(px > xb + 46 ? null : nice(back(Math.min(px, xb)), px));
    },
    onPointerUp: () => setHand(null),
    onPointerCancel: () => setHand(null),
    onKeyDown: (e: KeyboardEvent) => {
      const on =
        getComputedStyle(e.currentTarget).direction === 'rtl'
          ? 'ArrowLeft'
          : 'ArrowRight';
      const less = on === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
      const by = {
        [on]: 1,
        [less]: -1,
        ArrowUp: 1,
        ArrowDown: -1,
        PageUp: 10,
        PageDown: -10,
      }[e.key];
      if (e.key === 'End') return void (e.preventDefault(), seatsTo(null));
      if (e.key === 'Home')
        return void (e.preventDefault(), seatsTo(Math.max(used, 1)));
      if (!by) return;
      e.preventDefault();
      e.stopPropagation();
      seatsTo((s.clients ?? most) + by * (e.shiftKey ? 10 : 1));
    },
  };
  /* --- the bright line: LIFTER's share --- */
  const shareTo = (v: number) =>
    set({ share: Math.min(100, Math.max(0, +v.toFixed(2))) });
  const line = {
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      from.current = { x: 0, y: e.clientY, at: 0, v: share };
      setHand('share');
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      if (hand !== 'share' || Math.abs(e.clientY - from.current.y) < 2) return;
      shareTo(
        Math.min(
          30,
          Math.max(
            0,
            Math.round(
              (from.current.v + (from.current.y - e.clientY) / 4) * 2,
            ) / 2,
          ),
        ),
      );
    },
    onPointerUp: () => setHand(null),
    onPointerCancel: () => setHand(null),
    onKeyDown: (e: KeyboardEvent) => {
      const by = {
        ArrowUp: 0.5,
        ArrowDown: -0.5,
        ArrowRight: 0.5,
        ArrowLeft: -0.5,
        PageUp: 5,
        PageDown: -5,
      }[e.key];
      if (!by) return;
      e.preventDefault();
      e.stopPropagation();
      shareTo(share + by);
    },
  };
  const month = w && listing ? monthName(listing.month, locale) : '';
  const got = w?.collected ?? 0;
  const free = s.clients === null ? null : s.clients - used;
  const low = free !== null && free < 0;
  const lineX = g.phone ? inset - 4 : inset + Math.min(300, g.W * 0.2);
  const digits = s.clients === null ? 2 : num(s.clients).length;
  const blockX = g.phone
    ? reach
    : s.clients === null
      ? xb - 6
      : Math.min(reach + 34, g.W - g.pad - (178 + digits * 32));
  /* The scale under the light: what is usually chosen, each where it really is. */
  const wide = (v: number) => num(v).length * 8.4 + 22;
  const own =
    s.clients !== null && s.clients <= most && !STOPS.includes(s.clients)
      ? s.clients
      : null;
  const marks = STOPS.filter(
    (v) =>
      v >= Math.max(1, used) &&
      v <= most &&
      (own === null ||
        g.phone ||
        Math.abs(x(v) - x(own)) >= (wide(own) + wide(v)) / 2),
  ).reduceRight<number[]>(
    (kept, v) =>
      kept.length && x(kept[0]!) - x(v) < (wide(kept[0]!) + wide(v)) / 2
        ? kept
        : [v, ...kept],
    [],
  );
  const ticks =
    own === null || hand ? marks : [...marks, own].sort((a, b) => a - b);
  return (
    <div
      ref={box}
      className="dl-stage"
      data-tour="ws-stage"
      data-hand={hand ?? undefined}
      data-phone={g.phone || undefined}
      data-endless={s.clients === null || undefined}
      style={css({
        '--w': `${g.W}px`,
        '--edge': `${edgeX}px`,
        '--inset': `${inset}px`,
        '--reach': `${reach}px`,
        '--tip': `${tip}px`,
        '--base': `${base}px`,
        '--hem': `${hem}px`,
        '--line': `${lineX}px`,
        '--block': `${blockX}px`,
      })}
    >
      {w && w.collected !== null && !off ? (
        <p className="dl-earned dl-swap" key={id}>
          {got ? (
            <>
              <b>{n.collected(`${whole(got)} EGP`, month)}</b>
              <Tip wide text={n.locked}>
                <span tabIndex={0} className="dl-locked">
                  {n.ofIt(`${whole(w.brought ?? 0)} EGP`)}
                  <Lock size={13} strokeWidth={2.4} aria-hidden />
                </span>
              </Tip>
            </>
          ) : (
            n.nothingYet(month)
          )}
        </p>
      ) : null}
      <div className="dl-share">
        <Num
          key={id}
          value={s.share}
          none="?"
          label={n.share}
          min={0}
          max={100}
          step={0.5}
          decimals={2}
          per={6}
          after="%"
          live={!!hand}
          onChange={(v) => set({ share: v })}
        />
        <span className="dl-swap" key={`${id}-said`}>
          <span>{n.share}</span>
          {s.share === null && w ? (
            <small className="dl-mixed">
              {n.mixed(part(w.low), part(w.high))}
            </small>
          ) : null}
          {start && start.share !== s.share ? (
            <small>
              {n.was(
                start.share === null
                  ? n.range(part(w!.low), part(w!.high))
                  : part(start.share),
              )}
            </small>
          ) : null}
        </span>
      </div>
      <div className="dl-room" data-low={low || undefined}>
        {s.clients === null ? (
          <button
            type="button"
            className="dl-endless"
            onClick={() => seatsTo(Math.max(used, start?.clients ?? 100))}
            aria-label={`${n.room}: ${n.noLimit}. ${n.limited}`}
          >
            <Endless size={52} strokeWidth={2.2} aria-hidden />
          </button>
        ) : (
          <Num
            key={id}
            value={s.clients}
            label={n.room}
            min={Math.max(1, used)}
            max={TOP}
            per={3}
            bad={low}
            live={!!hand}
            onChange={(v) => set({ clients: v })}
          />
        )}
        <span className="dl-swap" key={`${id}-said`}>
          <span>{s.clients === null ? n.endlessSeats : n.seat(s.clients)}</span>
          <small>
            {low
              ? n.low(used)
              : used === 0
                ? n.noneTaken
                : s.clients === null
                  ? n.taken(used)
                  : free
                    ? `${n.taken(used)}${locale === 'ar' ? '، ' : ', '}${n.free(free)}`
                    : n.isFull}
          </small>
          {start && start.clients !== s.clients && !low ? (
            <small>
              {n.was(start.clients === null ? n.noLimit : num(start.clients))}
            </small>
          ) : null}
        </span>
      </div>
      <button
        type="button"
        role="slider"
        className="dl-edge"
        aria-label={n.room}
        aria-valuemin={Math.max(1, used)}
        aria-valuemax={most}
        aria-valuenow={s.clients ?? most}
        aria-valuetext={s.clients === null ? n.noLimit : num(s.clients)}
        {...edge}
      >
        <ChevronLeft size={15} strokeWidth={2.6} aria-hidden />
        <i />
        <ChevronRight size={15} strokeWidth={2.6} aria-hidden />
      </button>
      <button
        type="button"
        role="slider"
        className="dl-line"
        aria-orientation="vertical"
        aria-label={n.share}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={share}
        aria-valuetext={part(share)}
        {...line}
      >
        <ChevronUp size={15} strokeWidth={2.6} aria-hidden />
        <i />
        <ChevronDown size={15} strokeWidth={2.6} aria-hidden />
      </button>
      <div className="dl-stops" role="group" aria-label={n.room}>
        {ticks.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={s.clients === v}
            data-own={v === own || undefined}
            style={css({ '--at': `${x(v)}px` })}
            onClick={() => seatsTo(v)}
          >
            {num(v)}
          </button>
        ))}
        <button
          type="button"
          data-end
          aria-pressed={s.clients === null}
          style={css({ '--at': `${end}px` })}
          onClick={() => seatsTo(null)}
        >
          {n.limitless}
        </button>
      </div>
    </div>
  );
}
