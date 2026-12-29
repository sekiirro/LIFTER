// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { Chooser } from '../../components/packages/offers/Chooser';
import type { Offer, Shelf } from '../../components/packages/offers/model';
import { useShelf } from '../../components/packages/offers/shelf';
import { Stage } from '../../components/packages/offers/Stage';
import { shelfFor } from '../../components/packages/offers/sample';

function Page({ shelf }: { shelf: Shelf }) {
  const desk = useShelf(shelf);
  return (
    <>
      <Stage desk={desk} l="en" onLink={vi.fn()} />
      <Chooser desk={desk} l="en" />
    </>
  );
}
const draw = (shelf: Shelf) => {
  document.body.innerHTML = renderToStaticMarkup(<Page shelf={shelf} />);
  const all = (s: string) =>
    [...document.querySelectorAll(s)].map((e) => e.textContent!.trim());
  return {
    prices: all('.of-prices em'),
    also: all('.of-also em'),
    cells: [...document.querySelectorAll('.of-cell')].map((e) =>
      e.getAttribute('aria-label')!,
    ),
  };
};
const same = (shelf: Shelf): Shelf => ({
  ...shelf,
  offers: shelf.offers.map((o): Offer => ({ ...o, name: 'Move Better' })),
});

it('says which package each price is, before it is chosen, when the names differ', () => {
  const { prices, also, cells } = draw(shelfFor('named'));
  expect(prices).toEqual([
    'Move Better Starter',
    'Strength and Fitness',
    'Move Better Starter',
    'Strength and Fitness for Busy Professionals',
  ]);
  expect(also).toEqual(['Strength and Fitness']);
  expect(cells.filter((x) => x.endsWith('Strength and Fitness'))).toHaveLength(
    1,
  );
  expect(document.body.textContent).not.toMatch(/cheaper|sav(e|ing)/i);
});
it('adds nothing where both have one name', () => {
  const { prices, also, cells } = draw(same(shelfFor('promos')));
  expect(prices).toEqual([]);
  expect(also).toEqual([]);
  expect(cells.filter((x) => /Offer price [\d,]+$/.test(x))).toHaveLength(2);
});
