'use client';

/**
 * The two packages that are talked about, one in each half. Neither ever leaves its half. What moves is the link: its seal goes to
 * the one it is for, and the light opens where it lands.
 */
import { motion, useReducedMotion } from 'framer-motion';
import { Layers, Link2, Tag } from 'lucide-react';
import type { CSSProperties } from 'react';
import {
  lengthOf,
  monthly,
  samePackage,
  twinOf,
  type Locale,
  type Offer,
} from './model';
import type { Desk } from './shelf';
import { alone, Money, num, spoken, wordsFor } from './words';

const GO = { type: 'spring', visualDuration: 0.36, bounce: 0.1 } as const;

function Place({
  desk,
  at,
  l,
  onLink,
}: {
  desk: Desk;
  at: 0 | 1;
  l: Locale;
  onLink: (o: Offer) => void;
}) {
  const t = wordsFor(l);
  const calm = useReducedMotion();
  const o = desk.pair[at];
  if (!o) return null;
  const hand = desk.hand === at;
  const level = desk.shelf.levels[o.level];
  const length = t.length(o);
  const twin = twinOf(o, desk.offers);
  const prices = twin ? (o.season ? [twin, o] : [o, twin]) : null;
  const { today } = desk.shelf;
  /* At one level and length stand two prices of one package, or two packages. */
  const two = !!twin && !samePackage(o, twin, level);
  const own = o.name !== level;
  const kind = (x: Offer) =>
    x.season ? t.seasonUntil(t.lastDay(x.season.last, today)) : t.allYear;
  const old = desk.before[at];
  return (
    <article className="of-place" data-hand={hand || undefined}>
      <header className="of-who">
        <span className="of-socket" aria-hidden>
          {hand ? (
            <motion.span
              className="of-seal"
              layoutId="of-seal"
              transition={calm ? { duration: 0 } : GO}
            >
              <i>
                <Link2 size={24} strokeWidth={2.4} />
              </i>
            </motion.span>
          ) : (
            <Link2 size={22} />
          )}
        </span>
        <div key={`${o.level}${lengthOf(o)}`}>
          <h2>
            <bdi>{level}</bdi> {length}
          </h2>
          <p>
            {hand ? (
              t.linkIs
            ) : (
              <>
                <span className="of-role">{t.heldTo}</span>
                {/* On a phone the whole line is the button, so the line says what it does. */}
                <span className="of-do" aria-hidden>
                  {t.makeIt}
                  {own ? ':' : null}
                </span>
              </>
            )}
            {own ? (
              <span className="of-own" data-twice={(hand && two) || undefined}>
                {hand ? ': ' : ' '}
                <bdi>{o.name}</bdi>
              </span>
            ) : null}
          </p>
        </div>
      </header>
      <div className="of-cost" key={o.id}>
        <Money minor={o.minor} currency={o.currency} />
        <p>
          {o.months === 1 ? (
            t.forMonth
          ) : (
            <>
              <b dir="ltr">{num(monthly(o))}</b> {t.aMonth}
            </>
          )}
          {o.season && !prices ? (
            <span className="of-last">
              <Tag size={15} aria-hidden />
              {kind(o)}
            </span>
          ) : null}
        </p>
        {old ? (
          <p className="of-moved" role="status">
            {old.season && !o.season
              ? t.offerOver
              : t.priceMoved(num(old.minor))}
          </p>
        ) : null}
      </div>
      {prices ? (
        <div
          className="of-prices"
          role="group"
          aria-label={`${level} ${length}${two ? `${t.comma} ${t.twoPackages}` : ''}`}
          data-at={prices.indexOf(o)}
          data-two={two || undefined}
        >
          {two ? <p className="of-two">{t.twoPackages}</p> : null}
          {prices.map((x) => (
            <button
              key={x.season ? 'offer' : 'regular'}
              type="button"
              aria-pressed={x === o}
              onClick={() => desk.reprice(at, x)}
            >
              <span>
                {two ? (
                  <bdi>{x.name}</bdi>
                ) : x.season ? (
                  t.offerPrice
                ) : (
                  t.regular
                )}
              </span>
              <b dir="ltr">{num(x.minor)}</b>
              {two ? (
                <small>{kind(x)}</small>
              ) : x.season ? (
                <small>{t.lastDay(x.season.last, today)}</small>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
      {/* On a phone the other one is a line, and its second price a line under it. */}
      {twin && !hand ? (
        <p className="of-also">
          {two ? (
            <Layers size={13} aria-hidden />
          ) : (
            <Tag size={13} aria-hidden />
          )}
          {two ? t.another : twin.season ? t.offerPrice : t.regular}{' '}
          <b dir="ltr">{num(twin.minor)}</b>
          {two ? (
            <em>
              <bdi>{twin.name}</bdi>
            </em>
          ) : null}
          {two ? (
            <span>{kind(twin)}</span>
          ) : twin.season ? (
            <span>{t.lastDay(twin.season.last, today)}</span>
          ) : null}
        </p>
      ) : null}
      <footer>
        {hand ? (
          <button
            type="button"
            className="of-go"
            aria-label={t.linkFor(
              level,
              length,
              `${num(o.minor)} ${o.currency}`,
            )}
            /* The second press of a double one, which gave this package the link, isn't a wish to make it. */
            onClick={(e) => e.detail < 2 && onLink(o)}
          >
            {t.link}{' '}
            <b dir="ltr">
              {num(o.minor)} {o.currency}
            </b>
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
      </footer>
    </article>
  );
}
export function Stage({
  desk,
  l,
  onLink,
}: {
  desk: Desk;
  l: Locale;
  onLink: (o: Offer) => void;
}) {
  const { a, b, diff } = desk;
  if (!a) return null;
  return (
    <section className="of-talk">
      <p className="of-say" aria-live="polite">
        {diff
          ? spoken(diff, l, desk.shelf.levels)
          : alone(a, l, desk.shelf.levels)}
      </p>
      <div
        className="of-pair"
        data-one={!b || undefined}
        data-moved={desk.moved || undefined}
        data-wide={
          desk.pair.some((o) => o && num(o.minor).length > 7) || undefined
        }
        style={
          {
            '--chars': Math.max(
              5,
              ...desk.pair.map((o) => (o ? num(o.minor).length : 0)),
            ),
          } as CSSProperties
        }
      >
        <Place {...{ desk, l, onLink }} at={0} />
        <Place {...{ desk, l, onLink }} at={1} />
      </div>
    </section>
  );
}
