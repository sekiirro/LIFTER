'use client';

/** The small parts every state of the page is made of. */
import NumberFlow from '@number-flow/react';
import {
  Fragment,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { Link } from '../../../lib/platform-owner/registration-links';
import { isSoon, lifeOf, moment, placesOf, stateText, useWords } from './logic';
import { css } from './parts';
import { useData, useNow } from './store';
import { copyFor } from './copy';

const ACCENTS = [
  'blue',
  'purple',
  'teal',
  'pink',
  'indigo',
  'green',
  'orange',
] as const;
/** A package keeps its colour everywhere, and every length of the same package shares it. */
export function accentOf(name: string) {
  let x = 7;
  for (const c of name) x = (Math.imul(x, 281) + c.codePointAt(0)!) >>> 0;
  return ACCENTS[x % ACCENTS.length]!;
}

/** A package at a glance: its colour and how many days it runs. The words beside it say the same. */
export function Tile({
  name,
  days,
  months,
  ...rest
}: {
  name: string;
  days: number;
  months?: number | null;
} & ComponentProps<'span'>) {
  return (
    <span
      className="rx-tile"
      data-accent={accentOf(name)}
      aria-hidden
      {...rest}
    >
      {/* The number the words beside it count: months or days. */}
      <b data-long={(months ?? days) > 99 || undefined}>{months ?? days}</b>
    </span>
  );
}
/** A person, by their first letters. */
export function Face({ name }: { name: string }) {
  const words = name.trim().split(/\s+/);
  const latin = /^[A-Za-z]/.test(name);
  const text = latin
    ? words
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
    : [...words[0]!][0];
  return (
    <span
      className="rx-face"
      data-accent={accentOf(name)}
      data-one={!latin || undefined}
      aria-hidden
    >
      {text}
    </span>
  );
}

/** The page's own mark: an address, and under it how much of its day the next link to end still has. */
export function PageMark({ life }: { life: number }) {
  return (
    <span className="rx-sign" style={css({ '--p': life })} aria-hidden>
      <svg viewBox="0 0 56 56">
        <rect x="11" y="15" width="34" height="16" rx="8" />
        <g>
          <circle cx="20" cy="23" r="2" />
          <circle cx="28" cy="23" r="2" />
          <circle cx="36" cy="23" r="2" />
        </g>
        <path d="M13 39.5h30" pathLength={1} />
        <path d="M13 39.5h30" pathLength={1} />
      </svg>
    </span>
  );
}

/* ---------------------------------------------------------------- status */

export type Is =
  | 'valid'
  | 'opened'
  | 'waiting'
  | 'approved'
  | 'consumed'
  | 'rejected'
  | 'expired'
  /** Open, but the workspace has no room for anyone just now. */
  | 'paused';
export const isNow = (l: Link): Is => l.client?.approval ?? l.status;
const SEAL = (() => {
  const n = 9;
  const at = (r: number, i: number) => {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    return `${(10 + r * Math.cos(a)).toFixed(2)} ${(10 + r * Math.sin(a)).toFixed(2)}`;
  };
  let d = `M${at(7.6, 0)}`;
  for (let i = 0; i < n; i++)
    d += `Q${at(9.9, i * 2 + 1)} ${at(7.6, i * 2 + 2)}`;
  return `${d}Z`;
})();

/** Where a link is in its life, each with a shape of its own. While it is open, the ring is the time it has left;
    under an hour its middle turns into a clock. */
export function Sign({
  is,
  life = 100,
  soon,
  size = 20,
}: {
  is: Is;
  life?: number;
  soon?: boolean;
  size?: number;
}) {
  const open = is === 'valid' || is === 'opened' || is === 'paused';
  return (
    <svg
      className="rx-mark"
      data-is={is}
      data-soon={(open && soon) || undefined}
      width={size}
      height={size}
      viewBox="0 0 20 20"
      aria-hidden
    >
      {open ? (
        <>
          <circle cx="10" cy="10" r="7.7" className="rx-mark-track" />
          <circle
            cx="10"
            cy="10"
            r="7.7"
            className="rx-mark-life"
            pathLength={100}
            style={css({ '--life': life })}
          />
          {is === 'paused' ? (
            <path
              className="rx-mark-hand"
              d="M8.300 7.700v4.600M11.700 7.700v4.600"
            />
          ) : soon ? (
            <path className="rx-mark-hand" d="M10 6.5V10l2.2 1.5" />
          ) : is === 'opened' ? (
            <circle cx="10" cy="10" r="3.2" className="rx-mark-core" />
          ) : null}
        </>
      ) : is === 'expired' ? (
        <>
          <circle cx="10" cy="10" r="7.9" className="rx-mark-off" />
          <path className="rx-mark-sign" d="M7 10h6" pathLength={1} />
        </>
      ) : is === 'rejected' ? (
        <>
          <circle cx="10" cy="10" r="8.6" className="rx-mark-fill" />
          <path
            className="rx-mark-sign"
            d="m7.4 7.4 5.2 5.2M12.6 7.4l-5.2 5.2"
            pathLength={1}
          />
        </>
      ) : (
        <>
          <path className="rx-mark-fill" d={SEAL} />
          {is === 'waiting' ? (
            [6.6, 10, 13.4].map((x, i) => (
              <circle
                key={x}
                className="rx-mark-dots"
                cx={x}
                cy="10"
                r="1.15"
                style={css({ '--n': i })}
              />
            ))
          ) : (
            <path
              className="rx-mark-sign"
              d="m6.6 10.3 2.3 2.3 4.6-5"
              pathLength={1}
            />
          )}
        </>
      )}
    </svg>
  );
}
export const statusText = (l: Link, t: ReturnType<typeof useWords>['t']) =>
  l.client ? t.approval[l.client.approval] : stateText(l, t);
export function Status({ link, size }: { link: Link; size?: number }) {
  const { t, locale } = useWords();
  const c = copyFor(locale);
  const now = useNow();
  const open = link.status === 'valid' || link.status === 'opened';
  const paused = useData().block === 'full' && open;
  return (
    <span
      className="rx-status"
      data-tip={
        paused
          ? c.pausedTip
          : open
            ? c.until(moment(link.valid_until, now, locale))
            : c.tip[isNow(link)]
      }
    >
      <Sign
        is={paused ? 'paused' : isNow(link)}
        life={Math.max(5, lifeOf(link, now) * 100)}
        soon={isSoon(link, now)}
        size={size}
      />
      <span>{paused ? c.paused : statusText(link, t)}</span>
    </span>
  );
}

/** A price whose digits roll when it changes. */
export function Price({
  minor,
  currency,
}: {
  minor: string | bigint;
  currency: string;
}) {
  const places = placesOf(currency);
  const whole = BigInt(minor) % 10n ** BigInt(places) === 0n;
  return (
    <bdi dir="ltr" className="rx-price">
      <NumberFlow
        value={Number(minor) / 10 ** places}
        locales="en-US"
        format={{
          minimumFractionDigits: whole ? 0 : places,
          maximumFractionDigits: whole ? 0 : places,
        }}
      />
      <small>{'\u00a0' + currency}</small>
    </bdi>
  );
}

/* ------------------------------------------------------------------ copy */

/** Letters change one after the other. Arabic letters are joined, so there the word changes whole. */
function Letters({ text, on }: { text: string; on: boolean }) {
  const split = /^[\x20-\x7e]+$/.test(text);
  return (
    <span data-on={on || undefined} aria-hidden={!on || undefined}>
      {(split ? [...text] : [text]).map((x, i) => (
        <i key={i} style={css({ '--i': i })}>
          {x === ' ' ? '\u00a0' : x}
        </i>
      ))}
    </span>
  );
}
/**
 * Copy, and the proof that it worked, in the same place and the same size. The two sheets close onto each other, the
 * outline runs round into a circle and the check is drawn in it; afterwards it all goes back the way it came.
 */
export function CopyButton({
  done,
  label,
  doneLabel,
  ...rest
}: {
  done: boolean;
  label: string;
  doneLabel: string;
} & ComponentProps<'button'>) {
  return (
    <button
      type="button"
      data-done={done || undefined}
      aria-label={done ? doneLabel : label}
      {...rest}
    >
      <svg
        className="rx-copy"
        viewBox="0 0 20 20"
        width="20"
        height="20"
        aria-hidden
      >
        <path d="M5.6 12.6h-.8A1.8 1.8 0 0 1 3 10.8V4.8A1.8 1.8 0 0 1 4.8 3h6a1.8 1.8 0 0 1 1.8 1.8v.8" />
        <rect x="7.4" y="7.4" width="9.6" height="9.6" rx="1.9" />
        <circle cx="10" cy="10" r="7.6" pathLength={1} />
        <path d="m6.7 10.2 2.3 2.3 4.4-4.8" pathLength={1} />
      </svg>
      <span className="rx-letters">
        <Letters text={label} on={!done} />
        <Letters text={doneLabel} on={done} />
      </span>
    </button>
  );
}

/* ---------------------------------------------------------------- choice */

export type Option<T extends string> = {
  key: T;
  text: string;
  count?: number;
  glyph?: ReactNode;
  lang?: string;
};
/**
 * One choice out of a few. A window slides over a second copy of the words, so each letter turns exactly where the edge
 * passes it; the edge that leads moves first. The same control as on Approvals. `calm` is the quiet one inside dialogs.
 */
export function Seg<T extends string>({
  label,
  options,
  value,
  onChange,
  calm,
  fill,
  className = '',
}: {
  label: string;
  options: readonly Option<T>[];
  /** Empty when what is chosen is not among them. */
  value: T | null;
  onChange: (v: T) => void;
  calm?: boolean;
  /** Takes the whole width, in equal parts. */
  fill?: boolean;
  className?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const was = useRef<number | null>(null);
  const at = options.findIndex((o) => o.key === value);
  useLayoutEffect(() => {
    const box = row.current!;
    const lid = top.current!;
    const place = () => {
      const el = box.children[at] as HTMLElement | undefined;
      if (!el) return;
      lid.style.setProperty('--rx-l', `${el.offsetLeft}px`);
      lid.style.setProperty(
        '--rx-r',
        `${box.offsetWidth - el.offsetLeft - el.offsetWidth}px`,
      );
    };
    const left = (box.children[at] as HTMLElement | undefined)?.offsetLeft ?? 0;
    lid.dataset.way = left >= (was.current ?? left) ? 'right' : 'left';
    was.current = left;
    place();
    const id = requestAnimationFrame(() => (lid.dataset.live = ''));
    const see = new ResizeObserver(place);
    see.observe(box);
    return () => {
      cancelAnimationFrame(id);
      see.disconnect();
    };
  }, [at, options]);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowDown: 1, ArrowUp: -1, ArrowLeft: -1, ArrowRight: 1 }[
      e.key
    ];
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    const flip =
      /Left|Right/.test(e.key) &&
      getComputedStyle(e.currentTarget).direction === 'rtl';
    const n = options.length;
    const to = (Math.max(0, at) + (flip ? -by : by) + n) % n;
    onChange(options[to]!.key);
    (row.current!.children[to] as HTMLElement).focus();
  };
  const face = (o: Option<T>) => (
    <Fragment>
      {o.glyph}
      <span lang={o.lang}>{o.text}</span>
      {o.count === undefined ? null : <b>{o.count}</b>}
    </Fragment>
  );
  return (
    <div
      className={`rx-seg ${className}`}
      data-calm={calm || undefined}
      data-fill={fill || undefined}
      data-none={at < 0 || undefined}
    >
      <div
        ref={row}
        role="radiogroup"
        aria-label={label}
        className="rx-seg-row"
        onKeyDown={onKeyDown}
      >
        {options.map((o, i) => (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={i === at}
            tabIndex={i === Math.max(0, at) ? 0 : -1}
            onClick={() => onChange(o.key)}
          >
            {face(o)}
          </button>
        ))}
      </div>
      <div className="rx-seg-lift" aria-hidden>
        <div ref={top} className="rx-seg-row rx-seg-top">
          {options.map((o) => (
            <span key={o.key}>{face(o)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Empty({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children?: ReactNode;
}) {
  return (
    <div className="rx-empty">
      <h2>{title}</h2>
      <p>{hint}</p>
      {children}
    </div>
  );
}
