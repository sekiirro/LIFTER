'use client';

/**
 * LIFTER's own words, the ones a client reads when registering, as a part of the comparison: what only one text says stands on the
 * side of its package, what both say stands where the two meet. Nothing written, nothing here. Nothing is read into the words.
 */
import { motion, useReducedMotion } from 'framer-motion';
import { useId, useState, type ReactNode } from 'react';
import {
  changed,
  lengthOf,
  lines,
  split,
  textOf,
  type Locale,
  type Offer,
} from './model';
import type { Desk } from './shelf';
import { wordsFor, type Words } from './words';

const SLIDE = { type: 'spring', visualDuration: 0.36, bounce: 0.08 } as const;

/** Two rings that meet, and what they share. */
const Rings = () => (
  <span className="of-rings" aria-hidden>
    <svg viewBox="0 0 34 22" width="34" height="22">
      <path
        className="of-lens-fill"
        d="M17 3.1a9.9 9.9 0 0 1 0 15.8a9.9 9.9 0 0 1 0-15.8"
      />
      <circle cx="11" cy="11" r="9.9" />
      <circle cx="23" cy="11" r="9.9" />
    </svg>
  </span>
);

/** Lines as LIFTER wrote them. A long text is cut with a way to the rest. */
function Lines({
  all,
  lang,
  t,
  more = 6,
}: {
  all: string[];
  lang: string;
  t: Words;
  more?: number;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const long = all.length > more || all.join('').length > 420;
  return (
    <>
      <ul
        id={id}
        className="of-read"
        lang={lang}
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        data-cut={(long && !open) || undefined}
      >
        {all.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
      {long ? (
        <button
          type="button"
          className="of-more"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {open ? t.less : t.more}
        </button>
      ) : null}
    </>
  );
}

export function Gets({
  desk,
  l,
  look = 'meet',
}: {
  desk: Desk;
  l: Locale;
  look?: 'meet' | 'stem';
}) {
  const t = wordsFor(l);
  const calm = useReducedMotion();
  const [p, q] = desk.pair;
  const [x, y] = [p ? textOf(p, l) : null, q ? textOf(q, l) : null];
  if (!x && !y) return null;

  const and = l === 'ar' ? 'و' : 'and ';
  const level = (o: Offer) => <bdi>{desk.shelf.levels[o.level]}</bdi>;
  const name = (o: Offer) => {
    const other = o === p ? q : p;
    return !other || other.level !== o.level ? (
      level(o)
    ) : (
      <>
        {level(o)} {t.length(o)}
      </>
    );
  };
  const [gx, gy] = [x ? lines(x.text) : [], y ? lines(y.text) : []];
  /* Two languages can't be held against each other word for word. */
  const twins = !!x && !!y && x.lang === y.lang;
  const parts = twins ? split(gx, gy) : { both: [], x: gx, y: gy };
  const equal = twins && !parts.x.length && !parts.y.length;
  const wide = [...parts.x, ...parts.y, ...parts.both];
  const long =
    wide.some((z) => z.length > 64) ||
    wide.join('').length > (equal ? 900 : 420);

  /* The same two marks as above and in the range: lit is the one the link is for. */
  const chip = (o: Offer, only?: boolean, lang?: string) => (
    <h3>
      <span className="of-chip" data-hand={o === desk.a || undefined}>
        {name(o)}
      </span>
      {only ? <small>{t.only[lang as Locale]}</small> : null}
    </h3>
  );
  const names: ReactNode =
    p && q && p.level !== q.level ? (
      <>
        {level(p)} {and}
        {level(q)}
      </>
    ) : p && q && lengthOf(p) !== lengthOf(q) ? (
      <>
        {level(p)} {t.length(p)} {and}
        {t.length(q)}
      </>
    ) : (
      level((p ?? q)!)
    );
  const head = (
    <h2>
      <Rings />
      {t.gets}
    </h2>
  );
  const pan = (side: 'p' | 'q', o: Offer | null) =>
    o ? (
      <motion.i
        layout={!calm}
        transition={SLIDE}
        className="of-pan"
        data-side={side}
        data-hand={o === desk.a || undefined}
        aria-hidden
      />
    ) : null;

  if (look === 'stem' && twins && !equal && !long) {
    const c = changed(parts.x, parts.y);
    return (
      <section className="of-gets" data-look="stem">
        {head}
        <div className="of-stems">
          <span />
          {chip(p!)}
          {chip(q!)}
          {c.rows.map((r) => (
            <div key={r.stem + r.x} className="of-stem" lang={x.lang}>
              <span>{r.stem}</span>
              <b>{r.x}</b>
              <b>{r.y}</b>
            </div>
          ))}
          {c.x.map((z) => (
            <div key={z} className="of-stem" lang={x.lang}>
              <span />
              <b>{z}</b>
              <span />
            </div>
          ))}
          {c.y.map((z) => (
            <div key={z} className="of-stem" lang={x.lang}>
              <span />
              <span />
              <b>{z}</b>
            </div>
          ))}
        </div>
        {parts.both.length ? (
          <div className="of-shared">
            <h3>{t.inBoth}</h3>
            <Lines all={parts.both} lang={x.lang} t={t} />
          </div>
        ) : null}
      </section>
    );
  }

  const form = equal
    ? 'one'
    : !x || !y
      ? 'side'
      : long
        ? 'stack'
        : parts.both.length
          ? 'meet'
          : 'apart';
  return (
    <section className="of-gets" data-look="meet">
      {head}
      <div className="of-meet" data-form={form}>
        {x || form === 'one' ? pan('p', p) : null}
        {y && form !== 'one' ? pan('q', q) : null}
        {equal ? (
          <div className="of-part" data-side="both" key="both">
            <h3>
              <span>{names}</span>
            </h3>
            <Lines all={gx} lang={x.lang} t={t} />
          </div>
        ) : (
          <>
            {p && x ? (
              <div
                className="of-part"
                data-side="p"
                key={`p${p.level}${lengthOf(p)}`}
              >
                {chip(p, x.only, x.lang)}
                <Lines all={parts.x} lang={x.lang} t={t} />
              </div>
            ) : null}
            {x && parts.both.length ? (
              <div className="of-part" data-side="both" key="both">
                <h3>{t.inBoth}</h3>
                <Lines all={parts.both} lang={x.lang} t={t} />
              </div>
            ) : null}
            {q && y ? (
              <div
                className="of-part"
                data-side="q"
                key={`q${q.level}${lengthOf(q)}`}
              >
                {chip(q, y.only, y.lang)}
                <Lines all={parts.y} lang={y.lang} t={t} />
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
