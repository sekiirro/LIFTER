'use client';

/**
 * A person's points. One small square is one point: a client who started stands on the line, what was taken off hangs under it.
 * The squares stay where they are; what made them opens underneath, reason by reason, and every reason down to its days.
 */
import { ChevronDown, ChevronRight, Minus, Plus } from 'lucide-react';
import Link from 'next/link';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { dateText, moneyText, put } from './copy';
import {
  DISPUTE_WHYS,
  valueIn,
  type Person,
  type PersonPoints,
  type PointEvent,
  type PointKind,
  type PointMonth,
} from '../../../lib/platform-owner/people';
import { useTeam } from './store';
import { Pop, Segments, WsTile } from './ui';
import type { Figure, Grounds } from './figure';
import { Glyph, type GlyphName } from './Glyph';
import { Peep } from './Peep';
import { Unfold } from './Unfold';
import { ValueOfPoint } from './Value';
import { bare, moreFor, monthName, pts, signed, tell, whyText } from './words';
import { waitingFollowupsHref } from '../../../lib/workforce/waiting-followups';

type Kind = PointKind;
/** One month as the card shows it: what the database counted, and the points that made it. */
type Month = PointMonth & { events: PointEvent[] };
const ORDER: Kind[] = [
  'activation',
  'plan_nutrition',
  'plan_workout',
  'checkin_coverage',
  'acquisition',
  'results',
  'manual',
  'dispute',
  'coverage_restore',
  'plan_delay',
  'checkin_delay',
  'coverage_clawback',
  'refund',
];
const GLYPH: Record<Kind, GlyphName> = {
  activation: 'start',
  plan_nutrition: 'start',
  plan_workout: 'start',
  checkin_coverage: 'checkin',
  acquisition: 'start',
  results: 'results',
  plan_delay: 'plan',
  checkin_delay: 'checkin',
  coverage_clawback: 'checkin',
  coverage_restore: 'back',
  refund: 'refund',
  manual: 'hand',
  dispute: 'back',
};
const LOST = 90 * 86_400_000,
  /** Days shown before asking for the rest. */ MANY = 8;
/** Where this person's salary is. Only a link: Team never calculates money. */
const SALARY = '/payroll';

type Props = {
  p: Person;
  figure: (id: string) => Figure;
  grounds: Grounds;
  start: string | null;
};
/** Since they joined, at most the last six, and never fewer than the months that have points. */
function monthsOf(p: Person, data: PersonPoints): Month[] {
  const first = [
    (p.joined ?? p.added).slice(0, 7),
    ...data.events.map((e) => e.month),
  ].sort()[0]!;
  return data.months
    .filter((x) => x.month >= first || x.month === data.now)
    .map((x) => ({
      ...x,
      events: data.events.filter((e) => e.month === x.month),
    }));
}
export function PointsCard(props: Props) {
  const { locale, points } = useTeam();
  const m = moreFor(locale),
    { id } = props.p,
    data = points.of(id),
    { load } = points;
  useEffect(() => {
    load(id);
  }, [id, load]);
  if (data === 'failed') return <PointsMissing onRetry={() => load(id)} />;
  if (!data)
    return (
      <section className="ptr-po" aria-label={m.points} aria-busy>
        <div className="ptr-po-top">
          <div className="ptr-po-lead">
            <h3>{m.points}</h3>
            <span className="ptr-tm-bone ptr-po-bone" />
          </div>
          <span className="ptr-tm-bone ptr-po-bone-chart" />
        </div>
        <span className="ptr-ro-sr" role="status">
          {m.reading}
        </span>
      </section>
    );
  return <Card {...props} data={data} />;
}
function PointsMissing({ onRetry }: { onRetry: () => void }) {
  const { t, locale } = useTeam();
  const m = moreFor(locale);
  return (
    <section className="ptr-po" aria-label={m.points}>
      <div className="ptr-po-top">
        <div className="ptr-po-lead">
          <h3>{m.points}</h3>
        </div>
        <p className="ptr-po-none" role="alert">
          <b>{m.pointsFailed}</b>
          <button type="button" className="ptr-tm-btn" onClick={onRetry}>
            {t.retry}
          </button>
        </p>
      </div>
    </section>
  );
}
function Card({
  p,
  figure,
  grounds,
  start,
  data,
}: Props & { data: PersonPoints }) {
  const { locale, now } = useTeam();
  const m = moreFor(locale),
    NOW_MONTH = data.now;
  const months = useMemo(() => monthsOf(p, data), [p, data]);
  const [at, setAt] = useState(
    start && months.some((x) => x.month === start) ? start : NOW_MONTH,
  );
  const [open, setOpen] = useState(start !== null);
  const [lit, setLit] = useState<string | null>(null);
  const [how, setHow] = useState<HTMLElement | null>(null);
  const [worth, setWorth] = useState<HTMLElement | null>(null);
  const value = valueIn(data.values, at),
    each = value ? moneyText(value.minor, value.currency, locale) : null;
  const id = useId();
  const month = months.find((x) => x.month === at) ?? months.at(-1)!;
  const none =
    months.every((x) => !x.events.length) && !data.heldCovers?.length;
  const glance = (el: Element) =>
    el
      .closest('.ptr-pp-stage')
      ?.querySelector('.ptr-pp-one[data-hero] .ptr-pk')
      ?.dispatchEvent(
        new CustomEvent('pp-glance', {
          bubbles: true,
          detail: { x: 0.9, y: 0.35, ms: 1100 },
        }),
      );
  const closing = month.closed
    ? put(m.closedOn, { d: dateText(month.closedAt ?? '', locale, now) })
    : month.month === NOW_MONTH
      ? ''
      : m.notClosed;
  /* The address knows which month is open, so the way back from a salary ends here. */
  useEffect(() => {
    const to = new URL(window.location.href);
    if (to.searchParams.get('person') !== p.id) return;
    if (open) {
      to.searchParams.set('month', at);
      to.searchParams.set('show', 'points');
    } else {
      to.searchParams.delete('month');
      to.searchParams.delete('show');
    }
    if (to.href !== window.location.href)
      window.history.replaceState(null, '', to);
  }, [open, at, p.id]);
  return (
    <section
      className="ptr-po"
      data-open={open || undefined}
      aria-label={m.points}
    >
      <div className="ptr-po-top">
        <div className="ptr-po-lead">
          <h3>{m.points}</h3>
          <Total c={month.net} />
          <p className="ptr-po-when" key={month.month}>
            <span>
              {put(month.month === NOW_MONTH ? m.soFar : m.inMonth, {
                m: monthName(month.month, locale),
              })}
            </span>
            {closing ? (
              <span data-lock={month.closed || undefined}>
                {month.closed ? <Glyph is="lock" size={13} /> : null}
                {closing}
              </span>
            ) : null}
          </p>
        </div>
        {none ? (
          <p className="ptr-po-none">
            <b>{m.empty}</b>
            {p.role === 'sales' ? m.emptySales : m.emptyCoach}
          </p>
        ) : (
          <Squares
            months={months}
            at={month.month}
            lit={lit}
            onPick={(x, el) => {
              setAt(x);
              if (!open) {
                setOpen(true);
                glance(el);
              }
            }}
          />
        )}
      </div>
      <div className="ptr-po-foot">
        <PayLine
          {...{ p, months }}
          at={month.month}
          now={NOW_MONTH}
          onValue={setWorth}
        />
        <button
          type="button"
          className="ptr-po-why"
          aria-expanded={open}
          aria-controls={id}
          onClick={(e) => {
            if (!open) glance(e.currentTarget);
            setOpen(!open);
            setLit(null);
          }}
        >
          <span className="ptr-tm-swap">
            <span data-off={open ? 'up' : undefined}>
              {none ? m.give : m.why}
            </span>
            <span data-off={open ? undefined : 'down'}>{m.less}</span>
          </span>
          <ChevronDown size={16} aria-hidden />
        </button>
      </div>
      <Unfold open={open} watch={month.month}>
        <div id={id} key={month.month} className="ptr-po-in">
          <Reasons {...{ p, data, month, figure, grounds }} onLit={setLit} />
          <Hand
            {...{ p, data, month }}
            extra={
              <>
                <button
                  type="button"
                  className="ptr-tm-btn"
                  data-quiet
                  aria-haspopup="dialog"
                  onClick={(e) => setWorth(e.currentTarget)}
                >
                  {each
                    ? put(m.valueEach, {
                        amount: `\u2068${each.n} ${each.currency}\u2069`,
                      })
                    : m.valueSet}
                </button>
                <button
                  type="button"
                  className="ptr-tm-btn"
                  data-quiet
                  aria-haspopup="dialog"
                  onClick={(e) => setHow(e.currentTarget)}
                >
                  {m.how}
                </button>
              </>
            }
          />
        </div>
      </Unfold>
      {worth ? (
        <Pop
          anchor={worth}
          side="above"
          from="start"
          onClose={() => setWorth(null)}
          label={m.valueTitle}
        >
          <ValueOfPoint
            p={p}
            data={data}
            at={month.month}
            onDone={() => setWorth(null)}
          />
        </Pop>
      ) : null}
      {how ? (
        <Pop
          anchor={how}
          side="above"
          from="start"
          onClose={() => setHow(null)}
          label={m.how}
        >
          <How sales={p.role === 'sales'} />
        </Pop>
      ) : null}
    </section>
  );
}
/** A larger number comes from below, a smaller one from above, and the old one leaves the same way. */
function Total({ c }: { c: number }) {
  const [now, setNow] = useState(c),
    [old, setOld] = useState<number | null>(null);
  if (now !== c) {
    setOld(now);
    setNow(c);
  }
  return (
    <p
      className="ptr-po-n"
      dir="ltr"
      data-up={(old !== null && c > old) || undefined}
    >
      {old === null ? null : (
        <span
          key={`old${old}${c}`}
          className="ptr-po-was"
          aria-hidden
          onAnimationEnd={() => setOld(null)}
        >
          {bare(old)}
        </span>
      )}
      <span key={c} data-in={old !== null || undefined}>
        {bare(c)}
      </span>
    </p>
  );
}

/* ------------------------------------------------------------- squares */
const SIDE = 11,
  GAP = 3,
  ACROSS = 3,
  PITCH = SIDE + GAP;
function squaresOf(events: PointEvent[], unit: number, up: boolean) {
  const mine = events
    .filter((e) => (up ? e.c > 0 : e.c < 0))
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  /* One by one while a square is one point; added up per reason once it has to stand for more. */
  const parts =
    unit === 1
      ? mine.map((e) => ({
          key: e.id,
          kind: e.kind,
          c: Math.abs(e.c),
          open: e.dispute?.state === 'open',
        }))
      : ORDER.map((k) => ({
          key: k,
          kind: k,
          c: mine
            .filter((e) => e.kind === k)
            .reduce((n, e) => n + Math.abs(e.c), 0),
          open: false,
        })).filter((x) => x.c);
  return parts.flatMap(({ key, kind, c, open }) => {
    const n = c / 100 / unit,
      full = Math.floor(n + 1e-9),
      part = n - full;
    return [
      ...Array.from({ length: full }, (_, i) => ({
        key: `${key}.${i}`,
        kind,
        h: 1,
        open,
      })),
      ...(part > 0.04 ? [{ key: `${key}.p`, kind, h: part, open }] : []),
    ];
  });
}
function Squares({
  months,
  at,
  lit,
  onPick,
}: {
  months: Month[];
  at: string;
  lit: string | null;
  onPick: (m: string, el: Element) => void;
}) {
  const { locale } = useTeam();
  const m = moreFor(locale),
    box = useRef<HTMLDivElement>(null);
  const { rows, up, down, unit } = useMemo(() => {
    const most = Math.max(
      1,
      ...months.flatMap((x) => [
        x.events.reduce((n, e) => n + Math.max(0, e.c), 0) / 100,
        x.events.reduce((n, e) => n + Math.max(0, -e.c), 0) / 100,
      ]),
    );
    let u = 1;
    for (const k of [1, 2, 5])
      for (let ten = 1; ten < 1e9; ten *= 10)
        if (most / (k * ten) <= 24 && (u === 1 ? most > 24 : k * ten < u))
          u = k * ten;
    const all = months.map((x) => ({
      plus: squaresOf(x.events, u, true),
      minus: squaresOf(x.events, u, false),
    }));
    return {
      rows: all,
      unit: u,
      up: Math.max(2, ...all.map((x) => Math.ceil(x.plus.length / ACROSS))),
      down: Math.max(1, ...all.map((x) => Math.ceil(x.minus.length / ACROSS))),
    };
  }, [months]);
  const line = up * PITCH + 2,
    H = line + 5 + down * PITCH - GAP + 1,
    i0 = months.findIndex((x) => x.month === at);
  /** A reason that is pointed at keeps its own squares lit, in its own month only. */
  const dim = (x: Month, kind: string) =>
    !lit ||
    x.month !== at ||
    !x.events.some((e) => e.kind === lit && e.c) ||
    kind === lit;
  const go = (by: number) => {
    const next = months[i0 + by];
    if (!next) return;
    const el =
      box.current?.querySelectorAll<HTMLElement>('[role=radio]')[i0 + by];
    if (el) {
      onPick(next.month, el);
      el.focus();
    }
  };
  return (
    /* Time runs from left to right in both languages. */
    <div className="ptr-po-chart" dir="ltr">
      <div
        ref={box}
        className="ptr-po-months"
        role="radiogroup"
        aria-label={m.points}
        style={{ '--n': months.length, '--at': i0 } as CSSProperties}
        onKeyDown={(e) => {
          const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (by) {
            e.preventDefault();
            e.stopPropagation();
            go(by);
          }
        }}
      >
        <span className="ptr-po-thumb" aria-hidden />
        {months.map((x, i) => (
          <button
            key={x.month}
            type="button"
            role="radio"
            aria-checked={x.month === at}
            tabIndex={x.month === at ? 0 : -1}
            aria-label={`${monthName(x.month, locale)}: ${pts(x.net, locale)}${x.closed ? '' : `, ${m.notClosed}`}`}
            onClick={(e) => onPick(x.month, e.currentTarget)}
          >
            <svg
              viewBox={`0 0 ${ACROSS * PITCH - GAP} ${H}`}
              width={ACROSS * PITCH - GAP}
              height={H}
              aria-hidden
            >
              <rect
                className="ptr-po-line"
                x="0"
                y={line - 1}
                width={ACROSS * PITCH - GAP}
                height="1.500"
                rx="0.750"
              />
              {rows[i]!.plus.map((s, k) => (
                <rect
                  key={s.key}
                  className="ptr-po-sq"
                  data-kind={s.kind}
                  data-on={dim(x, s.kind) || undefined}
                  x={(k % ACROSS) * PITCH}
                  y={line - 4 - Math.floor(k / ACROSS) * PITCH - SIDE * s.h}
                  width={SIDE}
                  height={SIDE * s.h}
                  rx={Math.min(3, (SIDE * s.h) / 2)}
                  style={{ '--k': i * 2 + k } as CSSProperties}
                />
              ))}
              {rows[i]!.minus.map((s, k) => (
                <rect
                  key={s.key}
                  className="ptr-po-sq"
                  data-off
                  data-kind={s.kind}
                  data-review={s.open || undefined}
                  data-on={dim(x, s.kind) || undefined}
                  x={(k % ACROSS) * PITCH + 0.75}
                  y={line + 4 + Math.floor(k / ACROSS) * PITCH}
                  width={SIDE - 1.5}
                  height={Math.max(2.5, SIDE * s.h - 1.5)}
                  rx={Math.min(2.6, (SIDE * s.h) / 2.4)}
                  style={{ '--k': i * 2 + k + 6 } as CSSProperties}
                />
              ))}
            </svg>
            <span>{monthName(x.month, locale, true)}</span>
          </button>
        ))}
      </div>
      {unit > 1 ? (
        <small className="ptr-po-unit">
          <bdi>
            {put(m.square, { n: new Intl.NumberFormat('en').format(unit) })}
          </bdi>
        </small>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------------- money */
/** What the points do to a salary, in one line. The amount is the database's, the same one Financials shows, and the line leads there. */
function PayLine({
  p,
  months,
  at,
  now,
  onValue,
}: {
  p: Person;
  months: Month[];
  at: string;
  now: string;
  onValue: (el: HTMLElement) => void;
}) {
  const { locale, wsOf } = useTeam();
  const m = moreFor(locale);
  /* An open month has no amount yet. Where it is paid with the next salary it speaks for the last one; where it is in its
     own month's salary it speaks for itself. */
  const running = months.at(-1)!,
    month =
      at !== now
        ? months.find((x) => x.month === at)!
        : running.pay.salary === running.month
          ? running
          : (months.at(-2) ?? running);
  const { pay } = month,
    M = monthName(month.month, locale),
    S = pay.salary ? monthName(pay.salary, locale) : '',
    sum = moneyText(pay.minor, pay.currency ?? '', locale),
    n = pts(month.net, locale);
  /* A month that was approved past, or left behind when the rule changed. */
  if (!pay.salary)
    return (
      <p className="ptr-po-pay">
        <span>{put(m.payNone, { m: M })}</span>
      </p>
    );
  if (pay.status === 'open')
    return pay.salary === month.month ? (
      <p className="ptr-po-pay">
        <span>{put(m.payRuns, { m: M })}</span>
      </p>
    ) : (
      <span />
    );
  /* Nothing to pay without a value, so the line is where it is given. */
  if (pay.status === 'no_value')
    return (
      <button
        type="button"
        className="ptr-po-pay"
        key={month.month}
        aria-haspopup="dialog"
        onClick={(e) => onValue(e.currentTarget)}
      >
        <Glyph is="wallet" size={20} />
        <span>{month.month === now ? m.valueSet : put(m.payNo, { m: M })}</span>
        <ChevronRight size={15} className="ptr-pp-flip" aria-hidden />
      </button>
    );
  const amount = `\u2068${sum.n} ${sum.currency}\u2069`;
  const text =
    pay.status === 'waiting'
      ? put(m.payWait, {
          m: M,
          n,
          ws: month.waits
            .map((w) => wsOf(w).name)
            .join(locale === 'ar' ? '، ' : ', '),
        })
      : !pay.minor
        ? put(m.payZero, { m: M, s: S })
        : put(pay.status === 'paid' ? m.payPaid : m.payIn, {
            m: M,
            n,
            amount: '\u0001',
            s: S,
          });
  const [a, b] = text.split('\u0001');
  const inside = (
    <>
      <Glyph is="wallet" size={20} />
      <span>
        {a}
        {b === undefined ? null : (
          <>
            <b className="ptr-tm-num">{amount}</b>
            {b}
          </>
        )}
      </span>
    </>
  );
  /* Waiting for a month to be closed leads to where it is closed; an amount leads to the salary it is in. */
  const to =
    pay.status === 'waiting' || b !== undefined
      ? `person=${encodeURIComponent(p.id)}&month=${pay.salary}`
      : null;
  return to ? (
    <Link
      className="ptr-po-pay"
      key={month.month}
      href={`${SALARY}?${to}&from=team`}
      title={m.openPay}
    >
      {inside}
      <ChevronRight size={15} className="ptr-pp-flip" aria-hidden />
    </Link>
  ) : (
    <p className="ptr-po-pay" key={month.month}>
      {inside}
    </p>
  );
}

/* ------------------------------------------------------------- reasons */
type Shared = {
  p: Person;
  data: PersonPoints;
  month: Month;
  figure: (id: string) => Figure;
  grounds: Grounds;
};
function Reasons({
  p,
  data,
  month,
  figure,
  grounds,
  onLit,
}: Shared & { onLit: (k: string | null) => void }) {
  const { locale, now, me, personOf, gone, wsOf } = useTeam();
  const m = moreFor(locale),
    M = monthName(month.month, locale),
    and = locale === 'ar' ? '، ' : ', ';
  const of = (k: Kind) =>
    month.events
      .filter((e) => e.kind === k)
      .sort((a, b) => a.at.localeCompare(b.at));
  const sum = (l: PointEvent[]) => l.reduce((n, e) => n + e.c, 0);
  const first = of(p.role === 'sales' ? 'acquisition' : 'activation'),
    planNutrition = of('plan_nutrition'),
    planWorkout = of('plan_workout'),
    covers = of('checkin_coverage'),
    coverBack = of('coverage_clawback'),
    results = of('results').filter((e) => e.results!.good || e.results!.bad),
    plans = of('plan_delay').filter((e) => e.c < 0),
    late = of('checkin_delay'),
    back = of('refund'),
    held = (data.heldCovers ?? []).filter((h) => h.month === month.month);
  const heldByWs = new Map<string, typeof held>();
  for (const h of held) heldByWs.set(h.ws, [...(heldByWs.get(h.ws) ?? []), h]);
  const seen = results.filter((e) => e.results),
    n = (k: 'good' | 'bad', o: string) =>
      seen
        .filter((e) => e.results!.of === o)
        .reduce((s, e) => s + e.results![k], 0);
  const changes = n('good', 'transformation'),
    good = n('good', 'feedback'),
    bad = n('bad', 'feedback');
  const strikes = data.events
    .filter((e) => e.kind === 'plan_delay' && now - Date.parse(e.at) < LOST)
    .reduce((n, e) => n + (e.c < 0 ? 1 : -1), 0);
  const canWrite = p.role === 'coach' && !month.closed && !!p.places.length;
  const says = [
    changes ? tell('change', changes, locale) : '',
    good ? tell('good', good, locale) : '',
    bad ? tell('bad', bad, locale) : '',
  ]
    .filter(Boolean)
    .join(and);
  const nameOf = (id?: string) =>
    (id && (personOf(id) ?? gone.find((x) => x.id === id))?.name) || '';
  /** What was written, who it came from or went to, and who wrote it. */
  const written = (e: PointEvent): ReactNode =>
    e.kind === 'dispute' ? (
      m.pBack
    ) : e.kind === 'coverage_restore' ? (
      m.pCoverBack
    ) : e.kind === 'plan_delay' ? (
      m.planMoved
    ) : e.op === 'reattribute' && e.other ? (
      <>
        {put(e.away ? m.movedTo : m.movedFrom, { name: nameOf(e.other) })}
        {e.reason ? (
          <>
            : <bdi>{e.reason}</bdi>
          </>
        ) : null}
      </>
    ) : (
      <bdi>{e.reason}</bdi>
    );
  const byWhom = (e: PointEvent) => {
    const d = dateText(e.at, locale, now);
    return !e.by
      ? d
      : e.by === me
        ? put(m.byYou, { d })
        : put(m.byName, { name: e.by_name ?? '', d });
  };
  const rows: {
    key: string;
    kind: Kind;
    text: ReactNode;
    sub?: string;
    c: number;
    href?: string;
    inside?: ReactNode;
  }[] = [
    ...(first.length
      ? [
          {
            key: 'first',
            kind: first[0]!.kind,
            text: tell(
              p.role === 'sales' ? 'sale' : 'start',
              first.length,
              locale,
            ),
            c: sum(first),
            inside: (
              <Days
                events={first}
                {...{ p, data, figure, grounds }}
                movable={p.role === 'coach'}
              />
            ),
          },
        ]
      : []),
    ...(planNutrition.length
      ? [
          {
            key: 'plan_nutrition',
            kind: 'plan_nutrition' as Kind,
            text: tell('planNutrition', planNutrition.length, locale),
            c: sum(planNutrition),
            inside: (
              <Days
                events={planNutrition}
                {...{ p, data, figure, grounds }}
                movable={p.role === 'coach'}
              />
            ),
          },
        ]
      : []),
    ...(planWorkout.length
      ? [
          {
            key: 'plan_workout',
            kind: 'plan_workout' as Kind,
            text: tell('planWorkout', planWorkout.length, locale),
            c: sum(planWorkout),
            inside: (
              <Days
                events={planWorkout}
                {...{ p, data, figure, grounds }}
                movable={p.role === 'coach'}
              />
            ),
          },
        ]
      : []),
    ...(covers.length
      ? [
          {
            key: 'checkin_coverage',
            kind: 'checkin_coverage' as Kind,
            text: tell('cover', covers.length, locale),
            c: sum(covers),
            inside: <Days events={covers} {...{ p, data, figure, grounds }} />,
          },
        ]
      : []),
    ...[...heldByWs].map(([ws, list]) => ({
      key: `held:${ws}`,
      kind: 'checkin_coverage' as Kind,
      text: tell('heldCover', list.length, locale),
      sub: heldByWs.size > 1 ? wsOf(ws).name : undefined,
      c: 0,
      href: waitingFollowupsHref(ws, month.month),
    })),
    ...(results.length || canWrite
      ? [
          {
            key: 'results',
            kind: 'results' as Kind,
            text: results.length ? says : put(m.fix, { m: M }),
            sub: m.pResults,
            c: sum(results),
            inside: canWrite ? <Results {...{ p, data, month }} /> : undefined,
          },
        ]
      : []),
    ...[
      ...of('manual'),
      ...of('dispute'),
      ...of('coverage_restore'),
      ...of('plan_delay').filter((e) => e.c > 0),
    ].map((e) => ({
      key: e.id,
      kind: e.kind,
      text: written(e),
      sub: [
        byWhom(e),
        e.original && e.original !== e.month
          ? put(m.belongs, { m: monthName(e.original, locale) })
          : '',
      ]
        .filter(Boolean)
        .join(and),
      c: e.c,
    })),
    ...(plans.length
      ? [
          {
            key: 'plans',
            kind: 'plan_delay' as Kind,
            text: tell(
              'plan',
              plans.length,
              locale,
              Math.max(plans.length, month.plans),
            ),
            sub: strikes ? put(m.strikes, { n: strikes }) : undefined,
            c: sum(plans),
            inside: (
              <Days events={plans} {...{ p, data, figure, grounds }} movable />
            ),
          },
        ]
      : []),
    ...(late.length
      ? [
          {
            key: 'late',
            kind: 'checkin_delay' as Kind,
            text: tell(
              'check',
              late.length,
              locale,
              Math.max(late.length, month.checkins),
            ),
            sub: late.some((e) => e.dispute?.state === 'open')
              ? m.review
              : undefined,
            c: sum(late),
            inside: (
              <Days events={late} {...{ p, data, figure, grounds }} review />
            ),
          },
        ]
      : []),
    ...(coverBack.length
      ? [
          {
            key: 'coverage_clawback',
            kind: 'coverage_clawback' as Kind,
            text: tell('coverBack', coverBack.length, locale),
            c: sum(coverBack),
            inside: (
              <Days events={coverBack} {...{ p, data, figure, grounds }} />
            ),
          },
        ]
      : []),
    ...(back.length
      ? [
          {
            key: 'back',
            kind: 'refund' as Kind,
            text: tell('refund', back.length, locale),
            c: sum(back),
            inside: <Days events={back} {...{ p, data, figure, grounds }} />,
          },
        ]
      : []),
  ];
  if (!month.events.length && !held.length && !canWrite)
    return (
      <p className="ptr-po-quiet">
        {put(month.month === data.now ? m.emptyNow : m.emptyMonth, { m: M })}
      </p>
    );
  return (
    <ul className="ptr-po-list" onPointerLeave={() => onLit(null)}>
      {rows.map(({ key, ...r }, i) => (
        <Reason key={key} {...r} i={i} onLit={onLit} />
      ))}
    </ul>
  );
}
function Reason({
  kind,
  text,
  sub,
  c,
  href,
  inside,
  i,
  onLit,
}: {
  kind: Kind;
  text: ReactNode;
  sub?: string;
  c: number;
  href?: string;
  inside?: ReactNode;
  i: number;
  onLit: (k: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const face = (
    <>
      <Glyph is={GLYPH[kind]} size={24} />
      <span className="ptr-po-says">
        <b>{text}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
      <em data-off={c < 0 || undefined} data-zero={!c || undefined}>
        {c ? signed(c) : ''}
      </em>
    </>
  );
  return (
    <li
      style={{ '--i': i } as CSSProperties}
      data-open={open || undefined}
      onPointerEnter={() => onLit(kind)}
      onFocus={() => onLit(kind)}
      onBlur={() => onLit(null)}
    >
      {href ? (
        <Link className="ptr-po-row" href={href}>
          {face}
          <ChevronRight size={15} className="ptr-pp-flip" aria-hidden />
        </Link>
      ) : inside ? (
        <button
          type="button"
          className="ptr-po-row"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {face}
          <ChevronDown size={16} aria-hidden />
        </button>
      ) : (
        <div className="ptr-po-row">{face}</div>
      )}
      {inside ? <Unfold open={open}>{inside}</Unfold> : null}
    </li>
  );
}

/* ---------------------------------------------------------------- days */
type DaysProps = {
  events: PointEvent[];
  p: Person;
  data: PersonPoints;
  figure: (id: string) => Figure;
  grounds: Grounds;
  movable?: boolean;
  review?: boolean;
};
/** Each time it happened: when, where, and what can still be done about it. */
function Days({ events, movable, review, ...rest }: DaysProps) {
  const { locale } = useTeam();
  const m = moreFor(locale),
    [all, setAll] = useState(false),
    some = all || events.length <= MANY + 2 ? events : events.slice(0, MANY);
  return (
    <ul className="ptr-po-days" data-two={!review || undefined}>
      {some.map((e) => (
        <Day key={e.id} e={e} movable={movable} review={review} {...rest} />
      ))}
      {some.length < events.length ? (
        <li>
          <button
            type="button"
            className="ptr-po-all"
            onClick={() => setAll(true)}
          >
            {put(m.moreDays, { n: events.length - some.length })}
          </button>
        </li>
      ) : null}
    </ul>
  );
}
function Day({
  e,
  p,
  data,
  figure,
  grounds,
  movable,
  review,
}: Omit<DaysProps, 'events'> & { e: PointEvent }) {
  const { locale, now, wsOf, people, points } = useTeam();
  const m = moreFor(locale);
  const [ask, setAsk] = useState<'why' | 'move' | 'more' | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<boolean>) => {
    if (busy) return;
    setBusy(true);
    const ok = await f();
    setBusy(false);
    if (ok) setAsk(null);
  };
  const others = people.filter(
    (x) =>
      x.id !== p.id &&
      x.role === 'coach' &&
      !x.invite &&
      x.places.some((y) => y.ws === e.ws),
  );
  const [to, setTo] = useState<string | null>(null);
  const went = e.moved
      ? data.events.find(
          (x) => x.op === 'reattribute' && x.away && x.of === e.id,
        )?.other
      : undefined,
    wentTo = went ? people.find((x) => x.id === went)?.name : undefined;
  const d = e.dispute,
    state =
      d &&
      (d.state === 'open'
        ? `${m.review}: ${whyText(d.why, locale)}`
        : {
            valid:
              d.back && d.back !== e.month
                ? put(m.wasBackIn, { m: monthName(d.back, locale) })
                : m.wasBack,
            falseFollowUp: m.wasStands,
            additionalPenalty: m.wasMore,
          }[d.state]);
  return (
    <li data-busy={busy || undefined} data-asking={ask ?? undefined}>
      <div className="ptr-po-day">
        <WsTile ws={wsOf(e.ws)} small />
        <span>
          <bdi title={wsOf(e.ws).name}>{wsOf(e.ws).name}</bdi>
          <small>{dateText(e.at, locale, now)}</small>
          {state ? (
            <i data-open={d?.state === 'open' || undefined}>{state}</i>
          ) : wentTo ? (
            <i>{put(m.movedTo, { name: wentTo })}</i>
          ) : null}
        </span>
        {d?.state === 'open' ? (
          <span className="ptr-po-does">
            <button
              type="button"
              onClick={() => void run(() => points.settle(p, e, 'valid'))}
            >
              {put(m.giveBack, { n: `\u2066${bare(-e.c)}\u2069` })}
            </button>
            <button
              type="button"
              onClick={() =>
                void run(() => points.settle(p, e, 'falseFollowUp'))
              }
            >
              {m.stands}
            </button>
            <button
              type="button"
              aria-expanded={ask === 'more'}
              onClick={() => setAsk(ask === 'more' ? null : 'more')}
            >
              {m.takeMore}
            </button>
          </span>
        ) : review && !d ? (
          <span className="ptr-po-does">
            <button
              type="button"
              aria-expanded={ask === 'why'}
              onClick={() => setAsk(ask ? null : 'why')}
            >
              {m.look2}
            </button>
          </span>
        ) : movable && !e.moved && others.length ? (
          <span className="ptr-po-does">
            <button
              type="button"
              aria-expanded={ask === 'move'}
              onClick={() => setAsk(ask ? null : 'move')}
            >
              {m.move}
            </button>
          </span>
        ) : null}
      </div>
      <Unfold open={!!ask} watch={ask ?? ''}>
        {ask === 'why' ? (
          <div className="ptr-po-ask">
            <b>{m.lookWhy}</b>
            <div className="ptr-po-chips">
              {DISPUTE_WHYS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => void run(() => points.review(p, e, w))}
                >
                  {whyText(w, locale)}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {ask === 'move' ? (
          <div className="ptr-po-ask">
            <b>{m.moveTo}</b>
            <div className="ptr-po-who" role="radiogroup" aria-label={m.moveTo}>
              {others.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="radio"
                  aria-checked={to === x.id}
                  onClick={() => setTo(x.id)}
                >
                  <Peep f={figure(x.id)} grounds={grounds} />
                  <bdi>{x.name}</bdi>
                </button>
              ))}
            </div>
            {to ? (
              <Why
                key={to}
                label={m.move}
                busy={busy}
                onCancel={() => setAsk(null)}
                onSave={(why) =>
                  void run(() =>
                    points.move(
                      p,
                      e,
                      people.find((x) => x.id === to)!,
                      why,
                    ),
                  )
                }
              />
            ) : null}
          </div>
        ) : null}
        {ask === 'more' ? (
          <div className="ptr-po-ask">
            <Amount
              p={p}
              data={data}
              month={e.month}
              ws={e.ws}
              only="take"
              ends={e}
              onDone={() => setAsk(null)}
            />
          </div>
        ) : null}
      </Unfold>
    </li>
  );
}

/* ------------------------------------------------------------- writing */
function Why({
  label,
  busy,
  onSave,
  onCancel,
}: {
  label: string;
  busy: boolean;
  onSave: (why: string) => void;
  onCancel: () => void;
}) {
  const { t, locale } = useTeam();
  const m = moreFor(locale),
    [why, setWhy] = useState(''),
    [miss, setMiss] = useState(false),
    id = useId();
  const box = useRef<HTMLInputElement>(null);
  return (
    <form
      className="ptr-po-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        if (!why.trim()) {
          setMiss(true);
          box.current?.focus();
          return;
        }
        onSave(why.trim().replace(/\s+/g, ' '));
      }}
    >
      <label className="ptr-po-reason">
        <span>{m.reason}</span>
        <input
          ref={box}
          dir="auto"
          value={why}
          maxLength={500}
          placeholder={m.reasonHint}
          aria-invalid={miss || undefined}
          aria-describedby={miss ? id : undefined}
          onChange={(e) => {
            setWhy(e.target.value);
            setMiss(false);
          }}
        />
        {miss ? (
          <small id={id} className="ptr-tm-err" role="alert">
            {m.needReason}
          </small>
        ) : null}
      </label>
      <div className="ptr-po-act">
        <button
          type="submit"
          className="ptr-tm-btn"
          data-main
          aria-disabled={busy || undefined}
        >
          {label}
        </button>
        <button
          type="button"
          className="ptr-tm-btn"
          data-quiet
          onClick={onCancel}
        >
          {t.cancel}
        </button>
      </div>
    </form>
  );
}
/** A number between two buttons, or typed. Steps of a half for points, of one for people. */
function Step({
  label,
  value,
  by,
  max,
  note,
  onChange,
}: {
  label: string;
  value: number;
  by: number;
  max: number;
  note?: string;
  onChange: (c: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const to = (c: number) => {
    setTyped(null);
    onChange(Math.max(0, Math.min(max, c)));
  };
  return (
    <div className="ptr-po-step" role="group" aria-label={label}>
      <span>
        {label}
        {note ? <small>{note}</small> : null}
      </span>
      <div dir="ltr">
        <button
          type="button"
          aria-label={`${label} −`}
          disabled={value <= 0}
          onClick={() => to(value - by)}
        >
          <Minus size={16} aria-hidden />
        </button>
        <input
          inputMode="decimal"
          aria-label={label}
          value={typed ?? bare(value)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const v = e.target.value.replace(',', '.');
            if (
              !/^\d{0,3}(\.\d{0,2})?$/.test(v) ||
              (by === 100 && v.includes('.'))
            )
              return;
            setTyped(v);
            onChange(Math.min(max, Math.round(Number(v || 0) * 100)));
          }}
          onBlur={() => setTyped(null)}
        />
        <button
          type="button"
          aria-label={`${label} +`}
          disabled={value >= max}
          onClick={() => to(value + by)}
        >
          <Plus size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
}
function Where({
  p,
  at,
  onChange,
}: {
  p: Person;
  at: string;
  onChange: (ws: string) => void;
}) {
  const { locale, wsOf } = useTeam();
  const m = moreFor(locale);
  return p.places.length > 1 ? (
    <div className="ptr-po-chips" role="radiogroup" aria-label={m.where}>
      {p.places.map((x) => (
        <button
          key={x.ws}
          type="button"
          role="radio"
          aria-checked={x.ws === at}
          onClick={() => onChange(x.ws)}
        >
          <WsTile ws={wsOf(x.ws)} small />
          <bdi title={wsOf(x.ws).name}>{wsOf(x.ws).name}</bdi>
        </button>
      ))}
    </div>
  ) : null;
}
function Amount({
  p,
  data,
  month,
  ws: ws0,
  only,
  ends,
  onDone,
}: {
  p: Person;
  data: PersonPoints;
  month: string;
  ws: string;
  only?: 'take';
  ends?: PointEvent;
  onDone: () => void;
}) {
  const { locale, points } = useTeam();
  const m = moreFor(locale);
  const [way, setWay] = useState<'add' | 'take'>(only ?? 'add'),
    [c, setC] = useState(ends ? 50 : 100),
    [ws, setWs] = useState(ws0),
    [busy, setBusy] = useState(false),
    [zero, setZero] = useState(false);
  const late = !!data.months
      .find((x) => x.month === month)
      ?.closedIn.includes(ws),
    n = pts(c, locale),
    M = monthName(month, locale),
    NOW = monthName(data.now, locale);
  return (
    <div className="ptr-po-write">
      <div className="ptr-po-line1">
        {only ? null : (
          <Segments
            plain
            label={m.give}
            value={way}
            items={[
              { id: 'add', label: m.add },
              { id: 'take', label: m.take },
            ]}
            onChange={setWay}
          />
        )}
        <Step
          label={m.amount}
          value={c}
          by={50}
          max={99_900}
          onChange={(x) => {
            setC(x);
            setZero(false);
          }}
        />
      </div>
      {ends ? null : <Where p={p} at={ws} onChange={setWs} />}
      {ends ? (
        month === data.now ? null : (
          <p className="ptr-po-late">{put(m.lateNow, { now: NOW })}</p>
        )
      ) : late ? (
        <p className="ptr-po-late">{put(m.late, { m: M, now: NOW })}</p>
      ) : null}
      {zero ? (
        <p className="ptr-tm-err" role="alert">
          {m.needPoints}
        </p>
      ) : null}
      <Why
        label={put(way === 'add' ? m.addN : m.takeN, { n })}
        busy={busy}
        onCancel={onDone}
        onSave={(why) => {
          if (!c) return setZero(true);
          setBusy(true);
          void points
            .hand(p, { ws, c: way === 'add' ? c : -c, month, why, ends })
            .then((ok) => {
              setBusy(false);
              if (ok) onDone();
            });
        }}
      />
    </div>
  );
}
function Hand({
  p,
  data,
  month,
  extra,
}: {
  p: Person;
  data: PersonPoints;
  month: Month;
  extra: ReactNode;
}) {
  const { locale } = useTeam();
  const m = moreFor(locale),
    [open, setOpen] = useState(false),
    ws = p.places[0]?.ws ?? month.events[0]?.ws;
  return (
    <div className="ptr-po-hand">
      <Unfold open={open}>
        {ws ? (
          <Amount
            p={p}
            data={data}
            month={month.month}
            ws={ws}
            onDone={() => setOpen(false)}
          />
        ) : null}
      </Unfold>
      <Unfold open={!open}>
        <div className="ptr-po-end">
          {ws && p.places.length ? (
            <button
              type="button"
              className="ptr-tm-btn"
              onClick={() => setOpen(true)}
            >
              <Glyph is="hand" size={19} />
              {m.give}
            </button>
          ) : null}
          {extra}
        </div>
      </Unfold>
    </div>
  );
}
function Results({
  p,
  data,
  month,
}: {
  p: Person;
  data: PersonPoints;
  month: Month;
}) {
  const { locale, points } = useTeam();
  const m = moreFor(locale),
    [ws, setWs] = useState(
      month.events.find(
        (e) => e.kind === 'results' && p.places.some((x) => x.ws === e.ws),
      )?.ws ?? p.places[0]!.ws,
    ),
    [busy, setBusy] = useState(false);
  /* What stands now in this workspace. Choosing another workspace shows that one's results, never a sum. */
  const part = (of: 'transformation' | 'feedback') =>
    month.events.find((e) => e.ws === ws && e.results?.of === of)?.results;
  const now = {
    changes: part('transformation')?.good ?? 0,
    good: part('feedback')?.good ?? 0,
    bad: part('feedback')?.bad ?? 0,
  };
  const [x, setX] = useState(now);
  const weight = (
    of: 'transformation' | 'feedback',
    k: 'plus' | 'minus',
    usual: number,
  ) => data.weights.find((w) => w.ws === ws && w.of === of)?.[k] ?? usual;
  const same =
      x.changes === now.changes && x.good === now.good && x.bad === now.bad,
    set = (k: keyof typeof x) => (c: number) => setX({ ...x, [k]: c / 100 }),
    each = (c: number) => put(m.eachIs, { n: signed(c) });
  const go = (to: string) => {
    setWs(to);
    const of = (o: string) =>
      month.events.find((e) => e.ws === to && e.results?.of === o)?.results;
    setX({
      changes: of('transformation')?.good ?? 0,
      good: of('feedback')?.good ?? 0,
      bad: of('feedback')?.bad ?? 0,
    });
  };
  return (
    <form
      className="ptr-po-ask"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || same) return;
        setBusy(true);
        void points
          .results(p, { ws, month: month.month, ...x })
          .then(() => setBusy(false));
      }}
    >
      <Where p={p} at={ws} onChange={go} />
      <div className="ptr-po-steps">
        <Step
          label={m.changes}
          note={each(weight('transformation', 'plus', 100))}
          value={x.changes * 100}
          by={100}
          max={9_900}
          onChange={set('changes')}
        />
        <Step
          label={m.good}
          note={each(weight('feedback', 'plus', 100))}
          value={x.good * 100}
          by={100}
          max={9_900}
          onChange={set('good')}
        />
        <Step
          label={m.bad}
          note={each(weight('feedback', 'minus', -100))}
          value={x.bad * 100}
          by={100}
          max={9_900}
          onChange={set('bad')}
        />
      </div>
      <div className="ptr-po-act">
        <button
          type="submit"
          className="ptr-tm-btn"
          data-main
          aria-disabled={busy || same || undefined}
        >
          {m.save}
        </button>
      </div>
    </form>
  );
}

function How({ sales }: { sales: boolean }) {
  const { locale } = useTeam();
  const m = moreFor(locale);
  const rows: [string, GlyphName, string, string][] = sales
    ? [
        ['sale', 'start', signed(100), m.hSale],
        ['refund', 'refund', signed(-100), m.hRefund],
        ['hand', 'hand', '±', m.hHand],
      ]
    : [
        ['start', 'start', signed(50), m.hStart],
        ['cover', 'checkin', signed(50), m.hCover],
        ['plan', 'plan', signed(-100), m.hPlan],
        ['checkin', 'checkin', signed(-50), m.hCheck],
        ['results', 'results', '±', m.hResults],
        ['hand', 'hand', '±', m.hHand],
      ];
  return (
    <div className="ptr-po-how">
      <h2>{m.how}</h2>
      <ul>
        {rows.map(([k, g, n, text]) => (
          <li key={k}>
            <Glyph is={g} size={22} />
            <span>{text}</span>
            <b>{n}</b>
          </li>
        ))}
      </ul>
      {sales ? null : <p>{m.hNever}</p>}
    </div>
  );
}
