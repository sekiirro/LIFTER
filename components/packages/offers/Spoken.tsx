'use client';

/** The page is the sentence one says on the phone. Every choice in it is a word that can be turned. */
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GYM_SETTLE } from '../../../lib/design/gym-light';
import { Gets, Head, LinkButton, Share } from './parts';
import { monthly, type Locale, type Offer } from './model';
import type { Desk } from './shelf';
import { Money, num, spoken, wordsFor } from './words';

function Word({
  label,
  children,
  options,
}: {
  label: string;
  children: ReactNode;
  options: { id: string; on: boolean; text: ReactNode; go: () => void }[];
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <span className="of-word" ref={box} data-open={open || undefined}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {children}
        <ChevronDown size={20} strokeWidth={2.6} aria-hidden />
      </button>
      {open ? (
        <span className="of-options">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={o.on}
              onClick={() => {
                o.go();
                setOpen(false);
              }}
            >
              {o.text}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}
export function Spoken({
  desk,
  l,
  onLink,
}: {
  desk: Desk;
  l: Locale;
  onLink: (o: Offer) => void;
}) {
  const t = wordsFor(l);
  const calm = useReducedMotion();
  const { a, b, diff, offers, levels, take, hold, across } = desk;
  if (!a) return null;
  const regular = (o: Offer) =>
    offers
      .filter((x) => x.level === o.level && !x.season)
      .sort((x, y) => x.days - y.days);
  /* The same package at its other price: the seasonal one, or the way back. */
  const twin = (o: Offer) =>
    offers.find(
      (x) =>
        x.level === o.level && x.days === o.days && !!x.season !== !!o.season,
    );
  /* The shorter one is said first and stays there: what is in hand is told by its light, not by its place. */
  const said = [b, a]
    .filter((o): o is Offer => !!o)
    .sort((x, y) => x.days - y.days || x.level - y.level);
  const line = (o: Offer) => {
    const hand = o.id === a.id;
    const go = hand ? take : hold;
    /* Not offered again when it is the other line. */
    const other = [twin(o)].find((x) => x && x.id !== a.id && x.id !== b?.id);
    return (
      <motion.div
        key={
          said.length > 1 &&
          said[0]!.level === said[1]!.level &&
          said[0]!.days === said[1]!.days
            ? o.id
            : `${o.level}${o.days}`
        }
        layout={calm ? false : 'position'}
        className="of-line"
        data-hand={hand || undefined}
        initial={calm ? false : { opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -28, transition: { duration: 0.18 } }}
        transition={GYM_SETTLE}
      >
        <p>
          <Word
            label={desk.shelf.levels[o.level]}
            options={levels.map((x) => ({
              id: String(x),
              on: x === o.level,
              go: () => go(across(x, o)),
              text: <span>{desk.shelf.levels[x]}</span>,
            }))}
          >
            <bdi>{o.name}</bdi>
          </Word>
          <Word
            label={t.length(o.days)}
            options={regular(o).map((x) => ({
              id: x.id,
              on: x.days === o.days,
              go: () => go(x),
              text: (
                <>
                  <span>{t.length(x.days)}</span>
                  <b dir="ltr">{num(x.minor)}</b>
                </>
              ),
            }))}
          >
            {t.length(o.days)}
          </Word>
          <button
            type="button"
            className="of-amount"
            aria-pressed={hand}
            aria-label={t.pick(o)}
            onClick={() => take(o)}
          >
            {l === 'ar' ? 'بـ' : 'for'}
            <Money minor={o.minor} currency={o.currency} />
          </button>
          <small>
            <span dir="ltr">{num(monthly(o))}</span> {t.aMonth}
            {o.season
              ? `${l === 'ar' ? '،' : ','} ${t.season(o.season.last, desk.shelf.today)}`
              : null}
          </small>
        </p>
        {other ? (
          <button
            type="button"
            className="of-offer"
            aria-label={t.pick(other)}
            onClick={() => go(other)}
          >
            <span>
              {other.season
                ? `${other.name}، ${t.season(other.season.last, desk.shelf.today)}`
                : other.name}
            </span>
            <Money minor={other.minor} currency={other.currency} />
          </button>
        ) : null}
      </motion.div>
    );
  };
  return (
    <main className="of of-spoken">
      <Head desk={desk} t={t} />
      <section className="of-speech">
        <AnimatePresence mode="popLayout" initial={false}>
          {said.map(line)}
        </AnimatePresence>
        {diff ? (
          <p className="of-diff" aria-live="polite">
            {spoken(diff, l)}
          </p>
        ) : null}
        <div className="of-acts">
          <LinkButton o={a} t={t} onLink={onLink} />
          <Share o={a} b={b} t={t} />
        </div>
      </section>
      <Gets desk={desk} l={l} t={t} />
    </main>
  );
}
