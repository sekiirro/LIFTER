'use client';

import { Search, SlidersHorizontal, X } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  countFilters,
  NO_FILTERS,
  type Ask,
  type Filters,
  type Measure,
} from '../../../lib/food-library/ask';
import { KIND_DRAWING } from '../../../lib/food-library/drawing';
import { Drawing } from './Food';
import { FREE_OF, KIND, kindGives } from './kinds';
import { Figure, Num, Tip } from './parts';
import {
  askOf,
  GROUPS,
  linesOf,
  useFl,
  useLocale,
  useStore,
  useT,
  type State,
} from './store';

const textOf = (s: State) => s.text;
const measureOf = (s: State) => s.measure;
const filtersOf = (s: State) => s.filters;
const besideOfState = (s: State) => s.beside;

/** The amount as it was read from the words, so a wrong reading is seen before it is used. */
function sayAsk(
  ask: Ask,
  t: (ar: string, en: string) => string,
): string | null {
  if (ask.reach) {
    const { by, value } = ask.reach;
    return by === 'kcal'
      ? `${value} ${t('سعر', 'kcal')}`
      : `${value} ${t('جم', 'g')} ${t({ protein: 'بروتين', carbs: 'كارب', fat: 'دهون' }[by], { protein: 'protein', carbs: 'carbs', fat: 'fat' }[by])}`;
  }
  if (ask.amount === null) return null;
  const units: Record<string, [string, string]> = {
    g: ['جم', 'g'],
    ml: ['مل', 'ml'],
    piece: ['حبة', 'piece'],
    cup: ['كوباية', 'cup'],
    tbsp: ['معلقة كبيرة', 'tablespoon'],
    tsp: ['معلقة صغيرة', 'teaspoon'],
    spoon: ['معلقة', 'spoon'],
    scoop: ['سكوب', 'scoop'],
    loaf: ['رغيف', 'loaf'],
    slice: ['شريحة', 'slice'],
    can: ['علبة', 'can'],
    pack: ['عبوة', 'pack'],
    plate: ['طبق', 'plate'],
  };
  const unit = ask.unit ? units[ask.unit] : null;
  return unit ? `${ask.amount} ${t(...unit)}` : String(ask.amount);
}

export function Find({
  field,
  onKey,
  listId,
  active,
}: {
  field: RefObject<HTMLInputElement | null>;
  /** Arrows, Enter and Escape belong to the page: they walk the list and never leave the field. */
  onKey: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  listId: string;
  active: string | undefined;
}) {
  const store = useStore();
  const t = useT();
  const text = useFl(textOf);
  const beside = useFl(besideOfState) !== null;
  return (
    <div className="gm-find" role="search">
      <Search size={20} strokeWidth={2} aria-hidden />
      <input
        ref={field}
        className="gm-find-field"
        type="search"
        dir="auto"
        value={text}
        placeholder={
          beside
            ? t('دوّر على بديل بالاسم', 'Find another by name')
            : t('رز مطبوخ 180 جم', 'cooked rice 180 g')
        }
        aria-label={
          beside
            ? t('دوّر على بديل بالاسم', 'Find another by name')
            : t(
                'دوّر على أكلة، ومعاها الكمية لو تحب',
                'Find a food, with an amount if you like',
              )
        }
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={120}
        role="combobox"
        aria-expanded
        aria-autocomplete="list"
        aria-controls={listId}
        aria-activedescendant={active}
        data-tour="food-search"
        onChange={(event) => store.set({ text: event.target.value })}
        onKeyDown={onKey}
      />
      {text ? (
        <button
          type="button"
          className="gm-x"
          aria-label={t('امسح البحث', 'Clear the search')}
          onClick={() => {
            store.set({ text: '' });
            field.current?.focus();
          }}
        >
          <X size={18} aria-hidden />
        </button>
      ) : (
        <kbd className="gm-slash" aria-hidden>
          /
        </kbd>
      )}
    </div>
  );
}

const same = (a: Measure, kind: Measure['kind']) => a.kind === kind;

/** For how much the list answers. Words in the field win; one press on a word here takes the amount back out of them. */
export function MeasureLine() {
  const store = useStore();
  const t = useT();
  const measure = useFl(measureOf);
  const ask = useFl(askOf);
  const beside = useFl(besideOfState);
  const said = sayAsk(ask, t);
  const [kcal, setKcal] = useState(200);
  const pick = (next: Measure) =>
    store.set((s) => ({ measure: next, text: askOf(s).query, chosen: {} }));
  const reach = (value: number) => {
    const next = Math.max(1, Math.min(9999, Math.round(value)));
    setKcal(next);
    store.set({
      measure: { kind: 'reach', by: 'kcal', value: next },
      chosen: {},
    });
  };
  if (beside) return null;
  return (
    <div
      className="gm-measure"
      role="group"
      aria-label={t('القيم لكمية قد إيه', 'Values for how much')}
    >
      {said ? (
        <span className="gm-word" data-on="">
          <bdi>{said}</bdi>
          <button
            type="button"
            className="gm-word-x"
            aria-label={t(
              'شيل الكمية من البحث',
              'Take the amount out of the search',
            )}
            onClick={() => pick(measure)}
          >
            <X size={14} aria-hidden />
          </button>
        </span>
      ) : (
        <div className="gm-seg">
          <button
            type="button"
            className="gm-word"
            data-on={same(measure, 'usual') ? '' : undefined}
            aria-pressed={same(measure, 'usual')}
            onClick={() => pick({ kind: 'usual' })}
          >
            {t('الحصة المعتادة', 'Usual serving')}
          </button>
          <button
            type="button"
            className="gm-word"
            data-on={same(measure, 'hundred') ? '' : undefined}
            aria-pressed={same(measure, 'hundred')}
            onClick={() => pick({ kind: 'hundred' })}
          >
            <Num>100</Num> {t('جم', 'g')}
          </button>
          {measure.kind === 'reach' ? (
            <span className="gm-word" data-on="">
              <Figure
                value={measure.value}
                label={t(
                  'السعرات اللي عايز تعرف كميتها',
                  'Calories to find the amount for',
                )}
                pullStep={10}
                onValue={reach}
                onStep={(by) => reach(Math.max(10, measure.value + by * 10))}
              />{' '}
              {t('سعر', 'kcal')}
            </span>
          ) : (
            <button
              type="button"
              className="gm-word"
              aria-pressed={false}
              onClick={() => pick({ kind: 'reach', by: 'kcal', value: kcal })}
            >
              <Num>{kcal}</Num> {t('سعر', 'kcal')}
            </button>
          )}
        </div>
      )}
      <Sift />
    </div>
  );
}

/** Leaves foods out. It never changes their order, and never guesses what nobody recorded. */
export function Sift() {
  const store = useStore();
  const t = useT();
  const locale = useLocale();
  const filters = useFl(filtersOf);
  const count = countFilters(filters);
  const set = (patch: Partial<Filters>) =>
    store.set({ filters: { ...filters, ...patch } });
  const toggle = (list: string[], key: string) =>
    list.includes(key) ? list.filter((one) => one !== key) : [...list, key];
  const word = (
    on: boolean,
    label: string,
    press: () => void,
    key?: string,
    drawing?: ReactNode,
  ) => (
    <button
      key={key ?? label}
      type="button"
      className="gm-word"
      data-on={on ? '' : undefined}
      aria-pressed={on}
      onClick={press}
    >
      {drawing}
      {label}
    </button>
  );
  const choice = <K extends 'weighed' | 'trust' | 'made' | 'basis' | 'diet'>(
    name: K,
    value: NonNullable<Filters[K]>,
    label: string,
  ) =>
    word(filters[name] === value, label, () =>
      set({
        [name]: filters[name] === value ? null : value,
      } as Partial<Filters>),
    );
  /* As wide as the list it changes, and standing on its edges. */
  const trigger = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState(396);
  return (
    <Popover.Root
      onOpenChange={(open) => {
        const side = trigger.current?.closest('.gm-side');
        if (open && side) setWidth(side.clientWidth + 24);
      }}
    >
      <Tip text={t('فلترة', 'Filter')}>
        <Popover.Trigger
          ref={trigger}
          className="gm-btn gm-sift"
          data-kind="icon"
          data-on={count ? '' : undefined}
          aria-label={
            count
              ? t(`فلترة، شغال ${count}`, `Filter, ${count} on`)
              : t('فلترة', 'Filter')
          }
        >
          <SlidersHorizontal size={18} aria-hidden />
          {count > 0 && <Num>{count}</Num>}
        </Popover.Trigger>
      </Tip>
      <Popover.Portal>
        <Popover.Content
          className="gm gm-pop gm-sift-pop"
          style={{ width }}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          lang={locale}
          align="end"
          alignOffset={-12}
          sideOffset={6}
          collisionPadding={8}
          aria-label={t('فلترة', 'Filter')}
        >
          <div className="gm-sift-in">
            <h3>{t('النوع', 'Kind')}</h3>
            <div className="gm-kinds">
              {GROUPS.map((group) =>
                word(
                  filters.groups.includes(group),
                  t(...KIND[group]!),
                  () => set({ groups: toggle(filters.groups, group) }),
                  group,
                  <Drawing id={KIND_DRAWING[group]} one={kindGives(group)} />,
                ),
              )}
            </div>
            <h3>{t('الوزن', 'Weighed')}</h3>
            <div>
              {choice('weighed', 'raw', t('قبل الطبخ', 'Before cooking'))}
              {choice('weighed', 'cooked', t('بعد الطبخ', 'After cooking'))}
            </div>
            <h3>{t('مسجّل إنه من غير', 'Recorded as free of')}</h3>
            <div>
              {FREE_OF.map(([key, ar, en]) =>
                word(
                  filters.without.includes(key),
                  t(ar, en),
                  () => set({ without: toggle(filters.without, key) }),
                  key,
                ),
              )}
            </div>
            <h3>{t('الأكلة نفسها', 'The food itself')}</h3>
            <div>
              {choice('made', 'plain', t('من غير ماركة', 'Plain'))}
              {choice('made', 'brand', t('ماركة', 'Brand'))}
              {choice('diet', 'vegetarian', t('نباتي', 'Vegetarian'))}
              {choice('diet', 'vegan', t('نباتي صرف', 'Vegan'))}
              {choice('basis', 'ml', t('بالمللي', 'By volume'))}
              {choice(
                'trust',
                'verified',
                t('قيم مؤكدة بس', 'Checked values only'),
              )}
            </div>
          </div>
          <div className="gm-sift-foot">
            <button
              type="button"
              className="gm-btn"
              data-kind="bare"
              disabled={!count}
              onClick={() => store.set({ filters: NO_FILTERS })}
            >
              {t('شيل الكل', 'Clear all')}
            </button>
            <Popover.Close className="gm-btn" data-kind="soft">
              <Left />
            </Popover.Close>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

const SAYS: Record<string, [string, string]> = {
  raw: ['قبل الطبخ', 'Before cooking'],
  cooked: ['بعد الطبخ', 'After cooking'],
  g: ['بالجرام', 'By weight'],
  ml: ['بالمللي', 'By volume'],
  verified: ['قيم مؤكدة', 'Checked values'],
  estimated: ['قيم تقديرية', 'Estimated values'],
  plain: ['من غير ماركة', 'Plain'],
  brand: ['ماركة', 'Brand'],
  vegetarian: ['نباتي', 'Vegetarian'],
  vegan: ['نباتي صرف', 'Vegan'],
};
/** What is being left out stays in sight, each with its own way back. */
export function Sifted() {
  const store = useStore();
  const t = useT();
  const filters = useFl(filtersOf);
  if (!countFilters(filters)) return null;
  const set = (patch: Partial<Filters>) =>
    store.set({ filters: { ...filters, ...patch } });
  const words: [string, string, () => void][] = [
    ...filters.groups.map((group): [string, string, () => void] => [
      group,
      t(...KIND[group]!),
      () => set({ groups: filters.groups.filter((one) => one !== group) }),
    ]),
    ...(['weighed', 'made', 'diet', 'basis', 'trust'] as const)
      .filter((key) => filters[key] !== null)
      .map((key): [string, string, () => void] => [
        key,
        t(...SAYS[filters[key]!]!),
        () => set({ [key]: null } as Partial<Filters>),
      ]),
    ...filters.without.map((key): [string, string, () => void] => {
      const [, ar, en] = FREE_OF.find(([one]) => one === key)!;
      return [
        `no-${key}`,
        t(`من غير ${ar}`, `No ${en}`),
        () => set({ without: filters.without.filter((one) => one !== key) }),
      ];
    }),
  ];
  return (
    <div
      className="gm-sifted"
      role="group"
      aria-label={t('الفلترة الشغالة', 'Filters that are on')}
    >
      {words.map(([key, label, drop]) => (
        <button
          key={key}
          type="button"
          className="gm-word"
          data-on=""
          aria-label={t(`شيل ${label}`, `Remove ${label}`)}
          onClick={drop}
        >
          {label}
          <X size={14} aria-hidden />
        </button>
      ))}
    </div>
  );
}

const linesNow = (s: State) => linesOf(s, s.text);
/** How many are left, while the choice is still open. */
function Left() {
  const t = useT();
  const lines = useFl(linesNow);
  const n = lines.reduce(
    (sum, line) => sum + (line.kind === 'food' ? 1 + (line.row.more ?? 0) : 0),
    0,
  );
  return n ? (
    <>
      {t('شوف', 'Show')} <Num>{n}</Num> {t('أكلة', n === 1 ? 'food' : 'foods')}
    </>
  ) : (
    <>{t('مفيش أكلة بالشكل ده', 'No such food')}</>
  );
}
