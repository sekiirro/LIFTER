'use client';

import {
  ArrowRight,
  Check,
  Copy,
  CopyPlus,
  Ellipsis,
  Equal,
  EyeOff,
  Eye,
  Merge,
  Minus,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MatchBy } from '../../../lib/nutrition-lab/equivalents';
import {
  amountForKcal,
  besideOf,
  formNames,
  formsOf,
  inUnit,
  nudge,
  pressStep,
  servingsOf,
  valuesAt,
  type LibraryFood,
  type Portion,
} from '../../../lib/food-library/ask';
import {
  energyParts,
  energyPercents,
  methodOf,
} from '../../../lib/food-library/drawing';
import type { NutritionQuantity } from '../../../lib/plans/nutrition/types';
import { arrange, widthFor, type Place } from './arrange';
import { EnergyBar, FoodDrawing, MethodIcon } from './Food';
import { Grains, type Drawn } from './Grains';
import type { Zone } from './grain';
import {
  basisWord,
  Btn,
  Figure,
  grams,
  kcal,
  nameOf,
  Num,
  otherName,
  plainNumber,
  sayPortion,
  Tip,
  unitWord,
  useSize,
  useWeighed,
} from './parts';
import { Proof } from './Proof';
import {
  canEdit,
  canSwap,
  isOwner,
  portionNow,
  useFl,
  useLocale,
  useStore,
  useT,
  type State,
} from './store';

export type StageActions = {
  onForm: (id: string) => void;
  onEdit: () => void;
  onSwap: () => void;
  onCopy: () => void;
  onJudge: (verdict: 'check' | 'hide' | 'show') => void;
  onSame: () => void;
  onRemove: () => void;
  onLike: () => void;
  busy: boolean;
};
const all = (s: State) => s;

/** The amount of the open food, and every way to change it. Weight, serving and calories are one amount said thrice. */
export function useAmount(food: LibraryFood) {
  const store = useStore();
  const state = useFl(all);
  const portion = portionNow(state, food);
  const [direct, setDirect] = useState(false);
  const set = useCallback(
    (quantity: NutritionQuantity) =>
      store.set((s) => ({ chosen: { ...s.chosen, [food.id]: quantity } })),
    [store, food.id],
  );
  const setBasis = useCallback(
    (basis: number) =>
      set({
        value: String(Number(basis.toFixed(3))),
        unit: { kind: 'basis', value: food.basis },
      }),
    [set, food.basis],
  );
  return { portion, set, setBasis, direct, setDirect };
}

/** A pull catches on a real serving when it passes close by. */
export function catchOn(
  food: LibraryFood,
  basis: number,
): NutritionQuantity | null {
  for (const serving of servingsOf(food)) {
    const count = Math.round(basis / serving.quantity);
    if (count < 1 || count > 6) continue;
    const at = count * serving.quantity;
    if (Math.abs(basis - at) / at < 0.022)
      return {
        value: String(count),
        unit: { kind: 'serving', unitKey: serving.unitKey },
      };
  }
  return null;
}

const drawn = (food: LibraryFood, basis: number): Drawn => ({
  id: food.id,
  basis,
  per100: food.per100,
  hollow: food.trust === 'estimated',
});

export function Stage({
  food,
  actions,
}: {
  food: LibraryFood;
  actions: StageActions;
}) {
  const locale = useLocale();
  const { portion, set, setBasis, direct, setDirect } = useAmount(food);
  const [lit, setLit] = useState<Zone | null>(null);
  const [box, size] = useSize<HTMLDivElement>();
  const foods = useMemo(
    () => [drawn(food, portion.basis)],
    [food, portion.basis],
  );
  const layout = useMemo(
    () =>
      arrange(
        [portion.basis],
        size.width,
        size.height - (size.height > KEYED ? KEY : 0),
        locale === 'ar',
      ),
    [portion.basis, size, locale],
  );
  const values = valuesAt(food, portion.basis);
  return (
    <section
      className="gm-stage"
      aria-label={nameOf(food.names, locale)}
      data-direct={direct || undefined}
    >
      <div className="gm-words" data-lit={lit ?? undefined}>
        <Title food={food} />
        <Amounts
          food={food}
          portion={portion}
          onQuantity={set}
          onHold={setDirect}
        />
        <Macros food={food} values={values} onLit={setLit} />
        <Forms food={food} basis={portion.basis} onForm={actions.onForm} />
        <Actions food={food} actions={actions} />
        <Proof food={food} />
      </div>
      <div ref={box} className="gm-air">
        {size.width > 0 && (
          <Grains
            foods={foods}
            layout={layout}
            width={size.width}
            height={size.height}
            lit={lit}
            direct={direct}
            onHold={setDirect}
            onPull={(basis) => {
              const caught = catchOn(food, basis);
              if (caught) set(caught);
              else setBasis(Math.max(1, Math.min(5000, Math.round(basis))));
            }}
          />
        )}
        {size.height > KEYED && <Key food={food} />}
      </div>
    </section>
  );
}

/** Room under the drawing for the line that says how to read it, when there is any. */
const KEY = 56;
const KEYED = 360;
function Key({ food }: { food: LibraryFood }) {
  const t = useT();
  return (
    <p className="gm-key" aria-hidden>
      {food.basis === 'ml'
        ? t('كل نقطة مللي.', 'Each point is a millilitre.')
        : t('كل نقطة جرام.', 'Each point is a gram.')}{' '}
      {food.per100.fat >= 0.5 &&
        t(
          'نقط الدهون أكبر لأن سعراتها أكتر.',
          'Fat points are larger: fat carries more calories.',
        )}{' '}
      {food.trust === 'estimated'
        ? t('المفرّغة قيمها تقديرية.', 'Open points are estimates.')
        : t('الرمادي مية وباقي الوزن.', 'Grey is water and the rest.')}
    </p>
  );
}

export function Title({ food }: { food: LibraryFood }) {
  const locale = useLocale();
  const t = useT();
  const other = otherName(food.names, locale);
  return (
    <header className="gm-title">
      <FoodDrawing food={food} />
      <h2 dir="auto">{nameOf(food.names, locale)}</h2>
      {(other || food.brand) && (
        <p>
          {other && <bdi lang={locale === 'ar' ? 'en' : 'ar'}>{other}</bdi>}
          {food.brand &&
            !nameOf(food.names, locale).includes(
              nameOf(food.brand, locale),
            ) && <bdi>{nameOf(food.brand, locale)}</bdi>}
        </p>
      )}
      {food.hidden && (
        <p className="gm-flag">
          {t('مخفية، محدش من المدربين بيشوفها', 'Hidden, no coach sees it')}
        </p>
      )}
    </header>
  );
}

export function Amounts({
  food,
  portion,
  onQuantity,
  onHold,
}: {
  food: LibraryFood;
  portion: Portion;
  onQuantity: (quantity: NutritionQuantity) => void;
  onHold: (held: boolean) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const weighed = useWeighed(food);
  const { quantity, basis } = portion;
  const unit = unitWord(food, quantity, locale);
  const energy = Number(kcal(valuesAt(food, basis).kcal).replaceAll(',', ''));
  const step = pressStep(food, quantity);
  const change = (by: 1 | -1, big: boolean) =>
    onQuantity(nudge(food, quantity, big ? by * 10 : by));
  const fromKcal = (value: number) => {
    const amount = amountForKcal(food, value);
    if (amount !== null)
      onQuantity({
        value: String(Math.min(amount, 5000)),
        unit: { kind: 'basis', value: food.basis },
      });
  };
  const servings = servingsOf(food);
  return (
    <div className="gm-amounts">
      <div className="gm-amount">
        <Figure
          className="gm-amount-figure"
          value={Number(quantity.value)}
          label={`${t('الكمية،', 'Amount,')} ${unit}${weighed ? ` ${weighed}` : ''}`}
          pullStep={
            quantity.unit.kind === 'serving' ? 0.5 : Math.max(1, step / 2)
          }
          onHold={onHold}
          data-amount=""
          onValue={(value) => onQuantity({ ...quantity, value: String(value) })}
          onStep={change}
        />
        <span className="gm-amount-unit">
          <span>{unit}</span>
          {weighed && <b>{weighed}</b>}
        </span>
        <span className="gm-steps">
          <Btn
            kind="icon"
            aria-label={t('قلّل', 'Less')}
            onClick={() => change(-1, false)}
          >
            <Minus size={18} aria-hidden />
          </Btn>
          <Btn
            kind="icon"
            aria-label={t('زوّد', 'More')}
            onClick={() => change(1, false)}
          >
            <Plus size={18} aria-hidden />
          </Btn>
        </span>
      </div>
      {servings.length > 0 && (
        <div className="gm-units" role="group" aria-label={t('الوحدة', 'Unit')}>
          <button
            type="button"
            className="gm-unit"
            aria-pressed={quantity.unit.kind === 'basis'}
            onClick={() => {
              const next = inUnit(food, basis, {
                kind: 'basis',
                value: food.basis,
              });
              if (next) onQuantity(next);
            }}
          >
            {basisWord(food, locale)}
          </button>
          {servings.map((serving) => {
            const on =
              quantity.unit.kind === 'serving' &&
              quantity.unit.unitKey === serving.unitKey;
            return (
              <button
                key={serving.unitKey}
                type="button"
                className="gm-unit"
                aria-pressed={on}
                onClick={() =>
                  onQuantity({
                    value: '1',
                    unit: { kind: 'serving', unitKey: serving.unitKey },
                  })
                }
              >
                {nameOf(serving, locale).replace(/^1\s+/, '')}{' '}
                <small>
                  <Num>{plainNumber(String(serving.quantity))}</Num>{' '}
                  {basisWord(food, locale)}
                </small>
              </button>
            );
          })}
        </div>
      )}
      <div className="gm-energy">
        <Figure
          className="gm-energy-figure"
          value={energy}
          show={kcal(valuesAt(food, basis).kcal)}
          label={t('السعرات', 'Calories')}
          pullStep={10}
          onHold={onHold}
          readOnly={food.per100.kcal <= 0}
          onValue={fromKcal}
          onStep={(by, big) =>
            fromKcal(
              Math.max(1, (Math.floor(energy / 10) + by * (big ? 10 : 1)) * 10),
            )
          }
        />
        <span>{t('سعر', 'kcal')}</span>
      </div>
    </div>
  );
}

const MACROS: [Zone, string, string][] = [
  ['protein', 'بروتين', 'Protein'],
  ['carbs', 'كارب', 'Carbs'],
  ['fat', 'دهون', 'Fat'],
];
export function Macros({
  food,
  values,
  onLit,
}: {
  food: LibraryFood;
  values: ReturnType<typeof valuesAt>;
  onLit?: (zone: Zone | null) => void;
}) {
  const t = useT();
  const { protein, carbs, fat } = food.per100;
  const parts = energyParts(food.per100);
  const percents = parts && energyPercents(parts);
  return (
    <div className="gm-gives">
      <EnergyBar protein={protein} carbs={carbs} fat={fat} />
      <dl className="gm-macros" onPointerLeave={() => onLit?.(null)}>
        {MACROS.map(([zone, ar, en]) => (
          <div
            key={zone}
            data-none={food.per100[zone] <= 0 || undefined}
            onPointerEnter={() => onLit?.(zone)}
          >
            <dt>
              <i data-zone={zone} aria-hidden />
              {t(ar, en)}
              {percents && percents[zone] > 0 && (
                <small className="gm-part">
                  <Num>{percents[zone]}%</Num>
                  <span className="gm-sr">
                    {t('من السعرات', 'of the calories')}
                  </span>
                </small>
              )}
            </dt>
            <dd>
              <Num>{grams(values[zone])}</Num> <small>{t('جم', 'g')}</small>
            </dd>
          </div>
        ))}
        <div data-quiet="" onPointerEnter={() => onLit?.(null)}>
          <dt>{t('ألياف', 'Fibre')}</dt>
          <dd>
            {values.fiber === null ? (
              <span className="gm-none">{t('مش متسجلة', 'not recorded')}</span>
            ) : (
              <>
                <Num>{grams(values.fiber)}</Num> <small>{t('جم', 'g')}</small>
              </>
            )}
          </dd>
        </div>
      </dl>
    </div>
  );
}

const twoWayOf = (s: State) => s.twoWay;
const foodsOf = (s: State) => s.foods;
/** The same food before and after cooking, each with its own calories for this very weight. Nothing is converted. */
export function Forms({
  food,
  basis,
  onForm,
}: {
  food: LibraryFood;
  basis: number;
  onForm: (id: string) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const twoWay = useFl(twoWayOf);
  const foods = useFl(foodsOf);
  const forms = useMemo(
    () =>
      formsOf(
        food,
        foods.filter((one) => !one.hidden),
        twoWay,
      ).slice(0, 6),
    [food, foods, twoWay],
  );
  const names = useMemo(() => formNames(forms, locale), [forms, locale]);
  if (forms.length < 2) return null;
  // One scale for all of them, from nothing to the one that gives most.
  const most = Math.max(...forms.map((form) => form.per100.kcal), 1);
  const said = (form: LibraryFood) =>
    Number(kcal(valuesAt(form, basis).kcal).replaceAll(',', ''));
  const here = said(food);
  return (
    <div className="gm-forms">
      <h3>
        {t('نفس الوزن', 'The same weight')}{' '}
        <Num>{plainNumber(String(basis))}</Num> {basisWord(food, locale)}
      </h3>
      <div role="group" aria-label={t('طريقة التحضير', 'How it is prepared')}>
        {forms.map((form, i) => (
          <button
            key={form.id}
            type="button"
            className="gm-form"
            aria-pressed={form.id === food.id}
            onClick={() => form.id !== food.id && onForm(form.id)}
          >
            <MethodIcon method={methodOf(form)} />
            <span>{names[i]}</span>
            <span className="gm-track">
              <EnergyBar
                protein={form.per100.protein}
                carbs={form.per100.carbs}
                fat={form.per100.fat}
                of={form.per100.kcal / most}
              />
            </span>
            <Num>{kcal(valuesAt(form, basis).kcal)}</Num>
            <small dir="ltr">{more(said(form) - here)}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

const more = (by: number) =>
  Math.abs(by) < 0.05
    ? ''
    : `${by > 0 ? '+' : '\u2212'}${grams(String(Math.abs(by)))}`;

const editable = (food: LibraryFood) => (s: State) => canEdit(s, food);
export function Actions({
  food,
  actions,
}: {
  food: LibraryFood;
  actions: StageActions;
}) {
  const t = useT();
  const locale = useLocale();
  const owner = useFl(isOwner);
  const mayEdit = useFl(useMemo(() => editable(food), [food]));
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <div className="gm-actions">
      {food.team && owner ? (
        <Btn
          kind="main"
          onClick={() => actions.onJudge('check')}
          disabled={actions.busy}
        >
          <Check size={17} aria-hidden />
          {t('راجعتها، تمام', 'Checked')}
        </Btn>
      ) : food.hidden ? (
        <Btn
          kind="main"
          onClick={() => actions.onJudge('show')}
          disabled={actions.busy}
        >
          <Eye size={17} aria-hidden />
          {t('رجّعها للمدربين', 'Show to coaches')}
        </Btn>
      ) : (
        <Tip
          text={t(
            'كام من أي أكلة تانية يدي زيها',
            'How much of another food gives the same',
          )}
          keys="="
        >
          <Btn onClick={actions.onSwap} disabled={!canSwap(food)}>
            <Equal size={17} aria-hidden />
            {t('يساوي كام؟', 'Equals how much?')}
          </Btn>
        </Tip>
      )}
      <Tip text={t('انسخها كرسالة', 'Copy as a message')} keys="C">
        <Btn
          kind="icon"
          aria-label={t('انسخها كرسالة', 'Copy as a message')}
          onClick={() => {
            actions.onCopy();
            setCopied(true);
          }}
          data-done={copied || undefined}
        >
          {copied ? (
            <Check size={18} aria-hidden />
          ) : (
            <Copy size={18} aria-hidden />
          )}
        </Btn>
      </Tip>
      {mayEdit && (
        <Tip text={t('عدّل', 'Edit')} keys="E">
          <Btn
            kind="icon"
            aria-label={t('عدّل', 'Edit')}
            onClick={actions.onEdit}
          >
            <Pencil size={17} aria-hidden />
          </Btn>
        </Tip>
      )}
      <DropdownMenu.Root modal={false} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
        <DropdownMenu.Trigger
          className="gm-btn"
          data-kind="icon"
          aria-label={t('حاجات تانية', 'More')}
        >
          <Ellipsis size={18} aria-hidden />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="gm gm-pop gm-menu"
            lang={locale}
            align="start"
            sideOffset={6}
            collisionPadding={12}
          >
            {owner &&
              food.trust === 'estimated' &&
              !food.team &&
              !food.hidden && (
                <DropdownMenu.Item onSelect={() => actions.onJudge('check')}>
                  <Check size={17} aria-hidden />
                  <span>
                    {t('القيم اتأكدت', 'Values confirmed')}
                    <small>
                      {t(
                        'علامة التقديري هتتشال',
                        'The estimate mark goes away',
                      )}
                    </small>
                  </span>
                </DropdownMenu.Item>
              )}
            <DropdownMenu.Item onSelect={actions.onLike}>
              <CopyPlus size={17} aria-hidden />
              <span>
                {t('أكلة جديدة زيها…', 'A new food like it…')}
                <small>
                  {t(
                    'نفس الحصص والقيم، وغيّر المختلف',
                    'Same servings and values; change what differs',
                  )}
                </small>
              </span>
            </DropdownMenu.Item>
            {owner && (
              <DropdownMenu.Item onSelect={actions.onSame}>
                <Merge size={17} aria-hidden />
                <span>
                  {t('هي هي أكلة تانية…', 'It is the same as…')}
                  <small>
                    {t(
                      'اللي بعدها هيختاروا التانية',
                      'New choices go to the other one',
                    )}
                  </small>
                </span>
              </DropdownMenu.Item>
            )}
            {owner && !food.hidden && (
              <DropdownMenu.Item onSelect={() => actions.onJudge('hide')}>
                <EyeOff size={17} aria-hidden />
                <span>
                  {t('اخفيها', 'Hide it')}
                  <small>
                    {t('وترجع في أي وقت', 'Can come back any time')}
                  </small>
                </span>
              </DropdownMenu.Item>
            )}
            {owner && (
              <DropdownMenu.Item data-danger="" onSelect={actions.onRemove}>
                <Trash2 size={17} aria-hidden />
                <span>
                  {t('شيلها من المكتبة…', 'Remove from the library…')}
                </span>
              </DropdownMenu.Item>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}

/** What is copied for a client: amount, food, how it was weighed, calories and protein. */
export function message(
  food: LibraryFood,
  portion: Portion,
  weighed: string | null,
  locale: 'ar' | 'en',
) {
  const values = valuesAt(food, portion.basis);
  const [k, p] = [kcal(values.kcal), grams(values.protein)];
  const about =
    food.trust === 'estimated' ? (locale === 'ar' ? 'حوالي ' : 'about ') : '';
  const amount = sayPortion(food, portion, weighed, locale);
  return locale === 'ar'
    ? `${nameOf(food.names, 'ar')}: ${amount}، ${about}${k} سعر، ${p} جم بروتين`
    : `${nameOf(food.names, 'en')}: ${amount}, ${about}${k} kcal, ${p} g protein`;
}

/* ---- The same calories ------------------------------------------------------------------------- */

const BY: [Exclude<MatchBy, 'mix'>, string, string][] = [
  ['kcal', 'السعرات', 'Calories'],
  ['protein', 'البروتين', 'Protein'],
  ['carbs', 'الكارب', 'Carbs'],
  ['fat', 'الدهون', 'Fat'],
];

export function Together({
  foods,
  by,
  onClose,
}: {
  foods: LibraryFood[];
  by: MatchBy;
  onClose: () => void;
}) {
  const store = useStore();
  const t = useT();
  const locale = useLocale();
  const first = foods[0]!;
  const { portion, set, direct, setDirect } = useAmount(first);
  const [scene, room] = useSize<HTMLDivElement>();
  const [box, size] = useSize<HTMLDivElement>();
  const under =
    room.width > 0 && foods.length > 1 && room.width < widthFor(foods.length);
  const rows = foods.map((food, i) =>
    i === 0
      ? { food, portion, ok: true as const, delta: null }
      : (() => {
          const found = besideOf(first, portion.basis, food, by);
          return 'why' in found
            ? { food, why: found.why, ok: false as const }
            : { food, portion: found, delta: found.delta, ok: true as const };
        })(),
  );
  const key = rows
    .map((row) =>
      row.ok ? `${row.food.id}:${row.portion.basis}` : row.food.id,
    )
    .join();
  const layout = useMemo(
    () =>
      arrange(
        rows.map((row) => (row.ok ? row.portion.basis : 1)),
        size.width,
        size.height,
        locale === 'ar',
        {
          column: under,
          label: 128,
        },
      ),
    // `key` says everything the drawing depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, size, locale, under],
  );
  const shown = useMemo(
    () =>
      rows.map((row) =>
        row.ok
          ? drawn(row.food, row.portion.basis)
          : // Nothing is drawn for it: a small drawing would say a small amount.
            { ...drawn(row.food, 0), per100: { fat: 0, protein: 0, carbs: 0 } },
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  // Amounts are what a person can weigh, so the others land near the first one and the title says so.
  const rounded = rows.some(
    (row, i) =>
      i > 0 &&
      row.ok &&
      row.delta &&
      Math.abs(by === 'mix' ? 0 : row.delta[by]) >= (by === 'kcal' ? 1 : 0.5),
  );
  const base = valuesAt(first, portion.basis);
  const equal = by === 'mix' ? base.kcal : base[by];
  const setEqual = (value: number) => {
    const per = by === 'mix' ? first.per100.kcal : first.per100[by];
    if (per > 0)
      set({
        value: String(
          Math.max(1, Math.min(5000, Math.round((value / per) * 100))),
        ),
        unit: { kind: 'basis', value: first.basis },
      });
  };
  const number = Number(
    (by === 'kcal' ? kcal(equal) : grams(equal)).replaceAll(',', ''),
  );
  return (
    <section
      className="gm-stage gm-together"
      aria-label={t('نفس القيمة من كل أكلة', 'The same from each food')}
    >
      <header className="gm-together-head">
        <Tip text={t('ارجع لأكلة واحدة', 'Back to one food')} keys="Esc">
          <Btn
            kind="icon"
            aria-label={t('ارجع لأكلة واحدة', 'Back to one food')}
            onClick={onClose}
          >
            <ArrowRight size={18} className="gm-flip" aria-hidden />
          </Btn>
        </Tip>
        <h2>
          {rounded
            ? t('كل واحدة فيها حوالي', 'Each one gives about')
            : t('كل واحدة فيها', 'Each one gives')}{' '}
          <Figure
            value={number}
            label={t('القيمة المتساوية', 'The equal value')}
            pullStep={by === 'kcal' ? 10 : 1}
            onHold={setDirect}
            onValue={setEqual}
            onStep={(sign, big) =>
              setEqual(
                Math.max(
                  1,
                  number + sign * (by === 'kcal' ? 10 : 1) * (big ? 10 : 1),
                ),
              )
            }
          />{' '}
          <span>
            {by === 'kcal'
              ? t('سعر', 'kcal')
              : `${t('جم', 'g')} ${t({ protein: 'بروتين', carbs: 'كارب', fat: 'دهون', mix: '' }[by], { protein: 'protein', carbs: 'carbs', fat: 'fat', mix: '' }[by])}`}
          </span>
        </h2>
        <div
          className="gm-by"
          role="group"
          aria-label={t('المتساوي', 'What is equal')}
        >
          {BY.map(([id, ar, en]) => (
            <button
              key={id}
              type="button"
              className="gm-word"
              data-on={by === id ? '' : undefined}
              aria-pressed={by === id}
              disabled={first.per100[id] <= 0}
              onClick={() =>
                store.set((s) =>
                  s.beside ? { beside: { ...s.beside, by: id } } : {},
                )
              }
            >
              {id !== 'kcal' && <i data-zone={id} aria-hidden />}
              {t(ar, en)}
            </button>
          ))}
        </div>
      </header>
      <div
        ref={scene}
        className="gm-scene"
        data-under={under || undefined}
        style={{ '--n': foods.length } as React.CSSProperties}
      >
        <div ref={box} className="gm-air">
          {size.width > 0 && (
            <Grains
              foods={shown}
              layout={layout}
              width={size.width}
              height={size.height}
              lit={null}
              direct={direct}
            />
          )}
        </div>
        <ul className="gm-row-of">
          {/* Not before the place is measured: they would all stand at the edge and slide in from there. */}
          {size.width > 0 &&
            rows.map((row, i) => (
              <Column
                key={row.food.id}
                food={row.food}
                portion={row.ok ? row.portion : null}
                why={row.ok ? null : row.why}
                delta={row.ok ? row.delta : null}
                by={by}
                first={i === 0}
                place={layout.places[i]}
                onOpen={() => store.set({ beside: null, open: row.food.id })}
                onDrop={() =>
                  store.set((s) => ({
                    beside: {
                      by: s.beside!.by,
                      ids: s.beside!.ids.filter((id) => id !== row.food.id),
                    },
                    open: s.beside!.ids[0]!,
                  }))
                }
              />
            ))}
          {rows.length === 1 && (
            <li className="gm-invite">
              {t(
                'اختار أكلة من القايمة، هتقف جنبها بنفس القيمة.',
                'Pick a food from the list. It stands beside this one with the same value.',
              )}
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}

function Column({
  food,
  portion,
  why,
  delta,
  by,
  first,
  place,
  onOpen,
  onDrop,
}: {
  food: LibraryFood;
  portion: Portion | null;
  why: 'none' | 'far' | 'small' | null;
  delta: { kcal: number; protein: number; carbs: number; fat: number } | null;
  by: MatchBy;
  first: boolean;
  place: Place | undefined;
  onOpen: () => void;
  onDrop: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const weighed = useWeighed(food);
  const values = portion && valuesAt(food, portion.basis);
  const name = nameOf(food.names, locale);
  const item = useRef<HTMLLIElement>(null);
  return (
    <li
      ref={item}
      className="gm-column"
      style={
        {
          '--x': `${place?.x ?? 0}px`,
          '--y': `${place?.y ?? 0}px`,
        } as React.CSSProperties
      }
    >
      {portion && values ? (
        <>
          <p
            className="gm-column-amount"
            data-serving={portion.quantity.unit.kind === 'serving' || undefined}
          >
            <Num>{plainNumber(portion.quantity.value)}</Num>{' '}
            <small>{unitWord(food, portion.quantity, locale)}</small>
          </p>
          {(weighed || portion.quantity.unit.kind === 'serving') && (
            <p className="gm-column-weld">
              {portion.quantity.unit.kind === 'serving' && (
                <>
                  <Num>{plainNumber(String(portion.basis))}</Num>{' '}
                  {basisWord(food, locale)}{' '}
                </>
              )}
              {weighed}
            </p>
          )}
        </>
      ) : (
        <p className="gm-column-none">
          {why === 'far'
            ? food.basis === 'ml'
              ? t('محتاج أكتر من 3 لتر', 'It would take over 3 litres')
              : t('محتاج أكتر من 3 كيلو', 'It would take over 3 kg')
            : why === 'small'
              ? t('أقل من إنها تتوزن', 'Too little to weigh')
              : t(
                  `مفيهاش ${BY.find(([id]) => id === by)![1].replace(/^ال/, '')}`,
                  `It has no ${BY.find(([id]) => id === by)![2].toLowerCase()}`,
                )}
        </p>
      )}
      <button type="button" className="gm-column-name" onClick={onOpen}>
        <bdi>{name}</bdi>
      </button>
      {values && (
        <dl className="gm-column-macros">
          {by !== 'kcal' && (
            <div>
              <dt>{t('سعر', 'kcal')}</dt>
              <dd>
                <Num>{kcal(values.kcal)}</Num>
              </dd>
            </div>
          )}
          {MACROS.filter(([zone]) => zone !== by).map(([zone, ar, en]) => (
            <div key={zone}>
              <dt>
                <i data-zone={zone} aria-hidden />
                {t(ar, en)}
              </dt>
              <dd>
                <Num>{grams(values[zone])}</Num> <small>{t('جم', 'g')}</small>
              </dd>
            </div>
          ))}
          {delta && by === 'kcal' && Math.abs(delta.kcal) >= 1 && (
            <div data-true>
              <dt>{t('سعر بالظبط', 'kcal exactly')}</dt>
              <dd>
                <Num>{kcal(values.kcal)}</Num>
              </dd>
            </div>
          )}
        </dl>
      )}
      {!first && (
        <button
          type="button"
          className="gm-x gm-column-x"
          aria-label={t(`شيل ${name}`, `Take ${name} away`)}
          onClick={onDrop}
        >
          <X size={16} aria-hidden />
        </button>
      )}
    </li>
  );
}
