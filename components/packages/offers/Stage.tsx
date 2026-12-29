'use client';

/**
 * The two packages that are talked about. Each keeps its own place, name, price and button; the light, and with it the room, goes
 * to the one the link is for. `months` draws every month of a package under its price, `seam` lets the boundary itself move.
 */
import { ArrowRightLeft, Link2 } from 'lucide-react';
import type { CSSProperties } from 'react';
import { monthly, twinOf, type Locale, type Offer } from './model';
import type { Desk } from './shelf';
import {
  alone,
  Money,
  money,
  num,
  spoken,
  wordsFor,
  type Words,
} from './words';

export type Drawing = 'seam' | 'months';

/** One block is one month: as many as are bought, as high as each costs. */
function Months({ o, high }: { o: Offer; high: number }) {
  const n = o.days / 30;
  return (
    <div
      className="of-months"
      style={{ ['--h' as string]: monthly(o) / high }}
      aria-hidden
    >
      {Array.from({ length: Math.ceil(n) }, (_, i) => (
        <i key={i} style={{ ['--part' as string]: Math.min(1, n - i) }} />
      ))}
    </div>
  );
}
/** The prices of one package, side by side with it and nowhere else. */
function Prices({
  o,
  twin,
  today,
  t,
  onPick,
}: {
  o: Offer;
  twin: Offer;
  today: string;
  t: Words;
  onPick: (o: Offer) => void;
}) {
  const [regular, offer] = o.season ? [twin, o] : [o, twin];
  return (
    <div className="of-prices" role="group">
      {[regular, offer].map((x) => (
        <button
          key={x.id}
          type="button"
          aria-pressed={x.id === o.id}
          onClick={() => onPick(x)}
        >
          <span>{x.season ? t.offerPrice : t.regular}</span>
          <b dir="ltr">{num(x.minor)}</b>
          {x.season ? <small>{t.lastDay(x.season.last, today)}</small> : null}
        </button>
      ))}
    </div>
  );
}
function Place({
  desk,
  at,
  l,
  drawing,
  high,
  onLink,
}: {
  desk: Desk;
  at: 0 | 1;
  l: Locale;
  drawing: Drawing;
  high: number;
  onLink: (o: Offer) => void;
}) {
  const t = wordsFor(l);
  const o = desk.pair[at];
  if (!o) return null;
  const hand = desk.hand === at;
  const level = desk.shelf.levels[o.level];
  const twin = twinOf(o, desk.offers);
  const other = desk.pair[at ? 0 : 1];
  const length = t.length(o.days);
  return (
    <article className="of-place" data-hand={hand || undefined}>
      <p className="of-role">
        {hand ? (
          <Link2 size={17} aria-hidden />
        ) : (
          <ArrowRightLeft size={16} aria-hidden />
        )}
        {hand ? t.linkIs : t.heldTo}
      </p>
      <div className="of-who" key={`${o.level}${o.days}`}>
        <h2>
          <bdi>{level}</bdi> {length}
        </h2>
        {o.name !== level && !o.season ? <small>{o.name}</small> : null}
      </div>
      <div className="of-cost" key={o.id}>
        <Money minor={o.minor} currency={o.currency} />
        {o.days === 30 ? null : (
          <span>
            <b dir="ltr">{num(monthly(o))}</b> {t.aMonth}
          </span>
        )}
      </div>
      {drawing === 'months' ? <Months o={o} high={high} /> : null}
      {twin && twin.id !== other?.id ? (
        <Prices
          o={o}
          twin={twin}
          today={desk.shelf.today}
          t={t}
          onPick={(x) => desk.reprice(at, x)}
        />
      ) : o.season ? (
        <p className="of-last">
          {t.offerPrice}، {t.lastDay(o.season.last, desk.shelf.today)}
        </p>
      ) : null}
      {hand ? (
        <button
          type="button"
          className="of-go"
          aria-label={t.linkFor(level, length, money(o.minor, o.currency))}
          onClick={() => onLink(o)}
        >
          {t.link}
          <span dir="ltr">
            {num(o.minor)} {o.currency}
          </span>
        </button>
      ) : (
        <button
          type="button"
          className="of-turn"
          aria-label={`${t.makeIt}: ${level} ${length}`}
          onClick={() => desk.take(o)}
        >
          {t.makeIt}
        </button>
      )}
    </article>
  );
}
export function Stage({
  desk,
  l,
  drawing,
  onLink,
}: {
  desk: Desk;
  l: Locale;
  drawing: Drawing;
  onLink: (o: Offer) => void;
}) {
  const { a, b, diff, hand } = desk;
  if (!a) return null;
  const high = Math.max(monthly(a), b ? monthly(b) : 0);
  const style: CSSProperties = {};
  return (
    <section className="of-talk" data-drawing={drawing}>
      <p className="of-say" aria-live="polite">
        <span key={a.id + (b?.id ?? '')}>
          {diff
            ? spoken(diff, l, desk.shelf.levels)
            : alone(a, l, desk.shelf.levels)}
        </span>
      </p>
      <div
        className="of-pair"
        data-hand={hand}
        data-one={!b || undefined}
        style={style}
      >
        <i className="of-light" aria-hidden />
        <Place {...{ desk, l, drawing, high, onLink }} at={0} />
        <Place {...{ desk, l, drawing, high, onLink }} at={1} />
      </div>
    </section>
  );
}
