'use client';

/* How foods, amounts and differences are written, the same way everywhere. */
import { macroShares } from './split';
import { Info } from 'lucide-react';
import { Tooltip } from 'radix-ui';
import { useRef, useState } from 'react';
import type { NutritionQuantity } from '../../../../lib/plans/nutrition/types';
import type {
  FoodState,
  LabFood,
  Macros,
} from '../../../../lib/nutrition-lab/types';
import { isReference } from '../../../../lib/nutrition-lab/foods';
import { showGrams, showKcal } from '../../../../lib/nutrition-lab/totals';
import { nameOf, useLab, useLabStore, useT } from './store';

type T = (ar: string, en: string) => string;

export { macroShares, mainMacro } from './split';

/** The list of foods did not come. Said where a food was looked for, with the way to ask again. */
export function NoFoods() {
  const lab = useLabStore();
  const t = useT();
  return (
    <>
      <span>
        {t('مكتبة الأكل ما وصلتش.', 'The food library did not arrive.')}
      </span>{' '}
      <button
        type="button"
        className="nx-link"
        onClick={() => lab.foodsAgain()}
      >
        {t('جرّب تاني', 'Try again')}
      </button>
    </>
  );
}

export const MACROS = [
  { key: 'protein', ar: 'بروتين', en: 'Protein', shortAr: 'ب', shortEn: 'P' },
  { key: 'carbs', ar: 'كارب', en: 'Carbs', shortAr: 'ك', shortEn: 'C' },
  { key: 'fat', ar: 'دهون', en: 'Fat', shortAr: 'د', shortEn: 'F' },
] as const;

export const STATE: Record<FoodState, [string, string] | null> = {
  raw: ['وزن ني', 'raw weight'],
  dry: ['وزن ناشف', 'dry weight'],
  cooked: ['وزن مطبوخ', 'cooked weight'],
  drained: ['وزن مصفّى', 'drained weight'],
  ready: null,
};
/** Foods whose weight changes with cooking. A banana is always "raw", and saying so is noise. */
const COOKED_GROUPS = new Set([
  'poultry',
  'red-meat',
  'processed-meat',
  'fish',
  'seafood',
  'rice-grain',
  'pasta',
  'cereal',
  'legume',
  'starchy-veg',
]);
export const stateText = (food: LabFood, t: T) => {
  const text = STATE[food.state];
  if (!text) return null;
  if (food.group !== null && !COOKED_GROUPS.has(food.group)) return null;
  // The name often says it already: "رز أبيض مطبوخ", "Rolled oats (dry)".
  const name = `${food.names.ar} ${food.names.en}`.toLowerCase();
  const said = {
    raw: /ني|raw|uncooked/,
    dry: /ناشف|جاف|dry/,
    cooked:
      /مطبوخ|مشوي|مسلوق|محمر|مقلي|في الفرن|cooked|grilled|boiled|roast|fried/,
    drained: /مصف|drained/,
    ready: /$^/,
  }[food.state];
  return said.test(name) ? null : t(...text);
};

/** What the catalogue says about a food now, also for a plan that still points at an older version. */
export const useFacts = (foodId: string | undefined) =>
  useLab((s) => (foodId ? s.index.byId.get(foodId) : undefined));

/** The mark inside a list row, where nothing else may be pressed. The words are for screen readers. */
export function EstimateMark({ food }: { food: LabFood | undefined }) {
  const t = useT();
  if (food?.trust !== 'estimated') return null;
  return (
    <span className="nx-est" data-still="">
      <Info size={14} strokeWidth={1.75} aria-hidden />
      <span className="sr-only">{t('قيم تقديرية', 'Estimated values')}</span>
    </span>
  );
}

/** The same mark as a button: hovering, focusing or tapping it says why the values are estimates. */
export function Estimate({ food }: { food: LabFood | undefined }) {
  const t = useT();
  const locale = useLabStore().get().init.locale;
  const [open, setOpen] = useState(false);
  const was = useRef(false);
  if (food?.trust !== 'estimated' || !food.note) return null;
  return (
    <Tooltip.Root open={open} onOpenChange={setOpen}>
      <Tooltip.Trigger
        type="button"
        className="nx-est"
        aria-label={t(
          `قيم ${food.names.ar} تقديرية`,
          `${food.names.en}: estimated values`,
        )}
        onPointerDown={() => {
          was.current = open;
        }}
        onClick={(event) => {
          // A finger has no hover, so a tap opens it and the next one closes it.
          event.preventDefault();
          event.stopPropagation();
          const { pointerType } = event.nativeEvent as PointerEvent;
          setOpen(pointerType === 'mouse' || !was.current);
        }}
      >
        <Info size={14} strokeWidth={1.75} aria-hidden />
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          className="nx-tip"
          data-long=""
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          side="top"
          sideOffset={4}
          collisionPadding={12}
        >
          {nameOf(food.note, locale)}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** A food's name in a list, with its mark. */
export function FoodName({ food }: { food: LabFood }) {
  const locale = useLabStore().get().init.locale;
  return (
    <>
      <span dir="auto">{nameOf(food.names, locale)}</span>
      <EstimateMark food={food} />
    </>
  );
}

const ORIGIN: Record<NonNullable<LabFood['origin']>, [string, string]> = {
  usda: ['قاعدة بيانات الأغذية الأمريكية (USDA)', 'USDA FoodData Central'],
  'egypt-nni': [
    'جداول الأغذية المصرية، المعهد القومي للتغذية',
    'Food Composition Tables for Egypt, National Nutrition Institute',
  ],
  database: ['جداول أغذية منشورة', 'Published food composition tables'],
  manufacturer: ['موقع الشركة', "The maker's website"],
  label: ['ملصق العبوة', 'The label on the pack'],
};

/** Per 100, the note and the source. For the coach who asks, never in the way. */
export function FoodFacts({ food }: { food: LabFood }) {
  const t = useT();
  const locale = useLabStore().get().init.locale;
  return (
    <div className="nx-facts">
      <p>
        <span>
          {food.basis === 'g'
            ? t('لكل 100 جم', 'Per 100 g')
            : t('لكل 100 مل', 'Per 100 ml')}
        </span>
        <b>
          <bdi dir="ltr">{showKcal(food.per100.kcal)}</bdi> {t('سعرة', 'kcal')}
        </b>
        <MacroLine macros={food.per100} t={t} />
      </p>
      {food.note && <p>{nameOf(food.note, locale)}</p>}
      {food.origin && (
        <p className="nx-quiet">
          {t('المصدر', 'Source')}: {t(...ORIGIN[food.origin])}
        </p>
      )}
    </div>
  );
}

/** A unit in a list of units, where no amount stands before it. */
export function unitAlone(
  food: LabFood | undefined,
  unit: NutritionQuantity['unit'],
  locale: 'ar' | 'en',
) {
  if (unit.kind === 'basis')
    return locale === 'ar' ? (unit.value === 'g' ? 'جم' : 'مل') : unit.value;
  const name = nameOf(
    food?.servings.find((serving) => serving.unitKey === unit.unitKey),
    locale,
  );
  return name.trim().replace(/^1\s+(?!\/)/, '') || unit.unitKey;
}
/** A unit after its amount. */
export const unitName = (
  food: LabFood | undefined,
  quantity: NutritionQuantity,
  locale: 'ar' | 'en',
) =>
  quantity.unit.kind === 'basis'
    ? unitAlone(food, quantity.unit, locale)
    : portion(unitAlone(food, quantity.unit, locale));
/**
 * A portion after its amount. The catalogue names many with a figure of their own, which would read as part of the amount: it is
 * "3 large eggs", not "3 1 large eggs", and "2 × 1/4 cup", not "2 1/4 cup". The plan books write them the same way.
 */
export const portion = (name: string) => {
  const bare = name.trim().replace(/^1\s+(?!\/)/, '');
  return /^\d/.test(bare) ? `× ${bare}` : bare;
};

export function Amount({
  food,
  quantity,
}: {
  food: LabFood | undefined;
  quantity: NutritionQuantity;
}) {
  const locale = useLabStore().get().init.locale;
  return (
    <span className="nx-amount">
      <bdi dir="ltr">{quantity.value}</bdi> {unitName(food, quantity, locale)}
    </span>
  );
}

/** Units a coach would really pick. The bare "100 g" row of the catalogue is not one of them. */
export const unitsOf = (food: LabFood, now: NutritionQuantity) => [
  { kind: 'basis' as const, value: food.basis },
  ...food.servings
    .filter(
      (serving) =>
        !isReference(serving) ||
        (now.unit.kind === 'serving' && now.unit.unitKey === serving.unitKey),
    )
    .map((serving) => ({ kind: 'serving' as const, unitKey: serving.unitKey })),
];

/** "+12" and "−30" with a real minus, always read left to right. */
export function Delta({
  value,
  macro,
  unit,
}: {
  value: number;
  macro?: 'protein' | 'carbs' | 'fat';
  unit?: string;
}) {
  const text = macro ? showGrams(Math.abs(value)) : showKcal(Math.abs(value));
  const sign = text === '0' ? '' : value > 0 ? '+' : '−';
  return (
    <span
      className="nx-delta"
      data-macro={macro}
      data-zero={!sign || undefined}
    >
      <bdi dir="ltr">
        {sign}
        {text}
      </bdi>
      {unit && ` ${unit}`}
    </span>
  );
}

export function MacroLine({ macros, t }: { macros: Macros; t: T }) {
  return (
    <span className="nx-macroline">
      {MACROS.map((macro) => (
        <span key={macro.key} data-macro={macro.key}>
          <i aria-hidden />
          <span className="sr-only">{t(macro.ar, macro.en)}</span>
          <span aria-hidden>{t(macro.shortAr, macro.shortEn)}</span>{' '}
          <bdi dir="ltr">{showGrams(macros[macro.key])}</bdi>
        </span>
      ))}
    </span>
  );
}

/** A meal as one bar: as long as its calories beside the heaviest meal of the day, cut by where they come from. */
export function SplitBar({
  macros,
  most,
  lens,
}: {
  macros: Macros;
  most: number;
  lens?: string | null;
}) {
  const shares = macroShares(macros);
  return (
    <span className="nx-map-bar" aria-hidden>
      <span
        style={{ inlineSize: `${most > 0 ? (macros.kcal / most) * 100 : 0}%` }}
      >
        {MACROS.map((macro, i) => (
          <i
            key={macro.key}
            data-macro={macro.key}
            data-off={(lens && lens !== macro.key) || undefined}
            style={{ flexGrow: Math.max(shares[i]!, 0.0001) }}
          />
        ))}
      </span>
    </span>
  );
}

export function MacroBar({ macros }: { macros: Macros }) {
  const shares = macroShares(macros);
  return (
    <span className="nx-bar3" aria-hidden>
      {MACROS.map((macro, i) => (
        <i
          key={macro.key}
          data-macro={macro.key}
          style={{ flexGrow: Math.max(shares[i]!, 0.0001) }}
        />
      ))}
    </span>
  );
}
