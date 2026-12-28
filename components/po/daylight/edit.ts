'use client';

/** What can be changed about a workspace, what was changed so far, and keeping or dropping it. Nothing is saved until it is asked for. */
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import {
  changeFrom,
  isEmail,
  isNewPicture,
  lookOf,
  PLAIN,
  priced,
  sketchOf,
  type Deal,
  type Price,
  type Sketch,
  type Trouble,
  type Workspace,
} from '../../../lib/platform-owner/directory';
import { PALETTE } from '../studio/palette';
import { useDay, type Over } from './store';
import { without } from './ui';
import { num, part, words } from './words';

export type Set = (now: Over) => void;
export type Key = keyof ReturnType<typeof words>['part'];
export const FIELD: Record<Key, keyof Sketch> = {
  seats: 'clients',
  share: 'share',
  prices: 'prices',
  owner: 'owner',
  coaches: 'coaches',
  sales: 'sales',
  off: 'off',
  colour: 'colour',
  corners: 'corners',
  tone: 'tone',
  logo: 'logo',
};
const KEYS = Object.keys(FIELD) as Key[];
export type Changed = { key: Key; from: string; to: string };
export const colourName = (c: string | null, l: Locale) =>
  PALETTE.find((p) =>
    c ? p.color.toUpperCase() === c.toUpperCase() : p.id === 'lifter',
  )?.name[l] ?? c!.toUpperCase();
/** The same thing, whatever was typed on the way back to it. */
function same(
  k: keyof Sketch,
  a: Sketch[keyof Sketch],
  b: Sketch[keyof Sketch],
) {
  const plain = (v: Sketch[keyof Sketch]): unknown => {
    if (k === 'off') return [...(v as Sketch['off'])].sort();
    if (k === 'owner') {
      const o = v as Sketch['owner'];
      return o && (o.keep ? 'keep' : (o.id ?? [o.name, o.email]));
    }
    if (k === 'prices')
      return (v as Sketch['prices']).map((p) => [
        p.offer ?? p.id,
        p.en,
        p.ar,
        p.days,
        p.amount,
        p.money,
      ]);
    return v;
  };
  return JSON.stringify(plain(a)) === JSON.stringify(plain(b));
}
/** What is known before everything about it has arrived. The rest cannot be changed until it has. */
const early = (w: Workspace): Sketch => ({
  ...PLAIN,
  name: w.name,
  short: w.slug,
  clients: w.limit,
  share: w.share,
  owner: w.owner,
  ...lookOf(w.mark),
});

export function useEdit(w: Workspace, d: Deal | undefined) {
  const { save: put, held, hold, locale, n } = useDay();
  const start = useMemo(() => (d ? sketchOf(d) : early(w)), [w, d]);
  const over = held[w.id];
  const s = useMemo<Sketch>(() => ({ ...start, ...over }), [start, over]);
  const [state, setState] = useState<{
    id: string;
    is: 'idle' | 'busy' | 'failed' | 'done';
    why: Trouble | null;
    /** Which package it is about. */
    at?: number;
  }>({ id: w.id, is: 'idle', why: null });
  /* An answer that comes back after the page moved on to another workspace is not about that one. */
  const is = state.id === w.id ? state.is : 'idle';
  const why = state.id === w.id ? state.why : null;
  /* What was touched last is said first. */
  const [order, setOrder] = useState<string[]>([]);
  const last = useRef({ id: w.id, over, start });
  useLayoutEffect(() => {
    last.current = { id: w.id, over, start };
  });
  const set: Set = useCallback(
    (v) => {
      const { id, over: was, start: from } = last.current;
      const next = { ...was, ...v };
      for (const k of Object.keys(next) as (keyof Sketch)[])
        if (same(k, next[k]!, from[k])) delete next[k];
      last.current.over = Object.keys(next).length ? next : undefined;
      hold(id, last.current.over ?? null);
      setState((old) =>
        old.is === 'idle' ? old : { id, is: 'idle', why: null },
      );
      const keys = Object.keys(v);
      setOrder((old) =>
        keys.every((k, i) => old[i] === k)
          ? old
          : [...keys, ...old.filter((k) => !keys.includes(k))],
      );
    },
    [hold],
  );
  const limit = (v: number | null) => (v === null ? n.noLimit : num(v));
  const say: Record<Key, (x: Sketch) => string> = {
    seats: (x) => limit(x.clients),
    share: (x) =>
      x.share === null ? n.range(part(w.low), part(w.high)) : part(x.share),
    prices: (x) => num(x.prices.length),
    owner: (x) =>
      x.owner?.keep
        ? n.takeBack
        : x.owner?.name.trim() || x.owner?.email || n.noOwner,
    coaches: (x) => limit(x.coaches),
    sales: (x) => limit(x.sales),
    off: (x) => (x.off.length ? n.allBut(x.off.length) : n.allOn),
    colour: (x) => colourName(x.colour, locale),
    corners: (x) => n.corner[x.corners],
    tone: (x) => n.tones[x.tone],
    logo: () => '',
  };
  /** As many packages as before: what one costs now, or how many are different. */
  const priceChange = (): Pick<Changed, 'from' | 'to'> => {
    const was = start.prices;
    const before = (p: Price) => was.find((x) => x.id === p.id);
    const now = s.prices.filter((p) => {
      const old = before(p);
      return !old || !same('prices', [p], [old]);
    });
    const old = now[0] && before(now[0]);
    const cost = (p: Price) => `${num(p.amount)} ${p.money}`;
    return s.prices.length !== was.length
      ? { from: num(was.length), to: num(s.prices.length) }
      : now.length === 1 && old && cost(old) !== cost(now[0]!)
        ? { from: cost(old), to: cost(now[0]!) }
        : { from: num(was.length), to: n.changed(now.length) };
  };
  const changes = KEYS.filter(
    (k) =>
      over && FIELD[k] in over && !same(FIELD[k], s[FIELD[k]], start[FIELD[k]]),
  )
    .map((key): Changed => ({
      key,
      ...(key === 'prices'
        ? priceChange()
        : { from: say[key](start), to: say[key](s) }),
    }))
    .sort((a, b) => {
      const at = (x: Changed) => {
        const i = order.indexOf(FIELD[x.key]);
        return i < 0 ? 99 : i;
      };
      return at(a) - at(b);
    });
  const has = (k: Key) => changes.some((c) => c.key === k);
  const wrong: 'seats' | 'coaches' | 'sales' | 'prices' | 'owner' | null =
    has('seats') && s.clients !== null && s.clients < w.used
      ? 'seats'
      : has('coaches') && d && s.coaches !== null && s.coaches < d.coaches.n
        ? 'coaches'
        : has('sales') && d && s.sales !== null && s.sales < d.sales.n
          ? 'sales'
          : has('prices') && s.prices.some((p) => !p.fresh && !priced(p))
            ? 'prices'
            : has('owner') &&
                s.owner &&
                !s.owner.keep &&
                !s.owner.id &&
                !(
                  isEmail(s.owner.email ?? '') && s.owner.name.trim().length > 1
                )
              ? 'owner'
              : null;
  /** Something new is still being written. Not a mistake, but not something to save either. */
  const unready = has('prices') && s.prices.some((p) => p.fresh && !priced(p));
  const save = async () => {
    if (is === 'busy' || wrong || !d) return false;
    const { id } = w;
    if (unready) {
      set({
        prices: s.prices.map((p) => ({ ...p, fresh: undefined })),
      });
      return false;
    }
    setState({ id, is: 'busy', why: null });
    const sent = { ...over! };
    const got = await put(
      id,
      changeFrom(sent, s),
      isNewPicture(sent.logo ?? null) ? sent.logo! : null,
    );
    if (got.ok) {
      /* What was touched while it was being saved is still waiting. */
      const now = last.current.id === id ? last.current.over : held[id];
      const rest = Object.fromEntries(
        Object.entries(now ?? {}).filter(
          ([k, v]) => v !== sent[k as keyof Sketch],
        ),
      );
      hold(id, Object.keys(rest).length ? rest : null);
    }
    setState({
      id,
      is: got.ok ? 'done' : 'failed',
      why: got.ok ? null : got.why,
      at: got.ok ? undefined : got.at,
    });
    return got.ok;
  };
  const undo = (k?: Key) => {
    setState({ id: w.id, is: 'idle', why: null });
    if (!k) return hold(w.id, null);
    const rest = without(over ?? {}, FIELD[k]);
    hold(w.id, Object.keys(rest).length ? rest : null);
  };
  return {
    s,
    set,
    start,
    changes,
    wrong,
    state: is,
    why,
    /** Everything about it is here, so it can be saved. */
    ready: Boolean(d),
    save,
    undo,
  };
}
export type Edit = ReturnType<typeof useEdit>;

/** What was chosen after it had been opened by an earlier try, so none of it is lost. */
export function leftOver(chosen: Sketch, d: Deal): Over | null {
  const is = sketchOf(d);
  const bare = (list: Sketch['prices']) =>
    JSON.stringify(
      list.map((p) => [p.en || p.ar, p.ar || p.en, p.days, p.amount, p.money]),
    );
  const out: Over = Object.fromEntries(
    KEYS.map((k) => FIELD[k])
      .filter((f) =>
        f === 'owner'
          ? false
          : f === 'prices'
            ? bare(chosen.prices.filter(priced)) !== bare(is.prices)
            : f === 'logo'
              ? isNewPicture(chosen.logo) && !is.logo
              : !same(f, chosen[f], is[f]),
      )
      .map((f) => [f, chosen[f]]),
  );
  return Object.keys(out).length ? out : null;
}
