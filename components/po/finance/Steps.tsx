'use client';

/**
 * The Steps, fifth round. Money is a stair seen from the side, Salaries the same people on three steps, Payments the next step to
 * take. The people stay while the page changes, so a walk between pages is a walk.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { tellPageKeys } from '../deck/pageKeys';
import { useFin } from './store';
import { useSize, type Values } from './motion';
import { BareCap, BareOver, Pack, useBare, useSweep, type Bare } from './bare';
import { useArrival } from './bits';
import { FindClient, PayPlace, PayTop, usePay } from './Pay';
import { Head, useKeys } from './Head';
import { MoneyOver, useMoney } from './Money';
import { FindPerson, TeamCap, TeamOver, useTeam } from './Team';
import { PhonePerson, PhonePours } from './phone';
import { pour } from './own';
import { Stage, type Frame } from './Stage';
import { SLIM } from './world';
import { useYear, YearCap, YearOver } from './Year';
import './finance.css';

export function Steps() {
  const { place, status, book, busy, x } = useFin();
  if (!place) return null;
  /* Salaries need people, the other two need clients. */
  const some =
    place === 'salaries' ? book.staff.length : Object.keys(book.clients).length;
  return (
    <main
      className="fn sx"
      id="main"
      data-place={place}
      aria-busy={status === 'loading' || busy || undefined}
    >
      <Ground
        bare={
          status === 'failed'
            ? 'lost'
            : status === 'loading'
              ? 'wait'
              : some
                ? null
                : 'none'
        }
      />
      <span className="sr-only" aria-live="polite">
        {x[place]}
      </span>
    </main>
  );
}

/** On a phone the words come first and are as tall as they are; the place begins under them. */
function useWords(box: React.RefObject<HTMLDivElement | null>, on: boolean) {
  const [h, set] = useState(190);
  useLayoutEffect(() => {
    if (!on || !box.current) return;
    const measure = () => {
        const c = box.current?.querySelector<HTMLElement>('.sx-cap');
        if (c) set(Math.round(c.offsetTop + c.offsetHeight));
      },
      see = new ResizeObserver(measure);
    /* Measured before the first picture too, so the place never stands somewhere else first. */
    const hook = () => {
      see.disconnect();
      const c = box.current?.querySelector<HTMLElement>('.sx-cap');
      if (c) {
        measure();
        see.observe(c);
      }
    };
    hook();
    const kids = new MutationObserver(hook);
    kids.observe(box.current, { childList: true, subtree: false });
    return () => {
      see.disconnect();
      kids.disconnect();
    };
  }, [on, box]);
  return h;
}
const nobody = () => undefined;
const seen: Record<string, number> = {};
function Ground({ bare }: { bare: Bare | null }) {
  const f = useFin(),
    { place, now, rtl, book } = f,
    /* What was seen last belongs to one month. */ state = `${f.memory}-${now.month}`,
    [probe, size] = useSize<HTMLElement>(),
    box = useRef<HTMLDivElement>(null),
    frames = useRef(new Set<Frame>());
  const { w: W, h: H } = size,
    ready = W > 0,
    phone = ready && W < 640,
    full = !bare,
    raw = useBare({ W, H, kind: ready ? bare : null });
  const [last, setLast] = useState<number | null>(null),
    slim = ready && W < SLIM,
    words = useWords(box, slim);
  /* Read after the first drawing, so the server and the browser agree on it. */
  useLayoutEffect(() => {
    try {
      const s = localStorage.getItem(`sx-${state}`);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- this browser's memory is only known in the browser
      if (s !== null) setLast(Number(s));
    } catch {
      /* No memory, so it is the first time. */
    }
  }, [state]);
  const year = full && place === 'money' && f.param('view') === 'year',
    y = useYear({ W, H, on: year && W > 0 });
  const m = useMoney({
    W,
    H,
    on: full && place === 'money' && !year,
    last: now.ws
      ? null
      : now.running && seen[state] === undefined
        ? last
        : (seen[state] ?? null),
    cap: words,
  });
  useEffect(() => {
    if (!full) return;
    const t = window.setTimeout(() => {
      if (!now.running || now.ws) return;
      seen[state] = now.share;
      try {
        localStorage.setItem(`sx-${state}`, String(now.share));
      } catch {
        /* fine */
      }
    }, 4000);
    return () => window.clearTimeout(t);
  }, [now, state, full]);
  const { lift, again, rising } = useArrival(
    `sx-rise-${state}${place}`,
    ready && full && place !== 'payments',
  );
  const s = useTeam({ W, H, on: full && place === 'salaries', cap: words });
  const p = usePay({ W, on: full && place === 'payments' });
  /* A phone, and a large team, need more height than the window has. */
  const tall =
    !full || year
      ? undefined
      : place === 'salaries'
        ? phone || (s.plan && s.plan.H > H)
          ? s.plan?.H
          : undefined
        : place === 'money' && m.plan?.phone
          ? m.plan.H
          : undefined;
  const here = bare
      ? raw.scene
      : place === 'salaries'
        ? s.scene
        : year
          ? y.scene
          : m.scene,
    floor = m.plan?.floor ?? H;
  /* On the way to Payments the stair steps back, and it is there again on the way back. Nothing is swapped. */
  const before = useRef<typeof here>(null);
  useLayoutEffect(() => {
    if (here && !bare) before.current = here;
  });
  /* eslint-disable react-hooks/refs -- the last stair that was shown; it only changes together with the place */
  const gone = useMemo(() => {
    const b = before.current;
    if (place !== 'payments' || bare || !b) return null;
    const v: Values = {};
    for (const [k, n] of Object.entries(b.v))
      v[k] =
        k.endsWith('|o') || k === 'l|a' || k === 'u|a'
          ? 0
          : /^[ps]\|.*\|y$/.test(k)
            ? n + 24
            : n;
    return {
      v,
      bodies: new Map(
        [...b.bodies].map(
          ([id, q]) => [id, { ...q, off: true, tag: undefined }] as const,
        ),
      ),
    };
  }, [place, bare]);
  const scene = here ?? gone;
  /* eslint-enable react-hooks/refs */
  useSweep(raw, again);
  /* Names are not carried along: they are written again when everybody stands. */
  const spot = `${place}${year}${place === 'salaries' ? `${s.open ? 'own' : ''}${s.climbing}` : ''}`,
    [walk, setWalk] = useState(false),
    was = useRef(spot);
  useLayoutEffect(() => {
    if (was.current === spot) return;
    was.current = spot;
    setWalk(true);
    const t = window.setTimeout(() => setWalk(false), 330);
    return () => window.clearTimeout(t);
  }, [spot]);
  const own = s.own,
    climb = s.climb,
    seal = s.seal;
  const warp = useCallback(
    (v: Values) => {
      /* While it is being read the light walks along the steps, up and back. */
      const far = raw.sweep.current;
      if (far >= 0)
        return {
          ...v,
          'l|x': W * (rtl ? 0.92 - far * 0.78 : 0.14 + far * 0.78),
          'l|y': H * (0.8 - far * 0.4),
        };
      const up = lift(v, W, floor, rtl, place === 'salaries'),
        p = climb.current;
      if (!own) return up;
      /* Just paid: it stays solid while everything settles into the paid stair. */
      if (performance.now() < seal.current) return pour(up, own, 1, W, rtl);
      if (!p) return up;
      /* While the button is held the drawn stair becomes solid. */
      return pour(up, own, p, W, rtl);
    },
    [lift, W, H, floor, rtl, place, own, climb, seal, raw.sweep],
  );
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/immutability -- a place for the drawing, not something that is shown
    s.redraw.current = () => again.current?.();
  });
  const who = useMemo(() => book.staff, [book.staff]);
  const find = () =>
    document.querySelector<HTMLInputElement>('.sx [data-find]')?.focus();
  useEffect(() => {
    if (!full || !place || place === 'money') return;
    return tellPageKeys(f.x[place], [
      [place === 'payments' ? f.x.find : f.x.findPerson, ['/']],
    ]);
  }, [full, place, f.x]);
  useKeys(full, {
    ...(place === 'payments' || place === 'salaries' ? { '/': find } : {}),
    Escape:
      place === 'salaries'
        ? s.back
        : place === 'payments'
          ? p.back
          : year
            ? () => f.setParam('view', null)
            : m.back,
    ...(place === 'payments'
      ? { ArrowRight: () => p.step(1), ArrowLeft: () => p.step(-1) }
      : {}),
    ...(place === 'salaries'
      ? {
          ArrowRight: () => s.walk(1),
          ArrowLeft: () => s.walk(-1),
          j: () => s.walk(1),
          k: () => s.walk(-1),
          p: () => {
            if (s.nextToPay) s.pick(s.nextToPay.staff.id);
          },
        }
      : {}),
  });
  return (
    <>
      <Head
        search={
          bare ? null : place === 'salaries' ? (
            <FindPerson s={s} />
          ) : place === 'payments' ? (
            <FindClient s={p} />
          ) : null
        }
      />
      <div
        ref={box}
        className="sx-stage"
        data-walk={walk || (place === 'salaries' && s.climbing) || undefined}
        data-rising={rising || undefined}
        data-phone={phone || undefined}
        data-climb={(place === 'money' && m.plan?.phone) || undefined}
        data-bare={bare ?? undefined}
        style={tall ? { blockSize: tall } : undefined}
        onClick={(e) => {
          if (
            e.target === e.currentTarget ||
            (e.target as HTMLElement).classList.contains('sx-people')
          )
            (place === 'salaries'
              ? s.back
              : place === 'payments'
                ? p.back
                : year
                  ? () => undefined
                  : m.back)();
        }}
      >
        {/* The room there is, whatever stands in it. */}
        <i ref={probe} className="sx-room" aria-hidden />
        {ready && scene ? (
          <Stage
            ltr={year}
            secs={place === 'money' && m.cut !== null ? 0.2 : undefined}
            {...{ W, H: tall ?? H, box, frames, again, warp }}
            v={scene.v}
            bodies={scene.bodies}
            staff={who}
            onWho={
              place === 'salaries'
                ? s.pick
                : place === 'money'
                  ? m.pick
                  : nobody
            }
          >
            {bare ? <BareOver b={raw} /> : null}
            {year && y.scene ? <YearOver y={y} /> : null}
            {place === 'money' && !year && m.plan ? (
              <MoneyOver m={m} frames={frames} />
            ) : null}
            {place === 'salaries' && s.plan ? <TeamOver s={s} /> : null}
          </Stage>
        ) : null}
        {place === 'payments' && bare === 'wait' ? <Pack lost={false} /> : null}
        {bare ? (
          <BareCap b={raw} />
        ) : year ? (
          <YearCap y={y} />
        ) : place === 'payments' ? (
          <>
            <PayTop s={p} />
            <PayPlace s={p} />
          </>
        ) : place === 'money' ? (
          m.cap
        ) : place === 'salaries' ? (
          <TeamCap s={s} />
        ) : null}
      </div>
      {full && (phone || (slim && place === 'money')) ? (
        place === 'money' && !year ? (
          <PhonePours m={m} />
        ) : place === 'salaries' && s.row && s.own ? (
          <PhonePerson s={s} />
        ) : null
      ) : null}
    </>
  );
}
