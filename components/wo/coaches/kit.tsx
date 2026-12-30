'use client';

/** What the three pages share: the head of a page, a coach's face, letters, and one way to say that something did not arrive. */
import { RotateCw } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { GYM_SETTLE } from '../../../lib/design/gym-light';
import type { Look } from '../../../lib/platform-owner/look';
import { pageKeyAllowed, tellPageKeys } from '../../po/deck/pageKeys';
import { useDeckPage } from '../../po/deck/context';
import { figureFor } from '../../po/people/figure';
import { Peep } from '../../po/people/Peep';
import { bringPeople } from './people';
import { wordsFor } from './words';

export const useWords = () => {
  const { locale: l } = useDeckPage();
  return { l, ar: l === 'ar', t: wordsFor(l) };
};
export const useSettle = () =>
  useReducedMotion() ? { duration: 0 } : { ...GYM_SETTLE };

/** The drawing a coach has everywhere else; somebody without one is drawn as Home and Priorities draw them. */
export const faceOf = (c: { id: string; look: Look | null }): Look =>
  c.look ?? figureFor(c.id, 0);
export function Face({ f }: { f: Look }) {
  return (
    <span className="gec-face" data-paint="mono" aria-hidden>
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
  bringPeople();
  return (
    <header className="gec-head">
      <span className="gec-mark" aria-hidden>
        {mark}
      </span>
      <div>
        <h1 tabIndex={-1}>{title}</h1>
        {children ? <p>{children}</p> : null}
      </div>
      {side ? <div className="gec-side">{side}</div> : null}
    </header>
  );
}
export function Again({
  busy,
  onAgain,
  quiet,
}: {
  busy: boolean;
  onAgain: () => void;
  quiet?: boolean;
}) {
  const { t } = useWords();
  return (
    <button
      type="button"
      className={quiet ? 'gec-link' : 'gec-do'}
      aria-disabled={busy}
      onClick={() => busy || onAgain()}
    >
      <RotateCw size={18} aria-hidden data-spin={busy || undefined} />
      {busy ? t.trying : t.again}
    </button>
  );
}
/** The first read did not arrive. Said as what it is, so it is never read as a gym without coaches or without work. */
export function Failed({
  title,
  mark,
  why,
  busy,
  onAgain,
}: {
  title: string;
  mark: ReactNode;
  why: string;
  busy: boolean;
  onAgain: () => void;
}) {
  const { t } = useWords();
  return (
    <main className="gec">
      <Head mark={mark} title={title} />
      <Empty title={t.failed} why={why} alert>
        <Again busy={busy} onAgain={onAgain} />
      </Empty>
    </main>
  );
}
/** Asked, and refused: nothing to try again. */
export function Refused({ title, mark }: { title: string; mark: ReactNode }) {
  const { t } = useWords();
  return (
    <main className="gec">
      <Head mark={mark} title={title} />
      <Empty title={t.noAccess} why={t.noAccessWhy} />
    </main>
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
    <section className="gec-empty" role={alert ? 'alert' : undefined}>
      <h2>{title}</h2>
      {why ? <p>{why}</p> : null}
      {children}
    </section>
  );
}
export const dayText = (at: number, l: string, time = true) =>
  new Intl.DateTimeFormat(l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    ...(time ? { hour: 'numeric', minute: '2-digit', hour12: true } : {}),
    timeZone: 'Africa/Cairo',
  }).format(at);
/** Today it is the time that tells; before today the day does too. */
export const momentText = (at: number, now: number, l: string) => {
  const day = (x: number) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(x);
  return day(at) !== day(now)
    ? dayText(at, l)
    : new Intl.DateTimeFormat(l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Africa/Cairo',
      }).format(at);
};
export const smooth = (): ScrollBehavior =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
/** What went wrong is brought into sight with its way out, wherever the page stood. */
export const intoSight = (el: HTMLElement | null) => {
  el?.scrollIntoView({ block: 'nearest', behavior: smooth() });
};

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

/** A row that is moved sideways: its box, whether it goes on before and after what is in sight, and what to ask on a scroll. */
export function useEdges<T extends HTMLElement>(count: number) {
  const box = useRef<T>(null);
  const [beyond, setBeyond] = useState<[before: boolean, after: boolean]>([
    false,
    false,
  ]);
  const read = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const past = Math.abs(el.scrollLeft);
    const before = past > 4;
    const after = past + el.clientWidth < el.scrollWidth - 4;
    setBeyond((b) => (b[0] === before && b[1] === after ? b : [before, after]));
  }, []);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, [read, count]);
  return [box, beyond, read] as const;
}
