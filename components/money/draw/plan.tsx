'use client';

/** One client's plan as a length, and the button that closes its sheet: what the sheet and the upgrade share. */
import { X } from 'lucide-react';
import type { CSSProperties } from 'react';
import '../css';
import type { Plan, Step } from '../model';
import { whole, type Words } from '../words';
import { useDesk } from './desk-context';

export function Close({ w }: { w: Words }) {
  const { close } = useDesk();
  return (
    <button
      type="button"
      className="mn-shut"
      aria-label={w.t.close}
      onClick={close}
    >
      <X size={18} strokeWidth={2.3} aria-hidden />
    </button>
  );
}

/** The whole plan as one length: paid is lit, late is red, the rest is only outlined. */
export function Length({
  plan,
  today,
  w,
  now,
  bare,
}: {
  plan: Plan;
  today: string;
  w: Words;
  now?: number;
  /** Only the length; the words stand elsewhere. */
  bare?: boolean;
}) {
  const more = plan.ups.reduce((a, u) => a + u.minor, 0);
  const all = plan.steps.reduce((a, s) => a + s.minor, more);
  const paid = plan.steps.reduce((a, s) => a + (s.paid ? s.minor : 0), more);
  const back = [...plan.steps, ...plan.ups].reduce(
    (a, s) => a + (s.back ?? 0),
    0,
  );
  return (
    <div className="cl-sum">
      <p hidden={bare}>
        <span>{paid === all ? w.t.allPaid : w.t.paidSoFar}</span>
        <b dir="ltr">
          {whole(paid)}
          <small> {plan.cur ?? 'EGP'}</small>
        </b>
        {paid < all ? <em>{w.t.ofAll(whole(all))}</em> : null}
        {back ? <em>{w.t.wentBack(whole(back))}</em> : null}
      </p>
      <div className="cl-bar" aria-hidden>
        {plan.steps.map((s) => (
          <i
            key={s.seq}
            data-is={isOf(s, today)}
            data-now={now === s.seq || undefined}
            style={{ flexGrow: s.minor } as CSSProperties}
          />
        ))}
        {plan.ups.map((u) =>
          u.minor ? (
            <i
              key={u.id}
              data-is="paid"
              style={{ flexGrow: u.minor } as CSSProperties}
            />
          ) : null,
        )}
      </div>
      {bare ? (
        <ol className="cl-parts">
          {plan.steps.map((s) => (
            <li
              key={s.seq}
              data-is={isOf(s, today)}
              style={{ flexGrow: s.minor } as CSSProperties}
            >
              <b dir="ltr">{whole(s.minor)}</b>
              <span>
                {s.paid ? w.t.isPaid : s.due ? w.date(s.due) : w.t.isUndated}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
export const isOf = (s: Step, today: string) =>
  s.paid ? 'paid' : !s.due ? 'undated' : s.due < today ? 'late' : 'next';
export const late = (due: string, today: string) =>
  Math.max(0, Math.round((Date.parse(today) - Date.parse(due)) / 864e5));
