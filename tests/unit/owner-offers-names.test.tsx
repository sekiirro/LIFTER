// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Chooser } from '../../components/packages/offers/Chooser';
import type {
  Locale,
  Offer,
  Shelf,
} from '../../components/packages/offers/model';
import { useShelf } from '../../components/packages/offers/shelf';
import { Stage } from '../../components/packages/offers/Stage';
import { shelfFor } from '../../components/packages/offers/sample';

function Page({ shelf, l }: { shelf: Shelf; l: Locale }) {
  const desk = useShelf(shelf);
  return (
    <>
      <Stage desk={desk} l={l} onLink={vi.fn()} />
      <Chooser desk={desk} l={l} />
    </>
  );
}
const draw = (shelf: Shelf, l: Locale = 'en') => {
  document.body.innerHTML = renderToStaticMarkup(<Page shelf={shelf} l={l} />);
  const all = (s: string) =>
    [...document.querySelectorAll(s)].map((e) =>
      e.textContent!.replace(/\s+/g, ' ').trim(),
    );
  return {
    switches: all('.of-prices'),
    also: all('.of-also'),
    cells: all('.of-cell'),
    page: document.body.textContent!,
  };
};
const same = (shelf: Shelf): Shelf => ({
  ...shelf,
  offers: shelf.offers.map((o): Offer => ({ ...o, name: 'Move Better' })),
});

it('calls two different packages two packages, never a price and its offer', () => {
  const { switches, also, cells, page } = draw(shelfFor('named'));
  expect(switches).toHaveLength(2);
  for (const x of switches) {
    expect(x).toMatch(/^Two different packages/);
    expect(x).toContain('Move Better Starter');
    expect(x).toContain('Strength and Fitness');
  }
  expect(also.every((x) => /^Another package/.test(x))).toBe(true);
  expect(cells.some((x) => x.includes('Another package Strength'))).toBe(true);
  expect(page).not.toMatch(/offer price|regular price|cheaper|sav(e|ing)/i);
  expect(draw(shelfFor('named'), 'ar').page).not.toMatch(
    /سعر العرض|السعر العادي/,
  );
});
it('keeps the offer price for a real offer on one package', () => {
  const { switches, cells, page } = draw(same(shelfFor('promos')));
  expect(switches.length).toBeGreaterThan(0);
  for (const x of switches) expect(x).toMatch(/^Regular price.*Offer price/);
  expect(cells.filter((x) => /Offer price [\d,]+$/.test(x))).toHaveLength(2);
  expect(page).not.toMatch(/different packages|another package/i);
});
it.each(['en', 'ar'] as const)(
  'names every button with the words one sees on it (%s)',
  (l) => {
    for (const kind of ['named', 'promos'] as const) {
      draw(shelfFor(kind), l);
      const flat = (x: string) => x.replace(/\s+/g, ' ').trim();
      const go = document.querySelector('.of-go')!;
      expect(flat(go.getAttribute('aria-label')!)).toContain(
        flat(go.textContent!),
      );
      /* The cells take their name from what stands in them. */
      for (const cell of document.querySelectorAll('.of-cell')) {
        expect(cell.hasAttribute('aria-label')).toBe(false);
        expect(cell.textContent).toMatch(/EGP|USD/);
      }
    }
  },
);
it('gives way to the regular price of the same package when an offer ends, never to another package', () => {
  const ended = (shelf: Shelf) => {
    const offer = shelf.offers.find((o) => o.season && o.months === 6)!;
    const { result, rerender } = renderHook(
      (x: Shelf) => useShelf(x, { link: offer.id }),
      { initialProps: shelf },
    );
    expect(result.current.a).toBe(offer);
    rerender({ ...shelf, offers: shelf.offers.filter((o) => o !== offer) });
    return { offer, now: result.current };
  };
  const real = ended(same(shelfFor('promos')));
  expect(real.now.a).toMatchObject({ season: null, months: 6, level: 2 });
  expect(real.now.before[real.now.hand]).toBe(real.offer);
  const other = ended(shelfFor('named'));
  expect(other.now.before).toEqual([null, null]);
  /* The page opens as if it were new. */
  expect(other.now.b).not.toBeNull();
});
