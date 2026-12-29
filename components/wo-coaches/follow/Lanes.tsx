'use client';

/**
 * A lane for every coach. The names stand in the order they have waited, and under each age is its length on one scale, so
 * a coach's backlog has a shape without anything running behind a name. An answer opens inside its own lane, at its own
 * name: one in each lane, so a second coach is read beside the first.
 */
import {
  Check,
  ChevronDown,
  CircleAlert,
  MessageCircleReply,
  Search,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { isLate, type Coach, type Item } from '../data';
import {
  Answer,
  dayText,
  Empty,
  Face,
  Head,
  useDesk,
  useKeys,
  useSettle,
} from '../kit';
import { firstOf, type Words } from '../words';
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
const FOLD = { gridTemplateRows: '0fr', opacity: 0 };
const OPEN = { gridTemplateRows: '1fr', opacity: 1 };
const LEAVE = {
  leave: (swap: boolean) => ({
    ...FOLD,
    ...(swap ? { transition: { duration: 0 } } : {}),
  }),
};

export function Lanes() {
  const q = useQueue();
  const { d, all, total, late, on, open, coach, only } = q;
  const { t } = d;
  const [find, setFind] = useState('');
  const needle = fold(useDeferredValue(find).trim());
  const box = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const hit = (i: Item) =>
    !needle || fold(`${i.name} ${i.handle ?? ''}`).includes(needle);
  /* The lanes keep their order for as long as the page is open, the longest wait first. */
  const [order] = useState(() =>
    [...d.world.coaches]
      .sort((a, b) => first(all, b.id) - first(all, a.id))
      .map((c) => c.id),
  );
  const [read, setRead] = useState<Record<string, string>>(() =>
    on
      ? { [on.coach]: on.id }
      : /* With one coach there is room to have the oldest one open. */
        order.length === 1 && all[0]
        ? { [order[0]!]: all[0].id }
        : {},
  );
  /** Lanes that show everybody, not only the first few. */
  const [whole, setWhole] = useState<Record<string, boolean>>({});
  const [shown, setShown] = useState(on?.coach ?? coach ?? order[0] ?? '');
  const lane = (id: string) => all.filter((i) => i.coach === id);
  const waits = (i: Item) => d.acts[i.id] !== 'done';
  const nextOf = (i: Item) => {
    const mine = lane(i.coach).filter((x) => x !== i && waits(x));
    return mine.find((x) => x.hours <= i.hours) ?? mine[0];
  };
  const [quick, setQuick] = useState(false);
  /** The next one takes the place of the one that was answered, at once: the eye stays where it was reading. */
  const [swap, setSwap] = useState<string | null>(null);
  const toggle = (i: Item, force?: boolean, letter?: boolean) => {
    setQuick(!!letter);
    setSwap(null);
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
    if (to) toggle(to, true, true);
  };
  useKeys(t.follow, {
    KeyJ: [t.nextOne, () => step(1)],
    KeyK: [t.prevOne, () => step(-1)],
    KeyF: [t.find, () => box.current?.focus()],
  });
  /* The rows never change because somebody else was pressed: they get one handler for good. */
  const now = useRef({ toggle, nextOf });
  useLayoutEffect(() => {
    now.current = { toggle, nextOf };
  });
  const press = useCallback(
    (i: Item, force?: boolean) => now.current.toggle(i, force),
    [],
  );
  const after = useCallback((i: Item) => {
    const n = now.current.nextOf(i);
    if (!n) return;
    now.current.toggle(n, true);
    setSwap(n.id);
  }, []);
  if (!order.length)
    return (
      <>
        <Head
          mark={<MessageCircleReply size={27} strokeWidth={2.2} />}
          title={t.follow}
        />
        <Empty title={t.noCoaches} why={t.noCoachesWhy} />
      </>
    );
  /* On a phone one lane is in view: a search that only another coach answers opens that coach. */
  const found = needle
    ? order.filter((id) => lane(id).some((i) => waits(i) && hit(i)))
    : order;
  const view = found.includes(shown) ? shown : (found[0] ?? shown);
  const max = all[0]?.hours ?? 1;
  const many = order.length > 4;
  const jump = (id: string) => {
    setShown(id);
    only(id);
    const el = root.current?.querySelector<HTMLElement>(`[data-lane='${id}']`);
    if (el?.offsetParent)
      el.scrollIntoView({
        block: 'start',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      });
  };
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
      <nav
        className="la-heads"
        data-many={many || undefined}
        aria-label={t.jump}
      >
        {order.map((id) => {
          const c = d.coach(id);
          const mine = lane(id).filter((i) => waits(i) && hit(i));
          return (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              data-late={(mine[0] && isLate(mine[0])) || undefined}
              onClick={() => jump(id)}
            >
              <Face f={c.figure} />
              <b>
                <bdi>{firstOf(c.name)}</bdi>
                {many ? (
                  <small className="ec-num">
                    {mine[0] ? t.wait(mine[0].hours) : t.count(0)}
                  </small>
                ) : null}
              </b>
              <span className="ec-num">{mine.length}</span>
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
        ref={root}
        className="la"
        data-many={many || undefined}
        data-one={order.length === 1 || undefined}
        style={
          {
            '--n': Math.min(4, order.length),
            '--cols': many
              ? undefined
              : order
                  .map((id) => `minmax(0, ${read[id] ? 1.5 : 1}fr)`)
                  .join(' '),
          } as CSSProperties
        }
      >
        {order.map((id) => {
          const mine = lane(id);
          const list = mine.filter(
            (i) => i.id === read[id] || (waits(i) && hit(i)),
          );
          const cap = many ? 5 : 9;
          const cut = needle || whole[id] || list.length <= cap + 1;
          const rows = cut
            ? list
            : list.filter((i, n) => n < cap || i.id === read[id]);
          const rest = list.filter((i) => !rows.includes(i));
          return (
            <Lane
              key={id}
              c={d.coach(id)}
              wait={mine.filter(waits)}
              rows={rows}
              rest={rest}
              whole={!!whole[id] && list.length > cap + 1}
              grow={() => setWhole((w) => ({ ...w, [id]: !w[id] }))}
              max={max}
              read={read[id]}
              shown={view === id}
              last={!!on && on.id === read[id]}
              quick={quick}
              swap={swap}
              press={press}
              after={after}
              next={nextOf}
            />
          );
        })}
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
  wait,
  rows,
  rest,
  whole,
  grow,
  max,
  read,
  shown,
  last,
  quick,
  swap,
  press,
  after,
  next,
}: {
  c: Coach;
  wait: Item[];
  rows: Item[];
  rest: Item[];
  whole: boolean;
  grow: () => void;
  max: number;
  read?: string;
  shown: boolean;
  last: boolean;
  quick: boolean;
  swap: string | null;
  press: (i: Item, force?: boolean) => void;
  after: (i: Item) => void;
  next: (i: Item) => Item | undefined;
}) {
  const d = useDesk();
  const { t, l } = d;
  const line = rows.find((i) => !isLate(i));
  /* Once the open one is answered, the one after it is made ready: marked, not opened. */
  const open = rows.find((i) => i.id === read);
  const soon = open && d.acts[open.id] === 'done' ? next(open) : undefined;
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
  return (
    <section
      ref={el}
      className="la-lane"
      data-lane={c.id}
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
            {wait.length ? t.laneLate(wait.filter(isLate).length) : t.free}
          </small>
        </div>
        {wait.length ? (
          <strong className="ec-num" aria-label={t.waitingReview(wait.length)}>
            {wait.length}
          </strong>
        ) : null}
      </header>
      <ul>
        <AnimatePresence initial={false} custom={!!swap && swap === read}>
          {rows.map((i, n) => {
            const lit = i.id === read;
            return (
              <Row
                key={i.id}
                i={i}
                t={t}
                l={l}
                lit={lit}
                last={lit && last}
                soon={i === soon}
                quick={lit && quick}
                swap={lit && i.id === swap}
                oldest={!n}
                done={d.acts[i.id] === 'done'}
                line={i === line && rows[0] !== line}
                part={i.hours / max}
                next={lit ? next(i) : undefined}
                press={press}
                after={after}
              />
            );
          })}
        </AnimatePresence>
      </ul>
      {rest.length || whole ? (
        <button
          type="button"
          className="la-more ec-link"
          aria-expanded={whole}
          onClick={grow}
        >
          <span>
            {whole
              ? t.less
              : t.restLate(rest.length, rest.filter(isLate).length)}
          </span>
          <ChevronDown size={17} aria-hidden />
        </button>
      ) : null}
      <Past c={c} />
    </section>
  );
}

const Row = memo(function Row({
  i,
  t,
  l,
  lit,
  last,
  soon,
  quick,
  swap,
  oldest,
  done,
  line,
  part,
  next,
  press,
  after,
}: {
  i: Item;
  t: Words;
  l: string;
  lit: boolean;
  last: boolean;
  soon: boolean;
  quick: boolean;
  swap: boolean;
  oldest: boolean;
  done: boolean;
  line: boolean;
  part: number;
  next?: Item;
  press: (i: Item, force?: boolean) => void;
  after: (i: Item) => void;
}) {
  const calm = useSettle();
  const settle = quick ? { duration: 0 } : calm;
  return (
    <motion.li
      data-item={i.id}
      data-lit={lit || undefined}
      data-last={last || undefined}
      data-late={isLate(i) || undefined}
      data-soon={soon || undefined}
      data-oldest={oldest || undefined}
      variants={LEAVE}
      initial={FOLD}
      animate={OPEN}
      exit="leave"
      transition={settle}
    >
      <div>
        {line ? <p className="la-line">{t.under24}</p> : null}
        <button
          type="button"
          aria-expanded={lit}
          onClick={() => press(i)}
          style={{ '--d': part } as CSSProperties}
        >
          <strong className="ec-num">
            {done ? (
              <Check size={20} strokeWidth={3} aria-hidden />
            ) : (
              <>
                {t.wait(i.hours)}
                <i aria-hidden />
              </>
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
              /* In somebody's place the room is already there: only what is written changes. */
              initial={
                swap ? { gridTemplateRows: '1fr', opacity: 0, y: 14 } : FOLD
              }
              animate={{ ...OPEN, y: 0 }}
              exit={FOLD}
              transition={settle}
            >
              <div>
                <Reading i={i} l={l} next={next} after={after} />
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </motion.li>
  );
});
function Reading({
  i,
  l,
  next,
  after,
}: {
  i: Item;
  l: string;
  next?: Item;
  after: (i: Item) => void;
}) {
  const { t, go } = useDesk();
  return (
    <div className="la-in">
      <p className="la-sent">
        <span>{t.sent(dayText(i.hours, l))}</span>
        <button
          type="button"
          className="ec-link"
          onClick={() => go(`clients/${i.id}`)}
        >
          {t.file}
        </button>
      </p>
      <Answer i={i} next={next} onNext={() => after(i)} />
    </div>
  );
}

/** What was answered lately, quiet at the foot of the lane. A review that was not accepted says so and why: it is never counted as done well. */
function Past({ c }: { c: Coach }) {
  const { t, l, done, world } = useDesk();
  const settle = useSettle();
  const [open, setOpen] = useState(false);
  const mine = done.filter((i) => i.coach === c.id).reverse();
  const old = world.past.filter((i) => i.coach === c.id);
  const n = mine.length + old.length;
  if (!n) return null;
  const bad = old.filter((i) => i.past!.state === 'rejected').length;
  return (
    <div className="la-past">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((x) => !x)}
      >
        <span>
          {t.pastT} <b className="ec-num">{n}</b>
        </span>
        {bad ? (
          <em className="ec-num">
            <CircleAlert size={16} aria-hidden />
            {t.notTaken(bad)}
          </em>
        ) : null}
        <ChevronDown size={17} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            className="la-open"
            initial={FOLD}
            animate={OPEN}
            exit={FOLD}
            transition={settle}
          >
            <ul>
              {mine.map((i) => (
                <li key={i.id}>
                  <bdi>{t.person(i.name)}</bdi>
                  <span>{t.pastState[isLate(i) ? 'late' : 'onTime']}</span>
                  <small>{t.byYou(dayText(0, l))}</small>
                </li>
              ))}
              {old.map((i) => (
                <li key={i.id} data-state={i.past!.state}>
                  <bdi>{t.person(i.name)}</bdi>
                  <span>{t.pastState[i.past!.state]}</span>
                  <small>
                    {t.pastBy(firstOf(i.past!.by), dayText(i.past!.ago, l))}
                  </small>
                  {i.past!.reason ? (
                    <p>
                      {t.whyRejected}: <q dir="auto">{i.past!.reason}</q>
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
