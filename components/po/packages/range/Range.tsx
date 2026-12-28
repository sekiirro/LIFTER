'use client';

/** Everything one workspace sells. Three bands, one for each level, cut into lengths; the length you look at opens wide. */
import { Check, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  LEVELS,
  at as time,
  DAY,
  groupKey,
  inGroup,
  lengths,
  lifters,
  lines,
  now,
  perMonth,
  periodOn,
  renewing,
  type Length,
  type Level,
  type Pack,
  type Place,
  type Shop,
} from './model';
import { figure, pane } from './motion';
import { Light, Price, useSay } from './ui';
import { water } from './water';
import { major, money } from './words';

export const Mini = ({ packs }: { packs: Pack[] }) => {
  const cols = lengths(packs);
  return (
    <span
      className="pk-mini"
      aria-hidden
      style={{ ['--n' as string]: cols.length }}
    >
      {LEVELS.map((level) =>
        cols.map((c) => {
          const p = packs.find((x) => x.level === level && x.days === c.days);
          return (
            <i
              key={`${level}${c.days}`}
              data-lv={p ? level : undefined}
              data-off={p && !p.onSale ? '' : undefined}
            />
          );
        }),
      )}
    </span>
  );
};

export type Shows = 'price' | 'month' | 'share';
export function Range({
  shop,
  group,
  days,
  onDays,
  onOpen,
  onAdd,
  onPick,
  picking,
  picked,
  lifted,
  matches,
  fresh,
  shows,
  slot,
}: {
  shop: Shop;
  group: Place;
  days: number;
  onDays: (d: number) => void;
  onOpen: (p: Pack) => void;
  onAdd: (level: Level, c: Length) => void;
  onPick: (p: Pack) => void;
  picking: boolean;
  picked: string | null;
  lifted: string[];
  matches: ((p: Pack) => boolean) | null;
  fresh: string | null;
  shows: Shows;
  /** The empty place a new package is being made in: it becomes that package's page, and comes back as the package. */
  slot: { level: Level; days: number } | null;
}) {
  const { l, t } = useSay();
  const root = useRef<HTMLDivElement>(null);
  const packs = inGroup(shop.packs, group);
  const cols = lengths(packs);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const has2 = (level: Level, d: number) =>
    packs.some((p) => p.level === level && p.days === d);
  const has = (d: number) => packs.some((p) => p.days === d);
  const track = cols
    .map((c) =>
      c.days === days
        ? 'minmax(0, 5.4fr)'
        : has(c.days)
          ? 'minmax(var(--shut), 1.12fr)'
          : 'minmax(var(--none), 0.5fr)',
    )
    .join(' ');
  const i = cols.findIndex((c) => c.days === days);
  const promo = group.kind === 'Promotional';
  /* Another group: the bands stay, and what is in them closes and opens. */
  const key = groupKey(group);
  const [was, setWas] = useState({ key, turned: 0 });
  if (was.key !== key) setWas({ key, turned: was.turned + 1 });
  /* The length that opens sends a ring through the light, from where it stands. */
  const seen = useRef(days + key);
  useEffect(() => {
    if (seen.current === days + key) return;
    seen.current = days + key;
    const at = root.current
      ?.querySelector<HTMLElement>(`.pk-band [data-wide]`)
      ?.getBoundingClientRect();
    const r = root.current?.getBoundingClientRect();
    if (at && r)
      water().drop(root.current, at.x + at.width / 2, r.y + r.height / 2, 0.55);
  }, [days, key]);
  return (
    <div
      ref={root}
      data-water=""
      data-turned={was.turned ? (was.turned % 2 ? 'a' : 'b') : undefined}
      className="pk-range"
      data-picking={picking || undefined}
      data-promo={promo || undefined}
      style={{ ['--track' as string]: track } as CSSProperties}
      onTouchStart={(e) =>
        (swipe.current = { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY })
      }
      onTouchEnd={(e) => {
        const from = swipe.current;
        swipe.current = null;
        if (!from) return;
        const dx = e.changedTouches[0]!.clientX - from.x;
        if (
          Math.abs(dx) < 56 ||
          Math.abs(dx) < 1.6 * Math.abs(e.changedTouches[0]!.clientY - from.y)
        )
          return;
        const to = cols[i + (dx < 0 === (l === 'en') ? 1 : -1)];
        if (to) onDays(to.days);
      }}
    >
      <div className="pk-lengths" role="group" aria-label={t.h.length}>
        <span aria-hidden />
        {cols.map((c) => (
          <button
            key={c.days}
            type="button"
            aria-pressed={c.days === days}
            data-none={!has(c.days) || undefined}
            onClick={(e) => {
              onDays(c.days);
              e.currentTarget.scrollIntoView({
                block: 'nearest',
                inline: 'center',
                behavior: 'smooth',
              });
            }}
          >
            <b>{c.months ?? c.days}</b> <span>{t.unit(c.months, c.days)}</span>
            <em aria-hidden>
              {LEVELS.map((v) => {
                const p = packs.find((x) => x.level === v && x.days === c.days);
                return (
                  <i
                    key={v}
                    data-lv={p ? v : undefined}
                    data-off={p && !p.onSale ? '' : undefined}
                  />
                );
              })}
            </em>
          </button>
        ))}
      </div>
      {LEVELS.map((level) => (
        <section
          className="pk-band"
          data-lv={level}
          data-open={!has2(level, cols.at(-1)!.days) || undefined}
          key={level}
          aria-label={shop.levels[level][l]}
        >
          <Light />
          <h2 className="pk-lead">{shop.levels[level][l]}</h2>
          {cols.map((c, n) => {
            const p = packs.find((x) => x.level === level && x.days === c.days);
            const wide = c.days === days;
            const next = cols[n + 1];
            if (!p)
              return (
                <button
                  key={c.days}
                  type="button"
                  className="pk-gap"
                  data-from={
                    (n > 0 && has2(level, cols[n - 1]!.days)) ||
                    n === 0 ||
                    undefined
                  }
                  data-to={(next && has2(level, next.days)) || undefined}
                  data-wide={wide || undefined}
                  data-quiet={matches || picking ? '' : undefined}
                  disabled={!!matches || picking}
                  aria-label={t.addHere(
                    shop.levels[level][l],
                    t.length(c.months, c.days),
                  )}
                  onClick={() => onAdd(level, c)}
                  data-spot={`${level}|${c.days}`}
                  style={
                    {
                      ['--n' as string]: n,
                      ...(slot?.level === level && slot.days === c.days
                        ? pane('new')
                        : null),
                    } as CSSProperties
                  }
                >
                  <Plus size={20} aria-hidden />
                  <span>
                    {t.addHere(
                      shop.levels[level][l],
                      t.length(c.months, c.days),
                    )}
                  </span>
                </button>
              );
            const v = now(p);
            const says =
              shows === 'price'
                ? v.minor
                : shows === 'month'
                  ? perMonth(v.minor, p.days)
                  : lifters(v);
            const n1 = renewing(p).length;
            const faded = matches ? !matches(p) : false;
            const on = picked === p.id;
            return (
              <article
                key={c.days}
                className="pk-cell"
                data-id={p.id}
                data-lv={level}
                data-wide={wide || undefined}
                data-off={!p.onSale || undefined}
                data-lifted={
                  lifted.includes(p.id) ||
                  (slot?.level === level && slot.days === c.days) ||
                  undefined
                }
                data-faded={faded || undefined}
                data-picked={on || undefined}
                onPointerMove={(e) => {
                  if (e.pointerType !== 'mouse') return;
                  const r = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.style.setProperty(
                    '--x',
                    `${e.clientX - r.left}px`,
                  );
                  e.currentTarget.style.setProperty(
                    '--y',
                    `${e.clientY - r.top}px`,
                  );
                }}
                data-fresh={fresh === p.id || undefined}
                data-spot={`${level}|${c.days}`}
                style={
                  {
                    ['--n' as string]: n,
                    ...(slot?.level === level && slot.days === c.days
                      ? pane('new')
                      : lifted.includes(p.id)
                        ? pane(p.id)
                        : null),
                  } as CSSProperties
                }
              >
                <button
                  type="button"
                  className="pk-hit"
                  aria-pressed={picking ? on : undefined}
                  aria-label={`${picking ? t.pick(v.en) : t.open(v.en)}, ${shop.levels[level][l]}, ${t.length(c.months, c.days)}, ${money(v.minor, v.currency)}${p.onSale ? '' : `, ${t.off}`}`}
                  onClick={() =>
                    picking ? onPick(p) : wide ? onOpen(p) : onDays(c.days)
                  }
                />
                <span className="pk-level">{shop.levels[level][l]}</span>
                <h3>
                  <bdi lang="en" dir="ltr">
                    {v.en}
                  </bdi>
                </h3>
                <p
                  className="pk-price"
                  style={{
                    ['--fit' as string]: Math.min(1, 6 / major(says).length),
                    ...(slot?.level === level && slot.days === c.days
                      ? figure('new')
                      : lifted.includes(p.id)
                        ? figure(p.id)
                        : null),
                  }}
                >
                  <Price minor={says} currency={v.currency} />
                  <em key={shows} aria-hidden={!wide}>
                    {shows === 'price'
                      ? null
                      : shows === 'month'
                        ? t.aMonthTag
                        : t.saleTag}
                  </em>
                </p>
                <p className="pk-sub">
                  {p.onSale ? (n1 ? t.subs(n1) : v.currency) : t.offShort}
                </p>
                <div className="pk-facts" aria-hidden={!wide}>
                  <ul lang={l} dir={l === 'ar' ? 'rtl' : 'ltr'}>
                    {lines(
                      l === 'ar' ? v.getsAr || v.getsEn : v.getsEn || v.getsAr,
                    )
                      .slice(0, 4)
                      .map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                  </ul>
                  <dl>
                    {shows === 'price' ? null : (
                      <div>
                        <dt>{t.price}</dt>
                        <dd>{money(v.minor, v.currency)}</dd>
                      </div>
                    )}
                    {p.days === 30 || shows === 'month' ? null : (
                      <div>
                        <dt>{t.worksOut}</dt>
                        <dd>{money(perMonth(v.minor, p.days), v.currency)}</dd>
                      </div>
                    )}
                    {shows === 'share' ? null : (
                      <div>
                        <dt>{t.perSale}</dt>
                        <dd>{money(lifters(v), v.currency)}</dd>
                      </div>
                    )}
                    <div>
                      <dt>{p.onSale ? t.h.people : t.off}</dt>
                      <dd>{p.onSale ? n1 : t.stillOn(n1)}</dd>
                    </div>
                  </dl>
                </div>
                {picking ? (
                  <i className="pk-mark" data-on={on || undefined} aria-hidden>
                    <Check size={15} strokeWidth={3} />
                  </i>
                ) : null}
              </article>
            );
          })}
        </section>
      ))}
    </div>
  );
}

/** When promotional packages can be sold: the days themselves, with today on them. */
export function Season({
  shop,
  group,
  onEdit,
}: {
  shop: Shop;
  group: Place;
  onEdit: () => void;
}) {
  const { t, d } = useSay();
  const p = shop.periods[group.market];
  const { today } = shop;
  const open = periodOn(p, today);
  const n = (a: string, b: string) => Math.round((time(b) - time(a)) / DAY);
  const done =
    p.from && p.to
      ? Math.min(
          1,
          Math.max(0, n(p.from, today) / Math.max(1, n(p.from, p.to))),
        )
      : null;
  return (
    <div className="pk-season" data-open={open || undefined}>
      <p>
        <b>
          {open
            ? p.to
              ? t.leftDays(n(today, p.to))
              : t.openAlways
            : p.from && p.from > today
              ? t.opensIn(n(today, p.from))
              : t.seasonOver}
        </b>
        <span>{t.period(p.from && d.day(p.from), p.to && d.day(p.to))}</span>
      </p>
      {done !== null ? (
        <i aria-hidden>
          <b style={{ inlineSize: `${done * 100}%` }} />
        </i>
      ) : null}
      <button type="button" className="pk-link" onClick={onEdit}>
        {t.changeDays}
      </button>
      <span className="pk-sr">{groupKey(group)}</span>
    </div>
  );
}
