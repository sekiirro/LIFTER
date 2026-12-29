'use client';

/** What the three pages share: the gym's sample world, the head of a page, a coach's face, and one way to read and review. */
import { Check, CircleAlert, RotateCw } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { GYM_SETTLE } from '../../lib/design/gym-light';
import { pageKeyAllowed, tellPageKeys } from '../po/deck/pageKeys';
import type { Figure } from '../po/people/figure';
import { Peep } from '../po/people/Peep';
import { answersOf, NOW, type Coach, type Item, type World } from './data';
import type { Words } from './words';

export type Act = 'idle' | 'busy' | 'lost' | 'checking' | 'done';
export type Desk = {
  l: string;
  ar: boolean;
  t: Words;
  world: World;
  /** Still waiting. */
  open: Item[];
  acts: Record<string, Act>;
  /** In the order they were reviewed. */
  done: Item[];
  review: (i: Item) => void;
  check: (i: Item) => void;
  coach: (id: string) => Coach;
  go: (
    page: string,
    q?: Record<string, string | undefined>,
    keep?: boolean,
  ) => void;
  q: (k: string) => string | null;
  look: string;
  /** Nobody has a drawing of a client today: this is how the page really starts. */
  drawn: boolean;
  /** Two letters of the gym, for marks that stand in for a drawing. */
  mark: string;
  /** The first read of the page or of an answer fails, on request. */
  loseAnswer: boolean;
};
export const DeskContext = createContext<Desk | null>(null);
export const useDesk = () => useContext(DeskContext)!;

export const byAge = (a: Item, b: Item) => b.hours - a.hours;
export const useSettle = () =>
  useReducedMotion() ? { duration: 0 } : { ...GYM_SETTLE };

export function Face({ f, quiet }: { f: Figure; quiet?: boolean }) {
  return (
    <span
      className="ec-face"
      data-quiet={quiet || undefined}
      data-paint="mono"
      aria-hidden
    >
      <Peep f={f} />
    </span>
  );
}
export function Head({
  mark,
  title,
  children,
  side,
}: {
  mark: ReactNode;
  title: string;
  children?: ReactNode;
  side?: ReactNode;
}) {
  return (
    <header className="ec-head">
      <span className="ec-mark" aria-hidden>
        {mark}
      </span>
      <div>
        <h1 tabIndex={-1}>{title}</h1>
        {children ? <p>{children}</p> : null}
      </div>
      {side ? <div className="ec-side">{side}</div> : null}
    </header>
  );
}
/** The roster did not arrive. Said as what it is, so it can never be read as a gym without coaches or without work. */
export function Failed({
  title,
  mark,
  onDone,
}: {
  title: string;
  mark: ReactNode;
  onDone: () => void;
}) {
  const { t } = useDesk();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Head mark={mark} title={title} />
      <Empty title={t.failed} why={t.failedWhy} alert>
        <button
          type="button"
          className="ec-do"
          aria-disabled={busy}
          onClick={() => {
            if (busy) return;
            setBusy(true);
            setTimeout(onDone, 700);
          }}
        >
          <RotateCw size={17} aria-hidden data-spin={busy || undefined} />
          {busy ? t.trying : t.again}
        </button>
      </Empty>
    </>
  );
}
export function Empty({
  title,
  why,
  alert,
  children,
}: {
  title: string;
  why?: string;
  alert?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className="ec-empty" role={alert ? 'alert' : undefined}>
      <h2>{title}</h2>
      {why ? <p>{why}</p> : null}
      {children}
    </section>
  );
}
const at = (h: number) => new Date(NOW - h * 36e5);
export const dayText = (h: number, l: string, time = true) =>
  new Intl.DateTimeFormat(l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    ...(time ? { hour: 'numeric', minute: '2-digit', hour12: true } : {}),
    timeZone: 'Africa/Cairo',
  }).format(at(h));

/** Letters of the page, by physical key, told to the frame's own list. */
export function useKeys(
  title: string,
  keys: Record<string, [string, () => void]>,
) {
  const now = useRef(keys);
  useLayoutEffect(() => {
    now.current = keys;
  });
  const names = Object.entries(keys)
    .map(([k, [label]]) => `${k}=${label}`)
    .join('|');
  useEffect(() => {
    const clear = tellPageKeys(
      title,
      names.split('|').map((x): [string, string[]] => {
        const [k, label] = x.split('=') as [string, string];
        return [label, [k.replace('Key', '')]];
      }),
    );
    const on = (e: KeyboardEvent) => {
      const hit = now.current[e.code];
      if (!hit || e.shiftKey || !pageKeyAllowed(e)) return;
      e.preventDefault();
      hit[1]();
    };
    addEventListener('keydown', on);
    return () => {
      clear?.();
      removeEventListener('keydown', on);
    };
  }, [title, names]);
}

/** What went wrong is brought into sight with its way out, wherever the page stood. */
const intoSight = (el: HTMLElement | null) => {
  el?.scrollIntoView({
    block: 'nearest',
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth',
  });
};
/** The client's own words, then the one act. Reading changes nothing. */
export function Answer({
  i,
  next,
  onNext,
  after,
}: {
  i: Item;
  next?: Item;
  onNext?: () => void;
  after?: ReactNode;
}) {
  const { t, l, ar, acts, review, check, loseAnswer } = useDesk();
  const act = acts[i.id] ?? 'idle';
  const settle = useSettle();
  /* What was not read cannot be marked as read: without the answers there is no act. */
  const [got, setGot] = useState<'no' | 'busy' | 'yes'>(
    loseAnswer ? 'no' : 'yes',
  );
  if (got !== 'yes')
    return (
      <div ref={intoSight} className="ec-lost" role="alert">
        <p>
          <CircleAlert size={18} aria-hidden />
          {t.answerFailed}
        </p>
        <button
          type="button"
          className="ec-do"
          aria-disabled={got === 'busy'}
          onClick={() => {
            if (got === 'busy') return;
            setGot('busy');
            setTimeout(() => setGot('yes'), 600);
          }}
        >
          <RotateCw
            size={17}
            aria-hidden
            data-spin={got === 'busy' || undefined}
          />
          {got === 'busy' ? t.trying : t.again}
        </button>
      </div>
    );
  return (
    <div className="ec-answer">
      <dl>
        {answersOf(i, ar)
          /* What the client wrote comes first and large, the facts of the week after it. */
          .toSorted(
            (a, b) => Number(b.value.length > 40) - Number(a.value.length > 40),
          )
          .map((a, k) => (
            <div key={k} data-long={a.value.length > 40 || undefined}>
              <dt>{a.label}</dt>
              <dd dir="auto">{a.value}</dd>
            </div>
          ))}
      </dl>
      <div className="ec-act" aria-live="polite">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={act === 'checking' ? 'lost' : act === 'busy' ? 'idle' : act}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.09 } }}
            transition={settle}
          >
            {act === 'done' ? (
              <p className="ec-receipt">
                <i>
                  <Check size={18} strokeWidth={2.6} aria-hidden />
                </i>
                <b>
                  {t.byYou(
                    new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', {
                      hour: 'numeric',
                      minute: '2-digit',
                      hour12: true,
                      timeZone: 'Africa/Cairo',
                    }).format(NOW),
                  )}
                </b>
                {next && onNext ? (
                  <button type="button" className="ec-do" onClick={onNext}>
                    {t.nextOne}
                  </button>
                ) : null}
              </p>
            ) : act === 'lost' || act === 'checking' ? (
              <div ref={intoSight} className="ec-lost" role="alert">
                <p>
                  <CircleAlert size={18} aria-hidden />
                  {t.lost}
                </p>
                <button
                  type="button"
                  className="ec-do"
                  aria-disabled={act === 'checking'}
                  onClick={() => act === 'lost' && check(i)}
                >
                  <RotateCw
                    size={17}
                    aria-hidden
                    data-spin={act === 'checking' || undefined}
                  />
                  {act === 'checking' ? t.checking : t.check}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="ec-do"
                data-wide=""
                aria-disabled={act === 'busy'}
                onClick={() => act === 'idle' && review(i)}
              >
                {act === 'busy' ? (
                  <RotateCw size={17} aria-hidden data-spin="" />
                ) : (
                  <Check size={18} strokeWidth={2.6} aria-hidden />
                )}
                {act === 'busy' ? t.marking : t.mark}
              </button>
            )}
          </motion.div>
        </AnimatePresence>
        {after}
      </div>
      <span hidden lang={l} />
    </div>
  );
}
