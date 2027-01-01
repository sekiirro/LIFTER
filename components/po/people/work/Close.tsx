'use client';

/**
 * Reviewing a month before it is closed: what is still without an answer, what becomes final, and what does not happen.
 * Closing is held, or pressed twice. Leaving it changes nothing.
 */
import { Check, ChevronRight, Lock } from 'lucide-react';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { firstName, put } from '../copy';
import { Peep } from '../Peep';
import { useTeam } from '../store';
import { useTwice } from '../twice';
import { bare, monthName } from '../words';
import {
  closesItself,
  phaseOf,
  pointsOf,
  shift,
  waitingOf,
} from '../../../../lib/platform-owner/performance';
import { useFigure, useLanes } from './Performance';
import { Sheet } from './Sheet';
import { Sure } from './Sure';
import { useBook, useWork } from './store';
import {
  checks,
  dayOf,
  dayText,
  follows,
  joinNames,
  own,
  points,
  say,
} from './words';

export function Close() {
  const { locale, wsOf, people } = useTeam(),
    work = useWork(),
    { go, back } = work,
    b = useBook(),
    w = say(locale),
    lanes = useLanes().filter((x) => x.p),
    figure = useFigure();
  const M = monthName(b.month, locale),
    next = monthName(shift(b.month, 1), locale),
    ws = own(wsOf(b.ws).name),
    phase = phaseOf(b),
    wait = waitingOf(b, b.month),
    open = lanes.reduce((n, x) => n + x.n.open, 0),
    blank = lanes.filter((x) => x.results === null && x.list.length);
  const [busy, setBusy] = useState(false),
    [bad, setBad] = useState(false);
  const sales = people
    .filter(
      (p) =>
        p.role === 'sales' &&
        (`${p.id}|${b.month}` in b.points ||
          p.places.some((x) => x.ws === b.ws)),
    )
    .map((p) => ({ id: p.id, p, c: pointsOf(b, p.id) }));
  const everyone = [
    ...lanes.map((x) => ({ id: x.id, p: x.p!, c: x.points })),
    ...sales,
  ];
  const close = async () => {
    setBusy(true);
    setBad(false);
    const ok = await work.close();
    setBusy(false);
    setBad(!ok);
  };
  if (phase !== 'ended')
    return (
      <Sheet
        low
        title={
          phase === 'closed' ? put(w.kDone, { m: M }) : put(w.kTitle, { m: M })
        }
        sub={<bdi>{wsOf(b.ws).name}</bdi>}
        onClose={back}
      >
        <div className="wk-done">
          {phase === 'closed' ? (
            <span aria-hidden>
              <Lock size={26} />
            </span>
          ) : null}
          <p>
            {phase === 'running'
              ? put(w.kRunning, {
                  m: M,
                  d: dayText(dayOf(`${shift(b.month, 1)}-01`), locale),
                })
              : wait.follow.length
                ? put(wait.follow.length === 1 ? w.kDoneSub1 : w.kDoneSub, {
                    n: follows(wait.follow.length, locale),
                    next,
                  })
                : w.kDoneSub0}
          </p>
          {phase === 'closed' ? (
            <div className="wk-row">
              {wait.follow.length ? (
                <button
                  type="button"
                  className="ptr-tm-btn"
                  onClick={() => go({ sheet: 'you' }, true)}
                >
                  {w.kSee}
                </button>
              ) : null}
              {b.coachSame ? (
                <Link
                  className="ptr-tm-btn"
                  data-quiet
                  href={`/payroll?month=${b.month}`}
                >
                  {put(w.kSalaries, { m: M })}
                  <ChevronRight size={15} className="ptr-pp-flip" aria-hidden />
                </Link>
              ) : null}
              <Link
                className="ptr-tm-btn"
                data-quiet
                href={`/payroll?month=${shift(b.month, 1)}`}
              >
                {put(w.kSalaries, { m: next })}
                <ChevronRight size={15} className="ptr-pp-flip" aria-hidden />
              </Link>
            </div>
          ) : null}
        </div>
      </Sheet>
    );
  const nothing =
    !wait.follow.length && !wait.disputes.length && !blank.length && !open;
  return (
    <Sheet
      wide
      title={put(w.kTitle, { m: M })}
      sub={<bdi>{wsOf(b.ws).name}</bdi>}
      onClose={back}
      foot={
        <>
          {bad ? (
            <p className="ptr-tm-err" role="alert">
              {put(w.kFailed, { m: M })}
            </p>
          ) : null}
          <Hold m={M} busy={busy} onDone={() => void close()} onCancel={back} />
        </>
      }
    >
      <section className="wk-part1">
        <h3>{w.kOpen}</h3>
        {nothing ? (
          <p className="wk-ok">
            <Check size={16} aria-hidden />
            {w.kNoOpen}
          </p>
        ) : (
          <ul className="wk-left">
            {wait.follow.length ? (
              <li>
                <p>
                  {put(w.kFollow, {
                    n: follows(wait.follow.length, locale),
                    next,
                  })}
                </p>
                <button
                  type="button"
                  className="ptr-tm-btn"
                  onClick={() => go({ sheet: 'you' }, true)}
                >
                  {w.kSee}
                </button>
              </li>
            ) : null}
            {wait.disputes.length ? (
              <li>
                <p>
                  {put(w.kDoubt, {
                    n: points(wait.disputes.length * 0.5, locale),
                    next,
                  })}
                </p>
                <button
                  type="button"
                  className="ptr-tm-btn"
                  onClick={() => go({ sheet: 'you' }, true)}
                >
                  {w.kSee}
                </button>
              </li>
            ) : null}
            {blank.length ? (
              <li>
                <p>
                  {put(w.kNoRes, {
                    names: joinNames(
                      blank.map((x) => firstName(x.p!.name)),
                      locale,
                    ),
                  })}
                </p>
                <button
                  type="button"
                  className="ptr-tm-btn"
                  onClick={() =>
                    go(
                      {
                        sheet: null,
                        who: blank[0]!.id,
                        vs: null,
                        tab: 'results',
                        day: null,
                        step: null,
                        only: null,
                      },
                      true,
                    )
                  }
                >
                  {w.kFix}
                </button>
              </li>
            ) : null}
            {open ? (
              <li>
                <p>{put(w.kNoFollow, { n: checks(open, locale) })}</p>
              </li>
            ) : null}
          </ul>
        )}
      </section>
      <section>
        <h3>{w.kFinal}</h3>
        <p className="ptr-tm-help">
          {put(w.kFinalHint, { m: M, ws })} {w.kUndo}
        </p>
        <ul className="wk-final">
          {everyone.map((x) => (
            <li key={x.id}>
              <span className="wk-face">
                <Peep f={figure(x.id)} />
              </span>
              <b>
                <bdi>{x.p.name}</bdi>
              </b>
              <em>
                <span dir="ltr">{bare(x.c)}</span>
                {x.c <= 0 ? <small>{w.kNothing}</small> : null}
              </em>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3>{w.kNot}</h3>
        <p>{put(b.coachSame ? w.kPayBoth : w.kPay, { m: M, next })}</p>
        {b.coachClosesOn && b.coachClosesOn !== closesItself(b.month) ? (
          <p>
            {put(w.kSelfCoach, {
              d: dayText(dayOf(b.coachClosesOn), locale),
            })}
          </p>
        ) : null}
        <p>
          {put(dayOf(closesItself(b.month)) < b.now ? w.kSelfLate : w.kSelf, {
            m: M,
            d: dayText(dayOf(closesItself(b.month)), locale),
          })}
        </p>
      </section>
    </Sheet>
  );
}

const LONG = 1200;
/** LIFTER's press and hold, with the same choice of two separate presses that Team and Registration approvals remember. */
function Hold({
  m,
  busy,
  onDone,
  onCancel,
}: {
  m: string;
  busy: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { locale } = useTeam(),
    w = say(locale),
    [twice, setTwice] = useTwice(),
    [phase, setPhase] = useState<'rest' | 'holding' | 'armed'>('rest'),
    [early, setEarly] = useState(false);
  const fill = useRef<HTMLSpanElement>(null),
    at = useRef(0),
    frame = useRef(0),
    on = useRef(false),
    done = useRef(onDone);
  useLayoutEffect(() => {
    done.current = onDone;
  });
  const paint = () =>
    fill.current?.style.setProperty('--p', String(at.current));
  const stop = useCallback((said = true) => {
    if (!on.current) return;
    on.current = false;
    cancelAnimationFrame(frame.current);
    at.current = 0;
    paint();
    setPhase('rest');
    setEarly(said);
  }, []);
  const start = () => {
    if (on.current || busy) return;
    on.current = true;
    setEarly(false);
    setPhase('holding');
    let was = performance.now();
    const step = (t: number) => {
      if (!on.current) return;
      /* Counted in drawn frames, so a page that froze never decides anything. */
      at.current = Math.min(
        1,
        at.current + Math.min(50, Math.max(0, t - was)) / LONG,
      );
      was = t;
      paint();
      if (at.current < 1)
        return void (frame.current = requestAnimationFrame(step));
      on.current = false;
      setPhase('rest');
      done.current();
    };
    frame.current = requestAnimationFrame(step);
  };
  useEffect(() => {
    const off = () => stop();
    window.addEventListener('blur', off);
    return () => {
      window.removeEventListener('blur', off);
      cancelAnimationFrame(frame.current);
    };
  }, [stop]);
  const press = () => {
    if (busy) return;
    setEarly(false);
    setPhase('armed');
  };
  return (
    <div className="wk-hold">
      {phase === 'armed' ? (
        <Sure
          says={put(w.kSure, { m })}
          go={put(w.kTwice, { m })}
          onGo={() => {
            setPhase('rest');
            done.current();
          }}
          onCancel={() => setPhase('rest')}
        />
      ) : null}
      <div>
        <button
          type="button"
          className="ptr-tm-btn"
          data-first
          data-big
          onClick={onCancel}
        >
          {w.cancel}
        </button>
        <button
          type="button"
          className="wk-hold-go"
          data-phase={phase}
          aria-disabled={busy || undefined}
          aria-describedby="wk-hold-help"
          onPointerDown={(e) => {
            if (twice || e.button) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            start();
          }}
          onPointerUp={() => stop()}
          onPointerCancel={() => stop()}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key !== ' ' && e.key !== 'Enter') {
              if (e.key === 'Escape' && on.current) {
                e.preventDefault();
                e.stopPropagation();
                stop();
              }
              return;
            }
            if (twice) return;
            e.preventDefault();
            if (!e.repeat) start();
          }}
          onKeyUp={(e) => (e.key === ' ' || e.key === 'Enter') && stop()}
          onBlur={() => stop(false)}
          onClick={(e) => {
            /* A screen reader's press has no length, so it counts as the first of two. */
            if (twice || (e.detail === 0 && !on.current && !early)) press();
          }}
        >
          <span ref={fill} className="wk-hold-fill" aria-hidden />
          <span>
            {busy
              ? put(w.kBusy, { m })
              : phase === 'holding'
                ? w.kHolding
                : put(twice ? w.kTwice : w.kGo, { m })}
          </span>
        </button>
      </div>
      <p id="wk-hold-help" className="ptr-tm-help" role="status">
        {early ? w.kEarly : twice ? '' : w.kHelp}{' '}
        <button
          type="button"
          onClick={() => (setTwice(!twice), setPhase('rest'), setEarly(false))}
        >
          {twice ? w.kUseHold : w.kUseTwice}
        </button>
      </p>
    </div>
  );
}
