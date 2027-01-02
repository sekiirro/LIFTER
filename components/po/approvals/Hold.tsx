'use client';

/**
 * Press and hold to decide. The steps are the ones LIFTER already has in PublishHold (idle, holding, publishing,
 * published), with the progress inside the button instead of a ring beside the words.
 *
 * Holding is counted in drawn frames, never by a timer: if the page freezes, the count freezes with it, so letting go
 * is always heard before anything is sent.
 */
import { useReducedMotion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as Press,
  type Ref,
  type RefObject,
} from 'react';
import { SEAL } from './Journey';
import { useWords } from './parts';
import { useTwice } from './twice';

/** The same length as LIFTER's PublishButton. */
const HOLD = 1200;
/** The most one frame may count for. */
const FRAME = 50;
/** A finger drifts a little. This far outside the button is still on it. */
const SLOP = 18;
/** Two presses closer than this are one nervous press. */
const APART = 450;

/* ------------------------------------------------------- the button */

export type HoldHandle = {
  /** A key that is down somewhere else on the page, holding this button. */
  hold: (key: string) => void;
  /** Takes back whatever was started. Nothing is sent. */
  rest: () => void;
  focus: () => void;
};
/** `rest`: something was started and taken back. `armed`: one of two presses is in. */
export type HoldNote = 'rest' | 'armed' | null;
type Phase = 'rest' | 'holding' | 'armed' | 'sent';

/** A screen reader's press looks like a pointer that has no size and lasts no time. */
const virtual = (e: PointerEvent) =>
  (!e.width && !e.height) ||
  (e.width === 1 &&
    e.height === 1 &&
    !e.pressure &&
    !e.detail &&
    e.pointerType === 'mouse');

/** Dark words or light ones: the fill moves away from them. */
export const inkOf = (el: Element) => {
  const [r = 255, g = 255, b = 255] = (
    getComputedStyle(el).color.match(/[\d.]+/g) ?? []
  ).map(Number);
  return r + g + b < 384 ? 'dark' : 'light';
};

/** The line under the button belongs to it. Pressing something there is not pressing elsewhere. */
const beside = (x: EventTarget | null) =>
  x instanceof Element && !!x.closest('.hd-says');

/**
 * A finger belongs to the button it came down on, as a key does. On a touch screen the browser gives the press to whatever
 * lies under the finger when it lifts, and by then this button may have made room for another one: "Check", the next
 * person, a link. That one was never pressed.
 */
function onlyHere(button: HTMLElement, pointer: number) {
  const swallow = (e: MouseEvent) => {
    if (button.contains(e.target as Node)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const done = () => {
    window.removeEventListener('click', swallow, true);
    window.removeEventListener('pointerdown', done, true);
  };
  const lifted = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    window.removeEventListener('pointerup', lifted, true);
    window.removeEventListener('pointercancel', lifted, true);
    if (e.type === 'pointercancel') return;
    /* The press of this lift comes right behind it. Whatever goes down after it, or comes later, is a press of its own. */
    window.addEventListener('click', swallow, true);
    window.addEventListener('pointerdown', done, true);
    window.setTimeout(done, 80);
  };
  window.addEventListener('pointerup', lifted, true);
  window.addEventListener('pointercancel', lifted, true);
}

export function Hold({
  ref,
  tone,
  subject,
  ready,
  words,
  busy,
  done,
  light,
  tip,
  className = '',
  onBlocked,
  onNote,
  onConfirm,
}: {
  ref?: Ref<HoldHandle>;
  tone: 'go' | 'stop';
  /** What is being confirmed. If it changes, or can no longer be confirmed, whatever was started is taken back. */
  subject: string;
  /** Nothing can be held until everything it needs is there. */
  ready: boolean;
  words: {
    blocked?: string;
    idle: string;
    /** The same, where there is no room for all of it. */
    idleShort: string;
    idleTwice: string;
    holding: string;
    armed: string;
    busy: string;
    done: string;
  };
  busy: boolean;
  done: boolean;
  /** The card's own light gathers while you hold. */
  light?: RefObject<HTMLElement | null>;
  tip?: string;
  className?: string;
  onBlocked?: () => void;
  onNote: (note: HoldNote) => void;
  onConfirm: () => Promise<void>;
}) {
  const { t, rtl } = useWords();
  const still = !!useReducedMotion();
  const [twice] = useTwice();
  const help = useId();
  const button = useRef<HTMLButtonElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const [phase, setPhase] = useState<Phase>('rest');
  const now = useRef<Phase>('rest');
  const at = useRef(0);
  const frame = useRef(0);
  const armed = useRef(0);
  const ghost = useRef(false);
  const latest = useRef({ ready, onConfirm, onNote, done, still, rtl, light });
  useLayoutEffect(() => {
    latest.current = { ready, onConfirm, onNote, done, still, rtl, light };
  });

  const paint = useCallback(() => {
    const el = fill.current;
    const p = at.current;
    const { still, rtl, light } = latest.current;
    if (!el) return;
    el.style.visibility = p ? 'visible' : 'hidden';
    if (still) {
      el.style.transform = 'none';
      el.style.opacity = String(p);
    } else {
      el.style.opacity = '';
      el.style.transform = `translateX(${(p - 1) * (rtl ? -101 : 101)}%)`;
      if (light?.current)
        light.current.style.scale = p ? String(1 + p * 0.4) : '';
    }
  }, []);
  const go = useCallback((next: Phase) => {
    /* Which way the fill goes depends on the words that lie on it, and those on the colour of the gym. */
    const el = button.current;
    if (el && next !== 'rest') el.dataset.ink = inkOf(el);
    now.current = next;
    setPhase(next);
  }, []);
  const send = useCallback(() => {
    if (now.current === 'sent') return;
    if (!latest.current.ready) return go('rest');
    go('sent');
    navigator.vibrate?.(14);
    latest.current.onNote(null);
    void latest.current.onConfirm().finally(() => {
      /* Recorded, it stays full. Otherwise it empties and can be held again. */
      if (!latest.current.done && button.current) go('rest');
    });
  }, [go]);
  /* One clock for every way the fill can move: forward while held, back when let go, always from where it is. */
  useLayoutEffect(() => {
    if (!frame.current) {
      let last = performance.now();
      const step = (time: number) => {
        const dt = Math.min(FRAME, Math.max(0, time - last));
        last = time;
        const p = now.current;
        if (p === 'holding') at.current = Math.min(1, at.current + dt / HOLD);
        else {
          const to = p === 'sent' ? 1 : p === 'armed' ? 0.5 : 0;
          at.current += (to - at.current) * (1 - Math.exp(-dt / 62));
          if (Math.abs(to - at.current) < 0.004) at.current = to;
        }
        paint();
        if (p === 'holding' && at.current >= 1) send();
        const rest =
          now.current === 'rest'
            ? !at.current
            : now.current === 'armed'
              ? at.current === 0.5
              : now.current === 'sent' && at.current === 1;
        frame.current = rest ? 0 : requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    }
  }, [phase, paint, send]);
  useLayoutEffect(() => {
    const lit = latest.current.light?.current;
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      if (lit) lit.style.scale = '';
    };
  }, []);

  const start = useCallback(() => {
    if (!latest.current.ready || now.current === 'sent') return false;
    if (now.current === 'holding') return true;
    go('holding');
    return true;
  }, [go]);
  const stop = useCallback(() => {
    if (now.current !== 'holding') return;
    go('rest');
    latest.current.onNote('rest');
  }, [go]);
  const disarm = useCallback(() => {
    if (now.current !== 'armed') return;
    go('rest');
    /* The line under the button stays and only says something else. If it went, the card would shrink under the very press
       that took it back, and that press would land on whatever moved there. */
    latest.current.onNote('rest');
  }, [go]);
  /* Before the next frame is drawn, so a hold that began for one day can never end for another. */
  const about = useRef(subject);
  useLayoutEffect(() => {
    const same = about.current === subject;
    about.current = subject;
    if (same && ready) return;
    stop();
    disarm();
  }, [subject, ready, stop, disarm]);
  /** One of two separate presses. */
  const press = useCallback(() => {
    if (!latest.current.ready || now.current === 'sent') return;
    const time = performance.now();
    if (now.current !== 'armed') {
      armed.current = time;
      go('armed');
      latest.current.onNote('armed');
    } else if (time - armed.current > APART) {
      send();
    }
  }, [go, send]);

  /**
   * A key holds the button until it comes up. Until then its repeats go nowhere, even after this button is gone, so a key
   * held a moment too long never presses whatever appears next.
   */
  const byKey = useCallback(
    (key: string) => {
      if (!start()) return;
      const down = (e: KeyboardEvent) => {
        /* Any other key means something else is wanted now. */
        if (!e.repeat) return stop();
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      const up = (e: KeyboardEvent) => {
        if (e.key !== key && e.key !== 'Control') return;
        if (e.key === key) e.preventDefault();
        stop();
        if (e.key === key) off();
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
  useImperativeHandle(
    ref,
    () => ({
      hold: (key) => (twice ? press() : byKey(key)),
      rest: () => {
        stop();
        disarm();
      },
      focus: () => button.current?.focus({ preventScroll: true }),
    }),
    [twice, press, byKey, stop, disarm],
  );

  /* Looking away, Escape, or pressing anything else takes it back. */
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
    const hidden = () => document.hidden && back();
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('keydown', esc, true);
    };
  }, [phase, stop, disarm]);

  /* Changing the way it works: the old words leave while the new ones arrive. */
  const [mode, setMode] = useState(twice);
  const [was, setWas] = useState<{ n: number; text: string } | null>(null);
  if (mode !== twice) {
    setMode(twice);
    setWas({
      n: (was?.n ?? 0) + 1,
      text:
        phase === 'armed' ? words.armed : mode ? words.idleTwice : words.idle,
    });
  }

  const sent = phase === 'sent' || busy;
  const text = done
    ? words.done
    : sent
      ? words.busy
      : !ready
        ? (words.blocked ?? words.idle)
        : phase === 'holding'
          ? words.holding
          : phase === 'armed'
            ? words.armed
            : twice
              ? words.idleTwice
              : words.idle;
  const onDown = (e: Press<HTMLButtonElement>) => {
    ghost.current = virtual(e.nativeEvent);
    if (e.button || !e.isPrimary || twice || ghost.current) return;
    if (now.current === 'armed') disarm();
    if (!start()) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    onlyHere(e.currentTarget, e.pointerId);
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className={`${tone === 'go' ? 'ap-go' : 'ap-stop'} hd ${className}`}
        data-phase={phase}
        data-busy={(sent && !done) || undefined}
        data-won={done || undefined}
        aria-disabled={!ready || sent || undefined}
        aria-describedby={ready && !sent ? help : undefined}
        data-tip={ready && phase === 'rest' ? tip : undefined}
        data-tip-key="Ctrl Enter"
        onPointerDown={onDown}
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
          if (e.key !== ' ' && e.key !== 'Enter') return;
          if (e.ctrlKey || e.metaKey) return;
          if (e.repeat) return e.preventDefault();
          if (!ready || twice) return;
          e.preventDefault();
          byKey(e.key);
        }}
        onBlur={(e) => {
          stop();
          if (!beside(e.relatedTarget)) disarm();
        }}
        onClick={(e) => {
          if (!ready) return onBlocked?.();
          /* The end of a real press has already been answered. What is left is a second way in, or a screen reader. */
          if (twice || ghost.current || !e.detail) press();
        }}
      >
        <span ref={fill} className="hd-fill" aria-hidden />
        {was && phase === 'rest' && ready ? (
          <span key={was.n} className="hd-was" aria-hidden>
            {was.text}
          </span>
        ) : null}
        <span
          key={text}
          className="hd-text"
          data-swap={(was && phase === 'rest') || undefined}
        >
          {done ? <Stamp no={tone === 'stop'} /> : null}
          {text === words.idle ? (
            <>
              <span className="hd-long">{words.idle}</span>
              <span className="hd-short">{words.idleShort}</span>
            </>
          ) : (
            text
          )}
        </span>
      </button>
      <span id={help} hidden>
        {twice ? t.holdHelpTwice : t.holdHelp}
      </span>
    </>
  );
}

/** The seal from the journey, coming down on the answer. */
export const Stamp = ({ no }: { no: boolean }) => (
  <svg className="hd-seal" viewBox="-19 -19 38 38" aria-hidden>
    <path d={SEAL} />
    <path
      d={no ? 'M-5-5l10 10M5-5l-10 10' : 'M-6.5 .6l4.4 4.4 8.6-9.6'}
      pathLength={1}
    />
  </svg>
);

/** What letting go early, or pressing once, means. And the other way to do it. */
export function HoldSays({
  note,
  no,
  words,
  onSwitch,
}: {
  note: HoldNote;
  no: boolean;
  /** For anything that is held here and is not a registration. */
  words?: { armed: string; twice: string; hold: string };
  /** Before the way changes, so a first press never counts in the other way. */
  onSwitch: () => void;
}) {
  const { t } = useWords();
  const [twice, setTwice] = useTwice();
  const all =
    words ??
    (no
      ? { armed: t.armedNo, twice: t.restTwiceNo, hold: t.earlyNo }
      : { armed: t.armedYes, twice: t.restTwiceYes, hold: t.earlyYes });
  const text = note === 'armed' ? all.armed : twice ? all.twice : all.hold;
  const way = twice ? t.useHold : t.useTwice;
  return (
    <div className="hd-says" role="status">
      {note ? (
        <>
          {/* Every wording keeps its room, so nothing beside or under it moves when the words change. */}
          <span className="hd-same">
            {Object.values(all).map((x) => (
              <i key={x} data-x={x} aria-hidden />
            ))}
            <span key={text}>{text}</span>
          </span>
          {note === 'rest' || twice ? (
            <button
              type="button"
              className="ap-link hd-same"
              onClick={() => {
                onSwitch();
                setTwice(!twice);
              }}
            >
              {[t.useHold, t.useTwice].map((x) => (
                <i key={x} data-x={x} aria-hidden />
              ))}
              <span key={way}>{way}</span>
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
