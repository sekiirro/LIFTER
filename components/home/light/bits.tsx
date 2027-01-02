'use client';

/** Small things several parts of the page draw the same way. */
import NumberFlow from '@number-flow/react';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { memo, type ReactNode } from 'react';
import { day as dayText } from '../../po/overview/command/shared';
import { Peep } from '../../po/people/Peep';
import { initialsOf, money } from '../day/bits';
import type { Coach, Item } from '../day/model';
import { useLight } from './decide';

export const whole = (minor: number) =>
  new Intl.NumberFormat('en').format(Math.round(minor / 100));

/** Sunday 27 December. The year only when it is another one. */
export function useDates() {
  const { locale } = useLight();
  return {
    long: (iso: string) =>
      dayText(iso, locale, { weekday: 'long', day: 'numeric', month: 'long' }),
    date: (iso: string) =>
      dayText(iso, locale, { day: 'numeric', month: 'long' }),
    /** For a narrow key. Arabic months have no short form. */
    brief: (iso: string) =>
      dayText(iso, locale, { day: 'numeric', month: 'short' }),
    weekday: (iso: string) => dayText(iso, locale, { weekday: 'long' }),
    /** Under a column. */
    short: (iso: string) => dayText(iso, locale, { weekday: 'short' }),
    month: (iso: string) => dayText(iso, locale, { month: 'long' }),
  };
}

/** A number that is a word for one and two in Arabic belongs to sentences. This is the figure itself. */
export const Roll = memo(function Roll({ n }: { n: number }) {
  return (
    <span dir="ltr" className="hm-roll">
      <NumberFlow
        value={n}
        locales="en"
        /* In words: a bare one reaches this element empty, and then its digits are read out as well. */
        aria-hidden="true"
        transformTiming={{
          duration: 520,
          easing: 'cubic-bezier(0.32,0.72,0,1)',
        }}
      />
      <span className="hm-sr">{n.toLocaleString('en-US')}</span>
    </span>
  );
});

/** Digits under digits and currencies under currencies, whatever the language around them. */
export function Sum({ i }: { i: Item }) {
  if (!i.amountMinor) return null;
  const [n, c] = money(i.amountMinor, i.currency)
    .replace(/[\u2066-\u2069]/g, '')
    .split(/\s+/);
  return (
    <span className="hm-sum" dir="ltr">
      <b>{n}</b> <small>{c}</small>
    </span>
  );
}

/** Small and round, only the face. */
export const Face = memo(function Face({ c }: { c: Pick<Coach, 'figure'> }) {
  return (
    <span className="hm-face" aria-hidden>
      <Peep f={c.figure} grounds="blues" />
    </span>
  );
});

/** Somebody who isn't in yet: their letters in an open ring. */
export function Newcomer({ name }: { name: string }) {
  return (
    <span className="hm-new" aria-hidden>
      <bdi>{initialsOf(name)}</bdi>
    </span>
  );
}

/** Which payment of how many. The ones before it are closed, this one is the open piece. */
export function Steps({ at, of }: { at: number; of: number }) {
  const gap = of > 1 ? 9 : 0;
  const one = 100 / of;
  return (
    <span className="hm-steps" aria-hidden>
      <svg viewBox="0 0 40 40">
        {Array.from({ length: of }, (_, k) => (
          <circle
            key={k}
            cx="20"
            cy="20"
            r="17"
            pathLength={100}
            data-is={k + 1 < at ? 'paid' : k + 1 === at ? 'this' : 'next'}
            strokeDasharray={`${one - gap} ${100 - one + gap}`}
            strokeDashoffset={-(k * one + gap / 2)}
          />
        ))}
      </svg>
      <b>{at}</b>
    </span>
  );
}

export function Go({ href, children }: { href: string; children: ReactNode }) {
  return (
    /* Fetched when a pointer or the focus comes near, not for being on the screen. */
    <Link className="hm-link" href={href} prefetch={false}>
      {children}
      <ChevronRight size={16} className="dk-flip" aria-hidden />
    </Link>
  );
}

/** The sign of a group: what it is, how many, its name. The same shape everywhere, so a group is found by its edge. */
export const Sign = memo(function Sign({
  icon: Icon,
  n,
  children,
}: {
  icon: LucideIcon;
  n?: number | null;
  children: ReactNode;
}) {
  return (
    <h2 className="hm-sign">
      <i aria-hidden>
        <Icon size={18} strokeWidth={2.2} />
      </i>
      <span>{children}</span>
      {n === undefined || n === null ? null : (
        /* A small count changes at once; only sums of money roll. */
        <b key={n}>{n.toLocaleString('en-US')}</b>
      )}
    </h2>
  );
});
