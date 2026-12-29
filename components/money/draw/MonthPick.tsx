'use client';

/** Another month: a year of them, each as long as what it collected, on one scale. */
import { ChevronDown } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { Panel } from '../../po/deck/shared';
import { useBook } from '../book';
import type { Money } from '../model';
import { whole, type Words } from '../words';

export function MonthPick({
  w,
  money,
  label,
  go,
}: {
  w: Words;
  money: Money;
  label: string;
  go: (m: string) => void;
}) {
  const { t, monthName } = w;
  const { months } = useBook();
  const [open, setOpen] = useState(false);
  const top = Math.max(1, ...Object.values(money.totals ?? {}));
  const years = [...new Set(money.months.map((m) => m.slice(0, 4)))];
  return (
    <Panel
      open={open}
      onOpenChange={(on) => {
        if (on) months?.ask();
        setOpen(on);
      }}
      align="start"
      label={t.pickMonth}
      className="mn-pop"
      trigger={
        <button type="button" className="mn-pickm">
          <span aria-live="polite">{label}</span>
          <ChevronDown size={15} strokeWidth={2.4} aria-hidden />
        </button>
      }
    >
      <div className="mn mn-months" lang={w.locale}>
        {months?.failed ? (
          <p className="mn-nomonths" role="alert">
            {t.noMonths}
            <button type="button" className="mn-chip" onClick={months.ask}>
              {t.retry}
            </button>
          </p>
        ) : null}
        {years.map((y) => (
          <section key={y}>
            <h3>{y}</h3>
            <ul>
              {money.months
                .filter((m) => m.startsWith(y))
                .map((m) => (
                  <li key={m}>
                    <button
                      type="button"
                      aria-current={m === money.month.month || undefined}
                      style={
                        {
                          '--v': Math.max(0, money.totals?.[m] ?? 0) / top,
                        } as CSSProperties
                      }
                      onClick={() => {
                        setOpen(false);
                        go(m);
                      }}
                    >
                      <span>{monthName(m)}</span>
                      <i aria-hidden />
                      {money.totals ? (
                        <b dir="ltr">{whole(money.totals[m] ?? 0)}</b>
                      ) : (
                        <b className="mn-wait" aria-hidden />
                      )}
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </Panel>
  );
}
