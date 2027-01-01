'use client';

/** What one point is worth for this person, from which month on. A month whose points are in a paid salary keeps the value it had. */
import { useId, useRef, useState } from 'react';
import {
  shiftMonth,
  valueIn,
  type Person,
  type PersonPoints,
} from '../../../lib/platform-owner/people';
import { useTeam } from './store';
import { moreFor, monthName } from './words';

export function ValueOfPoint({
  p,
  data,
  at,
  onDone,
}: {
  p: Person;
  data: PersonPoints;
  /** The month that was being looked at. */ at: string;
  onDone: () => void;
}) {
  const { t, locale, points } = useTeam();
  const m = moreFor(locale),
    id = useId(),
    box = useRef<HTMLInputElement>(null);
  /* Months whose salary is not approved yet can still be given a value; the server says where that starts. */
  const sameMonth = data.months.at(-1)?.pay.salary === data.now;
  const months = [-1, 0, 1]
    .map((by) => shiftMonth(data.now, by))
    .filter((x) => !data.valueFrom || x >= data.valueFrom);
  const [from, setFrom] = useState(
    months.includes(at) ? at : (months[0] ?? data.now),
  );
  const now = valueIn(data.values, from),
    cur = data.currency ?? now?.currency ?? p.pay?.currency ?? 'EGP';
  const [text, setText] = useState(now ? String(now.minor / 100) : ''),
    [miss, setMiss] = useState(false),
    [busy, setBusy] = useState(false);
  const minor = /^\d{1,8}(\.\d{1,2})?$/.test(text.trim())
    ? Math.round(Number(text) * 100)
    : null;
  const send = (x: number) => {
    if (busy) return;
    setBusy(true);
    void points
      .value(p, { month: from, minor: x, currency: cur })
      .then((ok) => {
        setBusy(false);
        if (ok) onDone();
      });
  };
  return (
    <form
      className="ptr-po-vals"
      onSubmit={(e) => {
        e.preventDefault();
        if (!minor) {
          setMiss(true);
          box.current?.focus();
          return;
        }
        if (minor === now?.minor && now.currency === cur) return onDone();
        send(minor);
      }}
    >
      <h2>{m.valueTitle}</h2>
      <label className="ptr-pn-amount ptr-po-vals-n">
        <input
          ref={box}
          autoFocus
          inputMode="decimal"
          dir="ltr"
          placeholder="0"
          value={text}
          aria-label={m.valueTitle}
          aria-invalid={miss || undefined}
          aria-describedby={miss ? id : undefined}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setText(e.target.value.replace(',', '.').replace(/[^\d.]/g, ''));
            setMiss(false);
          }}
        />
        <i>{cur}</i>
      </label>
      {miss ? (
        <p id={id} className="ptr-tm-err" role="alert">
          {m.valueNeed}
        </p>
      ) : null}
      <fieldset>
        <legend>{m.valueFrom}</legend>
        <div
          className="ptr-po-chips"
          role="radiogroup"
          aria-label={m.valueFrom}
        >
          {months.map((x) => (
            <button
              key={x}
              type="button"
              role="radio"
              aria-checked={x === from}
              onClick={() => {
                setFrom(x);
                const v = valueIn(data.values, x);
                setText(v ? String(v.minor / 100) : text);
              }}
            >
              {monthName(x, locale)}
            </button>
          ))}
        </div>
      </fieldset>
      <p className="ptr-po-vals-help">
        {sameMonth ? m.valueHelpSame : m.valueHelp}
        {data.valueFrom ? ` ${m.valueStays}` : ''}
      </p>
      <div className="ptr-po-act">
        <button
          type="submit"
          className="ptr-tm-btn"
          data-main
          aria-disabled={busy || undefined}
        >
          {m.valueSave}
        </button>
        {now ? (
          <button
            type="button"
            className="ptr-tm-btn"
            data-quiet
            aria-disabled={busy || undefined}
            onClick={() => send(0)}
          >
            {m.valueNone}
          </button>
        ) : (
          <button
            type="button"
            className="ptr-tm-btn"
            data-quiet
            onClick={onDone}
          >
            {t.cancel}
          </button>
        )}
      </div>
    </form>
  );
}
