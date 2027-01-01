'use client';

/** Digits that turn, a press that is held, and the file for the accountant. */
import { useReducedMotion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTwice } from '../approvals/twice';
import {
  round,
  type Cur,
  type Payment,
  type Refund,
  pointsMonthOf,
} from './model';
import { pts } from './parts';
import { useFin } from './store';

/** Digits that turn like a counter. Counted from the end, so ones stay ones. */
export function Roll({ children }: { children: string }) {
  const chars = [...children];
  return (
    <span className="fn-roll" dir="ltr">
      <span className="sr-only">{children}</span>
      {chars.map((c, i) => {
        const place = chars.length - i;
        return /\d/.test(c) ? (
          <span key={`d${place}`} className="fn-digit" aria-hidden>
            <span
              style={{
                transform: `translateY(${Number(c) * -10}%)`,
                transitionDelay: `${Math.min(i, 6) * 10}ms`,
              }}
            >
              {'0123456789'.split('').map((d) => (
                <i key={d}>{d}</i>
              ))}
            </span>
          </span>
        ) : (
          <span key={`c${place}-${c}`} aria-hidden>
            {c}
          </span>
        );
      })}
    </span>
  );
}
const AR = { EGP: 'جنيه', USD: 'دولار', SAR: 'ريال' },
  arUnit = (c: Cur = 'EGP') => AR[c],
  enUnit = (c: Cur = 'EGP'): string => c;
export const useUnit = () => (useFin().locale === 'ar' ? arUnit : enUnit);

const HOLD = 1200,
  SLOP = 18,
  APART = 450;
type Phase = 'rest' | 'holding' | 'armed' | 'sent';
/**
 * Hold to confirm, with the feel of the approvals page: the fill is counted in drawn frames, letting go drains it, and two
 * separate presses do the same for anyone who cannot hold. `onFill` lets the picture answer while the button is held.
 */
type HoldOptions = {
  ready?: boolean;
  onFill?: (p: number) => void;
  onConfirm: () => Promise<boolean>;
};
/** The press itself, without a look, so a number can be held just as well as a button. */
export function useHold({ ready = true, onFill, onConfirm }: HoldOptions) {
  const { rtl } = useFin();
  const still = !!useReducedMotion();
  const [twice, setTwice] = useTwice();
  const [phase, setPhase] = useState<Phase>('rest');
  const [early, setEarly] = useState(false),
    [failed, setFailed] = useState(false);
  const now = useRef<Phase>('rest'),
    at = useRef(0),
    raf = useRef(0),
    pressed = useRef(0),
    ghost = useRef(false);
  const fill = useRef<HTMLSpanElement>(null),
    button = useRef<HTMLButtonElement>(null);
  const latest = useRef({ onConfirm, onFill, ready });
  useLayoutEffect(() => {
    latest.current = { onConfirm, onFill, ready };
  });
  const go = useCallback((p: Phase) => {
    now.current = p;
    setPhase(p);
  }, []);
  const send = useCallback(() => {
    if (now.current === 'sent') return;
    go('sent');
    setEarly(false);
    navigator.vibrate?.(14);
    setFailed(false);
    void latest.current.onConfirm().then((ok) => {
      if (button.current) {
        go('rest');
        setFailed(!ok);
      }
    });
  }, [go]);
  useLayoutEffect(() => {
    if (raf.current) return;
    let last = performance.now();
    const step = (time: number) => {
      const dt = Math.min(50, Math.max(0, time - last));
      last = time;
      const p = now.current;
      if (p === 'holding') at.current = Math.min(1, at.current + dt / HOLD);
      else {
        const to = p === 'sent' ? 1 : p === 'armed' ? 0.5 : 0;
        at.current += (to - at.current) * (1 - Math.exp(-dt / 62));
        if (Math.abs(to - at.current) < 0.004) at.current = to;
      }
      const el = fill.current;
      if (el) {
        if (still) {
          el.style.opacity = String(at.current);
          el.style.transform = 'none';
        } else {
          el.style.opacity = at.current ? '1' : '0';
          el.style.transform = `translateX(${(at.current - 1) * (rtl ? -101 : 101)}%)`;
        }
      }
      latest.current.onFill?.(at.current);
      if (p === 'holding' && at.current >= 1) send();
      const idle =
        now.current === 'rest'
          ? !at.current
          : now.current === 'armed'
            ? at.current === 0.5
            : now.current === 'sent' && at.current === 1;
      raf.current = idle ? 0 : requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, [phase, rtl, send, still]);
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      latest.current.onFill?.(0);
    },
    [],
  );
  const start = () => {
    if (latest.current.ready && now.current === 'rest') {
      setEarly(false);
      go('holding');
    }
  };
  const stop = useCallback(() => {
    if (now.current === 'holding') {
      go('rest');
      setEarly(true);
    }
  }, [go]);
  const press = () => {
    if (!latest.current.ready || now.current === 'sent') return;
    const n = performance.now();
    if (now.current !== 'armed') {
      pressed.current = n;
      go('armed');
    } else if (n - pressed.current > APART) send();
  };
  useEffect(() => {
    if (phase !== 'armed' && phase !== 'holding') return;
    const off = (e: Event) => {
      if (
        e instanceof KeyboardEvent
          ? e.key === 'Escape'
          : !button.current?.contains(e.target as Node)
      ) {
        if (e instanceof KeyboardEvent) e.stopImmediatePropagation();
        if (now.current === 'armed') go('rest');
        stop();
      }
    };
    const blur = () => {
      if (now.current === 'armed') go('rest');
      stop();
    };
    document.addEventListener('pointerdown', off, true);
    window.addEventListener('keydown', off, true);
    window.addEventListener('blur', blur);
    return () => {
      document.removeEventListener('pointerdown', off, true);
      window.removeEventListener('keydown', off, true);
      window.removeEventListener('blur', blur);
    };
  }, [phase, go, stop]);
  const props = {
    'data-phase': phase,
    'aria-disabled': !ready || phase === 'sent' || undefined,
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      ghost.current = !e.width && !e.height;
      if (e.button || twice || ghost.current) return;
      start();
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (now.current !== 'holding') return;
      const b = e.currentTarget.getBoundingClientRect();
      if (
        e.clientX < b.left - SLOP ||
        e.clientX > b.right + SLOP ||
        e.clientY < b.top - SLOP ||
        e.clientY > b.bottom + SLOP
      )
        stop();
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      if (twice) {
        if (e.repeat) e.preventDefault();
        return;
      }
      e.preventDefault();
      if (!e.repeat) start();
    },
    onKeyUp: (e: React.KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        if (!twice) e.preventDefault();
        stop();
      }
    },
    onClick: (e: React.MouseEvent) => {
      if (twice || ghost.current || (!e.detail && now.current === 'rest'))
        press();
    },
  };
  return {
    props,
    fill,
    button,
    phase,
    early,
    twice,
    failed,
    other: () => {
      setTwice(!twice);
      setEarly(false);
      go('rest');
    },
    otherText: way(rtl, twice),
  };
}
const way = (ar: boolean, twice: boolean) =>
  ar
    ? twice
      ? 'أو اضغط باستمرار'
      : 'أو اضغط مرتين'
    : twice
      ? 'Hold instead'
      : 'Press twice instead';

/* --------------------------------------------------------------- export */

/** A name that begins like a formula must not become one. */
const cell = (x: string | number | null) => {
  const s = x === null ? '' : String(x),
    t = typeof x === 'string' && /^[=+\-@\t]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const plain = (minor: number) => Number((minor / 100).toFixed(2));
/** The records behind the month, as the accountant would want them. Exact figures, one line each. */
export function useExport() {
  const { now, client, wsOf, month, say, x, place } = useFin();
  return () => {
    let rows: (string | number | null)[][];
    if (place === 'salaries') {
      rows = [
        [
          'Person',
          'Role',
          'Base salary',
          'Points',
          'Points month',
          'Worth',
          'Extras',
          'Deductions',
          'Total',
          'Currency',
          'Paid on',
          'Reasons',
        ],
      ];
      for (const r of now.salaries.rows)
        rows.push([
          r.staff.name,
          r.staff.role,
          r.pay.base === null ? null : plain(r.pay.base),
          r.part ? r.part.net / 100 : null,
          r.part?.month ?? pointsMonthOf(now.month, r.staff),
          r.part ? plain(r.part.minor) : null,
          plain(r.extra),
          plain(-r.cut),
          r.net === null ? null : plain(r.net),
          r.staff.cur,
          r.pay.paid,
          r.pay.lines
            .map(
              (l) =>
                `${l.kind === 'extra' ? '+' : '-'}${plain(l.minor)} ${l.why}`,
            )
            .join('; '),
        ]);
    } else {
      rows = [
        [
          'Date',
          'Client paid on',
          'Kind',
          'Client',
          'Workspace',
          'Package',
          'Amount',
          'Currency',
          'Rate',
          'Rate from',
          'LIFTER share',
          'Amount in EGP',
          'LIFTER share in EGP',
          'Reason',
        ],
      ];
      const sourceOf = (p: Payment | Refund) =>
        p.rate === null || p.cur === 'EGP'
          ? null
          : p.typed
            ? `typed by you on ${p.typed}`
            : 'bank';
      const money = (minor: number, rate: number | null) =>
        rate === null ? null : plain(round((minor * rate) / 10_000));
      for (const p of now.pays) {
        const c = client(p.client);
        rows.push([
          p.on,
          p.paidOn ?? p.on,
          p.why,
          c.name,
          wsOf(p.ws).name,
          p.pack ?? c.pack,
          plain(p.minor),
          p.cur,
          p.rate === null ? null : p.rate / 10_000,
          sourceOf(p),
          plain(p.share),
          money(p.minor, p.rate),
          money(p.share, p.rate),
          null,
        ]);
      }
      for (const r of now.refunds) {
        const c = client(r.client);
        rows.push([
          r.on,
          null,
          r.undo ? 'taken back' : 'refund',
          c.name,
          wsOf(r.ws).name,
          r.pack ?? c.pack,
          plain(-r.minor),
          r.cur,
          r.rate === null ? null : r.rate / 10_000,
          sourceOf(r),
          plain(-r.share),
          money(-r.minor, r.rate),
          money(-r.share, r.rate),
          [r.coach && `${r.coach} (−${pts(r.points ?? 0)})`, r.said]
            .filter(Boolean)
            .join(': ') || null,
        ]);
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob(
        [`\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`],
        { type: 'text/csv;charset=utf-8' },
      ),
    );
    a.download = `${place === 'salaries' ? 'salaries' : 'money'}-${month}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    say(x.exported);
  };
}
