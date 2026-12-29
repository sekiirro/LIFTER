'use client';

/**
 * The two packages that are talked about, one in each half. Neither ever leaves its half. What moves is the link: its seal goes to
 * the one it is for, and the light opens where it lands.
 */
import { motion, useReducedMotion } from 'framer-motion';
import { Link2, Tag, Undo2 } from 'lucide-react';
import { monthly, twinOf, type Locale, type Offer } from './model';
import type { Desk } from './shelf';
import { alone, Money, money, num, spoken, wordsFor } from './words';

const GO = { type: 'spring', visualDuration: 0.42, bounce: 0.14 } as const;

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
  const length = t.length(o.days);
  const twin = twinOf(o, desk.offers);
  /* Not offered here when it already stands in the other half. */
  const other = twin && twin.id !== desk.pair[at ? 0 : 1]?.id ? twin : null;
  const { today } = desk.shelf;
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
              <Link2 size={24} strokeWidth={2.4} />
            </motion.span>
          ) : (
            <Link2 size={22} />
          )}
        </span>
        <div key={`${o.level}${o.days}`}>
          <h2>
            <bdi>{level}</bdi> {length}
          </h2>
          <p>
            {hand ? t.linkIs : t.heldTo}
            {o.name !== level && !o.season ? `، ${o.name}` : null}
          </p>
        </div>
      </header>
      <div className="of-cost" key={o.id}>
        <Money minor={o.minor} currency={o.currency} />
        <p>
          {o.days === 30 ? (
            t.forMonth
          ) : (
            <>
              <b dir="ltr">{num(monthly(o))}</b> {t.aMonth}
            </>
          )}
          {o.season ? (
            <span className="of-last">
              <Tag size={15} aria-hidden />
              {t.offerPrice}، {t.lastDay(o.season.last, today)}
            </span>
          ) : null}
        </p>
      </div>
      <footer>
        {hand ? (
          <button
            type="button"
            className="of-go"
            aria-label={t.linkFor(level, length, money(o.minor, o.currency))}
            onClick={() => onLink(o)}
          >
            {t.link}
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
        {other ? (
          <button
            type="button"
            className="of-offer"
            data-back={!!o.season || undefined}
            onClick={() => desk.reprice(at, other)}
          >
            {o.season ? (
              <Undo2 size={18} aria-hidden />
            ) : (
              <Tag size={18} aria-hidden />
            )}
            <span>
              {o.season ? t.backTo : t.apply}{' '}
              <b dir="ltr">{num(other.minor)}</b>
              {other.season ? (
                <small>{t.lastDay(other.season.last, today)}</small>
              ) : null}
            </span>
          </button>
        ) : null}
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
      <div className="of-pair" data-one={!b || undefined}>
        <Place {...{ desk, l, onLink }} at={0} />
        <Place {...{ desk, l, onLink }} at={1} />
      </div>
    </section>
  );
}
