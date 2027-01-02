'use client';

/**
 * The day as a scale of quarter hours with the chosen client inside. Outside the scale stand open deadlines, inside it
 * what the coach finished, each at its stored minute; what is older or later waits at the two ends as a number. The
 * hours between now and one deadline light up, so a time becomes a distance.
 */
import { Check } from 'lucide-react';
import { memo, useMemo, useState, type CSSProperties } from 'react';
import {
  look,
  personOf,
  useLive,
  useLooked,
  useRove,
  useToday,
  useWords,
} from './ctx';
import { DAY, marks, sum, type Figure } from './model';
import { Face } from './parts';
import {
  clock,
  gap,
  kindName,
  num,
  span,
  task,
  urgency,
  when,
  dueN,
} from './words';

const SHAPES = {
  ring: {
    w: 440,
    h: 386,
    cx: 220,
    cy: 198,
    r: 148,
    sweep: 280,
    tick: 13,
    pin: 32,
    face: 116,
    grow: 1.36,
    inner: 21,
  },
  arch: {
    w: 343,
    h: 186,
    cx: 171.5,
    cy: 178,
    r: 136,
    sweep: 168,
    tick: 10,
    pin: 26,
    face: 84,
    grow: 1.2,
    inner: 17,
  },
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const place = (shape: keyof typeof SHAPES, m: number, r: number) => {
  const s = SHAPES[shape];
  const a = ((m / DAY - 0.5) * s.sweep * Math.PI) / 180;
  return { x: r2(s.cx + r * Math.sin(a)), y: r2(s.cy - r * Math.cos(a)) };
};

/** The strokes of some quarter hours as one path; six o'clock, noon and so on reach a little further in. */
const strokes = (shape: keyof typeof SHAPES, ks: number[]) =>
  ks
    .map((k) => {
      const s = SHAPES[shape];
      const a = place(shape, k * 15, s.r - (k % 24 ? s.tick : s.tick + 3));
      const b = place(shape, k * 15, s.r);
      return `M${a.x} ${a.y}L${b.x} ${b.y}`;
    })
    .join('');
const QUARTERS = Array.from({ length: 97 }, (_, k) => k);
const byHour = (ks: number[]) =>
  [...Map.groupBy(ks, (k) => Math.floor(k / 4)).entries()].map(([h, own]) => ({
    h,
    own,
  }));

/** The scale: one path per hour, so lighting a stretch of the day touches a few shapes and not a hundred lines. */
const Ticks = memo(function Ticks({
  shape,
  now,
  from,
  to,
  tone,
  hours,
}: {
  shape: keyof typeof SHAPES;
  now: number;
  from: number;
  to: number;
  tone?: string;
  hours?: { open: number[]; late: number[] };
}) {
  const s = SHAPES[shape];
  const scale = useMemo(
    () =>
      [true, false].flatMap((past) =>
        byHour(QUARTERS.filter((k) => k * 15 <= now === past)).map(
          ({ h, own }) => (
            <path
              key={`${past}-${h}`}
              className="tdy-tick"
              data-past={past || undefined}
              style={{ '--k': h * 4 } as CSSProperties}
              d={strokes(shape, own)}
            />
          ),
        ),
      ),
    [now, shape],
  );
  const loads = useMemo(() => {
    if (!hours) return null;
    const peak = Math.max(1, ...hours.open, ...hours.late);
    return Array.from({ length: 96 }, (_, k) => {
      /* Behind now only what was missed is still open; ahead of it only what can still be met. */
      const gone = k * 15 < now;
      const n = (gone ? hours.late : hours.open)[Math.floor(k / 4)]! / peak;
      const a = place(shape, k * 15, s.r + 5);
      const b = place(shape, k * 15, s.r + 8 + n * 22);
      return n ? (
        <line
          key={k}
          className="tdy-load"
          style={{ '--k': k } as CSSProperties}
          data-late={gone || undefined}
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
        />
      ) : null;
    });
  }, [hours, now, s, shape]);
  return (
    <>
      {scale}
      {tone
        ? byHour(
            QUARTERS.filter((k) => k * 15 >= from - 4 && k * 15 <= to + 4),
          ).map(({ h, own }) => (
            <path
              key={`${tone}-${h}`}
              className="tdy-lit"
              data-lit={tone}
              style={
                {
                  '--away': Math.abs(h - Math.floor(now / 60)),
                } as CSSProperties
              }
              d={strokes(shape, own)}
            />
          ))
        : null}
      {loads}
    </>
  );
});

export function Dial({
  shape,
  filter,
  onEnd,
  onSpan,
}: {
  shape: keyof typeof SHAPES;
  /** The part of the work the line shows; the rest of the clock steps back. */
  filter: Figure | null;
  /** `ids`: the finished tasks behind one mark. */
  onEnd: (f: Figure | null, ids?: string[]) => void;
  /** Opens the people of one stretch of today. */
  onSpan: (from: number, to: number, n: number) => void;
}) {
  const { day, l, press } = useToday();
  const { sel } = useLive();
  const hover = useLooked((who) => who);
  const w = useWords();
  const { ref: roveRef, onKeyDown: onRove } = useRove();
  const s = SHAPES[shape];
  const [tip, setTip] = useState<{
    x: number;
    y: number;
    title: string;
    sub: string;
    key: string;
    on: boolean;
    glide: boolean;
  } | null>(null);
  const angle = (m: number) => ((m / DAY - 0.5) * s.sweep * Math.PI) / 180;
  const at = (m: number, r: number) => place(shape, m, r);
  const perPx = (r: number) => DAY / (r * ((s.sweep * Math.PI) / 180));

  const now = day.now;
  const open = day.items.filter(
    (i) => i.due !== null && i.due >= 0 && i.due < DAY,
  );
  const pinAt = s.r + s.pin / 2 + 11;
  const heads = day.hours
    ? []
    : marks(
        open.map((i) => ({ id: i.id, at: i.due! })),
        (s.pin + 1) * perPx(pinAt),
      );
  const dones = day.hours
    ? []
    : marks(
        day.finished.map((f) => ({ id: f.id, at: f.at })),
        (shape === 'ring' ? 18 : 21) * perPx(s.r - s.inner),
      );
  const before =
    sum(day.totals.late) -
    (day.hours
      ? day.hours.late.reduce((a, b) => a + b, 0)
      : open.filter((i) => i.due! < now).length);
  const after = day.totals.later.checkin + day.totals.later.plan;

  /* What the lit hours speak about: the mark under the hand, else the chosen client. */
  const [touch, setTouch] = useState<{ to: number; tone: string } | null>(null);
  const over = hover
    ? day.items.find((i) => i.who === hover && i.due !== null)
    : null;
  const lead = over ?? (sel && !sel.at ? sel.lead : null);
  const reach =
    touch ??
    (lead && lead.due !== null && lead.due >= 0 && lead.due < DAY
      ? { to: lead.due, tone: lead.due < now ? 'late' : 'next' }
      : null);
  const show = (
    m: number,
    r: number,
    title: string,
    sub: string,
    key: string,
    tone: string,
    who: string | null,
  ) => {
    const p = at(m, r);
    const half = 104;
    /* The label travels between marks, but never arrives from the last place it was seen. */
    setTip((t) => ({
      x: Math.min(s.w - half, Math.max(half, p.x)),
      y: p.y - s.pin / 2 - 8,
      title,
      sub,
      key,
      on: true,
      glide: !!t?.on,
    }));
    setTouch({ to: m, tone });
    look(who);
  };
  const hide = () => {
    setTip((t) => t && { ...t, on: false });
    setTouch(null);
    look(null);
  };
  /* The clock's own label takes the first free spot beside the needle, outside the scale. Every mark counts as large as
     it gets when chosen, so the label stays where it is whoever is looked at. In a very full day it stands inside. */
  const wide = shape === 'ring' ? 50 : 39;
  const tall = 18;
  const pins = heads.map((h) => ({
    ...at(h.at, pinAt),
    r: (s.pin / 2) * s.grow,
  }));
  const covered = (p: { x: number; y: number }) =>
    pins.reduce(
      (most, q) =>
        Math.max(
          most,
          q.r -
            Math.hypot(
              Math.max(0, Math.abs(q.x - p.x) - wide / 2),
              Math.max(0, Math.abs(q.y - p.y) - tall / 2),
            ),
        ),
      0,
    );
  const out = at(now, s.r + (shape === 'ring' ? 23 : 20));
  const spots = [-20, -32, 26].map((dx) => ({ x: out.x + dx, y: out.y }));
  const spot = day.hours
    ? at(now, s.r - s.tick - 26)
    : (spots.find((p) => covered(p) < 2) ??
      spots.toSorted((a, b) => covered(a) - covered(b))[0]!);
  const tag = { left: r2(spot.x), top: r2(spot.y) };
  const names = (ids: string[], of: (id: string) => string) =>
    ids.length === 1
      ? personOf(day, of(ids[0]!)).name
      : ids
          .slice(0, 2)
          .map((id) => personOf(day, of(id)).name.split(' ')[0])
          .join(l === 'ar' ? ' و' : ', ') +
        (ids.length > 2
          ? l === 'ar'
            ? ` و${ids.length - 2} كمان`
            : ` +${ids.length - 2}`
          : '');
  const big = sel
    ? span(gap(day.cal, sel.lead.due ?? sel.lead.from, now), l)
    : null;

  /* Arabic puts the state before the length ("late 26 hours"), English after it ("26 hours late"). */
  const timed = !!sel && !sel.at && sel.lead.due !== null;
  const says = !sel
    ? ''
    : sel.at
      ? w('done')
      : sel.lead.due === null
        ? w('since')
        : sel.lead.due < now
          ? w('behind')
          : w('left');

  return (
    <div
      ref={roveRef}
      onKeyDown={onRove}
      className="tdy-dial"
      data-shape={shape}
      data-part={filter ?? undefined}
      role="group"
      aria-label={w('dayRing')}
      style={
        {
          inlineSize: s.w,
          blockSize: s.h,
          '--pin': `${s.pin}px`,
          '--face': `${s.face}px`,
          '--grow': s.grow,
        } as CSSProperties
      }
      onPointerLeave={hide}
    >
      <svg viewBox={`0 0 ${s.w} ${s.h}`} aria-hidden>
        <Ticks
          shape={shape}
          now={now}
          from={reach ? Math.min(reach.to, now) : -1}
          to={reach ? Math.max(reach.to, now) : -1}
          tone={reach?.tone}
          hours={day.hours}
        />
        {open.map((i) => {
          const a = at(i.due!, s.r + 3);
          const b = at(i.due!, s.r + 9);
          return day.hours ? null : (
            <line
              key={i.id}
              className="tdy-foot"
              data-late={i.due! < now || undefined}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
            />
          );
        })}
        {(shape === 'ring'
          ? [0, 6, 12, 15, 18, 21, 24]
          : [0, 6, 12, 18, 24]
        ).map((h) => {
          /* Before now the inner side belongs to the checks, so only the quarters of the day are named there. */
          if (
            Math.abs(h * 60 - now) < (h * 60 > now && !day.hours ? 70 : 130) ||
            (h % 6 && h * 60 < now)
          )
            return null;
          const p = at(h * 60, s.r - s.tick - (shape === 'ring' ? 21 : 16));
          return (
            <text key={h} x={p.x} y={p.y} dominantBaseline="central">
              {String(h).padStart(2, '0')}
            </text>
          );
        })}
        <line
          className="tdy-blade"
          x1={at(now, s.r - s.tick - 9).x}
          y1={at(now, s.r - s.tick - 9).y}
          x2={at(now, s.r + 7).x}
          y2={at(now, s.r + 7).y}
        />
      </svg>
      <span className="tdy-now" style={tag}>
        {clock(now)}
      </span>

      {dones.map((d) => {
        const p = at(d.at, s.r - s.inner - 6);
        const f = d.ids.map((id) => day.finished.find((x) => x.id === id)!);
        const title = names(
          d.ids,
          (id) => day.finished.find((x) => x.id === id)!.who,
        );
        const sub =
          `${f.length === 1 ? kindName(f[0]!.kind, l) : ''} ${w('done')} ${f.length === 1 ? clock(d.at) : `${clock(d.feet[0]!)}–${clock(d.feet.at(-1)!)}`}`.trim();
        return (
          <button
            key={d.ids[0]}
            type="button"
            data-rove
            tabIndex={-1}
            data-item={d.ids.join(' ')}
            className="tdy-doneat"
            style={
              { left: p.x, top: p.y, '--k': r2(d.at / 15) } as CSSProperties
            }
            aria-label={`${title}، ${sub}`}
            onPointerEnter={() =>
              show(d.at, pinAt, title, sub, d.ids[0]!, 'done', null)
            }
            onFocus={() =>
              show(d.at, pinAt, title, sub, d.ids[0]!, 'done', null)
            }
            onBlur={hide}
            onClick={() => onEnd('done', d.ids)}
          >
            {f.length === 1 ? (
              <Check strokeWidth={3.4} aria-hidden />
            ) : (
              f.length
            )}
          </button>
        );
      })}
      {heads.map((h, n) => {
        const p = at(h.at, pinAt);
        const its = h.ids.map((id) => open.find((i) => i.id === id)!);
        const one = its.length === 1 ? its[0]! : null;
        const isLate = its[0]!.due! < now;
        const title = names(h.ids, (id) => open.find((i) => i.id === id)!.who);
        const sub = one
          ? `${task(one, l)} · ${clock(one.due!)}`
          : `${clock(h.feet[0]!)}–${clock(h.feet.at(-1)!)}`;
        const here = its.some((i) => i.who === (hover ?? sel?.who));
        /* A group shows the one of its people who is looked at, and still says how many it is. */
        const who =
          one?.who ??
          its.find((i) => i.who === (hover ?? sel?.who))?.who ??
          its.find((i) => i.id === sel?.lead.id)?.who;
        return (
          <button
            key={h.ids[0]}
            type="button"
            data-rove
            tabIndex={n === 0 ? 0 : -1}
            data-item={h.ids.join(' ')}
            className="tdy-pin"
            data-who={one?.who}
            data-late={isLate || undefined}
            data-many={!one || undefined}
            data-on={its.some((i) => i.id === sel?.lead.id) || undefined}
            data-here={here || undefined}
            style={
              {
                left: p.x,
                top: p.y,
                '--k': r2(h.at / 15),
                '--turn': `${r2((angle(h.at) * 180) / Math.PI - 45)}deg`,
              } as CSSProperties
            }
            aria-label={`${title}، ${sub}${one ? `، ${urgency(one, day, l)}` : ''}`}
            onPointerEnter={() =>
              show(
                h.at,
                pinAt,
                title,
                one ? `${sub} · ${urgency(one, day, l)}` : sub,
                h.ids[0]!,
                isLate ? 'late' : 'next',
                one?.who ?? its[0]!.who,
              )
            }
            onFocus={() =>
              show(
                h.at,
                pinAt,
                title,
                one ? `${sub} · ${urgency(one, day, l)}` : sub,
                h.ids[0]!,
                isLate ? 'late' : 'next',
                one?.who ?? its[0]!.who,
              )
            }
            onBlur={hide}
            onClick={() =>
              one ? press(one) : onSpan(h.feet[0]!, h.feet.at(-1)!, its.length)
            }
          >
            <span>{who ? <Face who={who} /> : <b>{num(its.length)}</b>}</span>
            {who && !one ? <em>{num(its.length)}</em> : null}
          </button>
        );
      })}
      {day.hours?.open.map((ahead, h) => {
        const missed = day.hours!.late[h]!;
        const n = ahead + missed;
        if (!n) return null;
        const m = h * 60 + 30;
        const p = at(m, s.r + 18);
        const title = `${clock(h * 60)}–${clock(h * 60 + 60)}`;
        const sub = missed
          ? `${dueN(n, l)} · ${num(missed)} ${w('late')}`
          : dueN(n, l);
        const tone = missed ? 'late' : 'next';
        return (
          <button
            key={`hour-${h}`}
            type="button"
            data-rove
            tabIndex={-1}
            className="tdy-hour"
            style={{
              left: p.x,
              top: p.y,
              rotate: `${r2((angle(m) * 180) / Math.PI)}deg`,
            }}
            aria-label={`${title}، ${sub}`}
            onPointerEnter={() =>
              show(m, pinAt, title, sub, `h${h}`, tone, null)
            }
            onFocus={() => show(m, pinAt, title, sub, `h${h}`, tone, null)}
            onBlur={hide}
            onClick={() => onSpan(h * 60, h * 60 + 59, n)}
          />
        );
      })}
      {(['late', 'later'] as const).map((k) => {
        const n = k === 'late' ? before : after;
        if (n <= 0) return null;
        const p =
          shape === 'ring'
            ? { x: k === 'late' ? 52 : s.w - 52, y: s.h - 40 }
            : { x: k === 'late' ? 42 : s.w - 42, y: s.h + 18 };
        const on =
          !hover &&
          sel &&
          !sel.at &&
          (k === 'late'
            ? sel.lead.due !== null && sel.lead.due < 0
            : sel.lead.due !== null && sel.lead.due >= DAY);
        return (
          <button
            key={k}
            type="button"
            data-rove
            tabIndex={-1}
            className="tdy-end"
            data-k={k}
            data-on={on || filter === k || undefined}
            aria-pressed={filter === k}
            style={{ left: p.x, top: p.y }}
            aria-label={`${num(n)} ${w(k === 'late' ? 'before' : 'after')}`}
            onClick={() => onEnd(filter === k ? null : k)}
          >
            <b>
              {num(n)}
              {day.failed.some((f) => f === 'checkin' || f === 'plan')
                ? '+'
                : ''}
            </b>
            <span>
              {w(k === 'late' ? 'before' : 'after').split(' ')[0]}
              <i> {w(k === 'late' ? 'before' : 'after').split(' ')[1]}</i>
            </span>
          </button>
        );
      })}

      {sel ? (
        <div
          className="tdy-star"
          data-who={sel.who}
          style={{ left: s.cx, top: s.cy }}
          data-late={
            (!sel.at && sel.lead.due !== null && sel.lead.due < now) ||
            undefined
          }
        >
          <Face who={sel.who} />
          {shape === 'ring' && big ? (
            <p>
              {l === 'en' && timed ? null : <span>{says}</span>}
              {sel.at ? (
                <b>{clock(sel.at)}</b>
              ) : (
                <>
                  <b data-word={!big.n || undefined}>{big.n || big.unit}</b>
                  {big.n ? (
                    <span>
                      {l === 'en' && timed ? `${big.unit} ${says}` : big.unit}
                    </span>
                  ) : null}
                </>
              )}
            </p>
          ) : null}
        </div>
      ) : day.finished.length ? (
        <div className="tdy-star" data-clear style={{ left: s.cx, top: s.cy }}>
          <p>
            <b>{num(sum(day.totals.done))}</b>
            <span>{w('done')}</span>
          </p>
        </div>
      ) : null}
      <div
        className="tdy-tip"
        data-on={tip?.on ? '' : undefined}
        data-glide={tip?.glide ? '' : undefined}
        aria-hidden
        style={
          tip
            ? ({ '--x': `${tip.x}px`, '--y': `${tip.y}px` } as CSSProperties)
            : undefined
        }
      >
        <b>{tip?.title}</b>
        <span>{tip?.sub}</span>
      </div>
      <span className="tdy-sr">
        {sel
          ? `${personOf(day, sel.who).name}، ${when(day.cal, sel.lead.due ?? sel.lead.from, l)}`
          : ''}
      </span>
    </div>
  );
}
