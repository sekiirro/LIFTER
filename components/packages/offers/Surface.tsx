'use client';

/**
 * One offer is a surface: as wide as its length, as high as its price a month, so its area is the whole price. A level's offers
 * share one corner and make steps. The offer in hand is lit; the one it is held against is drawn round.
 */
import { Check } from 'lucide-react';
import { useRef, type CSSProperties, type PointerEvent } from 'react';
import { Gets, Head, LinkButton, Share } from './parts';
import { monthly, steps, type Locale, type Offer } from './model';
import type { Desk } from './shelf';
import { Money, num, spoken, wordsFor } from './words';

export function Surface({
  desk,
  l,
  onLink,
}: {
  desk: Desk;
  l: Locale;
  onLink: (o: Offer) => void;
}) {
  const t = wordsFor(l);
  const field = useRef<HTMLDivElement>(null);
  const { offers, levels, lengths, a, b, diff, take } = desk;
  if (!a) return null;
  /* The frame is a year at least, so three months look like three months in every price list. A long offer stays below
     two thirds of the height, a short one may go higher: that leaves room for the answer and never makes a wall. */
  const wide = Math.max(360, ...lengths);
  const high = Math.max(
    ...offers.map((o) => monthly(o) / (o.days < 90 ? 0.85 : 0.62)),
  );
  const box = (o: Offer): CSSProperties => ({
    ['--w' as string]: o.days / wide,
    ['--h' as string]: monthly(o) / high,
  });
  /* The nearest corner to the finger is the one taken. */
  const pull = (e: PointerEvent) => {
    const r = field.current!.getBoundingClientRect();
    const x = (l === 'ar' ? r.right - e.clientX : e.clientX - r.left) / r.width;
    const y = (r.bottom - e.clientY) / r.height;
    let best = a;
    let far = Infinity;
    for (const o of offers) {
      const d = Math.hypot(
        (o.days / wide - x) * r.width,
        (monthly(o) / high - y) * r.height,
      );
      if (d < far) [best, far] = [o, d];
    }
    if (best.id !== a.id) take(best);
  };
  /* Always in the same order: a moved element would arrive again, and what is already there only has to light up. */
  const pair = (b ? [a, b] : [a]).toSorted((x, y) => (x.id < y.id ? -1 : 1));
  /* A new one grows out of the one that was in hand. */
  const from = { w: (b ?? a).days / wide, h: monthly(b ?? a) / high };
  const front =
    b &&
    (b.days < a.days || (b.days === a.days && monthly(b) < monthly(a)) ? b : a);
  const row = steps(offers, a.level);
  /* The level in hand has a body; the others are only their outline. */
  const others = levels.filter((x) => x !== a.level);
  const covered = (o: Offer) =>
    [a, b].some((x) => x && o.days <= x.days && monthly(o) <= monthly(x));
  /* A price stands in the part of its surface that can be seen: beside the shorter one, or above the lower one. */
  const seen = (o: Offer, than: Offer | null): CSSProperties => {
    const beside = than && o.days > than.days;
    const above = than && o.days === than.days && monthly(o) > monthly(than);
    const from = beside ? than.days / wide : 0;
    const under = above ? monthly(than) / high : 0;
    const w = o.days / wide - from;
    const digits = num(o.minor).length + 1.6;
    return {
      ...box(o),
      ['--from' as string]: from,
      ['--under' as string]: under,
      ['--size' as string]: `min(64px, calc(${(w / digits) * 158}cqi))`,
    };
  };
  const label = (o: Offer, than: Offer | null, hand: boolean) => (
    <button
      key={o.id}
      type="button"
      className="of-price"
      data-hand={hand || undefined}
      data-thin={
        (than &&
          o.days === than.days &&
          monthly(o) > monthly(than) &&
          (monthly(o) - monthly(than)) / high < 0.18) ||
        undefined
      }
      aria-pressed={hand}
      aria-label={t.pick(o)}
      style={seen(o, than)}
      onClick={() => take(o)}
    >
      <span>
        {hand ? <Check size={16} strokeWidth={3} aria-hidden /> : null}
        <bdi>{o.name}</bdi> {t.length(o.days)}
        {o.season
          ? `${l === 'ar' ? '،' : ','} ${t.season(o.season.last, desk.shelf.today)}`
          : null}
      </span>
      <Money minor={o.minor} currency={o.currency} />
      <em>
        <span dir="ltr">{num(monthly(o))}</span> {t.aMonth}
      </em>
    </button>
  );
  return (
    <main className="of of-surface">
      <Head desk={desk} t={t} />
      <section className="of-stage" aria-label={t.shot}>
        {levels.length > 1 ? (
          <div className="of-levels" role="group">
            {levels.map((x) => (
              <button
                key={x}
                type="button"
                aria-pressed={x === a.level}
                onClick={() => x !== a.level && take(desk.across(x, a))}
              >
                {desk.shelf.levels[x]}
                <LevelPrice
                  o={x === a.level ? a : desk.across(x, a)}
                  a={a}
                  l={l}
                />
              </button>
            ))}
          </div>
        ) : null}
        <div className="of-say" aria-live="polite">
          <div className="of-two">
            {[b, a].map((o, i) =>
              o ? (
                <button
                  key={i}
                  type="button"
                  data-hand={i ? '' : undefined}
                  onClick={() => (i ? undefined : take(o))}
                >
                  <span>
                    <bdi>{o.name}</bdi> {t.length(o.days)}
                    {o.season ? (
                      <small>
                        {' '}
                        {t.season(o.season.last, desk.shelf.today)}
                      </small>
                    ) : null}
                  </span>
                  <Money minor={o.minor} currency={o.currency} />
                  <em>
                    <span dir="ltr">{num(monthly(o))}</span> {t.aMonth}
                  </em>
                </button>
              ) : null,
            )}
          </div>
          {diff ? <p>{spoken(diff, l)}</p> : null}
          <div className="of-acts">
            <LinkButton o={a} t={t} onLink={onLink} />
            <Share o={a} b={b} t={t} />
          </div>
        </div>
        <div className="of-field" ref={field}>
          <div className="of-body" key={a.level}>
            {row.toReversed().map((o) => (
              <i key={o.id} style={box(o)} />
            ))}
          </div>
          {/* Only the steps' upper edges, over the body: a lower level lies in front of a higher one. */}
          <div className="of-outline">
            {others.flatMap((level) =>
              steps(offers, level).map((o, i, all) => (
                <i
                  key={o.id}
                  style={{
                    ...box(o),
                    ['--from' as string]: i ? all[i - 1]!.days / wide : 0,
                  }}
                />
              )),
            )}
          </div>
          {/* The shorter or lower one stands in front. Only what a link would be made for is lit; the other is the measure. */}
          {pair.map((o) => (
            <div
              key={o.id}
              className="of-slab"
              data-lit={o.id === a.id || undefined}
              style={{
                ...box(o),
                ['--w0' as string]: from.w,
                ['--h0' as string]: from.h,
                zIndex: o.id === front?.id ? 2 : 1,
              }}
            />
          ))}
          {offers
            .filter((o) => !o.season && o.id !== a.id && o.id !== b?.id)
            /* The lower one lies in front, or a tall one would take its presses. */
            .sort((x, y) => monthly(y) - monthly(x))
            .map((o) => {
              const own = steps(offers, o.level);
              const i = own.indexOf(o);
              /* What is left to see of it above the two that are talked about. */
              const under =
                o.level === a.level
                  ? Math.max(
                      0,
                      ...[a, b].map((x) =>
                        x && x.days >= o.days ? monthly(x) / high : 0,
                      ),
                    )
                  : 0;
              return (
                <button
                  key={o.id}
                  type="button"
                  className="of-step"
                  aria-label={t.pick(o)}
                  data-own={o.level === a.level || undefined}
                  data-sliver={monthly(o) / high - under < 0.09 || undefined}
                  /* Its seasonal price is marked at the same corner. */
                  data-twin={
                    offers.some(
                      (x) =>
                        x.season && x.level === o.level && x.days === o.days,
                    ) || undefined
                  }
                  hidden={covered(o)}
                  style={{
                    ...box(o),
                    ['--from' as string]: i ? own[i - 1]!.days / wide : 0,
                    ['--under' as string]: under,
                  }}
                  onClick={() => take(o)}
                >
                  <span>
                    {o.level === a.level ? null : <bdi>{o.name}</bdi>}{' '}
                    {t.length(o.days)}
                  </span>
                  <b dir="ltr">{num(o.minor)}</b>
                </button>
              );
            })}
          {offers
            .filter(
              (o) =>
                o.season &&
                o.level === a.level &&
                o.id !== a.id &&
                o.id !== b?.id,
            )
            .map((o) => (
              <button
                key={o.id}
                type="button"
                className="of-season"
                aria-label={t.pick(o)}
                style={box(o)}
                onClick={() => take(o)}
              >
                <b dir="ltr">{num(o.minor)}</b>
                <small>{t.offer(o.season!.last, desk.shelf.today)}</small>
              </button>
            ))}
          {pair.map((o) => label(o, o.id === a.id ? b : a, o.id === a.id))}
          <span
            className="of-pull"
            style={box(a)}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => !!e.buttons && pull(e)}
          />
          <div className="of-ticks">
            {lengths.map((d) => (
              <span
                key={d}
                data-on={d === a.days || d === b?.days || undefined}
                style={{ ['--w' as string]: d / wide }}
              >
                {t.length(d)}
              </span>
            ))}
          </div>
        </div>
        <Picker desk={desk} l={l} />
      </section>
      <Gets desk={desk} l={l} t={t} />
    </main>
  );
}
/** On a phone the other levels have no room in the drawing: their price at this length stands under their name. */
function LevelPrice({ o, a, l }: { o: Offer; a: Offer; l: Locale }) {
  const t = wordsFor(l);
  return (
    <small className="of-at">
      <span dir="ltr">{num(o.minor)}</span>
      {o.days === a.days ? null : ` ${t.length(o.days)}`}
    </small>
  );
}
/** On a phone the steps are too narrow to press: every length of this level under the thumb, seasonal prices in their own row. */
export function Picker({ desk, l }: { desk: Desk; l: Locale }) {
  const t = wordsFor(l);
  const { a, b, offers, take } = desk;
  if (!a) return null;
  const own = offers
    .filter((o) => o.level === a.level)
    .sort((x, y) => x.days - y.days);
  const seasonal = own.filter((o) => o.season);
  const card = (o: Offer) => (
    <button
      key={o.id}
      type="button"
      aria-pressed={o.id === a.id}
      data-other={o.id === b?.id || undefined}
      onClick={() => take(o)}
    >
      <span>{t.length(o.days)}</span>
      <b dir="ltr">{num(o.minor)}</b>
    </button>
  );
  return (
    <div className="of-pick">
      <div className="of-lengths">{own.filter((o) => !o.season).map(card)}</div>
      {seasonal.length ? (
        <div className="of-lengths" data-season>
          <small>{t.offer(seasonal[0]!.season!.last, desk.shelf.today)}</small>
          {seasonal.map(card)}
        </div>
      ) : null}
    </div>
  );
}
