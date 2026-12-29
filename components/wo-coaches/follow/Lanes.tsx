'use client';

/**
 * A lane for every coach, all of them always in view. The names stand in the order they have waited; a line says where 24
 * hours have passed. An answer opens inside its own lane, at its own name, so a second coach can be read beside it.
 */
import { Check, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { isLate, type Coach, type Item } from '../data';
import { Answer, dayText, Face, useDesk, useKeys, useSettle } from '../kit';
import { firstOf } from '../words';
import { Top } from './parts';
import { useQueue } from './pick';
import './follow.css';

const fold = (x: string) =>
  x
    .normalize('NFC')
    .toLocaleLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');

export function Lanes() {
  const q = useQueue();
  const { d, all, total, late, on, open, coach, only } = q;
  const { t } = d;
  const [find, setFind] = useState('');
  const needle = fold(useDeferredValue(find).trim());
  const box = useRef<HTMLInputElement>(null);
  const hit = (i: Item) =>
    !needle || fold(`${i.name} ${i.handle ?? ''}`).includes(needle);
  /* The lanes keep their order for as long as the page is open, the longest wait first. */
  const [order] = useState(() =>
    [...d.world.coaches]
      .sort((a, b) => first(all, b.id) - first(all, a.id))
      .map((c) => c.id),
  );
  /* One answer open in each lane: a second coach is read beside the first, and the first one is still there. */
  const [read, setRead] = useState<Record<string, string>>(() =>
    on ? { [on.coach]: on.id } : {},
  );
  const [shown, setShown] = useState(on?.coach ?? coach ?? order[0]!);
  const lane = (id: string) => all.filter((i) => i.coach === id);
  const waits = (i: Item) => d.acts[i.id] !== 'done';
  const nextOf = (i: Item) => {
    const mine = lane(i.coach).filter((x) => x !== i && waits(x));
    return mine.find((x) => x.hours <= i.hours) ?? mine[0];
  };
  const toggle = (i: Item, force?: boolean) => {
    const shut = !force && read[i.coach] === i.id;
    setRead((r) => {
      const to = { ...r, [i.coach]: i.id };
      if (shut) delete to[i.coach];
      return to;
    });
    setShown(i.coach);
    open(shut ? null : i);
  };
  const step = (by: number) => {
    const list = lane(shown).filter((i) => waits(i) && hit(i));
    const at = list.findIndex((i) => i.id === read[shown]);
    const to = list[Math.max(0, Math.min(list.length - 1, at + by))];
    if (to) toggle(to, true);
  };
  useKeys(t.follow, {
    KeyJ: [t.nextOne, () => step(1)],
    KeyK: [t.prevOne, () => step(-1)],
    KeyF: [t.find, () => box.current?.focus()],
  });
  /* On a phone one lane is in view: a search that only another coach answers opens that coach. */
  const found = needle
    ? order.filter((id) => lane(id).some((i) => waits(i) && hit(i)))
    : order;
  const view = found.includes(shown) ? shown : (found[0] ?? shown);
  const max = all[0]?.hours ?? 1;
  return (
    <>
      <Top q={q}>
        {all.length ? (
          <label className="la-find">
            <Search size={18} aria-hidden />
            <input
              ref={box}
              type="search"
              value={find}
              placeholder={t.find}
              aria-label={t.find}
              onChange={(e) => setFind(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return;
                e.preventDefault();
                setFind('');
                e.currentTarget.blur();
              }}
            />
          </label>
        ) : null}
      </Top>
      {total.length ? (
        <Ratio n={total.length} late={late} />
      ) : (
        <p className="la-clear">{t.clear(d.world.unsent)}</p>
      )}
      <nav className="la-heads" aria-label={t.team}>
        {order.map((id) => {
          const c = d.coach(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => {
                setShown(id);
                only(id);
              }}
            >
              <Face f={c.figure} />
              <b>{firstOf(c.name)}</b>
              <span className="ec-num">
                {lane(id).filter((i) => waits(i) && hit(i)).length}
              </span>
            </button>
          );
        })}
      </nav>
      {needle && !found.length ? (
        <p className="la-none" role="status">
          {t.nobody}
        </p>
      ) : null}
      <div
        className="la"
        style={
          {
            '--n': order.length,
            '--cols': order
              .map((id) => `minmax(0, ${read[id] ? 1.5 : 1}fr)`)
              .join(' '),
          } as CSSProperties
        }
      >
        {order.map((id) => (
          <Lane
            key={id}
            c={d.coach(id)}
            all={lane(id)}
            hit={hit}
            max={max}
            read={read[id]}
            shown={view === id}
            last={on?.id === read[id]}
            press={toggle}
            nextOf={nextOf}
          />
        ))}
      </div>
    </>
  );
}
const first = (all: readonly Item[], id: string) =>
  all.find((i) => i.coach === id)?.hours ?? -1;

/** 39 of the 49: the whole and its part, as one length. */
export function Ratio({ n, late }: { n: number; late: number }) {
  const { t } = useDesk();
  return (
    <p
      className="la-ratio"
      style={{ '--p': n ? late / n : 0 } as CSSProperties}
    >
      <span>
        <b className="ec-num">{n}</b> {t.reviewWord(n)}
      </span>
      <i aria-hidden>
        <i />
      </i>
      <span>
        <b className="ec-num">{late}</b> {t.overWord}
      </span>
    </p>
  );
}

function Lane({
  c,
  all,
  hit,
  max,
  read,
  shown,
  last,
  press,
  nextOf,
}: {
  c: Coach;
  all: Item[];
  hit: (i: Item) => boolean;
  max: number;
  read?: string;
  shown: boolean;
  last: boolean;
  press: (i: Item, force?: boolean) => void;
  nextOf: (i: Item) => Item | undefined;
}) {
  const d = useDesk();
  const { t, l } = d;
  const settle = useSettle();
  const wait = all.filter((i) => d.acts[i.id] !== 'done');
  const list = all.filter(
    (i) => i.id === read || (d.acts[i.id] !== 'done' && hit(i)),
  );
  const line = list.find((i) => !isLate(i));
  const el = useRef<HTMLElement>(null);
  /* What opened stays where one pressed; only if its end would be out of sight does the page move, once. */
  useEffect(() => {
    if (!read || !last) return;
    const x = setTimeout(() => {
      el.current?.querySelector(`[data-item='${read}']`)?.scrollIntoView({
        block: 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      });
    }, 340);
    return () => clearTimeout(x);
  }, [read, last]);
  const fold0 = { gridTemplateRows: '0fr', opacity: 0 };
  const fold1 = { gridTemplateRows: '1fr', opacity: 1 };
  return (
    <section
      ref={el}
      className="la-lane"
      data-shown={shown || undefined}
      aria-label={c.name}
    >
      <header>
        <Face f={c.figure} />
        <div>
          <h2>
            <bdi>{c.name.replaceAll('-', '\u2011')}</bdi>
          </h2>
          <small className="ec-num">
            {wait.length
              ? t.lane(wait.length, wait.filter(isLate).length)
              : t.free}
          </small>
        </div>
      </header>
      <ul>
        <AnimatePresence initial={false}>
          {list.map((i) => {
            const lit = i.id === read;
            const done = d.acts[i.id] === 'done';
            const next = lit ? nextOf(i) : undefined;
            return (
              <motion.li
                key={i.id}
                data-item={i.id}
                data-lit={lit || undefined}
                data-late={isLate(i) || undefined}
                initial={fold0}
                animate={fold1}
                exit={fold0}
                transition={settle}
              >
                <div>
                  {i === line && list[0] !== line ? (
                    <p className="la-line">{t.under24}</p>
                  ) : null}
                  <button
                    type="button"
                    aria-expanded={lit}
                    onClick={() => press(i)}
                    style={{ '--d': i.hours / max } as CSSProperties}
                  >
                    <strong className="ec-num">
                      {done ? (
                        <Check size={18} strokeWidth={3} aria-hidden />
                      ) : (
                        t.wait(i.hours)
                      )}
                    </strong>
                    <span>
                      <bdi>{t.person(i.name)}</bdi>
                      {i.handle ? <small dir="ltr">{i.handle}</small> : null}
                    </span>
                    {lit ? <X size={18} aria-hidden /> : null}
                  </button>
                  <AnimatePresence initial={false}>
                    {lit ? (
                      <motion.div
                        className="la-open"
                        initial={fold0}
                        animate={fold1}
                        exit={fold0}
                        transition={settle}
                      >
                        <div>
                          <div className="la-in">
                            <p className="la-sent">
                              <span>{t.sent(dayText(i.hours, l))}</span>
                              <button
                                type="button"
                                className="ec-link"
                                onClick={() => d.go(`clients/${i.id}`)}
                              >
                                {t.file}
                              </button>
                            </p>
                            <Answer
                              i={i}
                              next={next}
                              onNext={() => next && press(next, true)}
                            />
                          </div>
                        </div>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </section>
  );
}
