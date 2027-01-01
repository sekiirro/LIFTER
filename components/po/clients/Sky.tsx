'use client';
/** A term as one stretch of time: the body above, the weeks on the ground, the light at today. Run a finger along it and
 *  everything known about that day is read out together. Oldest on the left in both languages. */
import { Coins, Snowflake } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useMemo, useState } from 'react';
import {
  add,
  at,
  between,
  endingIn,
  isLate,
  scaleOf,
  termLeft,
  usableDays,
  type Client,
  type Term,
} from './model';
import { Disc, stateOf, type DiscState } from './Disc';
import { useSay } from './kit';
import { curve, day, DAY, isImeKey, Roll, round, runs, useWide } from './vis';

export type Air = 'active' | 'expiring' | 'expired' | 'frozen' | 'waiting';
export const airOf = (c: Client): Air =>
  endingIn(c) !== null
    ? 'expiring'
    : c.life === 'active' ||
        c.life === 'expiring' ||
        c.life === 'expired' ||
        c.life === 'frozen'
      ? c.life
      : c.life === 'refunded' || c.life === 'rejected' || c.life === 'other'
        ? 'expired'
        : 'waiting';

export function Horizon({
  c,
  term,
  metric,
  week,
  onSeen,
}: {
  c: Client;
  term: Term;
  metric: string | null;
  week: (k: number) => void;
  onSeen?: (id: string | null, day: string | null) => void;
}) {
  const say = useSay(),
    { t, n, date, money, signed, unit, lang } = say,
    still = useReducedMotion();
  /* Coming from a row, the weeks are already on the screen: they are not drawn a second time. */
  const [came] = useState(
    () =>
      typeof document !== 'undefined' &&
      'travel' in document.documentElement.dataset,
  );
  const [box, W] = useWide<HTMLDivElement>(1300),
    id = useId().replace(/\W/g, '');
  const small = W < 560,
    /* Nothing was measured in this term yet: only the weeks stand here, without an empty sheet above them. */
    bare =
      !!term.start &&
      !c.metrics.some((k) =>
        k.points.some((p) => p.on >= term.start! && p.on < term.end!),
      ),
    H = bare ? (small ? 132 : 158) : small ? 208 : 268,
    G = H - (small ? 58 : 66),
    L = small ? 14 : 22,
    R = W - L;
  const TODAY = c.today,
    start = term.start ?? TODAY,
    end = term.end ?? add(TODAY, term.pack.days),
    days = Math.max(1, between(start, end));
  const x = (d: string) => L + (between(start, d) / days) * (R - L),
    clampX = (v: number) => Math.max(L, Math.min(R, v));
  const over = end <= TODAY || start > TODAY,
    here = clampX(
      term.start ? x(end <= TODAY ? end : TODAY < start ? start : TODAY) : L,
    );
  const cells = term.cells;
  const m = c.metrics.find((k) => k.key === metric) ?? c.metrics[0];
  const pts = useMemo(
    () =>
      term.start && m
        ? m.points.filter((p) => p.on >= start && p.on < end)
        : [],
    [m, term.start, start, end],
  );
  const [lo, hi] = scaleOf(
      m?.key ?? '',
      pts.length ? pts.map((p) => p.value) : [0],
    ),
    top = small ? 34 : 40,
    floor = Math.max(top + 1, G - (small ? 46 : 58));
  const y = (v: number) =>
    hi === lo
      ? (top + floor) / 2
      : top + ((hi - v) / (hi - lo)) * (floor - top);
  const lines = useMemo(
    () =>
      runs(pts, m?.points).map((r) =>
        r.map((p) => ({ x: x(p.on), y: y(p.value) })),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pts, m, W],
  );
  const [d, setD] = useState<string | null>(null);
  /* The first line is drawn once. Another measurement comes in its place sooner. */
  const [opened] = useState(m?.key),
    [again, setAgain] = useState(false);
  if (!again && m?.key !== opened) setAgain(true);
  const left = term.start && !over ? termLeft(c, term) : null,
    more = left === null ? 0 : usableDays(c)! - left;
  const px = d ? x(d) : null,
    seen = d ? (pts.filter((p) => p.on <= d).at(-1) ?? null) : null;
  const seenId = seen?.id ?? null;
  useEffect(() => {
    onSeen?.(seenId, d);
  }, [onSeen, seenId, d]);
  const cell = d
    ? (cells.find((k) => d >= k.from && d <= k.to && k.type === 'ice') ??
      cells.find((k) => d >= k.from && d <= k.to))
    : null;
  const coins = (term.payments ?? []).filter((p) => p.paid ?? p.due),
    dayOfPay = (p: (typeof coins)[number]) => {
      const q = (p.paid ?? p.due)!;
      return q < start ? start : q;
    };
  const paid = d
    ? coins.find(
        (p) =>
          Math.abs(between(dayOfPay(p), d)) <=
          Math.max(1, Math.round((8 / (R - L)) * days)),
      )
    : null;
  const go = (cx: number, el: Element) => {
    const r = el.getBoundingClientRect(),
      v = start && Math.round(((cx - r.left - L) / (R - L)) * days);
    setD(add(start, Math.max(0, Math.min(days - 1, v as number))));
  };
  const discs = Math.min(
    small ? 17 : 26,
    ((R - L) / Math.max(1, cells.length)) * 0.74,
  );
  const words = !cell
    ? ''
    : cell.type === 'ice'
      ? t('Frozen, no check-in due', 'متجمد، مفيش متابعة مطلوبة')
      : (
          {
            answered: cell.x?.seen
              ? t(
                  `Check-in reviewed in ${unit(Math.max(1, Math.round((Date.parse(cell.x.seen) - Date.parse(cell.x.sent!)) / 3_600_000)), 'hour')}`,
                  `المتابعة اتراجعت في ${unit(Math.max(1, Math.round((Date.parse(cell.x.seen) - Date.parse(cell.x.sent!)) / 3_600_000)), 'hour')}`,
                )
              : '',
            waiting: t(
              'Check-in waiting for a review',
              'المتابعة مستنية مراجعة',
            ),
            sent: t(
              'Check-in sent, nothing to review',
              'المتابعة اتبعتت، ومفيش مراجعة مطلوبة',
            ),
            late: t('Review is late', 'المراجعة متأخرة'),
            missed: t('Asked, never sent', 'اتطلبت وما اتبعتتش'),
            now: cell.x
              ? t('Asked, not sent yet', 'اتطلبت ولسه ما اتبعتتش')
              : t('This week is running', 'الأسبوع ده شغال'),
            unasked: t('No check-in was asked', 'مفيش متابعة اتطلبت'),
            ahead: t('Still ahead', 'لسه جاي'),
          } as const
        )[stateOf(cell) as Exclude<DiscState, 'ice'>];
  const wk = cell?.type === 'week' ? cell.k : null,
    weeks = cells.filter((k) => k.type === 'week').length;
  const flip = px !== null && px > W - 232;
  const cut = px ?? here;
  return (
    <div
      className="hz"
      ref={box}
      dir="ltr"
      data-m={m?.key}
      data-small={small || undefined}
      data-came={came || undefined}
      style={{ blockSize: H }}
    >
      <svg width={W} height={H} aria-hidden>
        <defs>
          <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--ray)" stopOpacity="0.62" />
            <stop offset="0.55" stopColor="var(--ray)" stopOpacity="0.2" />
            <stop offset="1" stopColor="var(--ray)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${id}e`} x1="0" x2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.1" stopColor="#fff" />
            <stop offset="0.955" stopColor="#fff" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          {lines.map(
            (l, i) =>
              l.length > 1 && (
                <mask
                  key={i}
                  id={`${id}m${i}`}
                  maskUnits="userSpaceOnUse"
                  x={l[0]!.x}
                  y={-20}
                  width={l[l.length - 1]!.x - l[0]!.x}
                  height={H + 20}
                >
                  <rect
                    x={l[0]!.x}
                    y={-20}
                    width={l[l.length - 1]!.x - l[0]!.x}
                    height={H + 20}
                    fill={`url(#${id}e)`}
                  />
                </mask>
              ),
          )}
          <clipPath id={`${id}lit`}>
            <rect
              className="hz-lit"
              x={0}
              y={-20}
              width={cut}
              height={H + 20}
            />
          </clipPath>
          <pattern
            id={`${id}ice`}
            width="7"
            height="7"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(28)"
          >
            <rect width="7" height="7" className="hz-ice-a" />
            <rect width="2.4" height="7" className="hz-ice-b" />
          </pattern>
        </defs>
        {term.freezes
          .filter((f) => f.held > 0 && term.start)
          .map((f) => {
            const a = x(f.on),
              b = x(add(f.on, f.held));
            return (
              <rect
                key={f.id}
                x={a}
                width={Math.max(5, b - a)}
                y={top - 22}
                height={G - top + 40}
                rx={9}
                fill={`url(#${id}ice)`}
              />
            );
          })}
        <g
          key={`${m?.key}`}
          className="hz-draw"
          data-again={again || undefined}
          data-still={still || undefined}
        >
          {lines.map((l, i) => {
            const f = l[0]!,
              z = l[l.length - 1]!,
              path = curve(l),
              area =
                l.length > 1
                  ? `${path}L${z.x} ${G - 26}L${f.x} ${G - 26}Z`
                  : '';
            return (
              <g key={i}>
                <g mask={l.length > 1 ? `url(#${id}m${i})` : undefined}>
                  <path d={area} fill={`url(#${id}a)`} opacity={0.32} />
                  <path
                    d={area}
                    fill={`url(#${id}a)`}
                    clipPath={`url(#${id}lit)`}
                  />
                </g>
                <path d={path} className="hz-line" opacity={0.4} />
                <path
                  d={path}
                  className="hz-line"
                  clipPath={`url(#${id}lit)`}
                />
                {lines[i + 1] && (
                  <path
                    className="hz-gap"
                    d={`M${z.x} ${z.y}L${lines[i + 1]![0]!.x} ${lines[i + 1]![0]!.y}`}
                  />
                )}
              </g>
            );
          })}
          {pts.map((p) => (
            <circle
              key={p.id}
              cx={x(p.on)}
              cy={y(p.value)}
              r={p === seen ? 6.5 : small ? 2.6 : 3.4}
              className="hz-dot"
              data-on={p === seen || undefined}
              opacity={x(p.on) <= cut + 1 ? 1 : 0.45}
            />
          ))}
        </g>
        <line x1={L} x2={R} y1={G} y2={G} className="hz-ground" />
        {term.start && (
          <line x1={L} x2={here} y1={G} y2={G} className="hz-ground" data-lit />
        )}
        {cells.map((k, i) => {
          const a = term.start ? x(k.from) : L + (i / cells.length) * (R - L),
            b = term.start
              ? x(add(k.to, 1))
              : L + ((i + 1) / cells.length) * (R - L),
            mid = (a + b) / 2;
          return (
            <g
              key={i}
              className="hz-week"
              data-on={k === cell || undefined}
              style={{ '--i': i } as React.CSSProperties}
            >
              <Disc
                s={stateOf(k)}
                size={k === cell ? discs * 1.3 : discs}
                part={k.type === 'week' ? k.part : 1}
                x={mid}
                y={G}
              />
            </g>
          );
        })}
        {term.start && !over && (
          <g className="hz-now" data-quiet={d ? '' : undefined}>
            <line x1={here} x2={here} y1={top - 16} y2={G - discs / 2 - 6} />
          </g>
        )}
        {px !== null && (
          <line className="hz-hair" x1={px} x2={px} y1={18} y2={G + 22} />
        )}
      </svg>
      {term.start &&
        coins.map((p, i) => {
          const a = clampX(x(dayOfPay(p))),
            late = isLate(c, p);
          return (
            <span
              key={p.id}
              className="hz-coin"
              data-paid={!!p.paid || undefined}
              data-late={late || undefined}
              data-side={a < 70 ? 'start' : a > W - 90 ? 'end' : undefined}
              style={{ left: a, top: G + (small ? 18 : 20) }}
              title={money(p.minor, term.cur!)}
            >
              <Coins size={13} aria-hidden />
              <bdi>{money(p.minor, term.cur!)}</bdi>
              <span className="sr-only">
                {p.paid ? t('paid', 'مدفوعة') : t('not paid', 'مش مدفوعة')}{' '}
                {i + 1}
              </span>
            </span>
          );
        })}
      {term.start && (
        <>
          <span className="hz-end" style={{ left: L }} dir="auto">
            {date(start)}
          </span>
          <span className="hz-end" data-z style={{ right: L }} dir="auto">
            {date(add(end, -1))}
          </span>
          {!over && here > 124 && here < W - 124 && (
            <span className="hz-end" data-now style={{ left: here }}>
              {t('Today', 'النهارده')}
            </span>
          )}
        </>
      )}
      {/* With no measurement in the corner the days left stand there already. */}
      {!bare && left !== null && left > 0 && here < R - (small ? 86 : 150) && (
        <span
          className="hz-left"
          style={{
            left: (here + R) / 2,
            top: G - (small ? 52 : 54) - (more > 0 ? 22 : 0),
          }}
          dir="auto"
        >
          <b>{n(left)}</b>{' '}
          {lang === 'ar'
            ? left % 100 >= 3 && left % 100 <= 10
              ? 'أيام فاضلة'
              : 'يوم فاضل'
            : left === 1
              ? 'day left'
              : 'days left'}
          {more > 0 && (
            <small>
              {t(`then ${n(more)} renewed`, `وبعدهم ${n(more)} متجددين`)}
            </small>
          )}
        </span>
      )}
      {pts.length > 1 &&
        !d &&
        [pts[0]!, pts[pts.length - 1]!].map((p, i) => (
          <span
            key={p.id}
            className="hz-val"
            data-z={i ? '' : undefined}
            style={{ left: x(p.on), top: y(p.value) }}
          >
            {n(p.value)}
          </span>
        ))}
      <div
        className="hz-hit"
        role="slider"
        tabIndex={0}
        aria-label={t(
          'Days of this term. Arrow keys move by a week, Enter opens its check-in.',
          'أيام الاشتراك. الأسهم بتتنقل أسبوع، و Enter بيفتح متابعته.',
        )}
        aria-valuemin={0}
        aria-valuemax={weeks}
        aria-valuenow={wk ?? 0}
        aria-valuetext={
          d
            ? `${date(d, 'long')}. ${seen ? `${m!.name[lang]} ${n(seen.value)} ${m!.unit[lang]}. ` : ''}${words}`
            : t('Today', 'النهارده')
        }
        onPointerMove={(e) =>
          (e.pointerType === 'mouse' || e.buttons) &&
          go(e.clientX, e.currentTarget)
        }
        onPointerDown={(e) => go(e.clientX, e.currentTarget)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setD(null)}
        onBlur={() => setD(null)}
        onClick={(e) => {
          if (
            (e.nativeEvent as PointerEvent).pointerType === 'mouse' &&
            cell?.type === 'week' &&
            cell.x
          )
            week(cell.k);
        }}
        onKeyDown={(e) => {
          if (
            e.defaultPrevented ||
            isImeKey(e.nativeEvent) ||
            e.metaKey ||
            e.ctrlKey ||
            e.altKey ||
            e.shiftKey
          )
            return;
          const s = e.key === 'ArrowRight' ? 7 : e.key === 'ArrowLeft' ? -7 : 0;
          if (s) {
            e.preventDefault();
            const f = d ?? (over ? add(end, -1) : TODAY);
            setD(
              add(
                start,
                Math.max(
                  0,
                  Math.min(days - 1, between(start, f) + (d ? s : 0)),
                ),
              ),
            );
          } else if (
            e.key === 'Enter' &&
            !e.repeat &&
            cell?.type === 'week' &&
            cell.x
          ) {
            e.preventDefault();
            week(cell.k);
          } else if (e.key === 'Escape' && !e.repeat) {
            e.preventDefault();
            setD(null);
          }
        }}
      />
      {d && (
        <motion.div
          className="hz-read"
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.14 }}
          style={
            small
              ? { left: 12, right: 12 }
              : flip
                ? { right: W - px! + 14 }
                : { left: px! + 14 }
          }
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
        >
          <small>
            {date(d, 'long')}
            {wk ? <> · {t(`week ${n(wk)}`, `الأسبوع ${n(wk)}`)}</> : null}
          </small>
          {seen && (
            <b>
              <Roll text={n(seen.value)} /> <i>{m!.unit[lang]}</i>
              {seen !== pts[0] && (
                <em dir="ltr">{signed(round(seen.value - pts[0]!.value))}</em>
              )}
              {seen.on !== d && (
                <small>
                  {t(
                    `last measured ${date(seen.on)}`,
                    `آخر قياس ${date(seen.on)}`,
                  )}
                </small>
              )}
            </b>
          )}
          {!seen && pts.length > 0 && (
            <span>
              {t(
                `${m!.name.en} not measured yet`,
                `${m!.name.ar}: لسه ما اتقاسش`,
              )}
            </span>
          )}
          <span>
            {cell?.type === 'ice' && <Snowflake size={14} aria-hidden />}
            {words}
          </span>
          {paid && (
            <span>
              <Coins size={14} aria-hidden />
              {money(paid.minor, term.cur!)}{' '}
              {paid.paid ? t('paid', 'اتدفعت') : t('due', 'مستحقة')}
            </span>
          )}
        </motion.div>
      )}
    </div>
  );
}
/** The light of the page. It stands at today, and its colour of day is the state of the subscription. */
export function skyAt(c: Client, term: Term | null): { [k: string]: string } {
  const TODAY = c.today;
  if (!term?.start) return { '--sun': '6%' };
  const end = term.end!,
    p = Math.max(
      4,
      Math.min(
        96,
        (between(term.start, TODAY) / Math.max(1, between(term.start, end))) *
          100,
      ),
    );
  return { '--sun': `${p.toFixed(1)}%` };
}
export { at, day, DAY };
