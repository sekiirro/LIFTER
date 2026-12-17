'use client';

/**
 * Time-left chart: one cell per open check-in, stacked in time columns. Cell columns, the diagonal
 * entrance wave and column dimming follow 21st @kedhareswer "Cell Column Trend"
 * (components/vendor/kedhareswer__cell-column-trend).
 */
import type { CSSProperties } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import {
  slotOf,
  SLOTS,
  type BoardRow,
  type Slot,
} from '../../../lib/workforce/checkin-board-model';
import { num, type Tip } from '../../team/bits';
import { cn } from '../../../lib/utils';
import { dayTime, deadlineState, type T } from './format';
import s from './board.module.css';

const MAX = 12; // 3 across, 4 high

export function DeadlineCells({
  rows,
  now,
  locale,
  t,
  tip,
  selectedId,
  activeSlot,
  onSelect,
  onSlot,
}: {
  rows: BoardRow[];
  now: number;
  locale: Locale;
  t: T;
  tip: Tip;
  selectedId: string | null;
  activeSlot: Slot | null;
  onSelect: (id: string) => void;
  onSlot: (slot: Slot) => void;
}) {
  const open = rows
    .filter((row) => slotOf(row, now))
    .sort((a, b) => Date.parse(a.dueAt!) - Date.parse(b.dueAt!));
  const next = open.find((row) => Date.parse(row.dueAt!) >= now);
  const oldest = open.find((row) => Date.parse(row.dueAt!) < now);

  return (
    <section className={cn(s.card, s.chart)} aria-labelledby="ci-chart">
      <header className={s.cardHead}>
        <h2 id="ci-chart">{t('s95.ci.chart')}</h2>
        <span>{t('s95.ci.open', { n: num(open.length, locale) })}</span>
      </header>
      {open.length === 0 ? (
        <p className={s.quiet}>{t('s95.ci.noOpen')}</p>
      ) : (
        <>
          <div className={s.slots}>
            {SLOTS.map((slot, column) => {
              const list = open.filter((row) => slotOf(row, now) === slot);
              const shown = list.length > MAX ? list.slice(0, MAX - 1) : list;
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
                      const state = deadlineState(row, now, t, locale);
                      return (
                        <button
                          key={row.assignmentId}
                          type="button"
                          className={s.cell}
                          data-late={late || undefined}
                          data-selected={
                            row.assignmentId === selectedId || undefined
                          }
                          aria-pressed={row.assignmentId === selectedId}
                          aria-label={`${row.name}, ${state.text}`}
                          style={
                            {
                              '--c': column,
                              '--r': Math.floor(index / 3),
                            } as CSSProperties
                          }
                          onClick={() => onSelect(row.assignmentId)}
                          {...tip.bind({
                            title: row.name,
                            note: `${state.text} · ${t('s95.ci.deadlineAt')} ${dayTime(row.dueAt!, locale)}`,
                          })}
                        />
                      );
                    })}
                    {list.length > shown.length ? (
                      <button
                        type="button"
                        className={s.more}
                        onClick={() => onSlot(slot)}
                      >
                        {t('s95.ci.more', {
                          n: num(list.length - shown.length, locale),
                        })}
                      </button>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className={s.slotLabel}
                    aria-pressed={activeSlot === slot}
                    disabled={list.length === 0}
                    onClick={() => onSlot(slot)}
                  >
                    <b>{num(list.length, locale)}</b>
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
              const item = row as BoardRow | undefined;
              if (!item) return null;
              return (
                <div key={label as string}>
                  <dt>{label as string}</dt>
                  <dd>
                    <button
                      type="button"
                      onClick={() => onSelect(item.assignmentId)}
                    >
                      <bdi>{item.name}</bdi>
                    </button>
                    <span>{deadlineState(item, now, t, locale).text}</span>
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
