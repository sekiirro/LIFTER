'use client';

/** What every part of the first page needs: the shell around it, sentences with things in them, money and the time. */
import { Fragment, useMemo, type ReactNode } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { useDeckContext } from '../../po/deck/context';
import { amountText } from '../../po/approvals/parts';
import { day as dayText } from '../../po/overview/command/shared';
import { initialsOf } from '../../shell/wo/types';
import type { Day } from './model';

export function useHome() {
  const shell = useDeckContext()!;
  return {
    shell,
    locale: shell.locale as Locale,
    /** The preview lives under its own address; the portal has none. */
    to: (path: string) => shell.href({ key: 'home', href: path }),
  };
}

/** A sentence with things in it. Each keeps its own direction. */
export function Fill({
  text,
  with: things,
}: {
  text: string;
  with: Record<string, ReactNode>;
}) {
  return text.split(/(\{\w+\})/).map((x, i) => {
    const k = /^\{(\w+)\}$/.exec(x)?.[1];
    return <Fragment key={i}>{k && k in things ? things[k] : x}</Fragment>;
  });
}

export const money = (minor: string, currency = 'EGP') =>
  amountText(minor, currency);

/** Cairo's day, never cut out of the moment: that is still yesterday's until two or three in the morning. */
export const whenOf = (d: Pick<Day, 'today' | 'asOf'>, locale: Locale) => ({
  day: dayText(d.today, locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }),
  time: new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Africa/Cairo',
  }).format(new Date(d.asOf)),
});
export function useWhen({ today, asOf }: Day, locale: Locale) {
  return useMemo(() => whenOf({ today, asOf }, locale), [today, asOf, locale]);
}
export { initialsOf };
