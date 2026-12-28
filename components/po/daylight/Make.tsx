'use client';

/**
 * A new workspace. It starts with one question in the dark, and the first letters are the first light. Then it is the same place
 * as any opened one, already filled with what works for most, and every choice shows on the light. It can be opened from the
 * moment it has a name. What is written keeps itself.
 */
import {
  ArrowRight,
  Check,
  PackagePlus,
  PencilLine,
  Search,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  addressFrom,
  goodAddress,
  isEmail,
  likeThis,
  PLAIN,
  priced,
  written,
  type Deal,
  type Draft,
  type Like,
  type Trouble,
} from '../../../lib/platform-owner/directory';
import { useRoom } from './Dock';
import type { Set } from './edit';
import { inset, Parts, sizeOf, travel } from './Inside';
import type { Geo } from './List';
import type { Sun } from './Sky';
import { Stage } from './Stage';
import { useDay } from './store';
import { Tip } from './Tip';
import { css, Logo, newId, still, useEscape } from './ui';
import { arabic, part } from './words';

export const MAKE = 'make';
export type Made = { deal: Deal; draft: Draft; logo: boolean; same: boolean };
export function Make({
  start,
  geo: g,
  sun,
  at,
  onEnd,
  onOpened,
}: {
  start: Draft | null;
  geo: Geo;
  sun: Sun;
  at: number;
  onEnd: () => void;
  onOpened: (m: Made) => void;
}) {
  const { n, port, listing, deal, want, keep, drop, open } = useDay();
  const [s, setS] = useState<Draft>(
    () => start ?? { ...PLAIN, id: newId(), like: null, revision: 0 },
  );
  const [own, setOwn] = useState(!!start?.short);
  const [editing, setEditing] = useState(false);
  const [step, setStep] = useState<'name' | 'rest'>(
    start?.name ? 'rest' : 'name',
  );
  const [state, setState] = useState<{
    is: 'idle' | 'busy' | 'failed';
    why?: Trouble;
  }>({ is: 'idle' });
  const [adding, setAdding] = useState(0);
  const done = useRef(false);
  const set: Set = useCallback((now) => {
    setState({ is: 'idle' });
    setS((old) => ({ ...old, ...now }));
  }, []);

  /* --- its address: made from the name, and asked for as it changes --- */
  const [told, setTold] = useState<
    Record<string, { free: boolean; next: string }>
  >({});
  const { short } = s;
  const known = told[short];
  useEffect(() => {
    if (!goodAddress(short) || known) return;
    const stop = new AbortController();
    const id = window.setTimeout(() => {
      port.address(short, stop.signal).then(
        (a) => {
          if (!a || stop.signal.aborted) return;
          setTold((old) => ({
            ...old,
            [short]: a,
            [a.next]: { free: true, next: a.next },
          }));
          /* One that made itself also moves out of the way by itself. */
          if (!a.free && !own)
            setS((old) =>
              old.short === short ? { ...old, short: a.next } : old,
            );
        },
        () => undefined,
      );
    }, 200);
    return () => {
      window.clearTimeout(id);
      stop.abort();
    };
  }, [short, known, own, port]);
  const named = (name: string) =>
    set({ name, ...(own ? null : { short: addressFrom(name) }) });
  const name = s.name.trim();
  const clash = known ? !known.free : false;
  const good = !!name && goodAddress(short) && !clash;
  const ready = s.prices.some(priced);
  const owes =
    s.owner &&
    !s.owner.id &&
    !(isEmail(s.owner.email ?? '') && s.owner.name.trim().length > 1)
      ? 'owner'
      : s.prices.some((p) => !p.fresh && !priced(p))
        ? 'prices'
        : null;

  /* --- like another one --- */
  const few = g.phone
    ? 4
    : Math.max(3, Math.min(6, Math.floor((g.W - 210) / 208)));
  const [seek, setSeek] = useState<{ q: string; found: Like[] | null } | null>(
    null,
  );
  const term = seek?.q.trim() ?? '';
  useEffect(() => {
    if (!term) return;
    const stop = new AbortController();
    const id = window.setTimeout(
      () =>
        port
          .list({ by: 'brought', q: term, only: null, offset: 0 }, stop.signal)
          .then(
            (l) =>
              l &&
              setSeek(
                (old) =>
                  old && {
                    ...old,
                    found: l.rows
                      .filter(
                        (w) =>
                          w.life === 'live' &&
                          w.offers &&
                          (!l.complete || w.hay.includes(term.toLowerCase())),
                      )
                      .map((w) => ({ id: w.id, name: w.name, mark: w.mark })),
                  },
              ),
            () => undefined,
          ),
      180,
    );
    return () => {
      window.clearTimeout(id);
      stop.abort();
    };
  }, [term, port]);
  const likes = ((term && seek?.found) || listing?.likes || []).slice(0, few);
  const [taking, setTaking] = useState<string | null>(null);
  const [lost, setLost] = useState(false);
  const like = async (w: Like | null) => {
    setLost(false);
    if (!w)
      return set({
        prices: [],
        share: PLAIN.share,
        clients: null,
        coaches: null,
        sales: null,
        off: [],
        like: null,
      } as Partial<Draft>);
    setTaking(w.id);
    const d = deal(w.id) ?? (await port.deal(w.id).catch(() => null));
    setTaking(null);
    if (!d || d === 'missing') return setLost(true);
    set(likeThis(d, newId));
  };

  /* --- it keeps itself --- */
  const kept = useRef(start ? JSON.stringify(start) : '');
  const put = useCallback(
    (d: Draft) => {
      const text = JSON.stringify(d);
      if (done.current || !written(d) || text === kept.current) return;
      kept.current = text;
      void keep(d).then(
        (id) =>
          id !== d.id &&
          setS((old) => (old.id === d.id ? { ...old, id, revision: 0 } : old)),
      );
    },
    [keep],
  );
  useEffect(() => {
    const id = window.setTimeout(() => put(s), 900);
    return () => window.clearTimeout(id);
  }, [s, put]);
  const leave = () => {
    if (!done.current) {
      if (written(s)) put(s);
      else if (kept.current) drop(s.id);
    }
    onEnd();
  };
  useEscape(true, leave);

  /* The first letters are the first light: every one of them carries it a little further. */
  const ask = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const light = sun.current;
    if (!light) return;
    /* It begins alone. */
    for (const k of light.ids())
      if (k !== MAKE) light.drop(k, 'quick', { h: 30 });
    if (step !== 'name') return;
    const el = ask.current!;
    const r = el.getBoundingClientRect();
    const y =
      r.bottom -
      el.closest('.dl')!.getBoundingClientRect().top +
      (g.phone ? 26 : 40);
    const k = 1 - Math.exp(-[...name].length / 9);
    const tip = g.pad + 60 + k * (g.W - g.pad * 2 - (g.phone ? 40 : 260));
    light.set(
      MAKE,
      {
        y,
        h: g.phone ? 190 : 300,
        tip,
        reach: tip,
        hem: name ? (s.like ? 15 : 5) : 2,
        gain: name ? (s.like ? 1 : 0.74) : 0.34,
        open: name ? 0.12 : 0.5,
        lit: 0,
      },
      'calm',
      { y, h: 60, tip: g.pad, reach: g.pad },
    );
  }, [step, name, g, sun, at, s.like, short, editing]);

  const mark = useRef<HTMLSpanElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const was = useRef<{ mark: DOMRect; name: DOMRect; size: number } | null>(
    null,
  );
  const further = () => {
    if (!good) return;
    was.current = {
      mark: mark.current!.getBoundingClientRect(),
      name: field.current!.getBoundingClientRect(),
      size: sizeOf(field.current!),
    };
    setStep('rest');
  };
  useLayoutEffect(() => {
    if (step !== 'rest' || !was.current) return;
    travel(
      [mark.current, was.current.mark],
      [field.current, was.current.name, was.current.size],
    );
    was.current = null;
  }, [step]);
  useEffect(() => {
    if (step === 'name') field.current?.focus({ preventScroll: true });
  }, [step]);

  const send = async () => {
    if (!good || owes || state.is === 'busy') return;
    setState({ is: 'busy' });
    const got = await open({ ...s, name, prices: s.prices.filter(priced) });
    if (!got.ok) {
      if (got.why === 'address_taken' && got.next) {
        setTold((old) => ({
          ...old,
          [short]: { free: false, next: got.next! },
          [got.next!]: { free: true, next: got.next! },
        }));
        setS((old) => ({ ...old, short: got.next! }));
      }
      return setState({ is: 'failed', why: got.why });
    }
    done.current = true;
    onOpened({ deal: got.deal, draft: s, logo: got.logo, same: got.same });
  };
  const dock = useRef<HTMLDivElement>(null);
  useRoom(dock, step === 'rest');
  const bad = !!short && !!name && (!goodAddress(short) || clash);
  const address = (
    <span className="dl-address" data-bad={bad || undefined}>
      <span>{n.address}</span>
      {editing ? (
        <input
          dir="ltr"
          autoFocus
          value={short}
          aria-label={n.address}
          maxLength={50}
          spellCheck={false}
          autoCapitalize="off"
          onChange={(e) => {
            setOwn(true);
            set({
              short: e.target.value
                .toLowerCase()
                .replace(/[^a-z0-9-]+/g, '-')
                .replace(/^-+/, ''),
            });
          }}
          onBlur={() => setEditing(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.blur();
            }
          }}
          style={css({ '--ch': Math.max(8, short.length) })}
        />
      ) : (
        <Tip text={n.addressWhy}>
          <button
            type="button"
            aria-label={`${n.addressEdit}: ${short}`}
            onClick={() => setEditing(true)}
          >
            <bdi dir="ltr">{short || '…'}</bdi>
            <PencilLine size={14} strokeWidth={2.1} aria-hidden />
          </button>
        </Tip>
      )}
      {short && (bad || known) ? (
        <em role="status" data-ok={!bad || undefined}>
          {bad ? (
            <X size={14} strokeWidth={3} aria-hidden />
          ) : (
            <Check size={14} strokeWidth={3} aria-hidden />
          )}
          {bad ? (clash ? n.addressTaken : n.addressBad) : n.addressFree}
        </em>
      ) : null}
      {clash && known!.next !== short ? (
        <button type="button" onClick={() => set({ short: known!.next })}>
          <bdi dir="ltr">{known!.next}</bdi>
        </button>
      ) : null}
    </span>
  );
  const sign = (size: number) => (
    <span ref={mark} className="dl-mark" data-none={!name || undefined}>
      <Logo name={name || ' '} mark={s} size={size} />
    </span>
  );
  const input = (
    <input
      ref={field}
      className="dl-named"
      value={s.name}
      placeholder={n.makeName}
      data-ar={arabic(s.name || n.makeName)}
      aria-label={n.makeName}
      maxLength={120}
      autoComplete="off"
      spellCheck={false}
      dir="auto"
      onChange={(e) => named(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (step === 'name') further();
          else e.currentTarget.blur();
        }
      }}
    />
  );
  const back = (
    <Tip text={n.back}>
      <button
        type="button"
        className="dl-back"
        aria-label={n.back}
        onClick={leave}
      >
        <ArrowRight
          className="wx-flip"
          size={19}
          strokeWidth={2.2}
          style={{ rotate: '180deg' }}
          aria-hidden
        />
      </button>
    </Tip>
  );
  const place = { insetBlockStart: at, ...css({ '--inset': `${inset(g)}px` }) };
  if (step === 'name')
    return (
      <div className="dl-in dl-make" data-step="name" style={place}>
        <header className="dl-in-top">{back}</header>
        <div ref={ask} className="dl-asks">
          <h2>{n.makeTitle}</h2>
          <div className="dl-asks-name">
            {sign(g.phone ? 54 : 84)}
            <span
              className="dl-grow"
              data-v={s.name || n.makeName}
              data-ar={arabic(s.name || n.makeName)}
              style={css({
                '--fit': Math.max(
                  0.5,
                  Math.min(1, 21 / Math.max(1, s.name.length)),
                ),
              })}
            >
              {input}
            </span>
            <button
              type="button"
              className="wx-btn dl-go"
              data-main
              data-on={!!name || undefined}
              aria-disabled={!good || undefined}
              onClick={() => (good ? further() : field.current?.focus())}
            >
              {n.makeGo}
              <ArrowRight
                className="wx-flip"
                size={17}
                strokeWidth={2.4}
                aria-hidden
              />
            </button>
          </div>
          <div className="dl-asks-under">
            {name ? address : <span className="dl-soft">{n.addressWhy}</span>}
          </div>
        </div>
        {listing?.likes.length ? (
          <div className="dl-asks-more">
            <div className="dl-likes" role="group" aria-label={n.like}>
              <Tip text={n.likeWhy}>
                <span tabIndex={0}>{n.like}</span>
              </Tip>
              {likes.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  aria-pressed={s.like?.id === w.id}
                  aria-busy={taking === w.id || undefined}
                  onPointerEnter={() => want(w.id)}
                  onClick={() => void like(s.like?.id === w.id ? null : w)}
                >
                  <Logo name={w.name} mark={w.mark} size={26} />
                  <bdi>{w.name}</bdi>
                </button>
              ))}
              {(listing.everything ?? 0) > few + 1 ? (
                <label className="dl-seek">
                  <Search size={15} strokeWidth={2.2} aria-hidden />
                  <input
                    value={seek?.q ?? ''}
                    placeholder={n.findShort}
                    aria-label={`${n.like}: ${n.find}`}
                    autoComplete="off"
                    onChange={(e) =>
                      setSeek((old) => ({
                        q: e.target.value,
                        found: old?.found ?? null,
                      }))
                    }
                  />
                </label>
              ) : null}
            </div>
            <p className="dl-takes" role="status">
              {lost
                ? n.notRead
                : s.like
                  ? n.takes(s.prices.length, part(s.share ?? 5), s.clients)
                  : null}
            </p>
          </div>
        ) : null}
      </div>
    );
  const failed = state.is === 'failed';
  const why = failed
    ? ((state.why && n.why[state.why]) ?? n.openBad)
    : !name
      ? n.needName
      : clash
        ? n.addressTaken
        : !good
          ? n.addressBad
          : owes
            ? n.fix[owes]
            : ready
              ? n.ready
              : n.missing;
  const wrong = failed || !good || !!owes;
  return (
    <div className="dl-in dl-make" data-step="rest" style={place}>
      <header className="dl-in-top">
        {back}
        <div className="dl-who-in">
          {sign(g.phone ? 46 : 58)}
          <div>
            {input}
            <p>
              {address}
              {s.like ? (
                <button
                  type="button"
                  className="dl-liked"
                  onClick={() => void like(null)}
                >
                  {n.liked(s.like.name)}
                  <X size={13} strokeWidth={2.5} aria-hidden />
                </button>
              ) : null}
            </p>
          </div>
        </div>
      </header>
      <div className="dl-in-body">
        <Stage
          id={MAKE}
          s={s}
          set={set}
          geo={g}
          sun={sun}
          at={at}
          inset={inset(g)}
          dim={ready ? 1 : 0.42}
        />
        <Parts s={s} set={set} adding={adding} />
      </div>
      <div className="dl-dock-at">
        <div
          ref={dock}
          className="dl-dock"
          data-make
          data-ready={(ready && !wrong) || undefined}
        >
          <div className="dl-dock-in">
            <p
              role={failed ? 'alert' : 'status'}
              data-bad={wrong || undefined}
              key={why}
            >
              {wrong ? (
                <TriangleAlert size={17} strokeWidth={2.2} aria-hidden />
              ) : ready ? (
                <Check size={17} strokeWidth={2.8} aria-hidden />
              ) : (
                <PackagePlus size={17} strokeWidth={2.1} aria-hidden />
              )}
              <span>{why}</span>
              {!ready && !wrong ? (
                <button
                  type="button"
                  className="dl-quiet"
                  data-tint
                  onClick={() => {
                    setAdding((x) => x + 1);
                    document.querySelector('.dl-a')?.scrollIntoView({
                      block: 'center',
                      behavior: still() ? 'instant' : 'smooth',
                    });
                  }}
                >
                  {n.addNow}
                </button>
              ) : null}
            </p>
            <span className="dl-dock-do">
              {start || written(s) ? (
                <button
                  type="button"
                  className="dl-quiet"
                  aria-label={n.throwAway}
                  title={n.throwAway}
                  onClick={() => {
                    done.current = true;
                    drop(s.id);
                    onEnd();
                  }}
                >
                  <Trash2 size={16} strokeWidth={2} aria-hidden />
                </button>
              ) : null}
              <button type="button" className="dl-quiet" onClick={leave}>
                {n.later}
              </button>
              <button
                type="button"
                className="wx-btn"
                data-main
                disabled={state.is === 'busy'}
                aria-disabled={!good || !!owes || undefined}
                onClick={() => (good ? void send() : field.current?.focus())}
              >
                {state.is === 'busy' ? <i className="wx-spin" /> : null}
                <span>
                  {state.is === 'busy'
                    ? n.opening
                    : failed
                      ? n.again
                      : n.openIt(name || n.makeName)}
                </span>
              </button>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
