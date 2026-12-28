'use client';

/**
 * LIFTER's press and hold (PublishHold, as refined in Registration Approvals), for something that takes away: idle, holding,
 * armed, sent. It is counted in drawn frames, never by a timer, so a frozen page never decides anything. A key holds it the same
 * way, Escape or looking away lets go, and whoever can't hold presses twice. The line under it says what letting go meant.
 */
import { useReducedMotion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as Press,
} from 'react';
import { useTeam } from './store';
import { Glyph } from './Glyph';
import { useTwice } from './twice';
import { moreFor } from './words';

const HOLD = 1200,
  FRAME = 50,
  /** A finger drifts a little. */ SLOP = 18,
  /** Two presses closer than this are one nervous press. */ APART = 450;
type Phase = 'rest' | 'holding' | 'armed' | 'sent';
/** A screen reader's press looks like a pointer that has no size and lasts no time. */
const virtual = (e: PointerEvent) =>
  (!e.width && !e.height) ||
  (e.width === 1 &&
    e.height === 1 &&
    !e.pressure &&
    !e.detail &&
    e.pointerType === 'mouse');
const beside = (x: EventTarget | null) =>
  x instanceof Element && !!x.closest('.ptr-ho-says');

type Props = {
  label: string;
  /** What it says when two presses do it. */ twiceLabel: string;
  busyLabel: string;
  busy: boolean;
  onProgress?: (p: number) => void;
  onDone: () => void;
  onCancel: () => void;
  cancel: string;
  /** It stands at the end of the line, where the button that asked for it was. */ end?: boolean;
};
export function Hold({
  label,
  twiceLabel,
  busyLabel,
  busy,
  onProgress,
  onDone,
  onCancel,
  cancel,
  end,
}: Props) {
  const { locale, rtl } = useTeam();
  const m = moreFor(locale),
    still = !!useReducedMotion(),
    help = useId();
  const [twice, setTwice] = useTwice();
  const [phase, setPhase] = useState<Phase>('rest');
  const [note, setNote] = useState<'rest' | 'armed' | null>(null);
  const button = useRef<HTMLButtonElement>(null),
    fill = useRef<HTMLSpanElement>(null);
  const now = useRef<Phase>('rest'),
    at = useRef(0),
    frame = useRef(0),
    armed = useRef(0),
    ghost = useRef(false);
  const latest = useRef({ onProgress, onDone, still, rtl });
  useLayoutEffect(() => {
    latest.current = { onProgress, onDone, still, rtl };
  });

  const go = useCallback((next: Phase) => {
    now.current = next;
    setPhase(next);
  }, []);
  const send = useCallback(() => {
    if (now.current === 'sent') return;
    go('sent');
    setNote(null);
    navigator.vibrate?.(14);
    latest.current.onDone();
  }, [go]);
  /* It failed: it empties, and can be held again. */
  const [was, setWas] = useState(busy);
  if (was !== busy) {
    setWas(busy);
    if (!busy) setPhase('rest');
  }
  useLayoutEffect(() => {
    now.current = phase;
  }, [phase]);
  /* One clock for every way the fill can move: forward while held, back when let go, always from where it is. */
  useLayoutEffect(() => {
    if (frame.current) return;
    let last = performance.now();
    const step = (time: number) => {
      const dt = Math.min(FRAME, Math.max(0, time - last)),
        p = now.current;
      last = time;
      if (p === 'holding') at.current = Math.min(1, at.current + dt / HOLD);
      else {
        const to = p === 'sent' ? 1 : p === 'armed' ? 0.5 : 0;
        at.current += (to - at.current) * (1 - Math.exp(-dt / 62));
        if (Math.abs(to - at.current) < 0.004) at.current = to;
      }
      const el = fill.current,
        { still: calm, rtl: r } = latest.current;
      if (el) {
        el.style.visibility = at.current ? 'visible' : 'hidden';
        el.style.opacity = calm ? String(at.current) : '';
        el.style.transform = calm
          ? 'none'
          : `translateX(${(at.current - 1) * (r ? -101 : 101)}%)`;
      }
      latest.current.onProgress?.(
        p === 'armed' || at.current < 0.004 ? 0 : at.current,
      );
      if (p === 'holding' && at.current >= 1) send();
      const q = now.current,
        rest =
          q === 'rest'
            ? !at.current
            : q === 'armed'
              ? at.current === 0.5
              : q === 'sent' && at.current === 1;
      frame.current = rest ? 0 : requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, [phase, send]);
  useLayoutEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    },
    [],
  );

  const start = useCallback(() => {
    if (now.current === 'sent') return false;
    if (now.current !== 'holding') go('holding');
    return true;
  }, [go]);
  const stop = useCallback(() => {
    if (now.current !== 'holding') return;
    go('rest');
    setNote('rest');
  }, [go]);
  const disarm = useCallback(() => {
    if (now.current !== 'armed') return;
    go('rest');
    setNote('rest');
  }, [go]);
  const press = useCallback(() => {
    if (now.current === 'sent') return;
    const time = performance.now();
    if (now.current !== 'armed') {
      armed.current = time;
      go('armed');
      setNote('armed');
    } else if (time - armed.current > APART) send();
  }, [go, send]);
  /* The key's repeats go nowhere until it comes up, so a key held too long never presses whatever appears next. */
  const byKey = useCallback(
    (key: string) => {
      if (!start()) return;
      /* Escape lets go here and does nothing else: without this it would also close the person behind it. */
      const down = (e: KeyboardEvent) => {
        if (e.repeat || e.key === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        if (!e.repeat) stop();
      };
      const up = (e: KeyboardEvent) => {
        if (e.key !== key) return;
        e.preventDefault();
        off();
      };
      const off = () => {
        stop();
        window.removeEventListener('keydown', down, true);
        window.removeEventListener('keyup', up, true);
        window.removeEventListener('blur', off);
      };
      window.addEventListener('keydown', down, true);
      window.addEventListener('keyup', up, true);
      window.addEventListener('blur', off);
    },
    [start, stop],
  );
  useEffect(() => {
    if (phase !== 'armed' && phase !== 'holding') return;
    const back = () => {
      stop();
      disarm();
    };
    const away = (e: Event) => {
      if (!button.current?.contains(e.target as Node) && !beside(e.target))
        back();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      back();
    };
    const hidden = () => {
      if (document.hidden) back();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('keydown', esc, true);
    };
  }, [phase, stop, disarm]);

  const sent = phase === 'sent' || busy;
  const text = sent
    ? busyLabel
    : phase === 'holding'
      ? m.holding
      : phase === 'armed'
        ? m.again
        : twice
          ? twiceLabel
          : label;
  const no = (
    <button type="button" className="ptr-tm-btn" data-quiet onClick={onCancel}>
      {cancel}
    </button>
  );
  return (
    <div className="ptr-ho" data-end={end || undefined}>
      <div className="ptr-ho-row">
        {end ? no : null}
        <button
          ref={button}
          type="button"
          className="ptr-ho-btn"
          data-phase={phase}
          data-busy={sent || undefined}
          aria-disabled={sent || undefined}
          aria-describedby={help}
          onPointerDown={(e: Press<HTMLButtonElement>) => {
            ghost.current = virtual(e.nativeEvent);
            if (e.button || !e.isPrimary || twice || ghost.current) return;
            if (now.current === 'armed') disarm();
            if (start()) e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (now.current !== 'holding') return;
            const b = e.currentTarget.getBoundingClientRect();
            if (
              e.clientX < b.left - SLOP ||
              e.clientX > b.right + SLOP ||
              e.clientY < b.top - SLOP ||
              e.clientY > b.bottom + SLOP
            )
              stop();
          }}
          onPointerUp={stop}
          onPointerCancel={stop}
          onLostPointerCapture={stop}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if ((e.key !== ' ' && e.key !== 'Enter') || e.ctrlKey || e.metaKey)
              return;
            if (e.repeat) return e.preventDefault();
            if (twice) return;
            e.preventDefault();
            byKey(e.key);
          }}
          onBlur={(e) => {
            stop();
            if (!beside(e.relatedTarget)) disarm();
          }}
          onClick={(e) => {
            if (twice || ghost.current || !e.detail) press();
          }}
        >
          <span ref={fill} className="ptr-ho-fill" aria-hidden />
          <Glyph is="door" size={20} />
          {/* Every wording keeps its room, so the button never changes its width under a finger. */}
          <span className="ptr-ho-same">
            {[label, twiceLabel, busyLabel, m.holding, m.again].map((x, i) => (
              <i key={i} data-x={x} aria-hidden />
            ))}
            <span key={text}>{text}</span>
          </span>
        </button>
        {end ? null : no}
      </div>
      <span id={help} hidden>
        {twice ? m.holdHelpTwice : m.holdHelp}
      </span>
      <div className="ptr-ho-says" role="status">
        {note ? (
          <>
            <span key={`${note}${twice}`}>
              {note === 'armed' ? m.armed : twice ? m.restTwice : m.early}
            </span>
            {note === 'rest' ? (
              <button
                type="button"
                onClick={() => {
                  disarm();
                  setTwice(!twice);
                }}
              >
                {twice ? m.useHold : m.useTwice}
              </button>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
