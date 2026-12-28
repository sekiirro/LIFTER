'use client';

/**
 * Two of the same thing beside each other: two coaches in one month, or one coach in two. What is divided is compared as a
 * share, what is counted as a number, and nobody is called better. Too little to divide is said, not drawn.
 */
import { X } from 'lucide-react';
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import {
  ENOUGH,
  here,
  HOUR,
  isMonth,
  phaseOf,
  shift,
  type Book,
} from '../../../../lib/platform-owner/performance';
import { firstName, put } from '../copy';
import { Peep } from '../Peep';
import { useTeam } from '../store';
import { bare, monthName } from '../words';
import { useFigure, useLaneOf, type Lane } from './Performance';
import { useBook, useWork } from './store';
import { own, say, span } from './words';

export type Other = {
  /** Null while their month is being read. */
  lane: Lane | null;
  book: Book | null;
  failed: boolean;
  before: boolean;
  id: string;
  name: string;
};
/** Whoever stands beside the open coach: from this month, or the coach's own month before. */
export function useOther(lanes: readonly Lane[]): Other | null {
  const { spot, bookOf } = useWork(),
    { locale } = useTeam(),
    b = useBook(),
    laneOf = useLaneOf(),
    { vs, who } = spot,
    month = vs === 'before' ? shift(b.month, -1) : isMonth(vs) ? vs : b.month,
    before =
      !!who && month < b.month && month >= (b.spaces[b.ws]?.first ?? b.month),
    old = before ? bookOf(month) : null;
  return useMemo(() => {
    if (!who || !vs || who === vs) return null;
    if (before) {
      const book = old === 'failed' ? null : old;
      return {
        book,
        lane: book
          ? laneOf(
              book,
              who,
              here(book).filter((c) => c.coach === who),
            )
          : null,
        failed: old === 'failed',
        before: true,
        id: who,
        name: monthName(month, locale),
      };
    }
    const lane = lanes.find((x) => x.id === vs && x.p);
    return lane
      ? {
          lane,
          book: b,
          failed: false,
          before: false,
          id: vs,
          name: lane.p!.name,
        }
      : null;
  }, [who, vs, before, old, lanes, b, month, locale]); // eslint-disable-line react-hooks/exhaustive-deps -- laneOf only adds words
}

export function Versus({
  x,
  other,
  onEnd,
  onOther,
}: {
  x: Lane;
  other: Other;
  onEnd: () => void;
  onOther: () => void;
}) {
  const { locale } = useTeam(),
    b = useBook(),
    w = say(locale),
    figure = useFigure(),
    y = other.lane;
  const mine = other.before
      ? monthName(b.month, locale)
      : firstName(x.p?.name ?? ''),
    theirs = other.before ? other.name : firstName(other.name);
  type Line = {
    label: string;
    a: number | null;
    c: number | null;
    show: (n: number, l: Lane) => ReactNode;
    whole?: number;
    few?: boolean;
  };
  const share = (n: number) => `${Math.round(n * 100)}%`,
    fair = (l: Lane | null) => !!l && l.n.fair >= ENOUGH;
  const lines: Line[] = y
    ? [
        {
          label: w.cRate,
          a: fair(x) ? x.rate : null,
          c: fair(y) ? y.rate : null,
          show: share,
          whole: 1,
          few: true,
        },
        {
          label: w.cReply,
          a: x.reply,
          c: y.reply,
          show: (n) => span(n, locale),
          whole: Math.max(24 * HOUR, x.reply ?? 0, y.reply ?? 0),
        },
        {
          label: w.vOpen,
          a: x.n.due ? x.n.open / x.n.due : null,
          c: y.n.due ? y.n.open / y.n.due : null,
          whole: 1,
          show: (_, l) => put(w.few, { k: l.n.open, n: l.n.due }),
        },
        {
          label: w.vLate,
          a: x.n.due ? x.n.late / x.n.due : null,
          c: y.n.due ? y.n.late / y.n.due : null,
          whole: 1,
          show: (_, l) => put(w.few, { k: l.n.late, n: l.n.due }),
        },
        ...(other.before
          ? []
          : [
              {
                label: w.vClients,
                a: x.clients,
                c: y.clients,
                show: (n: number) => n,
              },
            ]),
        ...(other.before
          ? []
          : [
              {
                label: `${w.cPlans}, ${w.cPlansSub}`,
                a: x.plans,
                c: y.plans,
                show: (n: number) => n,
              },
            ]),
        {
          label: w.cPoints,
          a: x.points,
          c: y.points,
          show: (n) => <span dir="ltr">{bare(n)}</span>,
        },
      ]
    : [];
  return (
    <section
      className="wk-versus"
      aria-label={put(w.vsTitle, { a: own(mine), b: own(theirs) })}
    >
      <header>
        <span>
          <span className="wk-face">
            <Peep f={figure(x.id)} />
          </span>
          <b>
            <bdi>{mine}</bdi>
          </b>
        </span>
        <span className="ptr-ro-sr">
          {put(w.vsTitle, { a: own(mine), b: own(theirs) })}
        </span>
        <span>
          <button
            type="button"
            onClick={onOther}
            aria-haspopup="dialog"
            title={w.vsWho}
          >
            <b>
              <bdi>{theirs}</bdi>
            </b>
            <span className="wk-face">
              <Peep f={figure(other.id)} />
            </span>
          </button>
          <button
            type="button"
            className="ptr-tm-ico"
            aria-label={w.vsEnd}
            title={`${w.vsEnd} · V`}
            aria-keyshortcuts="V"
            onClick={onEnd}
          >
            <X size={17} aria-hidden />
          </button>
        </span>
      </header>
      {other.failed ? (
        <p role="alert">{put(w.vsFailed, { m: other.name })}</p>
      ) : !y ? (
        <p aria-busy>{put(w.vsReading, { m: other.name })}</p>
      ) : (
        <dl>
          {lines.map((l) => {
            const top =
                l.whole ?? Math.max(1, Math.abs(l.a ?? 0), Math.abs(l.c ?? 0)),
              side = (n: number | null, lane: Lane, at: 'a' | 'c') => (
                <dd data-side={at}>
                  <b>
                    {n === null ? (
                      <em>
                        {l.few && lane.n.fair
                          ? put(w.few, { k: lane.n.in, n: lane.n.fair })
                          : '–'}
                      </em>
                    ) : (
                      l.show(n, lane)
                    )}
                  </b>
                  <i aria-hidden>
                    {!n ? null : (
                      <u
                        data-minus={n < 0 || undefined}
                        style={
                          {
                            '--w': Math.min(1, Math.abs(n) / top),
                          } as CSSProperties
                        }
                      />
                    )}
                  </i>
                </dd>
              );
            return (
              <div key={l.label}>
                {side(l.a, x, 'a')}
                <dt>{l.label}</dt>
                {side(l.c, y, 'c')}
              </div>
            );
          })}
        </dl>
      )}
      {y && lines[0] && (lines[0].a === null || lines[0].c === null) ? (
        <p className="ptr-tm-help">{put(w.vsFew, { n: ENOUGH })}</p>
      ) : null}
      {[
        { l: x, name: mine },
        { l: y, name: theirs },
      ].map(({ l, name }) =>
        l && l.n.due > l.n.fair ? (
          <p key={name} className="ptr-tm-help">
            {put(w.vsBack, { name: own(name), b: l.n.due - l.n.fair })}
          </p>
        ) : null,
      )}
      {other.before && phaseOf(b) === 'running' ? (
        <p className="ptr-tm-help">
          {put(w.vsSoFar, { m: monthName(b.month, locale) })}
        </p>
      ) : null}
    </section>
  );
}
