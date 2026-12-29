'use client';

/**
 * A lane for every coach. The names stand in the order they have waited, and under each age is its length on one scale, so
 * a coach's backlog has a shape without anything running behind a name. An answer opens inside its own lane, at its own
 * name: one in each lane, so a second coach is read beside the first.
 */
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleAlert,
  RotateCw,
  Search,
  UserRound,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Link from 'next/link';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  countOf,
  HOUR,
  NONE,
  type Group,
  type Item,
  type Work,
} from '../../../../lib/team/work';
import {
  Again,
  dayText,
  Empty,
  Face,
  faceOf,
  Head,
  smooth,
  useKeys,
  useSettle,
} from '../kit';
import { joined, lateOf, useDesk, useMore } from '../store';
import { FOLLOW_MARK } from '../marks';
import { firstOf, whoDid, type Words } from '../words';
import { Answer } from './Answer';
import { Past } from './Past';
import './follow.css';

const FOLD = { gridTemplateRows: '0fr', opacity: 0 };
const OPEN = { gridTemplateRows: '1fr', opacity: 1 };
const LEAVE = {
  leave: (swap: boolean) => ({
    ...FOLD,
    ...(swap ? { transition: { duration: 0 } } : {}),
  }),
};
const fold = (x: string) =>
  x
    .normalize('NFC')
    .toLocaleLowerCase()
    .replace(/^@/, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
/** Everybody stands here: no page of a list was left out. */
const complete = (w: Work) =>
  w.groups.every((g) => countOf(g, 'checkin').count === g.items.length);

/** What is looked for. Asked of the database after a pause, unless everybody is here already. */
function useFind() {
  const { port, work } = useDesk();
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ q: string; work: Work | null }>();
  const [tries, setTries] = useState(0);
  const needle = fold(text.trim());
  const here = complete(work);
  const seq = useRef(0);
  const { asOf } = work;
  useEffect(() => {
    const id = ++seq.current;
    if (!needle || here) return;
    const wait = setTimeout(() => {
      void port.work({ search: needle }).then((got) => {
        if (id === seq.current) setFound({ q: needle, work: got });
      });
    }, 250);
    return () => clearTimeout(wait);
  }, [needle, here, port, asOf, tries]);
  const got = found?.q === needle ? found.work : undefined;
  const hit = (i: Item) =>
    !needle || fold(`${i.name} ${i.handle ?? ''}`).includes(needle);
  return {
    text,
    setText,
    needle,
    /** Whose answer the lanes show: the database's own when it has come. */
    view: needle && !here ? (got ?? null) : null,
    hit,
    /** What is on screen is only what was here already. */
    busy: !!needle && !here && got === undefined,
    lost: !!needle && !here && got === null,
    again: () => {
      setFound(undefined);
      setTries((n) => n + 1);
    },
  };
}
type Reading = Record<string, Item | undefined>;

export function Lanes() {
  const d = useDesk();
  const { t, work } = d;
  const find = useFind();
  const box = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLElement>(null);
  const groups = (find.view ?? work).groups;
  const groupOf = (id: string) => groups.find((g) => g.id === id);
  /* A lane without a coach is there only when it has something to say. */
  const now = work.groups
    .filter(
      (g) => g.id !== NONE || countOf(g, 'checkin').count || g.reviewed > 0,
    )
    .map((g) => g.id);
  /* The lanes keep their order for as long as the page is open, the longest wait first. */
  const [order, setOrder] = useState(now);
  if (now.some((id) => !order.includes(id)))
    setOrder([...order, ...now.filter((id) => !order.includes(id))]);
  const lanes = order.filter((id) => work.groups.some((g) => g.id === id));

  /* What the address asks for: the check-in itself, or the older one of the same client that goes first. */
  const [asked] = useState(() => {
    const id = d.q('open');
    if (!id) return null;
    const where = work.item;
    const row = work.groups
      .flatMap((g) => g.items)
      .find((i) => i.id === id || i.client === where?.client);
    return { where, row: row ?? null };
  });
  const [told, setTold] = useState(!!asked && !asked.row);
  const [from] = useState(() => {
    const via = d.q('via');
    const coach = d.q('trainer');
    return via?.startsWith('team') && coach && coach !== NONE
      ? { coach, kind: via.split('.')[1] }
      : null;
  });
  const [read, setRead] = useState<Reading>(() => {
    if (asked?.row) return { [asked.row.coach]: asked.row };
    /* With one coach there is room to have the oldest one open. */
    const only =
      lanes.length === 1 ? work.groups.find((g) => g.id === lanes[0]) : null;
    return only?.items[0] ? { [only.id]: only.items[0] } : {};
  });
  const [last, setLast] = useState<string | null>(asked?.row?.id ?? null);
  const [shown, setShown] = useState(
    asked?.row?.coach ?? d.q('trainer') ?? lanes[0] ?? '',
  );
  const [quick, setQuick] = useState(false);
  /** The next one takes the place of the one that was answered, at once: the eye stays where it was reading. */
  const [swap, setSwap] = useState<string | null>(null);
  const note = (coach: string, i: Item | null) =>
    d.note('trainer-check-ins', {
      trainer: coach || undefined,
      open: i?.id,
      via: from ? (d.q('via') ?? undefined) : undefined,
    });
  const toggle = (i: Item, force?: boolean, letter?: boolean) => {
    setQuick(!!letter);
    setSwap(null);
    setTold(false);
    const shut = !force && read[i.coach]?.id === i.id;
    setRead((r) => ({ ...r, [i.coach]: shut ? undefined : i }));
    setLast(shut ? null : i.id);
    setShown(i.coach);
    if (!shut) d.read(i);
    note(i.coach, shut ? null : i);
  };
  const { read: ask } = d;
  const began = useRef(false);
  useEffect(() => {
    if (began.current) return;
    began.current = true;
    for (const i of Object.values(read)) if (i) ask(i);
  }, [ask, read]);
  const listOf = (id: string) =>
    joined(groupOf(id)?.items ?? [], [], d.done).filter(find.hit);
  const nextOf = (i: Item) => {
    const mine = listOf(i.coach).filter((x) => x.id !== i.id);
    return mine.find((x) => x.at >= i.at) ?? mine[0];
  };

  /* On a phone one lane is in view: a search that only another coach answers opens that coach. */
  const has = (id: string) =>
    find.view ? !!countOf(groupOf(id), 'checkin').count : !!listOf(id).length;
  const found = find.needle ? lanes.filter(has) : lanes;
  /* Only these are drawn: a search shows somebody was found, an empty lane would read as a coach who has finished. */
  const view = found.includes(shown) ? shown : (found[0] ?? lanes[0] ?? '');
  const step = (by: number) => {
    const list = listOf(view);
    const at = list.findIndex((i) => i.id === read[view]?.id);
    const to = list[Math.max(0, Math.min(list.length - 1, at + by))];
    if (to) toggle(to, true, true);
  };
  useKeys(t.follow, {
    KeyJ: [t.nextOne, () => step(1)],
    KeyK: [t.prevOne, () => step(-1)],
    KeyF: [t.find, () => box.current?.focus()],
  });
  /* The rows never change because somebody else was pressed: they get one handler for good. */
  const hand = useRef({ toggle, nextOf });
  useLayoutEffect(() => {
    hand.current = { toggle, nextOf };
  });
  const press = useCallback((i: Item) => hand.current.toggle(i), []);
  const after = useCallback((i: Item) => {
    const n = hand.current.nextOf(i);
    if (!n) return;
    hand.current.toggle(n, true);
    setSwap(n.id);
  }, []);

  const all = work.groups.reduce(
    (sum, g) => {
      const c = countOf(g, 'checkin');
      return { n: sum.n + c.count, late: sum.late + c.late };
    },
    { n: 0, late: 0 },
  );
  const reviewed = Object.keys(d.done).length;
  const back = from && work.groups.find((g) => g.id === from.coach)?.name;
  const oldest = Math.min(
    work.asOf - HOUR,
    ...work.groups.map((g) => countOf(g, 'checkin').oldest),
  );
  const span = work.asOf - oldest;
  const many = lanes.length > 5;
  /* Whose lane is in view is always in sight in the line of faces. */
  useLayoutEffect(() => {
    const el = strip.current;
    const me = el?.querySelector<HTMLElement>("[aria-pressed='true']");
    if (!el || !me || el.scrollWidth <= el.clientWidth + 4) return;
    const a = me.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    if (a.left < b.left + 8 || a.right > b.right - 8)
      el.scrollBy({
        left: a.left + a.width / 2 - b.left - b.width / 2,
        behavior: smooth(),
      });
  }, [view]);
  /* More faces than fit: the side they go on to fades out. */
  const [beyond, setBeyond] = useState<[boolean, boolean]>([false, false]);
  const edges = useCallback(() => {
    const el = strip.current;
    if (!el) return;
    const past = Math.abs(el.scrollLeft);
    const before = past > 4;
    const after = past + el.clientWidth < el.scrollWidth - 4;
    setBeyond((b) => (b[0] === before && b[1] === after ? b : [before, after]));
  }, []);
  const faces = found.length;
  useLayoutEffect(() => {
    const el = strip.current;
    if (!el) return;
    edges();
    const o = new ResizeObserver(edges);
    o.observe(el);
    return () => o.disconnect();
  }, [edges, faces]);
  const jump = (id: string) => {
    setShown(id);
    note(id, null);
    const el = root.current?.querySelector<HTMLElement>(`[data-lane='${id}']`);
    if (el?.offsetParent)
      el.scrollIntoView({ block: 'start', behavior: smooth() });
  };
  return (
    <>
      {back ? (
        <Link
          prefetch={false}
          className="gec-link gfo-back"
          href={d.to('team', { coach: from.coach, kind: from.kind })}
        >
          <ArrowRight size={16} className="dk-flip gfo-arrow" aria-hidden />
          {t.back(firstOf(back))}
        </Link>
      ) : null}
      <Head
        mark={FOLLOW_MARK}
        title={t.follow}
        side={
          all.n ? (
            <label className="gla-find" data-busy={find.busy || undefined}>
              {find.busy ? (
                <RotateCw size={18} aria-hidden data-spin="" />
              ) : (
                <Search size={18} aria-hidden />
              )}
              <input
                ref={box}
                type="search"
                value={find.text}
                maxLength={80}
                placeholder={t.find}
                aria-label={t.find}
                onChange={(e) => find.setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape') return;
                  e.preventDefault();
                  find.setText('');
                  e.currentTarget.blur();
                }}
              />
            </label>
          ) : null
        }
      >
        {work.unsent || !all.n ? <span>{t.unsent(work.unsent)}</span> : null}
        {reviewed ? <span>{t.done(reviewed)}</span> : null}
      </Head>
      {told ? (
        <p className="gla-told" role="status">
          <CircleAlert size={18} aria-hidden />
          <span>
            {!asked!.where
              ? t.gone
              : asked!.where.state === 'reviewed'
                ? whoDid(
                    t,
                    asked!.where,
                    dayText(asked!.where.at ?? work.asOf, d.l),
                  )
                : t.closed}
          </span>
          {asked!.where ? (
            <Link
              prefetch={false}
              className="gec-link"
              href={d.to(`clients/${asked!.where.client}`, {
                tab: 'checkins',
                checkin: d.q('open') ?? undefined,
              })}
            >
              {t.file}
            </Link>
          ) : null}
          <button
            type="button"
            className="gla-x"
            aria-label={t.close}
            onClick={() => {
              setTold(false);
              note(shown, null);
            }}
          >
            <X size={18} aria-hidden />
          </button>
        </p>
      ) : null}
      {!lanes.length ? (
        <Empty title={t.noCoaches} why={t.noCoachesWhy} />
      ) : (
        <>
          {all.n ? (
            <Ratio n={all.n} late={all.late} />
          ) : (
            <p className="gla-clear">{t.clear(work.unsent)}</p>
          )}
          <nav
            ref={strip}
            className="gla-heads"
            data-many={many || undefined}
            data-before={beyond[0] || undefined}
            data-after={beyond[1] || undefined}
            onScroll={edges}
            aria-label={t.jump}
          >
            {found.map((id) => {
              const g = groupOf(id) ?? work.groups.find((x) => x.id === id)!;
              const list = listOf(id);
              const c = countOf(g, 'checkin');
              const n = find.needle && !find.view ? list.length : c.count;
              const oldest = list[0];
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  data-late={(oldest && lateOf(d, oldest)) || undefined}
                  onClick={() => jump(id)}
                >
                  <Who g={g} />
                  <b>
                    <bdi>{g.name ? firstOf(g.name) : t.noCoach}</bdi>
                    {many ? (
                      <small className="gec-num">
                        {oldest ? t.wait(d.hours(oldest)) : t.count(0)}
                      </small>
                    ) : null}
                  </b>
                  <span className="gec-num">{n}</span>
                </button>
              );
            })}
          </nav>
          {find.lost ? (
            <p className="gla-none" role="alert">
              {t.findFailed} <Again quiet busy={false} onAgain={find.again} />
            </p>
          ) : find.needle && !find.busy && !found.length ? (
            <p className="gla-none" role="status">
              {t.nobody}
            </p>
          ) : null}
          <div
            ref={root}
            className="gla"
            data-many={many || undefined}
            data-one={found.length === 1 || undefined}
            data-five={(!many && found.length === 5) || undefined}
            aria-busy={find.busy || undefined}
            style={
              {
                '--n': many ? 4 : Math.max(1, found.length),
                '--cols': many
                  ? undefined
                  : found
                      .map((id) => `minmax(0, ${read[id] ? 1.5 : 1}fr)`)
                      .join(' '),
              } as CSSProperties
            }
          >
            {found.map((id) => (
              <Lane
                key={id}
                g={groupOf(id) ?? work.groups.find((x) => x.id === id)!}
                hit={find.view ? undefined : find.needle ? find.hit : undefined}
                search={find.view ? find.needle : ''}
                cap={many ? 5 : 9}
                span={span}
                read={read[id]}
                shown={view === id}
                last={!!last && last === read[id]?.id}
                quick={quick}
                swap={swap}
                press={press}
                after={after}
                next={nextOf}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Who({ g }: { g: Group }) {
  return g.name ? (
    <Face f={faceOf(g)} />
  ) : (
    <span className="gec-face gla-nobody" aria-hidden>
      <UserRound size={24} strokeWidth={1.8} />
    </span>
  );
}

/** 39 of the 49: the whole and its part, as one length. */
function Ratio({ n, late }: { n: number; late: number }) {
  const { t } = useDesk();
  return (
    <p
      className="gla-ratio"
      style={{ '--p': n ? late / n : 0 } as CSSProperties}
    >
      <span>
        <b className="gec-num">{n}</b> {t.reviewWord(n)}
      </span>
      <i aria-hidden>
        <i />
      </i>
      <span>
        <b className="gec-num">{late}</b> {t.overWord}
      </span>
    </p>
  );
}

function Lane({
  g,
  hit,
  search,
  cap,
  span,
  read,
  shown,
  last,
  quick,
  swap,
  press,
  after,
  next,
}: {
  g: Group;
  /** Narrows what is here while the answer of the database is on its way. */
  hit?: (i: Item) => boolean;
  search: string;
  cap: number;
  /** The longest wait of all: every length is a part of it. */
  span: number;
  read?: Item;
  shown: boolean;
  last: boolean;
  quick: boolean;
  swap: string | null;
  press: (i: Item) => void;
  after: (i: Item) => void;
  next: (i: Item) => Item | undefined;
}) {
  const d = useDesk();
  const { t, l } = d;
  const [whole, setWhole] = useState(false);
  const more = useMore(`${g.id}|${search}`, g.id, {
    kind: 'checkin',
    ...(search ? { search } : {}),
  });
  const c = countOf(g, 'checkin');
  const waits = joined(g.items, more.extra, d.done).filter(
    (i) => !hit || hit(i),
  );
  const total = hit ? waits.length : c.count;
  const seen = whole
    ? waits
    : waits.slice(0, waits.length <= cap + 1 ? cap + 1 : cap);
  /* The one that is read stands in its place even when it is further down, or was answered a moment ago. */
  const mine = read && !seen.some((i) => i.id === read.id) ? read : null;
  const rows = mine ? [...seen, mine].sort((a, b) => a.at - b.at) : seen;
  const rest = total - seen.length - (mine && !d.done[mine.id] ? 1 : 0);
  const restLate =
    (hit ? waits.filter((i) => lateOf(d, i)).length : c.late) -
    rows.filter((i) => !d.done[i.id] && lateOf(d, i)).length;
  const line = rows.find((i) => !lateOf(d, i));
  /* Once the open one is answered, the one after it is made ready: marked, not opened. */
  const soon = read && d.acts[read.id] === 'done' ? next(read) : undefined;
  const el = useRef<HTMLElement>(null);
  const got = read ? Array.isArray(d.answers[read.id]) : false;
  /* What opened stays where one pressed; only if its end would be out of sight does the page move, once. */
  useEffect(() => {
    if (!read || !last || !got) return;
    const x = setTimeout(() => {
      el.current
        ?.querySelector(`[data-item='${read.id}']`)
        ?.scrollIntoView({ block: 'nearest', behavior: smooth() });
    }, 340);
    return () => clearTimeout(x);
  }, [read, last, got]);
  return (
    <section
      ref={el}
      className="gla-lane"
      data-lane={g.id}
      data-shown={shown || undefined}
      aria-label={g.name ?? t.noCoach}
    >
      <header>
        <Who g={g} />
        <div>
          <h2>
            <bdi>{g.name?.replaceAll('-', '\u2011') ?? t.noCoach}</bdi>
          </h2>
          <small className="gec-num">
            {total
              ? t.laneLate(
                  hit
                    ? restLate + rows.filter((i) => lateOf(d, i)).length
                    : c.late,
                )
              : t.free}
          </small>
        </div>
        {total ? (
          <strong className="gec-num" aria-label={t.waitingReview(total)}>
            {total}
          </strong>
        ) : null}
      </header>
      <ul>
        <AnimatePresence initial={false} custom={!!swap && swap === read?.id}>
          {rows.map((i, n) => {
            const lit = i.id === read?.id;
            return (
              <Row
                key={i.id}
                i={i}
                t={t}
                l={l}
                hours={d.hours(i)}
                part={Math.min(1, (d.work.asOf - i.at) / span)}
                lit={lit}
                last={lit && last}
                soon={i.id === soon?.id}
                quick={lit && quick}
                swap={lit && i.id === swap}
                oldest={!n}
                done={d.acts[i.id] === 'done'}
                line={i === line && rows[0] !== line}
                ready={
                  lit ? !!d.answers[i.id] && d.answers[i.id] !== 'busy' : false
                }
                more={lit ? !!next(i) : false}
                press={press}
                after={after}
              />
            );
          })}
        </AnimatePresence>
      </ul>
      {more.state === 'lost' && whole ? (
        <p className="gla-lost" role="alert">
          {t.moreFailed}
        </p>
      ) : null}
      {rest > 0 || whole ? (
        <button
          type="button"
          className="gla-more gec-link"
          aria-expanded={whole && rest <= 0}
          aria-disabled={more.state === 'busy'}
          onClick={() => {
            if (more.state === 'busy') return;
            if (whole && rest <= 0) return setWhole(false);
            /* What is here comes first; only then is the rest asked for. */
            if (!whole) setWhole(true);
            if (whole || waits.length <= seen.length) void more.more(waits);
          }}
        >
          <span>
            {rest > 0 ? t.restLate(rest, Math.max(0, restLate)) : t.less}
          </span>
          {more.state === 'busy' ? (
            <RotateCw size={16} aria-hidden data-spin="" />
          ) : (
            <ChevronDown size={18} aria-hidden />
          )}
        </button>
      ) : null}
      <Past g={g} />
    </section>
  );
}

const Row = memo(function Row({
  i,
  t,
  l,
  hours,
  part,
  lit,
  last,
  soon,
  quick,
  swap,
  oldest,
  done,
  line,
  ready,
  more,
  press,
  after,
}: {
  i: Item;
  t: Words;
  l: string;
  hours: number;
  part: number;
  lit: boolean;
  last: boolean;
  soon: boolean;
  quick: boolean;
  swap: boolean;
  oldest: boolean;
  done: boolean;
  line: boolean;
  /** Its answers are here, or it is known that they did not come. */
  ready: boolean;
  more: boolean;
  press: (i: Item) => void;
  after: (i: Item) => void;
}) {
  const calm = useSettle();
  const settle = quick ? { duration: 0 } : calm;
  /* The name lights at once and unfolds onto its words. Only when they take their time does it open to wait for them. */
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!lit || ready) return;
    const x = setTimeout(() => setSlow(true), 260);
    return () => {
      clearTimeout(x);
      setSlow(false);
    };
  }, [lit, ready]);
  const open = lit && (ready || slow || swap);
  return (
    <motion.li
      data-item={i.id}
      data-lit={lit || undefined}
      data-last={last || undefined}
      data-late={hours > 24 || undefined}
      data-soon={soon || undefined}
      data-oldest={oldest || undefined}
      variants={LEAVE}
      initial={FOLD}
      animate={OPEN}
      exit="leave"
      transition={settle}
    >
      <div>
        {line ? <p className="gla-line">{t.under24}</p> : null}
        <button
          type="button"
          aria-expanded={lit}
          onClick={() => press(i)}
          style={{ '--d': part } as CSSProperties}
        >
          <strong className="gec-num">
            {done ? (
              <Check size={20} strokeWidth={3} aria-hidden />
            ) : (
              <>
                {t.wait(hours)}
                <i aria-hidden />
              </>
            )}
          </strong>
          <span>
            <bdi>{t.person(i.name)}</bdi>
            {i.handle ? <small dir="ltr">@{i.handle}</small> : null}
          </span>
          {lit ? <X size={18} aria-hidden /> : null}
        </button>
        <AnimatePresence initial={false}>
          {open ? (
            <motion.div
              className="gla-open"
              /* In somebody's place the room is already there: only what is written changes. */
              initial={
                swap ? { gridTemplateRows: '1fr', opacity: 0, y: 14 } : FOLD
              }
              animate={{ ...OPEN, y: 0 }}
              exit={FOLD}
              transition={settle}
            >
              <div>
                <Opened
                  i={i}
                  l={l}
                  onNext={more ? () => after(i) : undefined}
                />
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </motion.li>
  );
});
function Opened({ i, l, onNext }: { i: Item; l: string; onNext?: () => void }) {
  const { t, to } = useDesk();
  return (
    <div className="gla-in">
      <p className="gla-sent">
        <span>{t.sent(dayText(i.at, l))}</span>
        <Link
          prefetch={false}
          className="gec-link"
          href={to(`clients/${i.client}`, { tab: 'checkins', checkin: i.id })}
        >
          {t.file}
        </Link>
      </p>
      <Answer i={i} onNext={onNext} />
    </div>
  );
}
