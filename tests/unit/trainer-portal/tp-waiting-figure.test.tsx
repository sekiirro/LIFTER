/* W01's condition for the four Deck files (T02-C-frame, R1): without `more` the owners' numbers are drawn exactly as
   before (0, 1, 99, 1,000, both languages); with it, seen "7+" and heard "at least 7". */
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { deckCopies, figure } from '../../../components/po/deck/copy';
import {
  WaitingFigure,
  waitingFigure,
  waitingIn,
  waitingSpoken,
} from '../../../components/po/deck/WaitingFigure';

const html = (node: unknown) =>
  renderToStaticMarkup(createElement(Fragment, null, node as never));

describe('owners: without more, nothing changes', () => {
  it.each([0, 1, 99, 1000])('%i in both languages', (n) => {
    for (const c of [deckCopies.en, deckCopies.ar]) {
      expect(waitingFigure({ n })).toBe(figure(n));
      expect(waitingSpoken({ n }, c)).toBe(figure(n));
      expect(html(createElement(WaitingFigure, { w: { n }, c }))).toBe(
        html(figure(n)),
      );
      /* Switcher row and card line: the very string the Deck drew before. */
      expect(waitingIn(c.waiting, { n }, c)).toBe(
        c.waiting.replace('{n}', figure(n)),
      );
      expect(waitingIn(c.waitingYou, { n }, c)).toBe(
        c.waitingYou.replace('{n}', figure(n)),
      );
    }
  });
});

describe('coach: at least', () => {
  it('seen 1,000+ with Western digits, the plus kept with its number; heard at least', () => {
    expect(waitingFigure({ n: 1000, more: true })).toBe('\u20661,000+\u2069');
    expect(waitingSpoken({ n: 7, more: true }, deckCopies.en)).toBe(
      'at least 7',
    );
    expect(waitingSpoken({ n: 7, more: true }, deckCopies.ar)).toBe(
      '7 على الأقل',
    );
    expect(
      html(
        waitingIn(deckCopies.ar.waiting, { n: 7, more: true }, deckCopies.ar),
      ),
    ).toBe(
      '<span aria-hidden="true">\u20667+\u2069</span><span class="sr-only">7 على الأقل</span> مستنيين',
    );
  });
});
