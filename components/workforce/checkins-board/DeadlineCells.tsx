'use client';

/**
 * Time-left chart: one cell per open check-in, stacked in time columns. Cell columns, the diagonal
 * entrance wave and column dimming follow 21st @kedhareswer "Cell Column Trend"
 * (components/vendor/kedhareswer__cell-column-trend).
 */
import type { CSSProperties } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import {
  SLOTS,
  type BoardRow,
  type Slot,
} from '../../../lib/workforce/checkin-board-model';
import { dueOf, type Cell } from '../../../lib/trainer-portal/review-board';
import { num, type Tip } from '../../team/bits';
import { cn } from '../../../lib/utils';
import { dayTime, deadlineState, type T } from './format';
import s from './board.module.css';

const MAX = 12; // 3 across, 4 high; the database sends no more than these of a column
const timeOf = (c: Cell, now: number, t: T, locale: Locale) =>
  deadlineState(
    {
      submittedAt: c.submittedAt,
      dueAt: dueOf(c),
      reviewedAt: null,
      rejected: null,
    } as BoardRow,
    now,
    t,
    locale,
  );

export function DeadlineCells({
  counts,
  cells,
  open: openText,
  mine,
  now,
  locale,
  t,
  tip,
  selectedId,
  activeSlot,
  onSelect,
  onSlot,
}: {
  counts: Record<Slot, number>;
  /** The first of every column, by deadline. */
  cells: Cell[];
  /** "{n} open", with whose they are. */
  open: (n: string) => string;
  /** The word on an own client, where the others are shown as well. */
  mine: string | null;
  now: number;
  locale: Locale;
  t: T;
  tip: Tip;
  selectedId: string | null;
  activeSlot: Slot | null;
  onSelect: (id: string) => void;
  onSlot: (slot: Slot) => void;
}) {
  const open = SLOTS.reduce((n, slot) => n + counts[slot], 0);
  const next = cells.find((c) => Date.parse(dueOf(c)!) >= now);
  const oldest = cells.find((c) => Date.parse(dueOf(c)!) < now);

  return (
    <section className={cn(s.card, s.chart)} aria-labelledby="ci-chart">
      <header className={s.cardHead}>
        <h2 id="ci-chart">{t('s95.ci.chart')}</h2>
        <span>{openText(num(open, locale))}</span>
      </header>
      {open === 0 ? (
        <p className={s.quiet}>{t('s95.ci.noOpen')}</p>
      ) : (
        <>
          <div className={s.slots}>
            {SLOTS.map((slot, column) => {
              const list = cells.filter((c) => c.slot === slot);
              const n = counts[slot];
              const shown = n > MAX ? list.slice(0, MAX - 1) : list;
              const late = column < 3;
              return (
                <div
                  key={slot}
                  className={cn(
                    s.slot,
                    late && s.slotLate,
                    column === 3 && s.slotNow,
                  )}
                  data-active={activeSlot === slot || undefined}
                >
                  <div className={s.cells}>
                    {shown.map((row, index) => {
                      const { text } = timeOf(row, now, t, locale);
                      const name =
                        mine && row.mine ? `${row.name} · ${mine}` : row.name;
                      return (
                        <button
                          key={row.id}
                          type="button"
                          className={s.cell}
                          data-late={late || undefined}
                          data-selected={row.id === selectedId || undefined}
                          aria-pressed={row.id === selectedId}
                          aria-label={`${name}, ${text}`}
                          style={
                            {
                              '--c': column,
                              '--r': Math.floor(index / 3),
                            } as CSSProperties
                          }
                          onClick={() => onSelect(row.id)}
                          {...tip.bind({
                            title: name,
                            note: `${text} · ${t('s95.ci.deadlineAt')} ${dayTime(dueOf(row)!, locale)}`,
                          })}
                        />
                      );
                    })}
                    {n > shown.length ? (
                      <button
                        type="button"
                        className={s.more}
                        aria-label={t('s95.ci.more', {
                          n: num(n - shown.length, locale),
                        })}
                        onClick={() => onSlot(slot)}
                      >
                        {/* Two cells wide: from a thousand on, only the sign; the total stands under the column. */}
                        {n - shown.length < 1000
                          ? t('s95.ci.more', {
                              n: num(n - shown.length, locale),
                            })
                          : '+'}
                      </button>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className={s.slotLabel}
                    aria-pressed={activeSlot === slot}
                    disabled={n === 0}
                    onClick={() => onSlot(slot)}
                  >
                    <b>{num(n, locale)}</b>
                    <span>{t(`s95.ci.s.${slot}`)}</span>
                  </button>
                </div>
              );
            })}
          </div>
          <dl className={s.callouts} title={t('s95.ci.uneven')}>
            {[
              [t('s95.ci.next'), next],
              [t('s95.ci.oldest'), oldest],
            ].map(([label, row]) => {
              const item = row as Cell | undefined;
              if (!item) return null;
              return (
                <div key={label as string}>
                  <dt>{label as string}</dt>
                  <dd>
                    <button type="button" onClick={() => onSelect(item.id)}>
                      <bdi>{item.name}</bdi>
                    </button>
                    <span>{timeOf(item, now, t, locale).text}</span>
                  </dd>
                </div>
              );
            })}
          </dl>
          <p className="sr-only">{t('s95.ci.uneven')}</p>
        </>
      )}
    </section>
  );
}
