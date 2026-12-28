'use client';

/** One client: the place, what separates it from its neighbours, and the same client in every other month. */
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  Eye,
  EyeOff,
  X,
} from 'lucide-react';
import { useId, useState, type ReactNode, type RefObject } from 'react';
import { own, put, type Copy, type Words } from './copy';
import {
  beforeOf,
  pathOf,
  publicOf,
  type Entry,
  type Ledger,
  type MonthState,
  type Out,
  type Result,
} from './model';

export function How({ c }: { c: Copy }) {
  const [open, setOpen] = useState(false),
    id = useId();
  return (
    <div className="lb-how" data-open={open || undefined}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {c.how}
        <ChevronDown size={16} aria-hidden />
      </button>
      <div id={id} className="lb-how-in" inert={!open}>
        <div>
          {c.howB.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * One client's place through the months. Time runs left to right in both languages, as on every chart. A line joins
 * two months only when both have a place and nothing lies between them; an empty month says why it is empty.
 */
function Journey({
  id,
  ledger,
  month,
  onMonth,
  c,
  w,
}: {
  id: string;
  ledger: Ledger;
  month: string;
  onMonth: (m: string) => void;
  c: Copy;
  w: Words;
}) {
  const last = [...ledger.results.map((r) => r.month)].sort().at(-1)!,
    all = pathOf(ledger, id, last),
    from = all.findIndex((s) => s.rank !== null),
    stops = from < 0 ? [] : all.slice(from).slice(-6);
  if (stops.filter((s) => s.rank !== null).length < 1 || stops.length < 2)
    return null;
  const ranks = stops.flatMap((s) => s.rank ?? []),
    lo = Math.min(...ranks),
    hi = Math.max(...ranks),
    y = (n: number) => (hi === lo ? 28 : 10 + ((n - lo) / (hi - lo)) * 36),
    x = (i: number) => ((i + 0.5) / stops.length) * 100;
  return (
    <section className="lb-journey">
      <h3>{c.journey}</h3>
      <div dir="ltr">
        <svg viewBox="0 0 100 56" preserveAspectRatio="none" aria-hidden>
          {stops.map((s, i) => {
            const next = stops[i + 1];
            return next && s.rank !== null && next.rank !== null ? (
              <path
                key={s.month}
                pathLength={1}
                vectorEffect="non-scaling-stroke"
                d={`M${x(i)},${y(s.rank)}L${x(i + 1)},${y(next.rank)}`}
              />
            ) : null;
          })}
        </svg>
        <ul>
          {stops.map((s) => (
            <li key={s.month} data-gap={s.rank === null || undefined}>
              <button
                type="button"
                aria-current={s.month === month || undefined}
                onClick={() => onMonth(s.month)}
              >
                {s.rank !== null ? (
                  <>
                    <i style={{ top: y(s.rank) }} aria-hidden />
                    <b>{s.rank}</b>
                  </>
                ) : (
                  <em dir="auto">{s.result ? c.out : c.state.missed}</em>
                )}
                <span dir="auto">{w.short(s.month)}</span>
                <span className="sr-only">
                  {s.rank !== null
                    ? put(c.goMonth, { month: w.month(s.month), n: s.rank })
                    : w.month(s.month)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Client({
  id,
  result,
  state,
  ledger,
  heading,
  onPick,
  onMonth,
  onClose,
  clientHref,
  c,
  w,
}: {
  id: string;
  result: Result;
  state: MonthState;
  ledger: Ledger;
  heading: RefObject<HTMLHeadingElement | null>;
  onPick: (id: string) => void;
  onMonth: (m: string) => void;
  onClose: () => void;
  clientHref: string;
  c: Copy;
  w: Words;
}) {
  const list = result.entries,
    i = list.findIndex((e) => e.id === id),
    e = list[i],
    out = result.out?.find((o) => o.id === id);
  const name =
    e?.name ??
    out?.name ??
    ledger.results.flatMap((r) => r.entries).find((x) => x.id === id && x.name)
      ?.name ??
    c.noName;
  const up = list[i - 1],
    down = list[i + 1];
  /** What decided between this client and a neighbour. The rule is kept with the upper of the two. */
  const seam = (upper: Entry, mine: 0 | 1, other: Entry): ReactNode => {
    if (!result.reasons) return null;
    const text = upper.tie
      ? c.tie[upper.tie][mine]!
      : mine
        ? c.lower
        : c.higher;
    return put(text, {
      name: other.name ? own(other.name) : w.nth(other.rank),
    });
  };
  const five = publicOf(result).findIndex((p) => p.id === id),
    isPublic = five >= 0;
  /* Held against the last result clients saw before this one, whichever month that was. */
  const before = beforeOf(ledger, result),
    had = before?.entries.find((x) => x.id === id)?.rank,
    ever = before && pathOf(ledger, id, before.month).some((s) => s.rank),
    by = e && had !== undefined ? had - e.rank : 0;
  const step = (x: Entry) =>
    x.name ? (
      <button type="button" onClick={() => onPick(x.id)}>
        <span className="lb-n">{x.rank}</span>
        <bdi>{x.name}</bdi>
      </button>
    ) : (
      <span className="lb-gone">
        <span className="lb-n">{x.rank}</span>
        {c.hidden}
      </span>
    );
  return (
    <article className="lb-client">
      <header>
        <h2 ref={heading} tabIndex={-1}>
          <bdi>{name}</bdi>
        </h2>
        <button
          type="button"
          className="lb-x"
          aria-label={c.close}
          onClick={onClose}
        >
          <X size={18} aria-hidden />
        </button>
      </header>
      {e ? (
        <>
          <p className="lb-place">
            <b>{w.nth(e.rank)}</b>
            <span>
              {put(c.of, { total: list.length, month: w.month(result.month) })}
            </span>
          </p>
          {before ? (
            <p className="lb-move" data-by={Math.sign(by)}>
              {by ? (
                by > 0 ? (
                  <ArrowUp size={18} strokeWidth={2.25} aria-hidden />
                ) : (
                  <ArrowDown size={18} strokeWidth={2.25} aria-hidden />
                )
              ) : null}
              <span>
                <b>
                  {had === undefined
                    ? ever
                      ? c.moveBack
                      : c.fresh
                    : by === 0
                      ? c.moveNone
                      : w.places(by)}
                </b>{' '}
                {put(had === undefined ? c.moveOut : c.moveSince, {
                  month: w.month(before.month),
                })}
              </span>
            </p>
          ) : null}
          <p className="lb-seen">
            {isPublic &&
            ledger.on &&
            state !== 'past' &&
            state !== 'rejected' ? (
              <Eye size={16} aria-hidden />
            ) : (
              <EyeOff size={16} aria-hidden />
            )}
            {state === 'past' || state === 'rejected'
              ? c.publicPast
              : !ledger.on
                ? c.publicOff
                : !isPublic
                  ? state === 'waiting'
                    ? c.publicNoSoon
                    : c.publicNo
                  : five + 1 !== e.rank
                    ? put(
                        state === 'waiting' ? c.publicSoonAs : c.publicYesAs,
                        {
                          n: w.nth(five + 1),
                        },
                      )
                    : state === 'waiting'
                      ? c.publicSoon
                      : c.publicYes}
          </p>
          <div className="lb-steps">
            {up ? (
              <>
                {step(up)}
                <p>{seam(up, 1, up)}</p>
              </>
            ) : null}
            <div className="lb-me">
              <span className="lb-n">{e.rank}</span>
              <bdi>{name}</bdi>
            </div>
            {down ? (
              <>
                <p>{seam(e, 0, down)}</p>
                {step(down)}
              </>
            ) : null}
          </div>
          {result.reasons ? null : (
            <p className="lb-soft">
              {put(c.noReasons, { month: w.month(result.month) })}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="lb-place">
            <span>{put(c.notIn, { month: w.month(result.month) })}</span>
          </p>
          <OutLine out={out} c={c} />
        </>
      )}
      <Journey
        id={id}
        ledger={ledger}
        month={result.month}
        onMonth={onMonth}
        c={c}
        w={w}
      />
      <p className="lb-numbers">
        {c.numbers}{' '}
        <a href={clientHref}>
          {c.openClient}
          <ArrowUpRight size={15} aria-hidden className="lb-flip" />
        </a>
      </p>
    </article>
  );
}

function OutLine({ out, c }: { out: Out | undefined; c: Copy }) {
  return (
    <p className="lb-outwhy">
      <b>{out ? c.why[out.why][0] : c.outUnknown}</b>
      <span>{out ? c.why[out.why][1] : c.goneWhy}</span>
      {out?.days !== undefined ? (
        <span>{put(c.days, { n: out.days })}</span>
      ) : null}
    </p>
  );
}

/** Clients who are not in the order, by reason. */
export function OutList({
  note,
  out,
  onPick,
  client,
  c,
}: {
  note?: string;
  out: Out[];
  onPick: (id: string) => void;
  client: string | null;
  c: Copy;
}) {
  const by = Map.groupBy(out, (o) => o.why);
  if (!out.length) return <p className="lb-soft lb-outnone">{c.outNone}</p>;
  return (
    <div className="lb-outs">
      {note ? <p className="lb-outs-note">{note}</p> : null}
      {[...by].map(([why, list]) => (
        <section key={why}>
          <h3>{c.why[why][0]}</h3>
          <p>{c.why[why][1]}</p>
          <ul>
            {list.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  data-id={o.id}
                  aria-pressed={client === o.id}
                  onClick={() => onPick(o.id)}
                >
                  {o.name ? <bdi>{o.name}</bdi> : <span>{c.noName}</span>}
                  {o.days !== undefined ? (
                    <span>{put(c.days, { n: o.days })}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
