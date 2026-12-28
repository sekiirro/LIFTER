'use client';

import NumberFlow from '@number-flow/react';
import { RotateCw } from 'lucide-react';
import {
  createContext,
  useContext,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import type { Locale } from '../../../../lib/design/preferences';
import type { OverviewCopy } from '../../../../lib/platform-owner/command-center.copy';
import type { DueTotal } from '../../../../lib/platform-owner/command-center-overview';
import { dates, money } from '../format';

export type Overview = {
  locale: Locale;
  t: OverviewCopy;
  /** Turns a platform route into a link the host understands. */
  href: (route: string) => string;
  /** The workspace the page is looking at; null is the whole platform. */
  focusName: string | null;
  retry: () => void;
  pending: boolean;
};
export const OverviewContext = createContext<Overview | null>(null);
export function useOverview(): Overview {
  const value = useContext(OverviewContext);
  if (!value) throw new Error('useOverview needs an OverviewContext');
  return value;
}

export const numberLocale = (locale: Locale) =>
  locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en';

/**
 * A number that rolls when its value changes. A new language is a new number: the digits are the same,
 * and one that lived on would slide across the page from where the old layout had it.
 */
export function Count({ value }: { value: number }) {
  const { locale } = useOverview();
  return (
    <bdi dir="ltr" className="tabular-nums">
      <NumberFlow key={locale} value={value} locales={numberLocale(locale)} />
    </bdi>
  );
}

/** Exact amount; the decimals are left out only when they are zero. */
export const amount = (minor: string, currency: string, locale: Locale) =>
  money(minor, currency, locale).replace(/[.]0+(?=\D|$)/, '');

export function Amounts({ rows }: { rows: readonly DueTotal[] }) {
  const { locale } = useOverview();
  return (
    <span className="cco-amounts">
      {rows.map((row) => (
        <bdi key={row.currency} dir="ltr" className="tabular-nums">
          {amount(row.amountMinor, row.currency, locale)}
        </bdi>
      ))}
    </span>
  );
}

/** A month by name; the year only when it is not this one. */
export function monthName(month: string, asOf: string, locale: Locale) {
  return day(`${month}-15`, locale, {
    month: 'long',
    year: month.slice(0, 4) === asOf.slice(0, 4) ? undefined : 'numeric',
  });
}

export function day(
  date: string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions,
) {
  return dates(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    ...options,
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}

/** Two letters for a workspace, as on its card in the shell. */
export function initials(name: string) {
  const words = name.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
  return words
    .slice(0, 2)
    .map((word) => [...word.replace(/^(ال)(?=.)/u, '')][0] ?? '')
    .join('')
    .toUpperCase();
}

/** A section title that says so when it covers one workspace only. */
export function Title({ id, children }: { id: string; children: ReactNode }) {
  const { focusName } = useOverview();
  return (
    <h2 id={id}>
      {children}
      {focusName ? <bdi className="cco-scope">{focusName}</bdi> : null}
    </h2>
  );
}

/** One part of the page that failed on its own. */
export function Failed({ children }: { children: ReactNode }) {
  const { t, retry, pending } = useOverview();
  return (
    <div className="cco-failed" role="status">
      <p>
        <strong>{children}</strong>
        <span>{t.failedSafe}</span>
      </p>
      <button
        type="button"
        className="cco-btn"
        onClick={retry}
        disabled={pending}
      >
        <RotateCw size={16} aria-hidden />
        {t.retry}
      </button>
    </div>
  );
}

/**
 * A chart axis that is one tab stop. Time runs left to right in both languages, so the right arrow is
 * always later. `rest` is the step on show before anyone touches it. Pointing previews a step, pressing
 * keeps it, Escape lets go. The pointer always belongs to the nearest step, so the gaps between marks
 * never drop the preview. `onKeep` hands the kept step to the caller, which then never lets go of it.
 * `mirrored` is for an axis that is not time and follows the reading direction.
 */
export function useAxis(
  length: number,
  rest: number | null,
  onKeep?: (step: number) => void,
  mirrored = false,
) {
  const [kept, setKept] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const clamp = (n: number | null) =>
    n === null || length === 0 ? null : Math.min(n, length - 1);
  const at = clamp(over ?? kept);
  const find = (event: PointerEvent<HTMLElement>) => {
    let best: number | null = null;
    let least = Infinity;
    for (const step of event.currentTarget.querySelectorAll<HTMLElement>(
      '[data-step]',
    )) {
      const box = step.getBoundingClientRect();
      const away = Math.abs(event.clientX - (box.left + box.width / 2));
      if (away < least) {
        least = away;
        best = Number(step.dataset.step);
      }
    }
    return best;
  };
  const keep = (step: number) => {
    setKept(step);
    onKeep?.(step);
  };
  return {
    at,
    over: clamp(over),
    kept: clamp(kept),
    /** Moves the kept step without calling back, for a caller that follows its own scrolling. */
    follow: setKept,
    props: {
      role: 'slider',
      tabIndex: 0,
      'aria-orientation': 'horizontal',
      'aria-valuemin': 0,
      'aria-valuemax': Math.max(0, length - 1),
      'aria-valuenow': at ?? Math.max(0, rest ?? 0),
      onKeyDown: (event: KeyboardEvent) => {
        const [on, back] = mirrored
          ? (['ArrowLeft', 'ArrowRight'] as const)
          : (['ArrowRight', 'ArrowLeft'] as const);
        const from = kept ?? rest ?? (event.key === on ? -1 : length);
        const next = {
          [on]: from + 1,
          [back]: from - 1,
          Home: 0,
          End: length - 1,
        }[event.key];
        if (event.key === 'Escape' && kept !== null && !onKeep) {
          // Lets go of the step first; a second Escape closes whatever holds the chart.
          event.preventDefault();
          event.stopPropagation();
          setKept(null);
        }
        if (next === undefined) return;
        event.preventDefault();
        setOver(null);
        keep(Math.max(0, Math.min(length - 1, next)));
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => setOver(find(event)),
      onPointerLeave: () => setOver(null),
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        const step = find(event);
        if (step === null) return;
        if (step === kept && !onKeep) setKept(null);
        else keep(step);
      },
    } as const,
  };
}

/** Two to four choices that swap a view in place. */
export function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
  ...rest
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  'data-tour'?: string;
}) {
  return (
    <div className="cco-seg" role="radiogroup" aria-label={label} {...rest}>
      {options.map((option, i) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          onClick={() => onChange(option.value)}
          onKeyDown={(event) => {
            const rtl =
              getComputedStyle(event.currentTarget).direction === 'rtl';
            const by = {
              ArrowRight: rtl ? -1 : 1,
              ArrowLeft: rtl ? 1 : -1,
              ArrowDown: 1,
              ArrowUp: -1,
            }[event.key];
            if (!by) return;
            event.preventDefault();
            const next = (i + by + options.length) % options.length;
            onChange(options[next]!.value);
            const group = event.currentTarget.parentElement;
            (group?.children[next] as HTMLElement | undefined)?.focus();
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
