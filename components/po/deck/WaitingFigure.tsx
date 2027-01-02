/**
 * A waiting number where only "at least" is known (T02-C-frame, coach summary R1). Seen as "7+", the plus kept with its
 * number inside Arabic, Western digits; heard as "at least 7" / «7 على الأقل». Without `more` every helper gives exactly
 * what the Deck drew before, so the owners' cards, rows and bars are unchanged.
 */
import { createElement, Fragment, type ReactNode } from 'react';
import { figure, type DeckCopy } from './copy';
import type { Waiting } from './core';

type Some = Pick<Waiting, 'n' | 'more'>;

/** As seen. */
export const waitingFigure = (w: Some) =>
  w.more ? `\u2066${figure(w.n)}+\u2069` : figure(w.n);

/** As heard. */
export const waitingSpoken = (w: Some, c: DeckCopy) =>
  w.more ? c.atLeast.replace('{n}', figure(w.n)) : figure(w.n);

/** Seen "7+", heard "at least 7". */
export function WaitingFigure({ w, c }: { w: Some; c: DeckCopy }) {
  if (!w.more) return createElement(Fragment, null, figure(w.n));
  return createElement(
    Fragment,
    null,
    createElement('span', { 'aria-hidden': true }, waitingFigure(w)),
    createElement('span', { className: 'sr-only' }, waitingSpoken(w, c)),
  );
}

/** A sentence with the number in it: plain text as before without `more`, else seen and heard apart. */
export function waitingIn(template: string, w: Some, c: DeckCopy): ReactNode {
  if (!w.more) return template.replace('{n}', figure(w.n));
  const [before = '', after = ''] = template.split('{n}');
  return createElement(
    Fragment,
    null,
    before,
    createElement(WaitingFigure, { w, c }),
    after,
  );
}
