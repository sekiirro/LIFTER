'use client';

import Link from 'next/link';
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  dataOf,
  type DueData,
  type DueDay,
  type DueItem,
} from '../../../../lib/platform-owner/command-center-overview';
import {
  amount,
  Amounts,
  Count,
  day,
  useAxis,
  useOverview,
} from '../command/shared';
import { DateRail, isKnown } from './instruments';
import { Badge, css, ReadsContext, useLate, useNext } from './parts';

/** Today and tomorrow by name, later days by weekday. */
function useDayName(data: DueData) {
  const { t, locale } = useOverview();
  const { n } = useNext();
  return (date: string) =>
    date === data.days[0]?.date
      ? t.today
      : date === data.days[1]?.date
        ? n.tomorrow
        : day(date, locale, { weekday: 'long' });
}

/** A date as a leaf: the number is what people look for, so it is the large part. */
function Leaf({ date, today }: { date: string; today: boolean }) {
  const { locale } = useOverview();
  return (
    <span className="ccn-leaf" data-today={today || undefined} aria-hidden>
      <b className="tabular-nums">{day(date, locale, { day: 'numeric' })}</b>
      <small>{day(date, locale, { month: 'short' })}</small>
    </span>
  );
}

/** Says where the loaded days stop, so an unread day is never taken for an empty one. */
export function CutOff() {
  const { t, locale } = useOverview();
  const { scope } = useNext();
  const through = dataOf(scope.due)?.loadedThrough;
  if (!through) return null;
  return (
    <p className="ccn-quiet">
      {t.cutOff(day(through, locale, { day: 'numeric', month: 'long' }))}
    </p>
  );
}

/** What is already late, beside what is still to come. */
export function LateTotal() {
  const { href } = useOverview();
  const { n, scope } = useNext();
  const data = dataOf(scope.due);
  if (!data || data.overdue.count === 0) return null;
  return (
    <Link
      href={href('/payments?status=overdue')}
      data-late=""
      data-tour="po-attention-overdue"
    >
      <strong>
        <Count value={data.overdue.count} />
      </strong>
      <span>{n.latePayments(data.overdue.count)}</span>
      <Amounts rows={data.overdue.totals} />
    </Link>
  );
}

const SHOWN = 5;
/**
 * The next days that have something on them, one row a day. Choosing a date starts the list there and
 * keeps that date even when nothing falls on it. The room for the rows never changes.
 */
export function Agenda({ data, from }: { data: DueData; from: number | null }) {
  const { t, locale } = useOverview();
  const { n, open } = useNext();
  const name = useDayName(data);
  const rows = data.days
    .filter((d, i) => (from === null ? d.count : i >= from))
    .filter((d) => d.count || d.date === data.days[from ?? -1]?.date)
    .slice(0, SHOWN);
  const full = Math.min(SHOWN, data.days.filter((d) => d.count).length);
  return (
    <ul
      className="ccn-agenda"
      aria-live="polite"
      style={css({ '--rows': full })}
    >
      {rows.map((d) => {
        const more = d.count - 1;
        return (
          <li key={d.date}>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => open({ on: 'due', day: d.date })}
            >
              <Leaf date={d.date} today={d.date === data.days[0]!.date} />
              <span>
                <strong>
                  {name(d.date)}
                  <span className="ccn-vh">
                    {' '}
                    {day(d.date, locale, { day: 'numeric', month: 'long' })}
                  </span>
                </strong>
                <small>
                  {d.items.length ? (
                    <>
                      <bdi>{d.items[0]!.clientName}</bdi>{' '}
                      {more > 0 ? <bdi dir="ltr">+{more}</bdi> : null}
                    </>
                  ) : d.count ? (
                    n.payments(d.count)
                  ) : isKnown(data, d.date) ? (
                    t.dueNoneDay
                  ) : (
                    n.unknown
                  )}
                </small>
              </span>
              <Amounts rows={d.totals} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* ---- the focused view ---------------------------------------------------------------------------- */

/**
 * The late payments as their own surface. The days behind today are drawn back to the oldest one; how
 * the others spread over those days is not known here, so nothing is drawn for them.
 */
function Late({ data }: { data: DueData }) {
  const { t, locale, href } = useOverview();
  const { n } = useNext();
  const { count, totals, oldestDays } = data.overdue;
  if (!count) return null;
  const DAYS = 30;
  const back = oldestDays === null ? 0 : Math.min(DAYS, oldestDays);
  return (
    <section className="ccn-latebox">
      <div>
        <p>
          <strong>
            <Count value={count} />
          </strong>
          <span>{n.latePayments(count)}</span>
        </p>
        <Link href={href('/payments?status=overdue')} className="ccn-btn">
          {t.verb.overdue}
        </Link>
      </div>
      {oldestDays === null ? null : (
        <div className="ccn-latescale" style={css({ '--back': back / DAYS })}>
          <span dir="ltr" aria-hidden>
            {Array.from({ length: DAYS }, (_, i) => (
              <i key={i} data-on={DAYS - i <= back || undefined} />
            ))}
          </span>
          <p>
            <span>{n.oldestLate(oldestDays)}</span>
            <span aria-hidden>{t.today}</span>
          </p>
        </div>
      )}
      <ul>
        {totals.map((row) => (
          <li key={row.currency}>
            <bdi dir="ltr" className="tabular-nums">
              {amount(row.amountMinor, row.currency, locale)}
            </bdi>
            <small>{n.payments(row.count)}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Payment({ item }: { item: DueItem }) {
  const { locale } = useOverview();
  const { names, model } = useNext();
  const space =
    names.get(item.workspaceId) ??
    model.workspaces.find((ws) => ws.id === item.workspaceId);
  return (
    <li>
      {space ? <Badge row={space} /> : null}
      <span>
        <bdi>{item.clientName}</bdi>
        <small>
          <bdi>{item.workspaceName}</bdi>
        </small>
      </span>
      <bdi dir="ltr" className="tabular-nums">
        {amount(item.amountMinor, item.currency, locale)}
      </bdi>
    </li>
  );
}

function DayGroup({ d, data }: { d: DueDay; data: DueData }) {
  const { t, locale } = useOverview();
  const { n } = useNext();
  const reads = useContext(ReadsContext);
  const box = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  const name = useDayName(data);
  const SHOW = 8;
  const today = d.date === data.days[0]!.date;
  const want = Math.min(SHOW, d.count);
  // Only the first payments come with the page. A day further on is read as it comes near.
  const short = d.items.length < want && Boolean(reads.day);
  useEffect(() => {
    if (!short || !box.current) return;
    const eye = new IntersectionObserver(
      (seen) => {
        if (!seen.some((entry) => entry.isIntersecting)) return;
        setNear(true);
        eye.disconnect();
      },
      { rootMargin: '300px' },
    );
    eye.observe(box.current);
    return () => eye.disconnect();
  }, [short]);
  const late = useLate(short && near ? () => reads.day!(d.date) : null);
  const items = late.data ?? d.items;
  return (
    <section
      ref={box}
      className="ccn-daygroup"
      data-date={d.date}
      aria-label={day(d.date, locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })}
    >
      <header>
        <Leaf date={d.date} today={today} />
        <h3>
          {name(d.date)}
          <small>
            {n.payments(d.count)}
            {isKnown(data, d.date) ? '' : '+'}
          </small>
        </h3>
        <Amounts rows={d.totals} />
      </header>
      <ul>
        {items.slice(0, SHOW).map((item) => (
          <Payment key={item.id} item={item} />
        ))}
        {short && !late.data && !late.failed
          ? Array.from({ length: want - items.length }, (_, i) => (
              <li key={i} className="ccn-wait" aria-hidden>
                <span className="ccn-bone" />
              </li>
            ))
          : null}
      </ul>
      {late.failed ? (
        <div className="ccn-retry" role="status">
          <p className="ccn-quiet">{t.failed.due}</p>
          <button type="button" className="ccn-btn" onClick={late.again}>
            {t.retry}
          </button>
        </div>
      ) : d.count > Math.min(SHOW, short ? want : items.length) ? (
        <p className="ccn-quiet">
          {n.dayMore(d.count - Math.min(SHOW, short ? want : items.length))}
        </p>
      ) : null}
    </section>
  );
}

/**
 * Two weeks as a place to move through. The dates stay in reach at the top: pressing one goes to it, and
 * scrolling moves the mark along the dates.
 */
export function DueView({ start }: { start?: string }) {
  const { t, locale } = useOverview();
  const { n, scope } = useNext();
  const data = dataOf(scope.due)!;
  const root = useRef<HTMLDivElement>(null);
  const led = useRef(false);
  const full = useMemo(() => data.days.filter((d) => d.count > 0), [data]);
  const go = (step: number, smooth = true) => {
    const list = root.current;
    const pane = list?.closest('.ccn-sheet-body');
    if (!list || !pane) return;
    // A day with nothing on it leads to the next day that has something.
    const date = data.days[step]?.date ?? '';
    const target =
      full.find((d) => d.date >= date)?.date ?? full.at(-1)?.date ?? '';
    const group = list.querySelector<HTMLElement>(`[data-date="${target}"]`);
    const rail = list.querySelector<HTMLElement>('.ccn-railbar');
    if (!group || !rail) return;
    // While the panel arrives the list is still on its way up, so that distance is taken off.
    const [, rise = '0'] = getComputedStyle(
      group.parentElement!,
    ).translate.split(' ');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    led.current = true;
    pane.scrollTo({
      top:
        pane.scrollTop +
        group.getBoundingClientRect().top -
        pane.getBoundingClientRect().top -
        rail.offsetHeight -
        8 -
        (parseFloat(rise) || 0),
      behavior: smooth && !still ? 'smooth' : 'instant',
    });
  };
  const axis = useAxis(data.days.length, 0, go);
  const { follow } = axis;

  useLayoutEffect(() => {
    const step = data.days.findIndex((d) => d.date === start);
    if (step < 0) return;
    follow(step);
    go(step, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when it opens on a date
  }, [start]);

  useEffect(() => {
    const list = root.current;
    const pane = list?.closest('.ccn-sheet-body');
    if (!list || !pane) return;
    const read = () => {
      // While the list is on its way to a chosen date, the date stays as chosen.
      if (led.current) return;
      const rail = list.querySelector<HTMLElement>('.ccn-railbar');
      const line =
        pane.getBoundingClientRect().top + (rail?.offsetHeight ?? 0) + 24;
      const groups = [...list.querySelectorAll<HTMLElement>('[data-date]')];
      const end = pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 2;
      const now = end
        ? groups.at(-1)
        : groups.findLast((g) => g.getBoundingClientRect().top <= line);
      const step = data.days.findIndex((d) => d.date === now?.dataset.date);
      follow(step < 0 ? null : step);
    };
    const free = () => {
      led.current = false;
    };
    pane.addEventListener('scroll', read, { passive: true });
    pane.addEventListener('scrollend', free);
    pane.addEventListener('wheel', free, { passive: true });
    pane.addEventListener('touchmove', free, { passive: true });
    return () => {
      pane.removeEventListener('scroll', read);
      pane.removeEventListener('scrollend', free);
      pane.removeEventListener('wheel', free);
      pane.removeEventListener('touchmove', free);
    };
  }, [data, follow]);

  return (
    <div ref={root} className="ccn-duesheet">
      <Late data={data} />
      <section className="ccn-coming">
        <p>
          <strong>
            <Count value={data.upcoming.count} />
          </strong>
          <span>{n.dueCount(data.upcoming.count)}</span>
        </p>
        <ul>
          {data.upcoming.totals.map((row) => (
            <li key={row.currency}>
              <bdi dir="ltr" className="tabular-nums">
                {amount(row.amountMinor, row.currency, locale)}
              </bdi>
              <small>{n.payments(row.count)}</small>
            </li>
          ))}
        </ul>
      </section>
      {full.length ? (
        <>
          <div className="ccn-railbar" role="group" aria-label={n.goTo}>
            <DateRail data={data} axis={axis} />
          </div>
          <div className="ccn-daygroups">
            {full.map((d) => (
              <DayGroup key={d.date} d={d} data={data} />
            ))}
          </div>
        </>
      ) : (
        <p className="ccn-quiet">{t.dueNoneDay}</p>
      )}
      <CutOff />
    </div>
  );
}
