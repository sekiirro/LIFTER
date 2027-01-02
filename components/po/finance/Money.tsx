'use client';

/** Money: what the workspaces brought, one step for each salary, and what is left at the top. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import {
  addDays,
  before,
  egpOf,
  inOrder,
  mineOf,
  owedIn,
  rateOf,
  read,
  round,
  shiftMonth,
  type Book,
  type Cur,
  type Payment,
  type Refund,
  type SalaryRow,
  type View,
  type Waiting,
} from './model';
import { useFin } from './store';
import { latin } from './parts';
import { useUnit } from './ui';
import type { Values } from './motion';
import { Caption, egp, useAmount } from './bits';
import { moneyPlan, phoneMoney } from './climb';
import { DayLine } from './DayLine';
import type { Body, Frame } from './Stage';
import { dayText, money, put, sayFor, weekday, whole, type Say } from './words';
import { SLIM, world } from './world';

/** Anything outside is a slip of the finger. */
const BAND = { USD: [20, 150], SAR: [5, 40] } as const;
export type MoneyState = ReturnType<typeof useMoney>;

export function useMoney({
  W,
  H,
  on,
  last,
  cap: words,
}: {
  W: number;
  H: number;
  on: boolean;
  /** Phone: how tall the words are. */ cap: number;
  /** What had been earned when this page was last left. */ last: number | null;
}) {
  const f = useFin(),
    {
      TODAY,
      book,
      month,
      ws,
      now,
      days,
      param,
      setParam,
      locale,
      rtl,
      mName,
      n,
      first,
    } = f,
    x = sayFor(locale),
    a = useAmount(),
    unit = useUnit();
  const end = now.running ? Number(TODAY.slice(8)) - 1 : days.length - 1;
  const [cut, setCut] = useState<number | null>(null),
    [rates, setRates] = useState<Record<string, number>>({});
  const show = on ? param('show') : null,
    person = on ? param('person') : null,
    at = cut === null ? end : Math.min(cut, end);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- another month or person starts from the whole month again
    setCut(null);
  }, [month, on, show, person]);
  /** The month as it stood on that day. Salaries are the month's own on every day of it. */
  const then: View = useMemo(
    () =>
      cut === null || cut >= end
        ? now
        : read(book, month, ws?.id ?? null, days[cut]!.on),
    [book, cut, days, end, month, now, ws],
  );
  const rows = useMemo(() => inOrder(now), [now]),
    apart = useMemo(
      () =>
        now.salaries.rows.filter(
          (r) => r.staff.cur !== 'EGP' || r.net === null,
        ),
      [now],
    );
  /** The bank had its time and gave none. */
  const canType = now.waiting.filter((w) => !w.bankMay);
  const more = Object.entries(rates).reduce((s, [id, r]) => {
    const w = now.waiting.find((q) => q.id === id);
    return s + (w ? addsOf(w, r) : 0);
  }, 0);
  const [woke, setWoke] = useState(last === null);
  useEffect(() => {
    if (woke || !on || !W) return;
    const t = window.setTimeout(() => setWoke(true), 260);
    return () => window.clearTimeout(t);
  }, [on, W, woke]);
  const level = woke || last === null ? then.share : Math.min(last, then.share);
  const plan = useMemo(
    () =>
      !on || !W
        ? null
        : W < SLIM
          ? phoneMoney({
              W,
              rows,
              apart,
              view: then,
              level,
              most: now.share + more,
              cap: words,
            })
          : moneyPlan({
              W,
              H,
              rows,
              apart,
              view: then,
              level,
              most: now.share + more,
            }),
    [on, W, H, rows, apart, then, level, now.share, more, words],
  );
  const split = useBy(),
    lone = show && book.workspaces.find((w) => w.id === show) ? show : null;
  const late = useMemo(() => {
    if (now.lateSummary) {
      const list = now.lateSummary.byCurrency;
      return {
        n: now.lateSummary.count,
        egp: list.find((c) => c.cur === 'EGP')?.share ?? 0,
        text: put(now.lateSummary.count === 1 ? x.lateOne : x.lateAdd, {
          n: now.lateSummary.count,
          a: list.map((c) => a(c.share, c.cur)).join(' + '),
        }),
      };
    }
    const d = now.dues.filter((q) => q.on && q.on < TODAY);
    const by = new Map<Cur, number>();
    for (const q of d) by.set(q.cur, (by.get(q.cur) ?? 0) + q.share);
    const list = [...by].sort((p) => (p[0] === 'EGP' ? -1 : 1));
    return {
      n: d.length,
      egp: by.get('EGP') ?? 0,
      text: put(d.length === 1 ? x.lateOne : x.lateAdd, {
        n: d.length,
        a: list.map(([c, m]) => a(m, c)).join(' + '),
      }),
    };
  }, [now, TODAY, x, a]);
  const covered = rows.filter(
    (_, i) =>
      rows.slice(0, i + 1).reduce((s, r) => s + r.net!, 0) <= then.share,
  ).length;
  const since = useMemo(() => {
    const t = now.salaries.total;
    const d = days.find(
      (q) =>
        q.sum >= t &&
        days.slice(days.indexOf(q)).every((z) => z.on > TODAY || z.sum >= t),
    );
    return t && d ? d.on : null;
  }, [days, now, TODAY]);
  const dayOf = (id: string) => {
    let s = 0;
    for (const r of rows) {
      s += r.net!;
      if (r.staff.id === id) break;
    }
    return days.find((q) => q.sum >= s && q.on <= TODAY)?.on ?? null;
  };

  const parts = useMemo(() => {
    if (!lone || W < 1180) return null;
    const list = sliced(read(book, month, lone), split, x, book.clients),
      up = list.reduce((s, r) => s + Math.max(0, r.now), 0),
      x0 = 500,
      w = Math.min(122, (W - x0 - 40) / (list.length + 1));
    let sum = 0,
      y = 176;
    /* It goes down where money went back, and it lands on the number that is being spoken about. */
    const steps: {
      id: string;
      name: string;
      paid?: number;
      minor: number;
      x0: number;
      x1: number;
      y: number;
    }[] = list.map((r, i) => {
      sum += r.now;
      y -=
        Math.sign(r.now) *
        Math.max(10, (Math.abs(r.now) / Math.max(1, up)) * 104);
      return {
        id: r.id,
        name: r.name,
        paid: r.paid,
        minor: r.now,
        x0: x0 + i * w,
        x1: x0 + (i + 1) * w,
        y,
      };
    });
    return {
      steps: [
        ...steps,
        {
          id: 'all',
          name: x.isYours,
          minor: sum,
          x0: x0 + list.length * w,
          x1: x0 + list.length * w + 176,
          y,
        },
      ],
    };
  }, [book, lone, month, split, W, x]);
  const scene = useMemo(() => {
    if (!plan) return null;
    const hot = person ? plan.people.get(person) : null,
      v: Values = world({
        W,
        H,
        floor: plan.floor,
        rtl,
        people: plan.people,
        steps: plan.steps,
        pool: hot
          ? { x: hot.x, y: hot.y - hot.w * 0.4, r: hot.w * 1.9, a: 1 }
          : plan.phone
            ? { x: W * 0.62, y: plan.y(plan.level) + 60, r: W * 0.7, a: 1 }
            : {
                x: plan.left
                  ? (plan.left.x0 + W) / 2 - (show === 'left' ? 0 : 60)
                  : plan.xe - 60,
                y: plan.y(plan.level),
                r: show === 'left' ? 210 : W * 0.2,
                a: 1,
              },
        sun: {
          x: W * 0.66,
          y: plan.floor - (plan.floor - plan.y(plan.level)) * 0.62 - 40,
          r: W * 0.6,
          a: 0.17,
          lean: -Math.atan2(plan.floor - plan.y(plan.level), W - plan.xs),
          long: 2,
        },
      });
    /* What the chosen workspace's clients paid for, as a small stair of its own in the open sky. */
    if (parts)
      parts.steps.forEach((q, i) => {
        const k = `s|${28 + i}|`,
          l = rtl ? W - q.x1 : q.x0,
          r = rtl ? W - q.x0 : q.x1;
        Object.assign(v, {
          [`${k}a`]: l,
          [`${k}b`]: r,
          [`${k}y`]: q.y,
          [`${k}m`]: 96,
          [`${k}o`]: 100,
          [`${k}l`]: 0,
          [`${k}r`]: 0,
          ...(q.id === 'all' ? { [`${k}${rtl ? 'l' : 'r'}`]: 70 } : {}),
          [`${k}t`]: 0,
          [`${k}d`]: 10,
          [`${k}w`]: 0,
        });
      });
    plan.treads.forEach((t, i) => {
      v[`t|${i}|a`] = t.x0;
      v[`t|${i}|b`] = t.x1;
      v[`t|${i}|y`] = t.y;
    });
    /* The chosen workspace stands on the floor, so its height can be held against the steps. */
    const mine = lone ? plan.pours.find((q) => q.id === lone) : null,
      lift = mine ? mine.y1 - mine.y0 : 0;
    plan.pours.forEach((q) => {
      const move = !mine
        ? 0
        : q.id === lone
          ? plan.floor - q.y1
          : q.y1 > mine.y1
            ? -lift
            : 0;
      v[`o|${q.id}|0`] = q.y0 + move;
      v[`o|${q.id}|1`] = q.y1 + move;
    });
    v['n|late'] = late.egp && !more ? Math.max(9, late.egp * plan.k) : 0;
    v['n|level'] = plan.y(plan.level);
    v['n|ws'] = mine ? plan.floor - lift : plan.floor;
    v['n|wso'] = mine ? 100 : 0;
    v['n|more'] = plan.y(plan.level + more);
    v['n|moreo'] = more ? 100 : 0;
    const bodies = new Map<string, Body>();
    /* What is written on the step comes first, in the same words, for whoever speaks to the page. */
    const seen = (r: SalaryRow) =>
      r.pay.paid && (cut === null || r.pay.paid <= days[at]!.on)
        ? x.legendPaid
        : null;
    const say = (r: SalaryRow, paid: string | null = null) =>
      `${first(r.staff.name)} ${r.net === null ? x.noSalary : r.staff.cur === 'EGP' ? egp(r.net) : a(r.net, r.staff.cur)}${paid ? ` ${paid}` : ''}. ${r.staff.name}, ${r.net === null ? x.noSalary : a(r.net, r.staff.cur)}, ${r.pay.paid ? put(x.isPaid, { d: dayText(r.pay.paid, locale) }) : x.notPaid}`;
    for (const t of plan.treads)
      for (const r of t.rows)
        bodies.set(r.staff.id, {
          ...plan.people.get(r.staff.id)!,
          tone: t.on === 'solid' ? 'full' : 'line',
          say: say(r, seen(r)),
          hot: person === r.staff.id,
          dim: !!person && person !== r.staff.id,
          tag:
            plan.per === 1 && !plan.phone ? (
              <Tag
                name={first(r.staff.name)}
                minor={r.net!}
                paid={seen(r)}
                high={t.minor * plan.k}
              />
            ) : undefined,
          mark: r.pay.paid ? 'paid' : undefined,
        });
    apart.forEach((r) =>
      bodies.set(r.staff.id, {
        ...plan.people.get(r.staff.id)!,
        tone: r.net === null ? 'line' : 'full',
        say: say(r),
        hot: person === r.staff.id,
        dim: !!person && person !== r.staff.id,
        off: plan.phone && !!rows.length,
        tag: (
          <span className="sx-apart">
            <bdi>{first(r.staff.name)}</bdi>{' '}
            <b>{r.net === null ? x.noSalary : a(r.net, r.staff.cur)}</b>
          </span>
        ),
      }),
    );
    return { v, bodies };
  }, [
    plan,
    person,
    W,
    H,
    rtl,
    show,
    lone,
    more,
    x,
    a,
    locale,
    first,
    apart,
    parts,
    rows.length,
    late.egp,
    cut,
    at,
    days,
  ]);

  /* ---- what is said */
  const back = () => {
    setParam('show', null);
    setParam('person', null);
    setRates({});
  };
  const by = !now.running ? null : before(book, month, ws?.id ?? null);
  /** One percentage, only when every payment has the same one. Never an average. */
  const sayRate = (v: View) => {
    const rate = rateOf(v.pays.filter((p) => p.rate !== null));
    return put(rate === null ? x.wsSayMixed : x.wsSay, {
      p: rate ?? 0,
      a: a(v.net),
    });
  };
  let cap: ReactNode = null;
  if (on) {
    const who = person
      ? now.salaries.rows.find((r) => r.staff.id === person)
      : null;
    if (who) {
      const d =
        who.staff.cur === 'EGP' && who.net !== null
          ? dayOf(who.staff.id)
          : null;
      cap = (
        <Caption
          id={`p${who.staff.id}`}
          name={
            <>
              <bdi>{who.staff.name}</bdi>, {put(x.person, { m: mName() })}
            </>
          }
          minor={who.net}
          cur={who.staff.cur}
          raw={
            who.net === null ? (
              <strong data-word>{x.noSalary}</strong>
            ) : undefined
          }
          say={
            <>
              {who.staff.cur !== 'EGP' || who.net === null
                ? null
                : d
                  ? put(x.coveredOn, { d: dayText(d, locale) })
                  : x.coveredNot}{' '}
              {who.pay.paid
                ? put(x.isPaid, { d: dayText(who.pay.paid, locale) })
                : who.net === null
                  ? null
                  : x.notPaid}
            </>
          }
          back={back}
        >
          <Door
            onClick={() =>
              f.go('salaries', { person: who.staff.id, from: 'money' })
            }
          >
            {x.openSalary}
          </Door>
        </Caption>
      );
    } else if (lone && W >= SLIM) {
      const b = now.byWs.find((q) => q.ws.id === lone)!,
        m = by?.byWs.find((q) => q.ws.id === lone),
        diff = m ? b.share - m.share : null,
        as = whole10(b.share, rows);
      const rate = rateOf(
        now.pays.filter((p) => p.ws === lone && p.rate !== null),
      );
      cap = (
        <Caption
          id={`w${lone}`}
          name={put(x.earnedWs, { w: b.ws.name, m: mName() })}
          minor={b.share}
          back={back}
          wide
          say={
            <>
              {put(rate === null ? x.wsSayMixed : x.wsSay, {
                p: rate ?? 0,
                a: a(b.net),
              })}{' '}
              {as
                ? put(x.wsAs, { n: n(as, 'salary') })
                : rows.length
                  ? x.wsAsPart
                  : null}{' '}
              {diff
                ? put(diff > 0 ? x.wsMore : x.wsLess, {
                    a: a(Math.abs(diff)),
                    m: mName(shiftMonth(month, -1)),
                  })
                : null}
            </>
          }
        >
          {parts ? null : (
            <span className="sx-sky">
              <Parts id={lone} />
            </span>
          )}
          <span className="sx-row">
            <Door onClick={() => f.go('payments', { only: lone })}>
              {x.seePays}
            </Door>
            <Split />
          </span>
        </Caption>
      );
    } else if (show === 'left' && plan?.left) {
      cap = (
        <Caption
          id="left"
          name={put(x.leftTitle, { m: mName() })}
          minor={plan.left.minor}
          back={back}
          say={
            <>
              {x.leftSay}{' '}
              {now.salaries.apart.length
                ? put(x.leftApart, {
                    a: now.salaries.apart
                      .map((q) => a(q.minor, q.cur))
                      .join(' + '),
                  })
                : null}
            </>
          }
        />
      );
    } else if (show === 'rate' && now.waiting.length) {
      cap = (
        <Caption
          id="rate"
          name={x.rateTitle}
          minor={null}
          raw={
            <strong>
              {owedIn(now.waiting)
                .map((w) => a(w.share, w.cur))
                .join(' + ')}
            </strong>
          }
          say={null}
          back={back}
        >
          {canType[0] ? (
            <Rates
              key={canType[0].id}
              list={[canType[0]]}
              more={canType.length > 1}
              save={f.act.rate}
              onTry={setRates}
              onDone={back}
            />
          ) : null}
          {now.waiting.length > 1 || !canType.length ? (
            <Coming
              then={canType.slice(1)}
              bank={now.waiting.filter((w) => w.bankMay)}
            />
          ) : null}
        </Caption>
      );
    } else {
      const moved = cut !== null && cut < end,
        name = moved
          ? put(x.earnedBy, { d: dayText(days[at]!.on, locale) })
          : ws
            ? put(x.earnedWs, { w: ws.name, m: mName() })
            : put(x.earned, { m: mName() });
      const waits = owedIn(now.waiting)
          .map((w) => a(w.share, w.cur))
          .join(' + '),
        most = Math.max(1, ...days.slice(0, end + 1).map((d) => d.share)),
        paid = now.salaries.rows.filter((r) => r.pay.paid).length,
        need = now.salaries.total - then.share;
      const said = ws
        ? sayRate(then)
        : !rows.length
          ? x.noTeam
          : moved
            ? covered >= rows.length
              ? x.byThenAll
              : put(x.byThen, { a: covered, b: rows.length })
            : !now.running
              ? covered >= rows.length
                ? x.coversAllPast
                : put(x.coversSomePast, { a: covered, b: rows.length })
              : covered >= rows.length
                ? since
                  ? put(x.coversSince, {
                      d: dayText(since, locale),
                      p: n(paid, 'person'),
                    })
                  : put(x.coversAll, { p: n(paid, 'person') })
                : put(x.coversSome, { a: covered, b: rows.length, c: a(need) });
      const news =
        last !== null && now.running && !moved && now.share > last
          ? put(x.since, { a: a(now.share - last, 'EGP', true) })
          : null;
      cap = (
        <Caption
          id={moved ? 'day' : `m${month}${ws?.id ?? ''}`}
          name={
            <span
              data-tip={moved ? undefined : x.earnedTip}
              tabIndex={moved ? undefined : 0}
            >
              {name}
            </span>
          }
          minor={then.share}
          still={moved}
          say={
            <>
              {said}
              {news ? <em className="sx-news">{news}</em> : null}
            </>
          }
          aside={
            waits ? (
              <span className="sx-plus" data-off={moved || undefined}>
                + {waits}
              </span>
            ) : null
          }
        >
          {waits ? (
            <p className="sx-owe">
              <i aria-hidden />
              <span>
                {put(x.rateWaits, {
                  c: [...new Set(now.waiting.map((w) => w.cur))]
                    .map((c) => unit(c))
                    .join(locale === 'ar' ? ' والـ ' : ' and '),
                })}
              </span>
              <button type="button" onClick={() => setParam('show', 'rate')}>
                {canType.length ? x.rateGo : x.rateSee}
                <ArrowRight size={15} aria-hidden />
              </button>
            </p>
          ) : null}
          <span className="sx-sky">
            <DayLine
              drag
              last={end}
              at={at}
              onAt={(i) => setCut(i === null || i >= end ? null : i)}
              back={moved ? (now.running ? x.toToday : x.toEnd) : null}
              label={x.days}
              say={(i) => `${dayText(days[i]!.on, locale)}, ${a(days[i]!.sum)}`}
              read={(i) => ({
                day:
                  now.running && i === end
                    ? x.today
                    : `${weekday(days[i]!.on, locale)} ${dayText(days[i]!.on, locale)}`,
                text: put(x.dayEarned, { a: a(days[i]!.share) }),
              })}
              bars={days.map((d, i) => ({
                id: d.on,
                h:
                  i > end
                    ? 0
                    : Math.max(0.05, Math.min(1, Math.abs(d.share) / most)),
                kind: i > end ? 'none' : d.share < 0 ? 'back' : 'in',
                now: now.running && i === end,
              }))}
              marks={[
                { i: 0, text: dayText(days[0]!.on, locale) },
                ...(now.running && end > 4 && end < days.length - 5
                  ? [{ i: end, text: x.today, now: true }]
                  : []),
                {
                  i: days.length - 1,
                  text: dayText(days[days.length - 1]!.on, locale),
                },
              ]}
            />
          </span>
        </Caption>
      );
    }
  }
  return {
    apart,
    parts,
    plan,
    scene,
    cap,
    lone,
    show,
    person,
    late,
    cut,
    more,
    back,
    pick: (id: string) => {
      if (person === id || plan?.phone) {
        f.go('salaries', { person: id, from: 'money' });
        return;
      }
      setParam('show', null);
      setParam('person', id);
    },
    open: (id: string) => {
      setParam('person', null);
      setParam('show', show === id ? null : id);
    },
  };
}
/** How many salaries from the first one on this would pay in full. */
const whole10 = (minor: number, rows: SalaryRow[]) => {
  let s = 0,
    n = 0;
  for (const r of rows) {
    s += r.net!;
    if (s > minor) break;
    n += 1;
  }
  return n;
};

export const Door = ({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) => (
  <button type="button" className="sx-door" onClick={onClick}>
    {children}
    <ArrowRight size={16} aria-hidden />
  </button>
);

function Tag({
  name,
  minor,
  paid,
  high,
}: {
  name: string;
  minor: number;
  /** The word for it, when it is. */ paid: string | null;
  high: number;
}) {
  return (
    <span className="sx-tread" data-low={high < 30 || undefined}>
      <bdi>{name}</bdi> <b dir="ltr">{egp(minor)}</b>{' '}
      {paid ? <small>{paid}</small> : null}
    </span>
  );
}

export type Slice = {
  id: string;
  name: string;
  /** The owner's part. */ now: number;
  /** What clients paid for it, where that is said too. */ paid?: number;
};
/** More packages than this stand together as one. */
const PACKS = 4;
/** Where the owner's part of one workspace came from, by what was paid for or by package. Either way it adds up to the number above it. */
function sliced(
  v: View,
  by: 'kind' | 'pack',
  x: Say,
  clients: Book['clients'],
): Slice[] {
  if (by === 'kind') {
    const of = (why: Payment['why']) =>
      v.pays
        .filter((p) => p.why === why)
        .reduce((s, p) => s + (mineOf(p) ?? 0), 0);
    return [
      ...(['new', 'renewal', 'next', 'upgrade'] as const).map((id) => ({
        id,
        name: x.why4[id],
        now: round(of(id)),
      })),
      {
        id: 'back',
        name: x.why4.back,
        now: -round(v.refunds.reduce((s, r) => s + (mineOf(r) ?? 0), 0)),
      },
    ].filter((r) => r.now);
  }
  /* Refunds are taken off the package they were paid for. */
  const m = new Map<string, { now: number; paid: number }>();
  const put = (l: (Payment | Refund)[], sign: 1 | -1) => {
    for (const p of l) {
      const k = p.pack ?? clients[p.client]?.pack ?? '',
        q = m.get(k) ?? { now: 0, paid: 0 };
      q.now += sign * (mineOf(p) ?? 0);
      q.paid += sign * (p.egp ?? egpOf(p.minor, p.rate) ?? 0);
      m.set(k, q);
    }
  };
  put(v.pays, 1);
  put(v.refunds, -1);
  const all = [...m]
      .map(([name, q]) => ({
        id: `pack:${name}`,
        name: name || x.packNone,
        now: round(q.now),
        paid: round(q.paid),
      }))
      .filter((q) => q.now || q.paid)
      .sort((p, q) => q.now - p.now),
    rest = all.length > PACKS + 1 ? all.splice(PACKS) : [];
  return rest.length
    ? [
        ...all,
        {
          id: 'pack:more',
          name: `${x.packRest.replace('{n}', String(rest.length))}`,
          now: rest.reduce((n, q) => n + q.now, 0),
          paid: rest.reduce((n, q) => n + q.paid, 0),
        },
      ]
    : all;
}
export const useBy = () =>
  useFin().param('by') === 'pack' ? ('pack' as const) : ('kind' as const);
/** The same money, split the other way. */
export function Split() {
  const { setParam, x } = useFin(),
    by = useBy();
  return (
    <button
      type="button"
      className="sx-quiet"
      onClick={() => setParam('by', by === 'pack' ? null : 'pack')}
    >
      {by === 'pack' ? x.byKind : x.byPack}
    </button>
  );
}
/** The same as a list, each as long as it is worth. */
export function Parts({ id }: { id: string }) {
  const { book, month, locale } = useFin(),
    x = sayFor(locale),
    by = useBy(),
    list = sliced(read(book, month, id), by, x, book.clients),
    top = Math.max(...list.map((r) => Math.abs(r.now)), 1);
  return (
    <ul className="sx-parts" aria-label={by === 'pack' ? x.byPack : x.wsParts}>
      {list.map((r) => (
        <li
          key={r.id}
          data-back={r.now < 0 || undefined}
          style={{ '--w': Math.abs(r.now) / top } as React.CSSProperties}
        >
          <i aria-hidden />
          <b dir="ltr">{money(Math.round(r.now / 100) * 100)}</b>
          <span>
            <bdi>{r.name}</bdi>
            {r.paid === undefined ? null : (
              <small>{put(x.packOf, { a: egp(r.paid) })}</small>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The rates come from the central banks by themselves. What waits for them is said, and nothing has to be done. */
/** What a rate would add to the owner's part. */
const addsOf = (w: Waiting, r: number) =>
  w.pays.reduce((s, p) => s + egpOf(p.share, r)!, 0) -
  w.undone.reduce((s, p) => s + egpOf(p.share, r)!, 0);
/** What still waits after the day that is being typed, in one line, so it never reaches the people below. */
function Coming({ then, bank }: { then: Waiting[]; bank: Waiting[] }) {
  const { locale, n, x } = useFin();
  const days = (l: Waiting[]) =>
    l.length > 3
      ? n(l.length, 'day')
      : l
          .map((w) => dayText(w.day, locale))
          .join(locale === 'ar' ? '، ' : ', ');
  const from = bank.map((w) => addDays(w.day, 3)).sort()[0];
  return (
    <p className="sx-coming">
      {then.length ? `${put(x.rateThen, { d: days(then) })} ` : null}
      {bank.length ? `${put(x.rateBank, { d: days(bank) })} ` : null}
      {bank.length && !then.length && from
        ? put(x.rateFrom, { d: dayText(from, locale) })
        : null}
    </p>
  );
}
/** One day at a time. What it would add is drawn above the pillar while it is typed. */
function Rates({
  list,
  more,
  save: keep,
  onTry,
  onDone,
}: {
  list: Waiting[];
  /** Another day comes after this one. */
  more: boolean;
  save: (w: Waiting, rate: number) => Promise<boolean>;
  onTry: (r: Record<string, number>) => void;
  onDone: () => void;
}) {
  const { locale, say, n, x, whyNot, book } = useFin(),
    unit = useUnit(),
    a = useAmount();
  const last = (w: Waiting) => book.rates?.[w.cur] ?? null;
  const [raw, setRaw] = useState<Record<string, string>>({}),
    [bad, setBad] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    form = useRef<HTMLFormElement>(null);
  const rate = (w: Waiting) => {
    const v = Number(raw[w.id]),
      [lo, hi] = BAND[w.cur];
    return raw[w.id] && v >= lo && v <= hi ? Math.round(v * 10_000) : null;
  };
  const set = (w: Waiting, s: string) => {
    const next = { ...raw, [w.id]: latin(s).slice(0, 8) };
    setRaw(next);
    setBad(null);
    onTry(
      Object.fromEntries(
        list.flatMap((q) => {
          const v = Number(next[q.id]),
            [lo, hi] = BAND[q.cur];
          return next[q.id] && v >= lo && v <= hi
            ? [[q.id, Math.round(v * 10_000)]]
            : [];
        }),
      ),
    );
  };
  const save = async (w: Waiting) => {
    const r = rate(w);
    if (!r) {
      setBad(w.id);
      return;
    }
    if (busy) return;
    setBusy(true);
    const add = addsOf(w, r),
      ok = await keep(w, r);
    setBusy(false);
    if (!ok) {
      setBad('lost');
      return;
    }
    say(`${a(add, 'EGP', true)}`);
    onTry({});
    if (!more) onDone();
  };
  return (
    <form
      ref={form}
      className="sx-rates"
      onSubmit={(e) => {
        e.preventDefault();
        const w =
          list.find(
            (q) => q.id === (document.activeElement as HTMLElement)?.dataset.id,
          ) ??
          list.find((q) => raw[q.id]) ??
          list[0]!;
        void save(w);
      }}
    >
      {list.map((w, i) => {
        const r = rate(w),
          was = last(w),
          far = r && was && Math.abs(r / 10_000 / was - 1) > 0.1,
          no = bad === w.id;
        return (
          <div key={w.id}>
            <label htmlFor={`r${w.id}`}>
              {put(x.rateLine, { d: dayText(w.day, locale), c: unit(w.cur) })}
            </label>
            <span className="sx-field" data-bad={no || undefined}>
              <input
                id={`r${w.id}`}
                data-id={w.id}
                data-ok={r ? '' : undefined}
                dir="ltr"
                inputMode="decimal"
                autoComplete="off"
                autoFocus={!i}
                placeholder={was?.toFixed(2)}
                value={raw[w.id] ?? ''}
                aria-invalid={no || undefined}
                onChange={(e) => set(w, e.target.value)}
              />
              <small>{unit()}</small>
            </span>
            <button
              type="submit"
              className="sx-go"
              disabled={!r || busy}
              onPointerDown={() =>
                (
                  document.getElementById(`r${w.id}`) as HTMLInputElement
                ).focus()
              }
            >
              {x.rateSave}
            </button>
            <p
              role={no ? 'alert' : undefined}
              data-bad={no || !!far || undefined}
            >
              {no
                ? put(x.rateBad, { c: unit(w.cur) })
                : far
                  ? put(x.rateLast, { a: was.toFixed(2) })
                  : r
                    ? put(x.rateAdds, {
                        a: a(addsOf(w, r)),
                      })
                    : put(x.rateSay, {
                        n: n(w.pays.length + w.undone.length, 'payment'),
                        d: dayText(w.day, locale),
                      })}
            </p>
          </div>
        );
      })}
      {bad === 'lost' ? (
        <p role="alert" data-bad>
          {whyNot}
        </p>
      ) : null}
    </form>
  );
}

/** Everything on Money that is neither light nor people. */
export function MoneyOver({
  m,
  frames,
}: {
  m: MoneyState;
  frames: React.RefObject<Set<Frame>>;
}) {
  const f = useFin(),
    { locale, rtl, n, wsOf } = f,
    x = sayFor(locale),
    a = useAmount(),
    p = m.plan!,
    root = useRef<HTMLDivElement>(null),
    live = useRef({ p, rtl, more: m.more });
  // eslint-disable-next-line react-hooks/refs -- only read by the drawing, after this has been shown
  live.current = { p, rtl, more: m.more };
  useEffect(() => {
    const draw: Frame = (v) => {
      const el = root.current,
        { p: q } = live.current;
      if (!el) return;
      for (const b of el.querySelectorAll<HTMLElement>('[data-pour]')) {
        const id = b.dataset.pour!,
          y0 = v[`o|${id}|0`],
          y1 = v[`o|${id}|1`];
        if (y0 === undefined) continue;
        b.style.transform = `translateY(${y0.toFixed(2)}px)`;
        b.style.setProperty('--h', `${Math.max(0, y1! - y0).toFixed(2)}px`);
        b.style.setProperty(
          '--up',
          `${(-Math.max(0, 18 - (y1! - y0)) / 2).toFixed(1)}px`,
        );
      }
      let d = '',
        prev = q.floor;
      for (let i = 0; i < q.treads.length; i++) {
        const y = v[`t|${i}|y`];
        if (y === undefined) break;
        d += `${i ? 'L' : 'M'}${v[`t|${i}|a`]!.toFixed(1)} ${prev.toFixed(1)}L${v[`t|${i}|a`]!.toFixed(1)} ${y.toFixed(1)}L${v[`t|${i}|b`]!.toFixed(1)} ${y.toFixed(1)}`;
        prev = y;
      }
      const l = v['n|level']!,
        la = v['n|late'] ?? 0,
        at = (k: string) => el.querySelector(k);
      at('.sx-dash')?.setAttribute('d', d);
      at('#sx-over rect')?.setAttribute('height', String(Math.max(0, l - 0.5)));
      const lt = at('.sx-late') as HTMLElement | null;
      if (lt) {
        lt.style.transform = `translateY(${(l - la).toFixed(1)}px)`;
        lt.style.setProperty('--h', `${la.toFixed(1)}px`);
      }
      const end = !q.treads.length
        ? 0
        : q.left
          ? q.left.x0
          : (q.treads.find((t) => t.y <= l)?.x0 ?? q.W);
      at('.sx-level')?.setAttribute(
        'd',
        end - q.pillar > 200
          ? `M${q.pillar + 8} ${l.toFixed(1)}h46M${end - 54} ${l.toFixed(1)}h46`
          : `M${q.pillar + 6} ${l.toFixed(1)}H${end}`,
      );
      const w = v['n|ws']!,
        hit = q.treads.find((t) => t.y <= w)?.x0 ?? (q.left ? q.left.x0 : q.W),
        o = v['n|wso']! / 100,
        ws = at('.sx-wsline');
      ws?.setAttribute('d', `M${q.pillar + 6} ${w.toFixed(1)}H${hit}`);
      ws?.setAttribute('opacity', o.toFixed(2));
      const mo = v['n|more']!,
        g = at('.sx-more') as HTMLElement | null;
      if (g) {
        g.style.transform = `translateY(${mo.toFixed(1)}px)`;
        g.style.setProperty('--h', `${Math.max(0, l - mo).toFixed(1)}px`);
      }
    };
    const set = frames.current;
    set.add(draw);
    return () => {
      set.delete(draw);
    };
  }, [frames]);
  const tall = p.floor - p.y(p.level);
  const sole =
    !p.phone &&
    !p.treads.length &&
    p.pours.length === 1 &&
    p.pours[0]!.id !== 'more' &&
    !m.show &&
    !m.lone &&
    !m.person &&
    m.cut === null &&
    !m.more
      ? p.pours[0]!
      : null;
  const soloTop = sole ? Math.round(sole.y0) : 0;
  const apartTop =
    sole && m.apart.length
      ? Math.min(
          ...m.apart.map((r) => {
            const b = p.people.get(r.staff.id);
            return b ? b.y - b.w * 1.2312 : p.floor;
          }),
        )
      : p.H;
  const soloRoom = sole ? (m.apart.length ? apartTop - 24 : p.H) - soloTop : 0;
  // Reserve space above the staff row even when a long package name wraps.
  const solo = sole && p.W >= 960 && soloRoom >= 260 ? sole : null;
  return (
    <div
      ref={root}
      className="sx-money"
      data-lone={m.lone ? '' : undefined}
      data-day={m.cut !== null || undefined}
    >
      <svg
        className="sx-lines"
        width={p.W}
        height={p.H}
        viewBox={`0 0 ${p.W} ${p.H}`}
        style={{ transform: rtl ? 'scaleX(-1)' : undefined }}
        aria-hidden
      >
        <clipPath id="sx-over">
          <rect x="-20" y="0" width={p.W + 40} height="0" />
        </clipPath>
        <path className="sx-dash" clipPath="url(#sx-over)" />
        <path className="sx-level" />
        <path className="sx-wsline" />
      </svg>
      {p.phone ? (
        <div
          className="sx-pillar"
          style={
            { '--at': '0px', '--p': `${p.pillar}px` } as React.CSSProperties
          }
          aria-hidden
        >
          {p.pours.map((q) => (
            <span
              key={q.id}
              data-pour={q.id}
              data-on={m.lone === q.id || undefined}
            >
              <i />
            </span>
          ))}
        </div>
      ) : (
        <div
          className="sx-pillar"
          role="group"
          aria-label={x.from}
          style={
            {
              '--at': `${p.post}px`,
              '--p': `${p.pillar - p.post}px`,
              '--all': `${tall}px`,
              '--l': `${p.xs - p.pillar - 26}px`,
            } as React.CSSProperties
          }
        >
          {p.pours.map((q, i) => (
            <button
              key={q.id}
              type="button"
              data-pour={q.id}
              data-on={m.lone === q.id || undefined}
              data-low
              disabled={q.id === 'more'}
              aria-pressed={m.lone === q.id}
              style={
                {
                  '--i': i / Math.max(4, p.pours.length - 1),
                } as React.CSSProperties
              }
              onClick={() => m.open(q.id)}
            >
              <i aria-hidden />
              <span>
                <bdi>
                  {q.id === 'more'
                    ? put(x.more, { n: q.more! })
                    : wsOf(q.id).name}
                </bdi>{' '}
                <b dir="ltr">{egp(q.minor)}</b>
              </span>
            </button>
          ))}
          <span
            className="sx-more"
            data-on={m.more > 0 || undefined}
            aria-hidden
          >
            <i />
          </span>
        </div>
      )}
      {solo ? (
        <section
          className="sx-solo"
          aria-labelledby="sx-solo-h"
          style={{ insetBlockStart: soloTop, blockSize: soloRoom }}
        >
          <div className="sx-solo-head">
            <h2 id="sx-solo-h">{x.wsParts}</h2>
            <Split />
          </div>
          <Parts id={solo.id} />
        </section>
      ) : null}
      {m.parts
        ? m.parts.steps.map((q) => (
            <span
              key={q.id}
              className="sx-bit"
              style={{
                insetInlineStart: q.x0,
                inlineSize: q.x1 - q.x0,
                insetBlockStart: q.y,
              }}
            >
              <b dir="ltr">
                {q.id === 'all'
                  ? egp(q.minor)
                  : money(Math.round(q.minor / 100) * 100, q.minor > 0)}
              </b>
              <bdi>{q.name}</bdi>
              {q.paid === undefined ? null : (
                <small>{put(x.packOf, { a: egp(q.paid) })}</small>
              )}
            </span>
          ))
        : null}
      {p.left ? (
        <button
          type="button"
          className="sx-left"
          data-on={m.show === 'left' || undefined}
          style={{
            insetInlineStart: p.left.x0,
            inlineSize: p.W - p.left.x0,
            insetBlockStart: p.phone ? p.left.y - 74 : p.left.y,
          }}
          onClick={() => m.open('left')}
        >
          <strong dir="ltr">{egp(p.left.minor)}</strong> <span>{x.left}</span>
        </button>
      ) : null}
      {p.short && p.treads.length ? (
        <p
          className="sx-short"
          style={
            p.phone
              ? { insetInlineStart: 24, insetBlockEnd: p.H - p.y(p.total) + 10 }
              : {
                  insetInlineStart: p.xe + 14,
                  insetBlockStart: p.y(p.total),
                  blockSize: Math.max(44, p.y(p.level) - p.y(p.total)),
                }
          }
        >
          <b>{put(x.short, { a: a(p.short) })}</b>
          {m.cut === null ? <span>{x.shortSay}</span> : null}
        </p>
      ) : null}
      {m.late.n &&
      f.now.running &&
      m.cut === null &&
      !m.lone &&
      !m.more &&
      !p.phone ? (
        <button
          type="button"
          className="sx-late"
          style={
            {
              '--at': `${p.post}px`,
              '--p': `${p.pillar - p.post}px`,
            } as React.CSSProperties
          }
          onClick={() => f.go('payments', { at: 'late' })}
        >
          <i aria-hidden />
          <span>
            <u aria-hidden />
            {m.late.text}
            <ArrowRight size={14} aria-hidden />
          </span>
        </button>
      ) : null}
      {!p.phone && p.treads.length && m.apart.length ? (
        <p
          className="sx-aside-note"
          style={{
            insetInlineEnd: m.apart.length * Math.max(p.spare * 1.14, 76) + 12,
            insetBlockStart: p.floor - 36,
          }}
        >
          {m.apart.length === 1 ? x.apartNoteOne : x.apartNote}
        </p>
      ) : null}
      {p.phone && p.treads.length ? (
        <ol className="sx-climb">
          {[...p.treads].reverse().map((t) => {
            const r = t.rows[0]!,
              one = t.rows.length === 1,
              wide =
                (one
                  ? p.size
                  : 34 +
                    (t.rows.length - 1) *
                      Math.min(17, 60 / Math.max(1, t.rows.length - 1))) + 19;
            return (
              <li
                key={t.id}
                data-on={t.on}
                style={
                  {
                    insetInlineStart: t.x0,
                    insetBlockStart: t.y,
                    '--w': `${wide}px`,
                  } as React.CSSProperties
                }
              >
                <button
                  type="button"
                  tabIndex={one ? -1 : 0}
                  aria-hidden={one || undefined}
                  onClick={() => (one ? m.pick(r.staff.id) : f.go('salaries'))}
                >
                  <bdi>
                    {one ? f.first(r.staff.name) : n(t.rows.length, 'person')}
                  </bdi>
                  <b dir="ltr">
                    {egp(t.minor)}
                    {one && r.pay.paid ? (
                      <Check size={14} strokeWidth={3.2} aria-hidden />
                    ) : null}
                  </b>
                </button>
              </li>
            );
          })}
        </ol>
      ) : null}
      {p.per > 1 && !p.phone
        ? p.treads.map((t) => (
            <span
              key={t.id}
              className="sx-tread sx-tread-n"
              style={{
                insetInlineStart: t.x0,
                inlineSize: t.x1 - t.x0,
                insetBlockStart: t.y + 6,
              }}
            >
              <b dir="ltr">{whole(t.rows.length)}</b>
              <span dir="ltr">{egp(t.minor)}</span>
            </span>
          ))
        : null}
    </div>
  );
}
