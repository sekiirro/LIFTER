/*
 * What belongs to the coach and follows them to every device: their keys, their sets of numbers, what they like, and
 * how the calculators count. One row per person on the server. Two devices may have changed it since they last met:
 * then both sides' changes stand, and only where both changed the very same thing the one saved last wins.
 */
import { SETTINGS, type Settings } from './engine';
import type { Chosen } from './shortcuts';
import { NO_TASTE, type Preset, type Taste } from './taste';
import {
  REPS_MAX,
  REST_MAX,
  RIR_MAX,
  SECONDS_MAX,
  SETS_MAX,
  type Id,
  type Range,
  type Technique,
  type Tempo,
} from './types';

/** What belongs to the coach and not to a client: their keys, their sets of numbers, what they like. */
export type Mine = {
  keys: Chosen;
  /** Letters on their own. */ singles: boolean;
  /** Offer the numbers this coach usually writes. */ learn: boolean;
  /** null: the three that come with the lab. */ presets: Preset[] | null;
  taste: Taste;
  /** Exercises that do not suit one client. */ notFor: Record<Id, Id[]>;
};
export const NO_MINE: Mine = {
  keys: {},
  singles: true,
  learn: true,
  presets: null,
  taste: NO_TASTE,
  notFor: {},
};
/** Whether a short plan starts again is a fact of that plan, so it is not carried to the next client. */
export type OwnSettings = Omit<Settings, 'repeats'>;
export type Own = Mine & { settings: OwnSettings };
export const ownSettings = (all: Settings): OwnSettings => {
  const rest: Partial<Settings> = { ...all };
  delete rest.repeats;
  return rest as OwnSettings;
};
export const NOTHING: Own = { ...NO_MINE, settings: ownSettings(SETTINGS) };

/* ---- reading it: nothing that arrives is trusted to have the right shape ---- */
type Row = Record<string, unknown>;
const LIMITS = { keys: 200, presets: 40, ids: 2000, clients: 2000, name: 60 };
const row = (v: unknown): Row =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {};
const ID = /^[\w.:-]{1,64}$/;
/* The newest are at the end. */
const ids = (v: unknown): Id[] =>
  Array.isArray(v)
    ? [
        ...new Set(
          v.filter((x): x is string => typeof x === 'string' && ID.test(x)),
        ),
      ].slice(-LIMITS.ids)
    : [];
const whole = (v: unknown, from: number, to: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= from && v <= to;
const range = (v: unknown, to: number): Range | null => {
  const { min, max } = row(v);
  return whole(min, 1, to) && whole(max, 1, to) && min <= max
    ? { min, max }
    : null;
};
function presetOf(v: unknown): Preset | null {
  const p = row(v),
    name = typeof p.name === 'string' ? p.name.trim() : '';
  if (typeof p.id !== 'string' || !ID.test(p.id) || !name) return null;
  const rir = Array.isArray(p.rir)
    ? p.rir.filter((n): n is number => whole(n, 0, RIR_MAX)).slice(0, SETS_MAX)
    : whole(p.rir, 0, RIR_MAX)
      ? p.rir
      : null;
  const tempo =
    Array.isArray(p.tempo) &&
    p.tempo.length === 4 &&
    p.tempo.every((n) => whole(n, 0, 60))
      ? (p.tempo as Tempo)
      : null;
  const how = row(p.technique);
  const technique =
    (how.kind === 'drop' || how.kind === 'rest_pause') &&
    whole(how.times, 1, 20)
      ? ({ kind: how.kind, times: how.times } satisfies Technique)
      : null;
  return {
    id: p.id,
    name: name.slice(0, LIMITS.name),
    sets: whole(p.sets, 1, SETS_MAX) ? p.sets : null,
    reps: range(p.reps, REPS_MAX),
    ...(p.seconds === undefined
      ? {}
      : { seconds: range(p.seconds, SECONDS_MAX) }),
    rir: Array.isArray(rir) && !rir.length ? null : rir,
    rest: whole(p.rest, 0, REST_MAX) ? p.rest : null,
    ...(tempo ? { tempo } : {}),
    ...(technique ? { technique } : {}),
  };
}
const oneOf = <T>(v: unknown, list: readonly T[], or: T): T =>
  list.includes(v as T) ? (v as T) : or;
const between = (v: unknown, from: number, to: number, or: number) =>
  typeof v === 'number' && v >= from && v <= to ? v : or;

/** Whatever was kept, as far as it still means something. The same thing always comes out as the same text. */
export function own(v: unknown): Own {
  const o = row(v),
    taste = row(o.taste),
    s = row(o.settings),
    usual = ownSettings(SETTINGS);
  const sorted = <T>(
    from: unknown,
    max: number,
    read: (v: unknown) => T | undefined,
  ): Record<string, T> =>
    Object.fromEntries(
      Object.entries(row(from))
        .filter(([k]) => ID.test(k))
        .flatMap(([k, x]) => {
          const y = read(x);
          return y === undefined ? [] : [[k, y] as const];
        })
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .slice(0, max),
    );
  return {
    keys: sorted(o.keys, LIMITS.keys, (k) =>
      k === null || (typeof k === 'string' && k.length > 0 && k.length <= 40)
        ? k
        : undefined,
    ),
    singles: o.singles !== false,
    learn: o.learn !== false,
    presets: Array.isArray(o.presets)
      ? o.presets
          .map(presetOf)
          .filter((p): p is Preset => p !== null)
          .filter((p, n, all) => all.findIndex((x) => x.id === p.id) === n)
          .slice(0, LIMITS.presets)
      : null,
    taste: {
      liked: ids(taste.liked),
      hidden: ids(taste.hidden),
      swapped: sorted(taste.swapped, LIMITS.ids, (n) =>
        whole(n, 1, 1e6) ? n : undefined,
      ),
      dismissed: ids(taste.dismissed),
    },
    notFor: sorted(o.notFor, LIMITS.clients, (list) => {
      const l = ids(list);
      return l.length ? l : undefined;
    }),
    settings: {
      indirect: between(s.indirect, 0, 1, usual.indirect),
      dataset: oneOf(s.dataset, ['schoenfeld', 'pelland'], usual.dataset),
      maintenance: oneOf(s.maintenance, [3, 4], usual.maintenance),
      hours: between(s.hours, 1, 240, usual.hours),
      arrival: between(s.arrival, 0, 60, usual.arrival),
    },
  };
}
export const sameOwn = (a: Own, b: Own) =>
  JSON.stringify(own(a)) === JSON.stringify(own(b));

/* ---- two devices ---- */
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
/** What changed here since the two were alike goes on top of what is there. */
const pick = <T>(base: T, here: T, there: T): T =>
  same(here, base) ? there : here;
/** The same for each name in a list of names. One that was taken out here is taken out. */
function each<T>(
  base: Record<string, T>,
  here: Record<string, T>,
  there: Record<string, T>,
  join: (b: T | undefined, h: T | undefined, t: T | undefined) => T | undefined,
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const k of new Set([...Object.keys(there), ...Object.keys(here)])) {
    const v = join(base[k], here[k], there[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
/** Ids added here are added, ids taken out here are taken out, and the rest is as it is there. */
const list = (
  base: readonly Id[] = [],
  here: readonly Id[] = [],
  there: readonly Id[] = [],
): Id[] => [
  ...there.filter((x) => here.includes(x) || !base.includes(x)),
  ...here.filter((x) => !base.includes(x) && !there.includes(x)),
];
export function merge(base: Own, here: Own, there: Own): Own {
  const liked = list(base.taste.liked, here.taste.liked, there.taste.liked),
    hidden = list(base.taste.hidden, here.taste.hidden, there.taste.hidden);
  /* Liked on one device and hidden on the other: what was said here is what was said last. */
  const both = new Set(liked.filter((x) => hidden.includes(x)));
  const byId = (l: Preset[] | null) =>
    Object.fromEntries((l ?? []).map((p) => [p.id, p]));
  const presets = () => {
    if (same(here.presets, base.presets)) return there.presets;
    /* Either side went back to the three that come with the lab, or never left them: there is nothing to put together. */
    if (!here.presets || !there.presets || same(there.presets, base.presets))
      return here.presets;
    const all = each(
      byId(base.presets),
      byId(here.presets),
      byId(there.presets),
      pick,
    );
    const order = [
      ...here.presets.map((p) => p.id),
      ...there.presets.map((p) => p.id),
    ];
    return [...new Set(order)].flatMap((id) => all[id] ?? []);
  };
  const s = (k: keyof OwnSettings) => ({
    [k]: pick(base.settings[k], here.settings[k], there.settings[k]),
  });
  return own({
    keys: each(base.keys, here.keys, there.keys, pick),
    singles: pick(base.singles, here.singles, there.singles),
    learn: pick(base.learn, here.learn, there.learn),
    presets: presets(),
    taste: {
      liked: liked.filter((x) => !both.has(x) || here.taste.liked.includes(x)),
      hidden: hidden.filter(
        (x) => !both.has(x) || !here.taste.liked.includes(x),
      ),
      /* A count goes up on each device by itself. */
      swapped: each(
        base.taste.swapped,
        here.taste.swapped,
        there.taste.swapped,
        (b = 0, h = 0, t = 0) => t + Math.max(0, h - b) || undefined,
      ),
      dismissed: list(
        base.taste.dismissed,
        here.taste.dismissed,
        there.taste.dismissed,
      ),
    },
    notFor: each(base.notFor, here.notFor, there.notFor, (b, h, t) => {
      const l = list(b, h, t);
      return l.length ? l : undefined;
    }),
    settings: {
      ...s('indirect'),
      ...s('dataset'),
      ...s('maintenance'),
      ...s('hours'),
      ...s('arrival'),
    },
  });
}

/* ---- sending it ---- */
export type OwnReply =
  | { status: 'ok'; version: number }
  | { status: 'stale'; version: number; own: Own }
  | { status: 'failed' };
export type OwnSync = ReturnType<typeof createOwnSync>;
/**
 * `answered` is what the server last said, null when it could not be read. `cache` is this device's copy: with what the
 * server knew when it was written, so that a change made without a connection is told from an old copy.
 */
export function createOwnSync(
  io: {
    send(own: Own, version: number): Promise<OwnReply>;
    read(): unknown;
    write(v: unknown): void;
    /** The other device's changes arrived. */ show(own: Own): void;
    wait?: number;
  },
  answered: { version: number; own: Own } | null,
) {
  const cached = row(io.read()),
    had = Object.keys(cached).length > 0;
  const mark = row(cached.server);
  /* A copy from before the account kept these has no mark: all of it is news. */
  const from = had
    ? { version: Number(mark.version) || 0, own: own(mark.own) }
    : { version: 0, own: NOTHING };
  const local = had ? own(cached) : NOTHING;
  /* The page may be older than this copy: it was read before the last save. */
  const there = answered && answered.version >= from.version ? answered : null;
  let base = there ?? from,
    now = there ? merge(from.own, local, there.own) : local,
    timer: ReturnType<typeof setTimeout> | undefined,
    busy = false,
    closed = false;
  const dirty = () => !sameOwn(now, base.own);
  const write = () =>
    io.write({ ...now, server: { version: base.version, own: base.own } });
  const flush = async (): Promise<void> => {
    clearTimeout(timer);
    if (busy) return;
    busy = true;
    /* Two devices writing at the same moment meet again at once; more than that waits for the next change. */
    for (let n = 0; n < 5 && dirty(); n++) {
      const sent = now;
      const r = await io
        .send(sent, base.version)
        .catch((): OwnReply => ({ status: 'failed' }));
      if (r.status === 'failed') break;
      if (r.status === 'ok') base = { version: r.version, own: sent };
      else {
        const next = merge(base.own, now, r.own);
        base = { version: r.version, own: r.own };
        if (!sameOwn(next, now)) {
          now = next;
          if (!closed) io.show(now);
        }
      }
      write();
    }
    busy = false;
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), io.wait ?? 700);
  };
  write();
  if (dirty()) later();
  return {
    now: () => now,
    change(next: Own) {
      now = own(next);
      write();
      later();
    },
    flush,
    dirty,
    close() {
      closed = true;
      if (dirty()) void flush();
    },
  };
}
