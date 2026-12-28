'use client';

/** The year is the same staircase one size up: every month is a step, and its height is what it left. A short month steps down. */
import { useMemo, useState } from 'react';
import { yearName } from './Head';
import { isHere, salaryIn } from './model';
import { useFin } from './store';
import { Caption, useAmount } from './bits';
import type { Body } from './Stage';
import { put, whole } from './words';
import { AT, TREAD, world, type Put, type Slot } from './world';

export function useYear({ W, H, on }: { W: number; H: number; on: boolean }) {
  const { book, year: months, month, rtl } = useFin(),
    [at, setAt] = useState<string | null>(null),
    phone = W < 640;
  const list = useMemo(
    () =>
      on
        ? months.map((v) => ({
            m: v.month,
            share: v.share,
            total: v.salaries,
            left: Math.round(v.left / 100) * 100,
            count: v.count,
          }))
        : [],
    [on, months],
  );
  const plan = useMemo(() => {
    const sums = list.reduce<number[]>(
        (s, l) => [...s, (s.at(-1) ?? 0) + l.left],
        [],
      ),
      up = Math.max(1, ...sums),
      down = Math.min(0, ...sums),
      floor = H - (phone ? 64 : 84),
      k =
        Math.min(phone ? 230 : 440, H * (phone ? 0.42 : rtl ? 0.42 : 0.56)) /
        (up - down),
      zero = floor + down * k,
      lead = phone ? 10 : 34,
      w = (W - lead) / 12;
    return {
      floor,
      zero,
      k,
      w,
      lead,
      months: list.map((l, i) => ({
        ...l,
        sum: sums[i]!,
        x0: lead + i * w,
        x1: lead + (i + 1) * w,
        y:
          zero -
          sums[i]! * k +
          (l.left < 0 && -l.left * k < 9 ? 9 + l.left * k : 0),
      })),
    };
  }, [H, W, list, phone, rtl]);
  const scene = useMemo(() => {
    if (!on || !W || !list.length) return null;
    const people = new Map<string, Put>(),
      bodies = new Map<string, Body>(),
      steps = new Map<
        number,
        Partial<Slot> & { x0: number; x1: number; y: number }
      >();
    /* The team steps back onto the month you came from, and leaves the year to its months. */
    const home = plan.months.find((m) => m.m === month) ?? plan.months[11]!,
      here = book.staff.filter((s) =>
        isHere(book, home.m) ? s.pay[home.m] : salaryIn(book, s.id, home.m),
      ),
      per = Math.max(1, Math.ceil(here.length / (here.length > 9 ? 2 : 1))),
      size = phone
        ? 15
        : Math.min(34, (home.x1 - home.x0) / (per * 0.62 + 0.5)),
      pitch = (home.x1 - home.x0 - size * 0.9) / Math.max(1, per - 1);
    book.staff.forEach((s) => {
      const i = here.indexOf(s),
        line = Math.floor(i / per),
        p =
          i < 0
            ? { x: home.x0, y: home.y, w: size, o: 0 }
            : {
                x: home.x0 + size * 0.45 + (i % per) * pitch,
                y:
                  home.y - 5 - (line ? 0 : here.length > per ? size * 0.62 : 0),
                w: size,
                o: 0,
              };
      people.set(s.id, p);
      bodies.set(s.id, { ...p, tone: 'full', say: s.name, off: true });
    });
    plan.months.forEach((m, i) =>
      steps.set(AT.money + i, {
        x0: m.x0,
        x1: m.x1 + (i === 11 ? 40 : 0),
        y: m.y,
        melt: 900,
        a: 1,
        l: 0,
        r: i === 11 ? 60 : 0,
        tone: 0,
        d: phone ? 9 : TREAD + 3,
      }),
    );
    steps.set(12, {
      x0: -32,
      x1: plan.lead,
      y: plan.zero,
      melt: 900,
      a: 1,
      l: 50,
      d: phone ? 9 : TREAD + 3,
    });
    const hot = plan.months.find((m) => m.m === at),
      top = plan.months[11]!;
    return {
      v: world({
        W,
        H,
        floor: plan.floor,
        rtl: false,
        people,
        steps,
        pool: {
          x: ((hot ?? home).x0 + (hot ?? home).x1) / 2,
          y: (hot ?? home).y - 10,
          r: hot ? plan.w * 1.25 : plan.w * 1.7,
          a: 1,
        },
        sun: {
          x: W * 0.62,
          y: (plan.zero + top.y) / 2 - 30,
          r: W * 0.6,
          a: 0.17,
          lean: -Math.atan2(plan.zero - top.y, W),
          long: 2,
        },
      }),
      bodies,
    };
  }, [on, W, H, list, plan, book, at, month, phone]);
  return {
    on,
    W,
    H,
    plan,
    scene,
    at,
    setAt,
    month,
    phone,
    best: [...list].sort((a, b) => b.left - a.left)[0] ?? null,
  };
}
export type YearState = ReturnType<typeof useYear>;

export function YearOver({ y }: { y: YearState }) {
  const { THIS_MONTH, mName, setMonth, setParam, x } = useFin(),
    a = useAmount();
  return (
    <div className="sx-year" dir="ltr" onPointerLeave={() => y.setAt(null)}>
      {y.plan.months.map((m) => (
        <button
          key={m.m}
          type="button"
          className="sx-mon"
          data-from={m.m === y.month || undefined}
          data-loud={
            m.m === y.month ||
            m.m === y.best?.m ||
            m.left < 0 ||
            y.at === m.m ||
            undefined
          }
          data-off={(y.at && y.at !== m.m) || undefined}
          style={{
            insetInlineStart: m.x0,
            inlineSize: m.x1 - m.x0,
            transform: `translateY(${m.y}px)`,
            blockSize: y.H - m.y + 40,
          }}
          aria-label={`${m.left > 0 ? '+' : m.left < 0 ? '−' : ''}${y.phone ? `${Math.abs(Math.round(m.left / 100_000))}k` : whole(Math.abs(Math.round(m.left / 100)))} ${mName(m.m, y.W < 1200)}${m.m === THIS_MONTH && !y.phone ? ` ${x.soFar}` : ''}. ${put(x.yearOf, { m: mName(m.m), a: a(m.share), b: a(m.total) })}. ${a(m.left)}`}
          onPointerEnter={() => y.setAt(m.m)}
          onFocus={() => y.setAt(m.m)}
          onBlur={() => y.setAt(null)}
          onClick={() => {
            setMonth(m.m);
            setParam('view', null);
          }}
        >
          <strong dir="ltr" aria-hidden>
            {m.left > 0 ? '+' : m.left < 0 ? '−' : ''}
            {y.phone
              ? `${Math.abs(Math.round(m.left / 100_000))}k`
              : whole(Math.abs(Math.round(m.left / 100)))}
          </strong>{' '}
          <span dir="auto" aria-hidden>
            {mName(m.m, y.W < 1200)}
            {m.m === THIS_MONTH && !y.phone ? ' ' : null}
            {m.m === THIS_MONTH && !y.phone ? <small>{x.soFar}</small> : null}
          </span>
        </button>
      ))}
    </div>
  );
}
export function YearCap({ y }: { y: YearState }) {
  const { THIS_MONTH, mName, n, month, x } = useFin(),
    a = useAmount(),
    l = y.at ? y.plan.months.find((q) => q.m === y.at) : null,
    sum = y.plan.months[11]?.sum ?? 0,
    bad = y.plan.months.filter((q) => q.left < 0).length,
    here = y.plan.months.find((q) => q.m === month);
  if (l) {
    const d = here && here.m !== l.m ? l.left - here.left : 0;
    return (
      <Caption
        id="ymonth"
        name={put(x.leftTitle, { m: mName(l.m) })}
        minor={l.left}
        say={
          <>
            {put(x.yearOf, { m: mName(l.m), a: a(l.share), b: a(l.total) })}.{' '}
            {d
              ? put(d > 0 ? x.yearDiff : x.yearDiffLess, {
                  a: a(Math.abs(d)),
                  m: mName(here!.m),
                })
              : null}
          </>
        }
      />
    );
  }
  return (
    <Caption
      id="year"
      name={put(x.yearTitle, { y: yearName(THIS_MONTH) })}
      minor={sum}
      say={
        <>
          {y.best
            ? put(x.yearSay, { b: mName(y.best.m), a: a(y.best.left) })
            : null}{' '}
          {bad ? put(x.yearShort, { n: n(bad, 'month') }) : null}
        </>
      }
    />
  );
}
