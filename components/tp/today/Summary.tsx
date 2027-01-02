'use client';

/**
 * Four figures, each standing on its own charge. One cell is one task, so the row is the day counted and not a drawing of
 * it: finishing something takes a cell away on one side and lights one on the other. When there are more tasks than cells
 * can show, the four become gauges on one scale. Each figure is also the way into its people.
 */
import NumberFlow from '@number-flow/react';
import { memo, useState, type CSSProperties } from 'react';
import { useLooked, useToday, useWords } from './ctx';
import { bandOf, sum, type Figure } from './model';
import { clock, gap, kindMany, long, num } from './words';

const ORDER: Figure[] = ['late', 'today', 'later', 'done'];
/* A cell stays wide enough to be counted. */
const CELLS = 40;

const Cell = memo(function Cell({
  who,
  nth,
  p,
}: {
  who?: string;
  nth: number;
  /** How far along its own charge, 0 to 1. */
  p: number;
}) {
  const here = useLooked((x) => !!who && x === who);
  return (
    <i
      data-here={here || undefined}
      style={{ '--i': nth, '--p': p } as CSSProperties}
    />
  );
});

export const Summary = memo(function Summary({
  filter,
  onFilter,
}: {
  filter: Figure | null;
  onFilter: (f: Figure | null) => void;
}) {
  const { day, l } = useToday();
  const w = useWords();
  const [over, setOver] = useState<Figure | null>(null);
  /* Food has no deadline, so a list of food that could not be read leaves only "later" short. */
  const short = (f: Figure) =>
    f !== 'done' &&
    (day.failed.includes('plan') ||
      (f === 'later' && day.failed.includes('food')));
  const n = (f: Figure) => sum(day.totals[f]);
  const all = ORDER.reduce((a, f) => a + n(f), 0);
  const cells = all <= CELLS;
  /* Whose task each cell is, in the order of the line; so looking at a person lights their cell. */
  const its = (f: Figure) =>
    f === 'done'
      ? [...day.finished].sort((a, b) => a.at - b.at).map((x) => x.who)
      : day.items
          .filter((i) => bandOf(i, day.now) === f)
          .sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity))
          .map((i) => i.who);
  const dues = (f: Figure) =>
    day.items
      .filter((i) => i.due !== null && bandOf(i, day.now) === f)
      .map((i) => i.due!);
  /* Said only when somebody asks, by pointing or by focus. */
  const kinds = (f: Figure) =>
    (['checkin', 'plan', 'food'] as const)
      .filter((k) => day.totals[f][k])
      .map((k) => `${num(day.totals[f][k])} ${kindMany(k, l)}`)
      .join(' · ');
  const edge = (f: Figure) => {
    if (short(f)) return w('atLeast');
    if (f === 'done')
      return day.finished.length
        ? `${w('last')} ${clock(Math.max(...day.finished.map((x) => x.at)))}`
        : '';
    if (f === 'later')
      return day.totals.later.food
        ? l === 'ar'
          ? `${num(day.totals.later.food)} ${w('ofThem')} ${w('noDue')}`
          : `${num(day.totals.later.food)} ${w('noDue')}`
        : '';
    const own = dues(f);
    if (!own.length) return '';
    return f === 'late'
      ? `${w('oldest')} ${long(gap(day.cal, Math.min(...own), day.now), l)}`
      : `${w('next')} ${clock(Math.min(...own))}`;
  };
  let nth = 0;
  return (
    <div
      className="tdy-sum"
      data-tour="tp-today-filter"
      data-lit={over ?? filter ?? undefined}
      data-part={filter ?? undefined}
      data-gauge={!cells || undefined}
      role="group"
      aria-label={w('title')}
      onPointerLeave={() => setOver(null)}
    >
      {ORDER.map((f) => {
        const lost =
          f === 'done'
            ? day.failed.includes('done')
            : day.failed.includes('checkin');
        const count = n(f);
        const whose = cells && !lost ? its(f) : [];
        return (
          <button
            key={f}
            type="button"
            className="tdy-fig"
            data-k={f}
            data-zero={count === 0 || undefined}
            data-lost={lost || undefined}
            aria-pressed={filter === f}
            aria-label={
              lost
                ? `${w(f)}: ${w('unknown')}`
                : `${num(count)} ${w(f)}. ${[kinds(f), edge(f)].filter(Boolean).join('. ')}`
            }
            disabled={lost || count === 0}
            style={{ '--n': lost ? 1 : count } as CSSProperties}
            onPointerEnter={(e) => e.pointerType === 'mouse' && setOver(f)}
            onFocus={(e) =>
              e.currentTarget.matches(':focus-visible') && setOver(f)
            }
            onBlur={() => setOver(null)}
            onClick={() => {
              setOver(null);
              onFilter(filter === f ? null : f);
            }}
          >
            <span className="tdy-read">
              {lost ? (
                <span className="tdy-n">{l === 'ar' ? '؟' : '?'}</span>
              ) : (
                <NumberFlow
                  className="tdy-n"
                  value={count}
                  locales="en-US"
                  willChange
                />
              )}
              <b>{w(f === 'today' ? 'todayS' : f)}</b>
              {short(f) && !lost ? <small>{w('atLeast')}</small> : null}
            </span>
            {cells ? (
              <span className="tdy-charge" aria-hidden>
                {lost || !count ? (
                  <i data-none />
                ) : (
                  Array.from({ length: count }, (_, k) => (
                    <Cell
                      key={k}
                      who={whose[k]}
                      nth={nth++}
                      p={(k + 1) / count}
                    />
                  ))
                )}
              </span>
            ) : (
              <span className="tdy-charge" aria-hidden>
                {count ? (
                  <i style={{ '--share': count / all } as CSSProperties} />
                ) : null}
              </span>
            )}
            {lost || !count ? null : (
              <span
                className="tdy-more"
                aria-hidden
                data-on={over === f || undefined}
              >
                <b>{kinds(f)}</b>
                {edge(f) ? <span>{edge(f)}</span> : null}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
});
