'use client';

/**
 * What opens from a bar. Each kind of decision has its own layout, because each asks a different question:
 * who has paid, what came in late, how much room, is the month right, which rate is missing.
 */
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import Link from 'next/link';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { moneyText } from '../../../lib/revenue/format';
import { initialsOf } from '../../shell/wo/types';
import { usePriorities } from './context';
import {
  clientSeats,
  countOf,
  DAY,
  heldUp,
  type Item,
  type Row,
  type Seat,
} from './model';
import { cairoDay, dayBefore, dayText, dueDay, tag, timeText } from './parts';
import { Segments } from './Segments';
import { useLine } from './use';

type Of<K extends Item['kind']> = K extends 'registration' | 'overdue'
  ? Extract<Item, { kind: 'registration' | 'overdue' }>
  : Extract<Item, { kind: K }>;

/* ------------------------------------------------------------- shared */

/** What scrolls, and what stays. The part that acts is never inside the part that moves. */
export function Frame({
  children,
  foot,
}: {
  children: ReactNode;
  foot: ReactNode;
}) {
  return (
    <>
      <div className="ln-scroll">
        <div className="ln-scroll-in">{children}</div>
      </div>
      <footer className="ln-commit" data-flip>
        {foot}
      </footer>
    </>
  );
}

/** Sums stay apart per currency. They are never added together. */
function sums(rows: readonly Row[]) {
  const by = new Map<Row['currency'], bigint>();
  for (const r of rows)
    by.set(r.currency, (by.get(r.currency) ?? 0n) + BigInt(r.minor));
  return by;
}
export function Sums({ rows }: { rows: readonly Row[] }) {
  const { locale } = useLine();
  return (
    <span className="ln-sums">
      {[...sums(rows)].map(([currency, n]) => (
        <bdi key={currency}>{moneyText(String(n), currency, locale)}</bdi>
      ))}
    </span>
  );
}

/** The whole amount, and how much of it is chosen so far. One line per currency. */
function Ledger({
  label,
  rows,
  picked,
}: {
  label: string;
  rows: readonly Row[];
  picked: readonly Row[];
}) {
  const { t, locale } = useLine();
  const on = sums(picked);
  return (
    <section className="ln-ledger" data-flip>
      <h3>{label}</h3>
      {[...sums(rows)].map(([currency, all]) => {
        const some = on.get(currency) ?? 0n;
        return (
          <div key={currency}>
            <p>
              <bdi>{moneyText(String(all), currency, locale)}</bdi>
              <span data-on={some > 0n || undefined} aria-hidden={!some}>
                <bdi>{t.picked(moneyText(String(some), currency, locale))}</bdi>
              </span>
            </p>
            <i aria-hidden>
              <i
                style={{
                  transform: `scaleX(${all ? Number((some * 1000n) / all) / 1000 : 0})`,
                }}
              />
            </i>
          </div>
        );
      })}
    </section>
  );
}

/** Choosing people is one thing, doing something about them is another. This holds the first. */
function usePicks(item: Item & { rows: Row[] }) {
  const page = usePriorities();
  const [on, setOn] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [nudge, setNudge] = useState(false);
  /* Two presses can land before the page has drawn the first one. */
  const running = useRef(false);
  const picked = item.rows.filter((r) => on.has(r.id));
  return {
    on,
    picked,
    busy,
    nudge,
    setNudge,
    toggle: (id: string) => {
      const next = new Set(on);
      if (!next.delete(id)) next.add(id);
      setOn(next);
      setNudge(false);
    },
    /** All of these, or none of them when they all are already. */
    many: (rows: readonly Row[]) => {
      const next = new Set(on);
      const every = rows.every((r) => on.has(r.id));
      for (const r of rows)
        if (every) next.delete(r.id);
        else next.add(r.id);
      setOn(next);
      setNudge(false);
    },
    commit: async (on?: string) => {
      if (running.current) return;
      if (!picked.length) return setNudge(true);
      running.current = true;
      setBusy(true);
      await page.settle?.(
        item,
        picked.map((r) => r.id),
        on,
      );
      running.current = false;
      /* Ticks stay: what went through has left the list, and what is finished must not look undone. */
      setBusy(false);
    },
  };
}
type Picks = ReturnType<typeof usePicks>;

const Tick = () => (
  <span className="ln-tick" aria-hidden>
    <Check size={16} strokeWidth={3} />
  </span>
);

const SHOWN = 8;
function Rows({
  rows,
  picks,
  off,
  all: total,
  children,
}: {
  rows: readonly Row[];
  picks: Picks;
  off?: boolean;
  /** How many there are, when that may be more than are here. */
  all?: number;
  children: (r: Row) => ReactNode;
}) {
  const { t } = useLine();
  const [all, setAll] = useState(false);
  const shown = all || rows.length <= SHOWN + 1 ? rows : rows.slice(0, SHOWN);
  return (
    <>
      <ul
        className="ln-rows"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          const boxes = [...e.currentTarget.querySelectorAll('input')];
          e.preventDefault();
          boxes[
            boxes.indexOf(e.target as HTMLInputElement) +
              (e.key === 'ArrowDown' ? 1 : -1)
          ]?.focus();
        }}
      >
        {shown.map((r) => (
          <li key={r.id} data-flip>
            <label className="ln-pick" data-off={off || undefined}>
              <input
                type="checkbox"
                className="sr-only"
                checked={picks.on.has(r.id)}
                disabled={off || picks.busy}
                onChange={() => picks.toggle(r.id)}
              />
              <Tick />
              {children(r)}
            </label>
          </li>
        ))}
      </ul>
      {shown.length < rows.length || all ? (
        <button
          type="button"
          className="ln-text ln-more"
          data-flip
          onClick={() => setAll(!all)}
        >
          {all ? t.fewer : t.more(rows.length - shown.length)}
        </button>
      ) : null}
      {total && total > rows.length ? (
        <p className="ln-soft" data-flip>
          {t.firstOf(rows.length, total)}
        </p>
      ) : null}
    </>
  );
}

function Ask({
  children,
  picks,
  rows,
  off,
}: {
  children: ReactNode;
  picks?: Picks;
  rows?: readonly Row[];
  off?: boolean;
}) {
  const { t } = useLine();
  return (
    <div className="ln-ask" data-flip>
      <h3>{children}</h3>
      {picks && rows && rows.length > 1 ? (
        <button
          type="button"
          className="ln-text"
          disabled={off || picks.busy}
          onClick={() => picks.many(rows)}
        >
          {picks.picked.length === rows.length ? t.clearAll : t.selectAll}
        </button>
      ) : null}
    </div>
  );
}

/** Which day the money arrived. Today is nearly always right, so a calendar only appears when asked for. */
function useDay() {
  const { now } = usePriorities();
  const [which, setWhich] = useState<'today' | 'yesterday' | 'other'>('today');
  const [date, setDate] = useState(() => dayBefore(cairoDay(now)));
  return {
    which,
    setWhich,
    date,
    setDate,
    today: cairoDay(now),
    /** The day itself, worked out when it is used: the page may have been open since yesterday. null: not a possible day. */
    pick: (input: HTMLInputElement | null) => {
      const today = cairoDay(Date.now());
      if (which === 'today') return today;
      if (which === 'yesterday') return dayBefore(today);
      return input?.reportValidity() ? date : null;
    },
  };
}
type Day = ReturnType<typeof useDay>;
function DayPicked({
  day,
  input,
}: {
  day: Day;
  input: RefObject<HTMLInputElement | null>;
}) {
  const { t, locale } = useLine();
  return (
    <div className="ln-day">
      <span>{t.receivedOn}</span>
      <Segments
        small
        label={t.receivedOn}
        value={day.which}
        onChange={day.setWhich}
        options={[
          { value: 'today', label: t.today },
          { value: 'yesterday', label: t.yesterday },
          { value: 'other', label: t.otherDay },
        ]}
      />
      {day.which === 'other' ? (
        <input
          ref={input}
          type="date"
          aria-label={t.receivedOn}
          value={day.date}
          min="2020-01-01"
          max={day.today}
          lang={locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'}
          onChange={(e) => day.setDate(e.target.value || dayBefore(day.today))}
        />
      ) : null}
    </div>
  );
}

/** The consequence, spelled out before the button that causes it. */
function Commit({
  item,
  picks,
  label,
  grab,
  day,
}: {
  item: Item;
  picks: Picks;
  label: string;
  /** Focus belongs on the button again, after going back from the question it asked. */
  grab?: boolean;
  /** Asked only where money arrived. */
  day?: Day;
}) {
  const { t } = useLine();
  const date = useRef<HTMLInputElement>(null);
  const n = picks.picked.length;
  return (
    <>
      {day ? (
        <div hidden={!n} data-flip>
          <DayPicked day={day} input={date} />
        </div>
      ) : null}
      <div className="ln-commit-row" data-flip>
        {n ? (
          <p className="ln-tally">
            <span>{t.selected(n)}</span>
            <Sums rows={picks.picked} />
          </p>
        ) : picks.nudge ? (
          <p className="ln-nudge" role="status">
            {t.pickFirst}
          </p>
        ) : (
          <Open item={item} />
        )}
        <button
          type="button"
          className="ln-go"
          autoFocus={grab}
          data-quiet={!n || undefined}
          data-busy={picks.busy || undefined}
          onClick={() => {
            const on = day?.pick(date.current);
            if (on !== null) void picks.commit(on);
          }}
        >
          <span>{label}</span>
        </button>
      </div>
    </>
  );
}

function Open({ item }: { item: Item }) {
  const { t } = useLine();
  const { hrefOf } = usePriorities();
  return (
    <Link href={hrefOf(item)} className="ln-text ln-open">
      {t.goTo[item.kind]}
    </Link>
  );
}

/** Some went through and one did not: say who, and keep them on the list. */
function Missed({ item }: { item: Item }) {
  const { t } = useLine();
  const { last } = usePriorities();
  if (!last?.missed || last.item.key !== item.key) return null;
  return (
    <p className="ln-note" role="status" data-flip>
      <AlertTriangle size={18} aria-hidden />
      <bdi>
        {item.kind === 'capacity'
          ? t.limitKept(last.missed.reason)
          : t.missed(last.n, last.missed)}
      </bdi>
    </p>
  );
}

/** The names did not come. Their places are kept, so the card does not change shape when they do. */
function RowsFailed({ item }: { item: Item }) {
  const { t } = useLine();
  const page = usePriorities();
  const [busy, setBusy] = useState(false);
  return (
    <Frame
      foot={
        <div className="ln-commit-row" data-flip>
          <Open item={item} />
          <button
            type="button"
            className="ln-second"
            data-busy={busy || undefined}
            onClick={async () => {
              setBusy(true);
              await page.retryRows(item.key);
              setBusy(false);
            }}
          >
            <RotateCcw size={16} aria-hidden />
            <span>{t.retry}</span>
          </button>
        </div>
      }
    >
      <p className="ln-missing" role="status" data-flip>
        <AlertTriangle size={18} aria-hidden />
        {'rows' in item || 'people' in item ? t.rowsFail : t.factsFail}
      </p>
      <ul className="ln-rows" aria-hidden data-busy={busy || undefined}>
        {Array.from({ length: Math.min(3, countOf(item)) }, (_, i) => (
          <li key={i} className="ln-pick" data-bone data-flip>
            <i className="ln-hole" data-tick />
            <i className="ln-hole" data-tile />
            <span className="ln-who">
              <i
                className="ln-hole"
                style={{ inlineSize: `${[46, 38, 52][i]}%` }}
              />
              <i
                className="ln-hole"
                style={{ inlineSize: `${[30, 34, 26][i]}%` }}
              />
            </span>
            <i className="ln-hole" style={{ inlineSize: 84 }} />
          </li>
        ))}
      </ul>
    </Frame>
  );
}

/* ------------------------------------------------------- registrations */

function Registration({ item }: { item: Of<'registration'> }) {
  const { t, locale } = useLine();
  const page = usePriorities();
  const picks = usePicks(item);
  const day = useDay();
  const room = heldUp(item, page.items);
  const seat = room && clientSeats(room);
  return (
    <Frame
      foot={
        <Commit
          item={item}
          picks={picks}
          day={day}
          label={t.approve(picks.picked.length)}
        />
      }
    >
      {room && seat ? (
        <MakeRoom room={room} seat={seat} waiting={countOf(item)} />
      ) : null}
      <Missed item={item} />
      <Ask picks={picks} rows={item.rows}>
        {t.askPaid}
      </Ask>
      <Rows rows={item.rows} picks={picks} all={countOf(item)}>
        {(r) => (
          <>
            <span className="ln-face" aria-hidden>
              <bdi>{initialsOf(r.name)}</bdi>
            </span>
            <span className="ln-who">
              <bdi>{r.name}</bdi>
              <span>
                <bdi>{r.detail}</bdi>
              </span>
            </span>
            <span className="ln-end">
              <bdi>{moneyText(r.minor, r.currency, locale)}</bdi>
              <span>{r.days < 1 ? t.justIn : t.waiting(t.waited(r.days))}</span>
            </span>
          </>
        )}
      </Rows>
    </Frame>
  );
}

const steps = (limit: number) => (limit >= 200 ? [50, 100, 250] : [5, 10, 25]);

/** These clients will need seats the workspace does not have, so more can be added right where that shows. */
function MakeRoom({
  room,
  seat,
  waiting,
}: {
  room: Item;
  seat: Seat;
  waiting: number;
}) {
  const { t } = useLine();
  const page = usePriorities();
  const by = steps(seat.limit);
  const enough = by.find((n) => n >= waiting) ?? by.at(-1)!;
  const [add, setAdd] = useState(enough);
  const [busy, setBusy] = useState(false);
  return (
    <section className="ln-room" data-flip>
      <h3>{t.fullFirst(waiting)}</h3>
      <p>{t.fullWhy(seat.limit)}</p>
      <div>
        <Segments
          small
          label={t.seats.clients}
          value={String(add)}
          onChange={(v) => setAdd(Number(v))}
          options={by.map((n) => ({ value: String(n), label: t.addSeats(n) }))}
        />
        <button
          type="button"
          className="ln-go"
          data-busy={busy || undefined}
          onClick={async () => {
            if (busy) return;
            setBusy(true);
            await page.seats?.(room, seat.kind, seat.limit + add);
            setBusy(false);
          }}
        >
          <span>{t.raise(seat.limit + add)}</span>
        </button>
      </div>
    </section>
  );
}

/* -------------------------------------------------------- late payments */

function Overdue({ item }: { item: Of<'overdue'> }) {
  const { t, locale } = useLine();
  const { now } = usePriorities();
  const picks = usePicks(item);
  const day = useDay();
  const all = countOf(item);
  const rows = useMemo(
    () => [...item.rows].sort((a, b) => b.days - a.days),
    [item.rows],
  );
  return (
    <Frame
      foot={
        <Commit
          item={item}
          picks={picks}
          day={day}
          label={t.record(picks.picked.length)}
        />
      }
    >
      <Ledger
        label={
          all > rows.length ? `${t.owed}: ${t.first(rows.length)}` : t.owed
        }
        rows={rows}
        picked={picks.picked}
      />
      <Missed item={item} />
      <Ask picks={picks} rows={rows}>
        {t.askLate}
      </Ask>
      <Rows rows={rows} picks={picks} all={all}>
        {(r) => {
          const due = Date.parse(r.due ?? cairoDay(now - r.days * DAY));
          return (
            <>
              <span className="ln-face" data-square aria-hidden>
                <b>
                  {new Intl.DateTimeFormat('en', {
                    day: 'numeric',
                    timeZone: 'Africa/Cairo',
                  }).format(due)}
                </b>
                <i>
                  {new Intl.DateTimeFormat(tag(locale), {
                    month: 'short',
                    timeZone: 'Africa/Cairo',
                  }).format(due)}
                </i>
              </span>
              <span className="ln-who">
                <bdi>{r.name}</bdi>
                <span>
                  <bdi>{r.detail}</bdi>
                </span>
              </span>
              <span className="ln-end">
                <bdi>{moneyText(r.minor, r.currency, locale)}</bdi>
                {/* Red is kept for what has slipped a whole month: if every row is red, none is. */}
                <span data-old={r.days >= 30 || undefined}>
                  {t.late(r.days)}
                </span>
              </span>
              <span className="sr-only">
                {t.due} {dayText(due, locale)}
              </span>
            </>
          );
        }}
      </Rows>
    </Frame>
  );
}

/* ------------------------------------------------------ full workspaces */

/** One press is one step. Holding keeps going, a little faster with time. */
function useRepeat(run: () => void) {
  const timer = useRef(0);
  const held = useRef(false);
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.button) return;
      held.current = false;
      let gap = 110;
      const again = () => {
        held.current = true;
        latest.current();
        gap = Math.max(36, gap * 0.93);
        timer.current = window.setTimeout(again, gap);
      };
      timer.current = window.setTimeout(again, 380);
      const stop = () => {
        clearTimeout(timer.current);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
        window.removeEventListener('blur', stop);
      };
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
      window.addEventListener('blur', stop);
    },
    onClick: (e: MouseEvent) => {
      if (e.detail === 0 || !held.current) latest.current();
      held.current = false;
    },
  };
}

const UNITS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const MOST = 99_999;
function Capacity({ item }: { item: Of<'capacity'> }) {
  const { t } = useLine();
  const [kind, setKind] = useState(item.seats[0]?.kind);
  const seat = item.seats.find((s) => s.kind === kind) ?? item.seats[0];
  if (!seat) return <RowsFailed item={item} />;
  return (
    <SeatForm key={seat.kind} item={item} seat={seat}>
      {item.seats.length > 1 ? (
        <Segments
          small
          label={t.whichSeats}
          value={seat.kind}
          onChange={setKind}
          options={item.seats.map((s) => ({
            value: s.kind,
            label: t.seats[s.kind],
          }))}
        />
      ) : null}
    </SeatForm>
  );
}
function SeatForm({
  item,
  seat,
  children,
}: {
  item: Of<'capacity'>;
  seat: Seat;
  children: ReactNode;
}) {
  const { t } = useLine();
  const page = usePriorities();
  const id = useId();
  const by = steps(seat.limit);
  const other = seat.kind === 'clients' ? heldUp(item, page.items) : null;
  const held = other ? countOf(other) : 0;
  const [next, setNext] = useState(
    seat.limit + (by.find((n) => n >= held) ?? by[1]!),
  );
  const [busy, setBusy] = useState(false);
  const ok = next > seat.used;
  const step = (n: number) =>
    setNext((x) => Math.min(MOST, Math.max(seat.used + 1, x + n)));
  const less = useRepeat(() => step(-1));
  const more = useRepeat(() => step(1));
  const most = seat.limit + by.at(-1)!;
  const unit = UNITS.find((u) => Math.max(next, most) / u <= 144) ?? 1000;
  const cell = (seats: number) => Math.round(seats / unit);
  const taken = Math.max(1, cell(seat.used));
  const joins = Math.max(taken + (held ? 1 : 0), cell(seat.used + held));
  const all = Math.max(taken, Math.ceil(next / unit));
  /* Room for the largest quick choice is kept from the start, so nothing under the pointer moves while choosing. */
  const room = Math.max(all, Math.ceil(most / unit));
  const free = next - seat.used - held;
  return (
    <Frame
      foot={
        <div className="ln-commit-row" data-flip>
          <span id={`${id}-e`} className="ln-nudge" role="status">
            {ok ? '' : t.tooFew(seat.used)}
          </span>
          {ok ? <Open item={item} /> : null}
          <button
            type="button"
            className="ln-go"
            disabled={!ok}
            data-busy={busy || undefined}
            onClick={async () => {
              if (busy) return;
              setBusy(true);
              await page.seats?.(item, seat.kind, next);
              setBusy(false);
            }}
          >
            <span>{t.raise(next)}</span>
          </button>
        </div>
      }
    >
      {children}
      <Missed item={item} />
      <Ask>{t.askSeats[seat.kind]}</Ask>
      <div className="ln-set" data-flip>
        <div className="ln-stepper">
          <button
            type="button"
            aria-label={t.fewerSeats}
            data-hint={t.fewerSeats}
            disabled={busy || next - 1 <= seat.used}
            {...less}
          >
            <Minus size={18} aria-hidden />
          </button>
          <input
            id={id}
            inputMode="numeric"
            dir="ltr"
            aria-label={t.seats[seat.kind]}
            aria-invalid={!ok || undefined}
            aria-describedby={`${id}-e`}
            value={next}
            disabled={busy}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
              e.preventDefault();
              step((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
            }}
            onChange={(e) =>
              setNext(
                Number(e.target.value.replace(/\D/g, '').slice(0, 5)) || 0,
              )
            }
          />
          <button
            type="button"
            aria-label={t.moreSeats}
            data-hint={t.moreSeats}
            disabled={busy}
            {...more}
          >
            <Plus size={18} aria-hidden />
          </button>
        </div>
        <div className="ln-adds">
          {by.map((n) => (
            <button
              key={n}
              type="button"
              className="ln-add"
              aria-pressed={next === seat.limit + n}
              disabled={busy}
              onClick={() => setNext(seat.limit + n)}
            >
              {t.addSeats(n)}
            </button>
          ))}
        </div>
      </div>
      <div className="ln-seats" aria-hidden data-flip>
        {Array.from({ length: room }, (_, i) => (
          <i
            key={i}
            data-is={
              i < taken
                ? 'taken'
                : i >= all
                  ? 'none'
                  : i < joins
                    ? 'held'
                    : 'open'
            }
            style={
              i >= taken
                ? ({ '--n': Math.min(12, i - taken) } as CSSProperties)
                : undefined
            }
          />
        ))}
      </div>
      <ul className="ln-key" data-flip>
        <li data-is="taken">{t.taken(seat.used)}</li>
        {held ? <li data-is="held">{t.held(held)}</li> : null}
        {free > 0 ? <li data-is="open">{t.open(free)}</li> : null}
        {unit > 1 ? <li>{t.perDot(unit)}</li> : null}
      </ul>
    </Frame>
  );
}

/* ------------------------------------------------------------- payroll */

/** A group's own checkbox: all of it, none of it, or part of it. */
function GroupPick({
  name,
  rows,
  picks,
  off,
}: {
  name: string;
  rows: readonly Row[];
  picks: Picks;
  off: boolean;
}) {
  const n = rows.filter((r) => picks.on.has(r.id)).length;
  const box = useRef<HTMLInputElement>(null);
  const some = n > 0 && n < rows.length;
  useEffect(() => {
    if (box.current) box.current.indeterminate = some;
  }, [some]);
  return (
    <label
      className="ln-pick ln-pick-all"
      data-off={off || undefined}
      data-flip
    >
      <input
        ref={box}
        type="checkbox"
        className="sr-only"
        checked={n === rows.length}
        disabled={off || picks.busy}
        onChange={() => picks.many(rows)}
      />
      <span className="ln-tick" aria-hidden>
        {some ? (
          <Minus size={16} strokeWidth={3} />
        ) : (
          <Check size={16} strokeWidth={3} />
        )}
      </span>
      <span className="ln-who">{name}</span>
      <Sums rows={rows} />
    </label>
  );
}

function Payroll({ item }: { item: Of<'payroll'> }) {
  const { t, locale } = useLine();
  const picks = usePicks(item);
  const [sure, setSure] = useState(false);
  const [back, setBack] = useState(false);
  const month = new Intl.DateTimeFormat(tag(locale), {
    month: 'long',
    timeZone: 'UTC',
  }).format(Date.parse(item.month));
  const stuck = item.stuck ?? [];
  const all = countOf(item) - stuck.length;
  const parts = [
    { name: t.withExtras, slip: true, rows: item.rows.filter((r) => r.extra) },
    { name: t.baseOnly, slip: false, rows: item.rows.filter((r) => !r.extra) },
  ].filter((p) => p.rows.length);
  const n = picks.picked.length;
  return (
    <Frame
      foot={
        sure ? (
          <div
            className="ln-commit-row ln-sure"
            role="group"
            aria-label={t.sure(n)}
            data-flip
          >
            <p className="ln-tally">
              <b>{t.sure(n)}</b>
              <span>
                <Sums rows={picks.picked} /> {t.sureWhy}
              </span>
            </p>
            <button
              type="button"
              autoFocus
              className="ln-second"
              disabled={picks.busy}
              onClick={() => {
                setBack(true);
                setSure(false);
              }}
            >
              {t.back}
            </button>
            <button
              type="button"
              className="ln-go"
              data-busy={picks.busy || undefined}
              onClick={async () => {
                await picks.commit();
                setSure(false);
              }}
            >
              <span>{t.yes}</span>
            </button>
          </div>
        ) : !item.rows.length ? (
          <div className="ln-commit-row" data-flip>
            <OpenButton item={item} />
          </div>
        ) : (
          <Commit
            item={item}
            grab={back}
            picks={{
              ...picks,
              commit: async () => (n ? setSure(true) : picks.setNudge(true)),
            }}
            label={t.approvePay(n)}
          />
        )
      }
    >
      {item.rows.length ? (
        <Ledger
          label={
            all > item.rows.length
              ? `${t.payTotal(month)}: ${t.first(item.rows.length)}`
              : t.payTotal(month)
          }
          rows={item.rows}
          picked={picks.picked}
        />
      ) : null}
      <Missed item={item} />
      {stuck.length ? (
        <p className="ln-note" data-flip>
          <AlertTriangle size={18} aria-hidden />
          <bdi>
            {t.payStuck(
              stuck.map((q) => q.name),
              stuck.some((q) => !q.set),
            )}
          </bdi>
        </p>
      ) : null}
      {parts.map((p) => (
        <section
          key={p.name}
          className="ln-part"
          data-slip={p.slip || undefined}
        >
          <GroupPick name={p.name} rows={p.rows} picks={picks} off={sure} />
          {p.slip ? (
            <div className="ln-cols" aria-hidden data-flip>
              <span>{t.basePay}</span>
              <span>{t.changes}</span>
              <span>{t.toPay}</span>
            </div>
          ) : null}
          <Rows rows={p.rows} picks={picks} off={sure}>
            {(r) => (
              <>
                <span className="ln-who">
                  <bdi>{r.name}</bdi>
                  <span>
                    <bdi>{t.jobs[r.detail] ?? r.detail}</bdi>
                  </span>
                </span>
                {r.extra ? (
                  <Slip row={r} />
                ) : (
                  <span className="ln-pay">
                    <bdi>{moneyText(r.minor, r.currency, locale)}</bdi>
                  </span>
                )}
              </>
            )}
          </Rows>
        </section>
      ))}
      {all > item.rows.length ? (
        <p className="ln-soft" data-flip>
          {t.firstOf(item.rows.length, all)}
        </p>
      ) : null}
    </Frame>
  );
}
/** Base, what was added or taken, and what that leaves: the sum can be checked by eye. */
function Slip({ row }: { row: Row }) {
  const { t, locale } = useLine();
  const change = BigInt(row.extra!);
  const minus = change < 0n;
  const money = (n: bigint) => moneyText(String(n), row.currency, locale);
  return (
    <>
      <span className="ln-slip-base">
        <span className="sr-only">{t.basePay} </span>
        <bdi>{money(BigInt(row.minor) - change)}</bdi>
      </span>
      <span className="ln-slip-by">
        <span className="sr-only">
          {(minus ? t.cut : t.extra)(money(minus ? -change : change))}
        </span>
        <bdi aria-hidden dir="ltr">
          {minus ? '−' : '+'} <bdi>{money(minus ? -change : change)}</bdi>
        </bdi>
      </span>
      <span className="ln-pay">
        <span className="sr-only">{t.toPay} </span>
        <bdi>{money(BigInt(row.minor))}</bdi>
      </span>
    </>
  );
}

/* ------------------------------------------------------- missing rates */

function Rate({ item }: { item: Of<'fx_pending'> }) {
  const { t, locale } = useLine();
  const back = item.lines - item.count;
  return (
    <Frame
      foot={
        <div className="ln-commit-row" data-flip>
          <p className="ln-soft">{t.rateNo}</p>
          <OpenButton item={item} />
        </div>
      }
    >
      <div className="ln-rate-says">
        <h3>
          {t.rateHead(Math.max(1, item.rates))}
          {item.rateDay !== null ? (
            <span>{t.rateFor(dayText(item.rateDay, locale))}</span>
          ) : null}
        </h3>
      </div>
      {item.rates === 1 ? (
        <div className="ln-rate" dir="ltr" aria-hidden>
          <span>1 {item.currency}</span>
          <span>=</span>
          <i />
          <span>EGP</span>
        </div>
      ) : null}
      <p className="ln-says">{t.rateWhat}</p>
      <dl className="ln-facts">
        <div>
          <dt>{t.ratePaid}</dt>
          <dd>{item.count.toLocaleString('en')}</dd>
        </div>
        {back > 0 ? (
          <>
            <div>
              <dt>
                {(item.refunds ?? back) === back ? t.rateBack : t.rateUndone}
              </dt>
              <dd>{back.toLocaleString('en')}</dd>
            </div>
            <div>
              <dt>{item.inReports === item.lines ? t.rateAll : t.rateEvery}</dt>
              <dd>{item.lines.toLocaleString('en')}</dd>
            </div>
          </>
        ) : null}
      </dl>
    </Frame>
  );
}
function OpenButton({ item }: { item: Item }) {
  const { t } = useLine();
  const { hrefOf } = usePriorities();
  return (
    <Link href={hrefOf(item)} className="ln-second">
      <span>{t.goTo[item.kind]}</span>
      <ArrowRight size={16} className="dk-flip" aria-hidden />
    </Link>
  );
}

function Release({ item }: { item: Of<'release'> }) {
  const { t, locale } = useLine();
  const { now } = usePriorities();
  const day = new Intl.DateTimeFormat(tag(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Cairo',
  }).format(item.at);
  return (
    <Frame
      foot={
        <div className="ln-commit-row" data-flip>
          <p className="ln-soft">{t.canEdit}</p>
          <OpenButton item={item} />
        </div>
      }
    >
      <section className="ln-due">
        <h3>{t.goesOut}</h3>
        <p>
          {t.dayAt(dueDay(item.at, now, locale), timeText(item.at, locale))}
        </p>
        <span>{day}</span>
      </section>
    </Frame>
  );
}

/** Each is settled on the client's own page, after the money went back. */
function Smaller({ item }: { item: Of<'smaller'> }) {
  const { t, locale } = useLine();
  return (
    <Frame
      foot={
        <div className="ln-commit-row" data-flip>
          <p className="ln-soft">{t.smallerWhat}</p>
        </div>
      }
    >
      <ul className="ln-people">
        {item.people.map((p) => (
          <li key={p.clientId}>
            <Link
              href={`/clients/${p.clientId}?workspace=${item.ws}&tab=subscription&ask=smaller`}
            >
              <span className="ln-who">
                <bdi>{p.name}</bdi>
                <span>{t.smallerTo(p.from, p.to)}</span>
              </span>
              <span className="ln-soft">
                {dayText(Date.parse(p.on), locale)}
              </span>
              <ArrowRight size={16} className="dk-flip" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {item.n > item.people.length ? (
        <p className="ln-soft" data-flip>
          {t.firstOf(item.people.length, item.n)}
        </p>
      ) : null}
    </Frame>
  );
}

export function Card({ item }: { item: Item }) {
  const page = usePriorities();
  if (page.rowsFailed(item.key)) return <RowsFailed item={item} />;
  const Own = page.plan.Card;
  if (Own) return <Own item={item} />;
  switch (item.kind) {
    case 'registration':
      return <Registration item={item} />;
    case 'overdue':
      return <Overdue item={item} />;
    case 'capacity':
      return <Capacity item={item} />;
    case 'payroll':
      return <Payroll item={item} />;
    case 'smaller':
      return <Smaller item={item} />;
    case 'fx_pending':
      return <Rate item={item} />;
    case 'release':
      return <Release item={item} />;
    default:
      return null;
  }
}
