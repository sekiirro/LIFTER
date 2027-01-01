'use client';

/**
 * Everyone who waits, in the order they need an answer. Each person stands in a panel that has filled up as far as the
 * coach's time for them is used, so the row is also a picture of the day's pressure. The chosen one is in the dial, and
 * their place here is open.
 */
import { ChevronLeft, ChevronRight, Check } from 'lucide-react';
import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  look,
  personOf,
  useLive,
  useLooked,
  useRove,
  useToday,
  useWords,
} from './ctx';
import { used, SOON, type Figure, type Seat } from './model';
import { Face, KindIcon, Name } from './parts';
import {
  brief,
  clientsN,
  clock,
  gap,
  num,
  span,
  urgency,
  weekday,
  usedOf,
} from './words';

const GAP = 8;
/** Where somebody stands in time: deadlines first, then who has none, then what is finished, the latest first. */
const rankOf = (s: Seat) =>
  s.at !== undefined
    ? 3e6 - s.at
    : s.lead.due === null
      ? 2e6 + s.lead.from
      : s.lead.due;

const Slat = memo(function Slat({
  seat,
  on,
  stop,
  nth,
  soonest,
}: {
  seat: Seat;
  on: boolean;
  stop: boolean;
  nth: number;
  /** The nearest deadline, kept in view while late work fills the line. */
  soonest?: boolean;
}) {
  const { day, l, press } = useToday();
  const here = useLooked((who) => who === seat.who);
  const i = seat.lead;
  const late = !seat.at && i.due !== null && i.due < day.now;
  const soon = !seat.at && !late && i.due !== null && i.due - day.now < SOON;
  const level = seat.at ? null : used(i, day.now);
  const o = late ? span(gap(day.cal, i.due!, day.now), l) : null;
  const wait = span(gap(day.cal, i.from, day.now), l);
  const d = i.due === null ? 0 : Math.floor(i.due / 1440);
  const p = personOf(day, seat.who);
  const extra = seat.more.length + (day.unseen?.[seat.who] ?? 0);
  const w = useWords();
  return (
    <button
      type="button"
      data-rove
      tabIndex={stop ? 0 : -1}
      className="tdy-slat"
      data-who={seat.who}
      data-rank={rankOf(seat)}
      data-late={late || undefined}
      data-soon={soon || undefined}
      data-soonest={soonest || undefined}
      data-here={here || undefined}
      aria-pressed={on}
      aria-label={`${soonest ? `${w('nextDue')}: ` : ''}${p.name}، ${brief(i, l)}، ${seat.at ? clock(seat.at) : urgency(i, day, l)}`}
      onPointerEnter={(e) => e.pointerType === 'mouse' && look(seat.who)}
      onPointerLeave={() => look(null)}
      onFocus={() => look(seat.who)}
      onBlur={() => look(null)}
      onClick={() => press(i)}
    >
      <span className="tdy-well" aria-hidden>
        {level === null ? null : (
          <i
            className="tdy-level"
            style={
              { '--level': level, '--nth': Math.min(nth, 6) } as CSSProperties
            }
          />
        )}
      </span>
      <span className="tdy-time">
        {seat.at ? (
          <>
            <b>{clock(seat.at)}</b>
            <small>
              <Check strokeWidth={3} aria-hidden />
            </small>
          </>
        ) : o ? (
          <>
            <b data-word={!o.n || undefined}>{o.n || o.unit}</b>
            <small>
              {o.n ? `${o.unit} ` : ''}
              {l === 'ar' ? 'تأخير' : 'late'}
            </small>
          </>
        ) : i.due === null ? (
          <>
            <b data-word={!wait.n || undefined}>{wait.n || wait.unit}</b>
            <small>
              {wait.n ? `${wait.unit} ` : ''}
              {l === 'ar' ? 'انتظار' : 'waiting'}
            </small>
          </>
        ) : (
          <>
            <b>{clock(i.due)}</b>
            <small>
              {soonest
                ? w('nextDue')
                : d === 0
                  ? ''
                  : d === 1
                    ? l === 'ar'
                      ? 'بكره'
                      : 'Tomorrow'
                    : weekday(day.cal, d, l)}
            </small>
          </>
        )}
      </span>
      {level !== null && !late && d === 0 ? (
        <small
          className="tdy-left"
          style={{ '--level': level } as CSSProperties}
        >
          {urgency(i, day, l)}
        </small>
      ) : null}
      <span className="tdy-stand">
        {on ? <Face who={seat.who} outline /> : null}
        <Face who={seat.who} />
      </span>
      <span className="tdy-id">
        <b dir="auto">
          <Name who={seat.who} short />
        </b>
        <small>
          {soonest ? <i className="tdy-nextdue">{w('nextDue')}</i> : null}
          <KindIcon kind={i.kind} />
          {brief(i, l)}
        </small>
        {extra ? <em aria-hidden>+{extra}</em> : null}
      </span>
    </button>
  );
});

/** Where the line stands; while somebody is looked at, what the height of their panel says. */
function Range({ children }: { children: ReactNode }) {
  const { day, l } = useToday();
  const who = useLooked((x) => x);
  const i = who
    ? day.items.find((x) => x.who === who && x.due !== null && x.due > day.now)
    : null;
  return (
    <span className="tdy-range">
      {i ? usedOf(day.now - i.from, i.due! - i.from, l) : children}
    </span>
  );
}

export function Lineup({
  list,
  total,
  title,
  follow,
  narrow,
  onAll,
  notice,
  next,
  then,
  onThen,
  waits,
}: {
  /** More people of this part are on their way. */
  waits?: boolean;
  narrow: boolean | null;
  list: Seat[];
  total: number;
  title: string;
  follow: boolean;
  onAll: () => void;
  notice?: ReactNode;
  /** The nearest deadline that can still be met. */
  next: Seat | null;
  /** What comes after a short part of the work: its figure, its true number of clients and its first people. */
  then?: { f: Figure; n: number; seats: Seat[] } | null;
  onThen: (f: Figure) => void;
}) {
  const { l, move } = useToday();
  const { sel } = useLive();
  const w = useWords();
  const { ref: roveRef, onKeyDown: onRove } = useRove();
  const box = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(8);
  const [page, setPage] = useState(0);
  useEffect(() => {
    const el = box.current!;
    const watch = new ResizeObserver(() => {
      const least = parseFloat(
        getComputedStyle(el).getPropertyValue('--least'),
      );
      if (el.clientWidth)
        setSize(
          Math.max(2, Math.floor((el.clientWidth + GAP) / (least + GAP))),
        );
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  /* When everything that fits is late, the last place belongs to the nearest deadline, on every page. */
  const nextAt = next ? list.indexOf(next) : -1;
  const held = size > 3 && nextAt >= size ? next : null;
  const line = held ? list.filter((s) => s !== held) : list;
  const room = held ? size - 1 : size;
  const same = (s: Seat) => s.who === sel?.who && s.at === sel?.at;
  const at = line.findIndex(same);
  const [saw, setSaw] = useState(at);
  if (saw !== at) {
    setSaw(at);
    /* The next task of the same person may stand far back; the line stays where the coach was. */
    if (at >= 0 && follow) setPage(Math.floor(at / room));
  }
  /* Another part of the work starts at its beginning. */
  const [part, setPart] = useState(title);
  if (part !== title) {
    setPart(title);
    setPage(at >= 0 ? Math.floor(at / room) : 0);
  }
  useLayoutEffect(() => {
    strip.current?.scrollTo({ left: 0 });
  }, [title]);
  useEffect(() => {
    /* Sideways only: the page itself never moves under the reader. */
    const row = strip.current;
    const on = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !on?.offsetParent) return;
    const a = row.getBoundingClientRect();
    const b = on.getBoundingClientRect();
    const by =
      b.left < a.left + 16
        ? b.left - a.left - 16
        : b.right > a.right - 16
          ? b.right - a.right + 16
          : 0;
    if (by) row.scrollBy({ left: by, behavior: 'smooth' });
  }, [sel]);
  const pages = Math.max(1, Math.ceil(line.length / room));
  const now = Math.min(page, pages - 1);
  const shown = line.slice(now * room, now * room + room);
  const turnPage = (way: number) => move(() => setPage(now + way));
  const Back = l === 'ar' ? ChevronRight : ChevronLeft;
  const On = l === 'ar' ? ChevronLeft : ChevronRight;
  const on = shown.findIndex(same);
  const after =
    then?.n && size - shown.length >= 2 && total <= shown.length ? then : null;
  const strips =
    nextAt > 3 && next
      ? [
          ...list.slice(0, 3),
          next,
          ...list.slice(3, 24).filter((s) => s !== next),
        ]
      : list.slice(0, 24);
  return (
    <section
      className="tdy-lineup"
      data-tour="tp-today-queue"
      aria-label={title}
    >
      <header>
        <h2 key={title}>{title}</h2>
        <Range>
          {list.length > 1
            ? `${num(now * room + 1)}–${num(now * room + shown.length)} ${w('of')} ${clientsN(total, l)}`
            : ''}
        </Range>
        <span className="tdy-turn">
          {pages > 1 ? (
            <>
              <button
                type="button"
                className="tdy-icon"
                aria-label={w('prev')}
                disabled={now === 0}
                onClick={() => turnPage(-1)}
              >
                <Back aria-hidden />
              </button>
              <button
                type="button"
                className="tdy-icon"
                aria-label={w('more')}
                disabled={now === pages - 1 && list.length >= total}
                onClick={() => (now === pages - 1 ? onAll() : turnPage(1))}
              >
                <On aria-hidden />
              </button>
            </>
          ) : null}
          {total > Math.min(4, list.length) ? (
            <button type="button" className="tdy-link" onClick={onAll}>
              {w('all')}
            </button>
          ) : null}
        </span>
      </header>
      {notice}
      <div ref={box} className="tdy-row">
        <i className="tdy-wake" aria-hidden />
        {narrow ? null : (
          <div
            ref={roveRef}
            onKeyDown={onRove}
            style={
              {
                '--n':
                  held || after
                    ? size
                    : Math.max(shown.length, Math.min(size, 5)),
              } as CSSProperties
            }
          >
            {shown.map((s, i) => (
              <div
                key={s.at ? s.lead.id : s.who}
                className="tdy-seat"
                data-who={s.who}
                data-rank={rankOf(s)}
              >
                <Slat
                  seat={s}
                  on={i === on}
                  stop={i === Math.max(0, on)}
                  nth={i}
                />
              </div>
            ))}
            {waits
              ? Array.from(
                  { length: Math.min(size, total) - shown.length },
                  (_, k) => (
                    <i key={`w${k}`} className="tdy-comes" aria-hidden />
                  ),
                )
              : null}
            {after && !waits ? (
              <div
                className="tdy-then"
                style={{ gridColumn: `span ${size - shown.length}` }}
              >
                <button
                  type="button"
                  data-rove
                  tabIndex={-1}
                  onClick={() => onThen(after.f)}
                >
                  <span aria-hidden>
                    {after.seats
                      .slice(0, Math.min(4, size - shown.length))
                      .map((s) => (
                        <Face key={s.who} who={s.who} />
                      ))}
                  </span>
                  <span>
                    <small>{w('thenComes')}</small>
                    <br />
                    <b>{w(after.f)}</b>
                    <br />
                    <small>{clientsN(after.n, l)}</small>
                  </span>
                </button>
              </div>
            ) : null}
            {held ? (
              <div
                className="tdy-seat"
                data-who={held.who}
                data-rank={rankOf(held)}
                data-held
              >
                <Slat
                  seat={held}
                  on={same(held)}
                  stop={false}
                  nth={6}
                  soonest
                />
              </div>
            ) : null}
          </div>
        )}
      </div>
      {/* The phone shows the first page as a strip that scrolls. */}
      <div ref={strip} className="tdy-strip">
        <i className="tdy-wake" aria-hidden />
        {narrow === false
          ? null
          : strips.map((s, i) => (
              <Slat
                key={s.at ? s.lead.id : s.who}
                seat={s}
                on={same(s)}
                stop
                nth={i}
                soonest={nextAt > 3 && s === next}
              />
            ))}
        {narrow !== false && total > Math.min(24, list.length) ? (
          <button type="button" className="tdy-rest" onClick={onAll}>
            <b>{num(total)}</b>
            {w('all')}
          </button>
        ) : null}
      </div>
    </section>
  );
}
