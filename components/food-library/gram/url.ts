/** What the address remembers: the words, the open food with its amount, and what stands beside it. Pure. */
import type { MatchBy } from '../../../lib/nutrition-lab/equivalents';
import type { LabFood } from '../../../lib/nutrition-lab/types';
import {
  NO_FILTERS,
  type Filters,
  type Measure,
} from '../../../lib/food-library/ask';
import { FREE_OF, KIND } from './kinds';
import type { NutritionQuantity } from '../../../lib/plans/nutrition/types';
import type { Beside, Shelf, State } from './store';

export type Address = {
  text: string;
  measure: Measure;
  shelf: Shelf;
  open: string | null;
  amount: { value: string; unit: string } | null;
  beside: Beside | null;
  mode: State['mode'];
  from: string | null;
  filters: Filters;
};
const ONE: {
  [K in 'weighed' | 'basis' | 'trust' | 'made' | 'diet']: readonly NonNullable<
    Filters[K]
  >[];
} = {
  weighed: ['raw', 'cooked'],
  basis: ['g', 'ml'],
  trust: ['verified', 'estimated'],
  made: ['plain', 'brand'],
  diet: ['vegetarian', 'vegan'],
};
/** What is left out, as short words: `f=cooked,fish,no-gluten`. A word nobody knows is skipped. */
export function readFilters(text: string | null): Filters {
  const words = new Set((text ?? '').slice(0, 400).split(','));
  const one = <K extends keyof typeof ONE>(key: K) =>
    (ONE[key] as readonly string[]).find((word) => words.has(word)) ?? null;
  return {
    ...NO_FILTERS,
    groups: Object.keys(KIND).filter((group) => words.has(group)),
    without: FREE_OF.map(([key]) => key as string).filter((key) =>
      words.has(`no-${key}`),
    ),
    ...({
      weighed: one('weighed'),
      basis: one('basis'),
      trust: one('trust'),
      made: one('made'),
      diet: one('diet'),
    } as Pick<Filters, keyof typeof ONE>),
  };
}
export const writeFilters = (f: Filters) =>
  [
    f.weighed,
    f.basis,
    f.trust,
    f.made,
    f.diet,
    ...f.groups,
    ...f.without.map((key) => `no-${key}`),
  ]
    .filter(Boolean)
    .join(',');
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SHELVES = new Set<Shelf>([
  'all',
  'estimated',
  'team',
  'hidden',
  'mine',
  'ours',
]);
const BYS = new Set<MatchBy>(['kcal', 'protein', 'carbs', 'fat']);

export function readAddress(search: string): Address {
  const p = new URLSearchParams(search);
  const id = (value: string | null) => (value && ID.test(value) ? value : null);
  const per = p.get('per') ?? '';
  const kcal = /^kcal(\d{1,4})$/.exec(per);
  const value = p.get('n');
  const ids = (p.get('with') ?? '')
    .split(',')
    .filter((one) => ID.test(one))
    .slice(0, 4);
  const by = p.get('by') as MatchBy | null;
  const shelf = p.get('show') as Shelf | null;
  return {
    text: (p.get('q') ?? '').slice(0, 120),
    measure:
      per === '100'
        ? { kind: 'hundred' }
        : kcal && Number(kcal[1]) > 0
          ? { kind: 'reach', by: 'kcal', value: Number(kcal[1]) }
          : { kind: 'usual' },
    shelf: shelf && SHELVES.has(shelf) ? shelf : 'all',
    open: id(p.get('food')),
    amount:
      value && /^\d{1,5}(\.\d{1,3})?$/.test(value) && Number(value) > 0
        ? { value, unit: (p.get('u') ?? '').slice(0, 60) }
        : null,
    beside: ids.length ? { ids, by: by && BYS.has(by) ? by : 'kcal' } : null,
    filters: readFilters(p.get('f')),
    from: p.has('new') ? id(p.get('from')) : null,
    mode: p.has('new')
      ? 'new'
      : p.has('edit') && id(p.get('food'))
        ? 'edit'
        : 'read',
  };
}
export function amountOf(
  food: LabFood,
  amount: Address['amount'],
): NutritionQuantity | null {
  if (!amount) return null;
  if (amount.unit === '' || amount.unit === food.basis)
    return { value: amount.value, unit: { kind: 'basis', value: food.basis } };
  return food.servings.some((one) => one.unitKey === amount.unit)
    ? { value: amount.value, unit: { kind: 'serving', unitKey: amount.unit } }
    : null;
}
export function writeAddress(s: State, search: string): string {
  const p = new URLSearchParams(search);
  for (const key of [
    'q',
    'per',
    'f',
    'show',
    'food',
    'n',
    'u',
    'with',
    'by',
    'new',
    'from',
    'edit',
    'cursor',
    'basis',
    'tab',
    'template',
  ])
    p.delete(key);
  if (s.text.trim()) p.set('q', s.text.trim());
  if (s.measure.kind === 'hundred') p.set('per', '100');
  if (s.measure.kind === 'reach') p.set('per', `kcal${s.measure.value}`);
  const f = writeFilters(s.filters);
  if (f) p.set('f', f);
  if (s.shelf !== 'all') p.set('show', s.shelf);
  if (s.mode === 'new') {
    p.set('new', '1');
    if (s.from) p.set('from', s.from);
  } else if (s.open) {
    p.set('food', s.open);
    const chosen = s.chosen[s.beside?.ids[0] ?? s.open];
    if (chosen) {
      p.set('n', chosen.value);
      p.set(
        'u',
        chosen.unit.kind === 'basis' ? chosen.unit.value : chosen.unit.unitKey,
      );
    }
    if (s.beside) {
      p.set('with', s.beside.ids.join(','));
      p.set('by', s.beside.by);
    }
    if (s.mode === 'edit') p.set('edit', '1');
  }
  const text = p.toString();
  return text ? `?${text}` : '';
}
