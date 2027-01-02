'use client';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Balance } from './Balance';
import { Failed, Go, Mark, REASON_ICON, useGlide, useMoreBelow } from './bits';
import { useLines } from './lines';
import {
  cairo,
  daysIn,
  halves,
  signed,
  sum,
  type Filter,
  type Gym,
  type LinesPort,
  type MonthPoints,
  type Reason,
  type Sums,
} from './model';
import { Num, Own, Points as Roll, useLang } from './parts';
import { brief, day, monthName, monthYear, reasonName } from './words';

export type View = 'days' | 'gyms' | 'why';
export type Place = {
  month: string;
  view: View;
  /** The reason that is open, or a gym the coach has left. The gym that is open is the workspace itself. */
  row: string | null;
  sign: 1 | -1 | null;
  pin: number | null;
};

type Row = { key: string; name: string; g?: Gym; why?: Reason } & Sums;

/** The lines behind the chosen row, newest first. */
function Lines({
  m,
  f,
  n,
  title,
  note,
  port,
}: {
  m: MonthPoints;
  f: Filter;
  n: number;
  title: string;
  note?: string;
  port: LinesPort;
}) {
  const { l, t } = useLang();
  const got = useLines(m, f, n, port);
  const { list, edge, look } = useMoreBelow(got.key);
  const [all, setAll] = useState('');
  return (
    <section className="fin-why" aria-label={title}>
      <h3 key={`h${got.key}`}>
        <bdi>{title}</bdi>
        <small>
          <Num>{n}</Num> {t('حركة', n === 1 ? 'entry' : 'entries')}
        </small>
      </h3>
      {note ? <p className="fin-hint">{note}</p> : null}
      <div
        className="fin-scroll"
        data-up={edge.up || undefined}
        data-down={edge.down || undefined}
        data-all={all === got.key || undefined}
      >
        <ol
          ref={list}
          tabIndex={0}
          onScroll={look}
          key={got.key}
          aria-label={title}
          aria-busy={got.busy || undefined}
        >
          {got.lines.map((e) => {
            const g = m.gyms.find((x) => x.ws === e.ws);
            const at = cairo(e.at);
            return (
              <li key={e.id} data-off={halves(e.points) < 0 || undefined}>
                <time>
                  {at.month === m.month ? <Num>{at.day}</Num> : day(e.at, l)}
                </time>
                <span>
                  <strong>{brief(e, l)}</strong>
                  <small>
                    {e.client ? <Own>{e.client.name}</Own> : null}
                    {f.ws || !g ? null : <bdi>{g.name}</bdi>}
                  </small>
                </span>
                <b>
                  <Num>{signed(halves(e.points))}</Num>
                </b>
              </li>
            );
          })}
          {got.busy && !got.lines.length
            ? [0, 1, 2].map((i) => (
                <li key={i} aria-hidden>
                  <time />
                  <span className="fin-wait" />
                </li>
              ))
            : null}
          {got.failed ? (
            <li className="fin-rest">
              <button type="button" className="fin-soft" onClick={got.more}>
                {t(
                  'مقدرناش نجيب الحركات. جرّب تاني',
                  'The entries could not be loaded. Try again',
                )}
              </button>
            </li>
          ) : got.left && got.lines.length ? (
            <li className="fin-rest">
              <button
                type="button"
                className="fin-soft"
                aria-disabled={got.busy || undefined}
                onClick={() => !got.busy && got.more()}
              >
                {got.busy
                  ? t('بنجيب الباقي', 'Loading the rest')
                  : t(`هات الباقي، ${got.left}`, `Load the other ${got.left}`)}
              </button>
            </li>
          ) : null}
        </ol>
        {got.lines.length > 6 ? (
          <button
            type="button"
            className="fin-soft fin-every"
            onClick={() => setAll(got.key)}
          >
            {t(
              `شوف الـ${got.lines.length} كلهم`,
              `See all ${got.lines.length}`,
            )}
          </button>
        ) : null}
      </div>
    </section>
  );
}

/** One scale and one zero for every row. Pressing a row opens what made it; a surface carries the choice. */
function Split({
  m,
  rows,
  chosen,
  sign,
  choose,
  here = '',
  wide,
  port,
}: {
  m: MonthPoints;
  rows: Row[];
  chosen: string | null;
  sign: 1 | -1 | null;
  choose: (key: string) => void;
  /** The name of the gym that is open. */
  here?: string;
  wide?: boolean;
  port: LinesPort;
}) {
  const { t } = useLang();
  const on = sign
    ? null
    : (rows.find((r) => r.key === chosen) ?? rows[0] ?? null);
  const glide = useGlide<HTMLUListElement>(on?.key ?? null);
  const lo = Math.max(...rows.map((r) => -r.down), 0),
    hi = Math.max(...rows.map((r) => r.up), 1),
    all = lo + hi;
  const say = sign
    ? {
        f: { sign } as Filter,
        n: sign > 0 ? m.ups : m.downs,
        title:
          sign > 0
            ? t('كل اللي كسبته', 'Everything you earned')
            : t('كل اللي اتخصم', 'Everything taken off'),
      }
    : null;
  return (
    <div className="fin-split" data-wide={wide || undefined}>
      <div className="fin-rows-box">
        <ul
          className="fin-rows fin-glides"
          ref={glide}
          style={{ '--zero': lo / all, '--rows': rows.length } as CSSProperties}
        >
          <i className="fin-glide" aria-hidden />
          {rows.map((r) => {
            const net = r.up + r.down;
            const Icon = r.why ? REASON_ICON[r.why] : null;
            return (
              <li
                key={r.key}
                data-on={r === on || undefined}
                data-aside={(sign && !(sign > 0 ? r.up : r.down)) || undefined}
              >
                <button
                  type="button"
                  data-key={`row-${r.key}`}
                  aria-pressed={r === on}
                  onClick={() => choose(r.key)}
                >
                  {r.g ? <Mark g={r.g} /> : Icon ? <Icon aria-hidden /> : null}
                  <span className="fin-row-name">
                    <bdi>{r.name}</bdi>
                    {r.g?.left ? (
                      <small>{t('جيم سابق', 'former gym')}</small>
                    ) : null}
                  </span>
                  <span className="fin-track" dir="ltr" aria-hidden>
                    <i
                      data-off={!!m.down || undefined}
                      data-none={!r.down || undefined}
                      style={{ inlineSize: `${(-r.down / all) * 100}%` }}
                    />
                    <i
                      data-none={!r.up || undefined}
                      style={{ inlineSize: `${(r.up / all) * 100}%` }}
                    />
                  </span>
                  <b data-off={net < 0 || undefined}>
                    <Num>{signed(net)}</Num>
                  </b>
                </button>
              </li>
            );
          })}
        </ul>
        {wide ? (
          <p className="fin-hint">
            {on?.g?.left
              ? t(
                  `شغلك المفتوح لسه في ${here}. الجيم السابق نقط بس.`,
                  `Your open work is still in ${here}. A former gym is points only.`,
                )
              : t(
                  'اختيار الجيم بيفتح شغلك فيه كمان. الصافي والمرتب مابيتغيّروش.',
                  'Choosing a gym opens your work there too. Net points and salary stay the same.',
                )}
          </p>
        ) : null}
      </div>
      {say ? (
        <Lines m={m} f={say.f} n={say.n} title={say.title} port={port} />
      ) : on ? (
        <Lines
          m={m}
          f={on.g ? { ws: on.g.ws } : { why: on.why }}
          n={on.n}
          title={on.name}
          note={
            on.g?.left
              ? t(
                  'جيم سابق: نقطك القديمة بس، من غير أسماء عملاء',
                  'Former gym: your earlier points only, no client names',
                )
              : undefined
          }
          port={port}
        />
      ) : null}
    </div>
  );
}

/** What waits: said quietly, opened on demand, never in a sum. */
function Held({ m }: { m: MonthPoints }) {
  const { l, t } = useLang();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const held = m.pending.filter((p) => p.state === 'held');
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) =>
      !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setOpen(false);
      box.current?.querySelector('button')?.focus({ preventScroll: true });
    };
    addEventListener('pointerdown', out);
    addEventListener('keydown', esc, true);
    return () => {
      removeEventListener('pointerdown', out);
      removeEventListener('keydown', esc, true);
    };
  }, [open]);
  if (!held.length) return null;
  return (
    <div className="fin-held" ref={box}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="fin-held"
        onClick={() => setOpen(!open)}
      >
        <span>
          {t('معلّق', 'Pending')}
          <i>{t('، مش محسوب', ', not counted')}</i>
        </span>
        <b>
          <Num>{Math.abs(sum(held)) / 2}</Num>
        </b>
        <ChevronDown aria-hidden />
      </button>
      <div
        id="fin-held"
        className="fin-held-pop"
        data-open={open || undefined}
        inert={!open}
      >
        <strong>{t('لسه مش داخل في الإجمالي', 'Not in the total yet')}</strong>
        <p>
          {t(
            'بيتحسب بعد ما إدارة LIFTER تأكد المراجعة.',
            'It counts once LIFTER confirms the review.',
          )}
        </p>
        <ul>
          {held.map((p, i) => {
            const g = m.gyms.find((x) => x.ws === p.ws);
            return (
              <li key={i}>
                <span>
                  {t('تغطية متابعة', 'Covered check-in')}{' '}
                  {p.client ? <Own>{p.client.name}</Own> : null}
                  <small>
                    {g ? <bdi>{g.name}</bdi> : null} {day(p.at, l)}
                  </small>
                </span>
                <b>
                  <Num>{signed(halves(p.points))}</Num>
                </b>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** The points could not be read; the salary beside them still can. */
export function PointsLost({
  month,
  retry,
}: {
  month: string;
  retry: () => Promise<void>;
}) {
  const { t } = useLang();
  return (
    <section
      className="fin-card fin-points"
      data-tour="tp-my-points"
      id="fin-points"
    >
      <h2>{t(`صافي نقط ${month}`, `${month} net points`)}</h2>
      <Failed
        what={t('مقدرناش نجيب نقطك', 'Your points could not be loaded')}
        retry={retry}
      />
    </section>
  );
}

export function PointsCard({
  m,
  now,
  place,
  set,
  ws,
  gym,
  step,
  trace,
  back,
  home,
  peek,
  port,
}: {
  m: MonthPoints;
  now: string;
  place: Place;
  set: (p: Partial<Place>) => void;
  /** The gym that is open. */
  ws: string;
  gym: (g: Gym) => void;
  step: { before?: () => void; after?: () => void };
  /** Opened from this salary. */
  trace: string | null;
  back: () => void;
  home?: () => void;
  peek?: ReactNode;
  port: LinesPort;
}) {
  const { l, t } = useLang();
  const { view, sign, row } = place;
  const tabs = useGlide<HTMLDivElement>(view);
  const name = monthYear(m.month, now, l);
  const gyms: Row[] = m.gyms.map((g) => ({
    ...g,
    key: g.ws,
    name: g.name,
    g,
  }));
  const why: Row[] = m.reasons
    .map((r) => ({ ...r, name: reasonName(r.key, l), why: r.key }))
    .sort((a, b) => b.up + b.down - a.up - a.down);
  const total = (by: 1 | -1) =>
    set(
      sign === by
        ? { view: 'days', sign: null, pin: null }
        : { view: 'why', sign: by, row: null, pin: null },
    );
  const title = <h2>{t(`صافي نقط ${name}`, `${name} net points`)}</h2>;
  const today = cairo(now);
  const lit = today.month === m.month ? today.day / daysIn(m.month) : 1;
  return (
    <section
      style={{ '--end': lit } as CSSProperties}
      className="fin-card fin-points"
      data-trace={!!trace || undefined}
      data-tour="tp-my-points"
      id="fin-points"
    >
      <header className="fin-top">
        <div className="fin-net">
          <div className="fin-title">
            {title}
            <span
              className="fin-steps"
              role="group"
              aria-label={t('اختار شهر', 'Choose a month')}
            >
              <button
                type="button"
                data-key="before"
                aria-label={t('الشهر اللي فات', 'Previous month')}
                disabled={!step.before}
                onClick={step.before}
              >
                <ChevronRight aria-hidden />
              </button>
              <button
                type="button"
                data-key="after"
                aria-label={t('الشهر الجاي', 'Next month')}
                disabled={!step.after}
                onClick={step.after}
              >
                <ChevronLeft aria-hidden />
              </button>
            </span>
            <small className="fin-scope">{t('كل الجيمات', 'All gyms')}</small>
            {trace ? (
              <button
                type="button"
                className="fin-chip"
                data-key="return"
                onClick={back}
              >
                <Go back>
                  {t(
                    `ارجع لمرتب ${monthName(trace, l)}`,
                    `Back to the ${monthName(trace, l)} salary`,
                  )}
                </Go>
              </button>
            ) : home ? (
              <button
                type="button"
                className="fin-chip"
                data-key="home"
                onClick={home}
              >
                <Go back>
                  {t(
                    `ارجع ل${monthName(now, l)}`,
                    `Back to ${monthName(now, l)}`,
                  )}
                </Go>
              </button>
            ) : null}
          </div>
          <div className="fin-sum">
            <p className="fin-figure">
              <Roll key={m.month} className="fin-swap" h={m.net} />
            </p>
            {m.count || m.pending.length ? (
              <div className="fin-ledger">
                <button
                  type="button"
                  data-key="up"
                  aria-pressed={sign === 1}
                  disabled={!m.up}
                  onClick={() => total(1)}
                >
                  <span>{t('كسبت', 'Earned')}</span>
                  <b>
                    <Roll key={m.month} className="fin-swap" h={m.up} />
                  </b>
                  <ChevronLeft aria-hidden />
                </button>
                <button
                  type="button"
                  data-key="down"
                  data-off={!!m.down || undefined}
                  aria-pressed={sign === -1}
                  disabled={!m.down}
                  onClick={() => total(-1)}
                >
                  <span>{t('اتخصم', 'Deducted')}</span>
                  <b>
                    <Roll key={m.month} className="fin-swap" h={m.down} />
                  </b>
                  <ChevronLeft aria-hidden />
                </button>
                <Held m={m} />
              </div>
            ) : null}
          </div>
          {m.count && m.salaryMonth !== m.month ? (
            <p className="fin-hint">
              {m.salaryMonth
                ? t(
                    `داخلة في مرتب ${monthName(m.salaryMonth, l)}`,
                    `Goes into the ${monthName(m.salaryMonth, l)} salary`,
                  )
                : t(
                    'مفيش مرتب واخد نقط الشهر ده لوحده',
                    'No salary takes this month’s points by itself',
                  )}
            </p>
          ) : null}
        </div>
        {peek}
        <div
          className="fin-tabs fin-glides"
          role="group"
          aria-label={t('طريقة العرض', 'View')}
          ref={tabs}
        >
          <i className="fin-glide" aria-hidden />
          {(
            [
              ['days', t('بالأيام', 'By day')],
              ['gyms', t('بالجيمات', 'By gym')],
              ['why', t('بالأسباب', 'By reason')],
            ] as const
          ).map(([v, w]) => (
            <button
              key={v}
              type="button"
              data-key={`tab-${v}`}
              data-on={view === v || undefined}
              aria-pressed={view === v}
              onClick={() =>
                view !== v && set({ view: v, sign: null, row: null, pin: null })
              }
            >
              {w}
            </button>
          ))}
        </div>
      </header>
      {!m.count ? (
        <p className="fin-none">
          <strong>
            {m.month < cairo(now).month
              ? t(`مفيش نقط في ${name}`, `No points in ${name}`)
              : t(`مفيش نقط في ${name} لسه`, `No points in ${name} yet`)}
          </strong>
          {m.month < cairo(now).month
            ? t(
                'ماكسبتش وماتخصمش منك حاجة في الشهر ده.',
                'Nothing was earned or deducted that month.',
              )
            : t(
                'أول نص نقطة بتيجي من أول خطة تغذية أو تمرين تسلّمها لعميل جديد، أو لما تراجع متابعة مستنية عند مدرب تاني.',
                'Your first half point comes from a new client’s first nutrition or workout plan, or from reviewing a check-in that waits for another coach.',
              )}
        </p>
      ) : (
        <div className="fin-view" key={view}>
          {view === 'days' ? (
            <Balance
              m={m}
              now={now}
              pin={place.pin}
              setPin={(pin) => set({ pin })}
              port={port}
            />
          ) : view === 'gyms' ? (
            <Split
              m={m}
              rows={gyms}
              here={m.gyms.find((g) => g.ws === ws)?.name}
              wide
              sign={null}
              chosen={gyms.some((r) => r.key === row) ? row : ws}
              choose={(k) => gym(m.gyms.find((g) => g.ws === k)!)}
              port={port}
            />
          ) : (
            <Split
              m={m}
              rows={why}
              sign={sign}
              chosen={row}
              choose={(k) => set({ row: k, sign: null })}
              port={port}
            />
          )}
        </div>
      )}
    </section>
  );
}
