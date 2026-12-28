'use client';

import { ArrowRight, ChevronDown, Plus, X } from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useReportUnsaved } from '../../po/deck/useReportUnsaved';
import {
  findFoods,
  isCooked,
  isRaw,
  NO_FILTERS,
  type LibraryFood,
  type Nutrient,
} from '../../../lib/food-library/ask';
import type {
  FoodRecord,
  SaveResult,
  Written,
} from '../../../lib/food-library/record';
import type { Method } from '../../../lib/food-library/drawing';
import type { FoodState } from '../../../lib/nutrition-lab/types';
import { arrange } from './arrange';
import {
  draftFrom,
  draftOf,
  emptyDraft,
  readDraft,
  rebase,
  sameDraft,
  writeDraft,
  type Draft,
} from './draft';
import { calm } from './grain';
import { MethodIcon } from './Food';
import { Grains } from './Grains';
import { KIND } from './kinds';
import {
  Btn,
  Field,
  grams,
  kcal,
  nameOf,
  Num,
  plainNumber,
  useSize,
} from './parts';
import {
  GROUPS,
  isOwner,
  useFl,
  useLocale,
  useStore,
  useT,
  type State,
} from './store';

/** The same sign as beside a cooking method. A food that is eaten as it is has none. */
const WAY: Partial<Record<FoodState, Method>> = {
  raw: 'raw',
  dry: 'dry',
  cooked: 'stew',
  drained: 'tin',
};
const STATES: {
  id: FoodState;
  ar: string;
  en: string;
  hintAr: string;
  hintEn: string;
}[] = [
  {
    id: 'raw',
    ar: 'نية',
    en: 'Raw',
    hintAr: 'اتوزنت قبل الطبخ',
    hintEn: 'weighed before cooking',
  },
  {
    id: 'dry',
    ar: 'ناشفة',
    en: 'Dry',
    hintAr: 'رز، مكرونة، بقوليات قبل السلق',
    hintEn: 'rice, pasta, legumes before boiling',
  },
  {
    id: 'cooked',
    ar: 'مطبوخة',
    en: 'Cooked',
    hintAr: 'اتوزنت بعد الطبخ',
    hintEn: 'weighed after cooking',
  },
  {
    id: 'drained',
    ar: 'متصفّية',
    en: 'Drained',
    hintAr: 'علبة من غير السائل',
    hintEn: 'a tin without its liquid',
  },
  {
    id: 'ready',
    ar: 'زي ما هي',
    en: 'As it is',
    hintAr: 'عيش، زبادي، فاكهة، منتج جاهز',
    hintEn: 'bread, yogurt, fruit, a packed product',
  },
];
const NUMBERS: [Nutrient, string, string][] = [
  ['kcal', 'سعرات', 'Calories'],
  ['protein', 'بروتين', 'Protein'],
  ['carbs', 'كارب', 'Carbs'],
  ['fat', 'دهون', 'Fat'],
  ['fiber', 'ألياف', 'Fibre'],
];

/** The drawing of a new food on a phone: a hundred empty places that fill while the numbers are typed. */
const SMALL = 76;
const indexOf = (s: State) => s.index;
export type WriteProps = {
  /** null: a new food. */
  food: LibraryFood | null;
  record: FoodRecord | null;
  /** A new food that starts as a copy of this one. */
  from?: LibraryFood | undefined;
  /** What was already written when somebody else saved this food first. */
  carry?: { start: Draft; mine: Draft } | null;
  onFresh?: (start: Draft, mine: Draft) => Promise<boolean>;
  onSave: (written: Written, sure: boolean) => Promise<SaveResult>;
  onDone: () => void;
  onOpenTwin: (id: string) => void;
  /** Says whether leaving now would lose something. */
  guardRef: RefObject<(() => boolean) | null>;
  air: boolean;
};

export function Write({
  food,
  record,
  from,
  carry,
  onFresh,
  onSave,
  onDone,
  onOpenTwin,
  guardRef,
  air,
}: WriteProps) {
  const store = useStore();
  const t = useT();
  const locale = useLocale();
  const owner = useFl(isOwner);
  const index = useFl(indexOf);
  const [start] = useState<Draft>(() =>
    food && record
      ? draftOf(food, record, locale)
      : from
        ? draftFrom(from, locale)
        : emptyDraft(store.get().draftName),
  );
  const [draft, setDraft] = useState(() =>
    carry ? rebase(start, carry.start, carry.mine) : start,
  );
  const [shown, setShown] = useState(false);
  const [saving, setSaving] = useState(false);
  const [answer, setAnswer] = useState<SaveResult | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const formId = useId();
  const dirty = !sameDraft(draft, start) && answer?.status !== 'ok';
  const isDirty = useRef(false);
  useEffect(() => {
    isDirty.current = dirty;
    guardRef.current = () => isDirty.current;
    return () => {
      guardRef.current = null;
    };
  }, [dirty, guardRef]);
  useReportUnsaved(() => isDirty.current);

  const set = (patch: Partial<Draft>) => {
    setDraft((old) => ({ ...old, ...patch }));
    if (answer && answer.status !== 'ok') setAnswer(null);
  };
  const { problems, values, sum, per, gap } = useMemo(
    () => readDraft(draft),
    [draft],
  );
  const tell = shown ? problems : {};
  const twin =
    answer?.status === 'twin' && answer.id
      ? store.get().byId.get(answer.id)
      : answer?.status === 'near'
        ? findFoods(
            store.get().index,
            draft[locale] || draft.ar || draft.en,
            NO_FILTERS,
          )[0]?.food
        : undefined;
  const basis = draft.basis === 'g' ? t('جم', 'g') : t('مل', 'ml');

  /* The list beside the form answers "is it here already?" while the name is written. */
  const name = draft[locale] || draft.ar || draft.en;
  useEffect(() => {
    if (!food) store.set({ draftName: name });
  }, [food, name, store]);

  // A phone has no list beside the form, so the closest names stand under this one.
  const here = useMemo(
    () =>
      air || food || name.trim().length < 2
        ? []
        : findFoods(index, name, NO_FILTERS)
            .filter((row) => !row.near)
            .slice(0, 3)
            .map((row) => row.food),
    [air, food, name, index],
  );

  const save = async (sure: boolean) => {
    setShown(true);
    const written = writeDraft(draft, locale);
    if (!written) {
      window.requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLElement>(
            '[aria-invalid="true"], [data-bad] input, [data-bad] button',
          )
          ?.focus(),
      );
      return;
    }
    setSaving(true);
    const result = await onSave(written, sure).catch(() => ({
      status: 'unavailable' as const,
    }));
    setSaving(false);
    isDirty.current = result.status !== 'ok' && isDirty.current;
    setAnswer(result);
  };
  const [box, size] = useSize<HTMLDivElement>();
  const layout = useMemo(
    () =>
      arrange([Math.max(100, sum)], size.width, size.height, locale === 'ar'),
    [sum, size, locale],
  );
  const drawing = useMemo(
    () => [
      {
        id: food?.id ?? 'new',
        basis: 100,
        per100: {
          fat: values.fat ?? 0,
          protein: values.protein ?? 0,
          carbs: values.carbs ?? 0,
        },
        hollow: false,
        writing: true,
      },
    ],
    [food?.id, values.fat, values.protein, values.carbs],
  );
  const touched = food ? changes(food, draft, values, t) : null;
  const weighedOld = food
    ? isRaw(food.state)
      ? 'raw'
      : isCooked(food.state)
        ? 'cooked'
        : 'none'
    : null;
  const weighedNew = draft.state
    ? isRaw(draft.state)
      ? 'raw'
      : isCooked(draft.state)
        ? 'cooked'
        : 'none'
    : null;
  const usage = record?.usage;
  const plans = usage ? usage.plans + usage.templates : 0;

  return (
    <section
      className="gm-stage gm-write"
      aria-label={
        food ? t('تعديل أكلة', 'Edit a food') : t('أكلة جديدة', 'New food')
      }
    >
      <form
        ref={form}
        id={formId}
        className="gm-form-in"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving) void save(false);
        }}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
            event.preventDefault();
            if (!saving) void save(false);
          }
        }}
      >
        <header className="gm-write-head">
          <Btn
            kind="icon"
            aria-label={t('ارجع من غير حفظ', 'Back without saving')}
            onClick={onDone}
          >
            <ArrowRight size={18} className="gm-flip" aria-hidden />
          </Btn>
          <h2>
            {food
              ? t('عدّل الأكلة', 'Edit food')
              : from
                ? t(
                    `أكلة جديدة زي ${nameOf(from.names, 'ar')}`,
                    `New food like ${nameOf(from.names, 'en')}`,
                  )
                : t('أكلة جديدة', 'New food')}
          </h2>
          {!air && (
            <div className="gm-write-small">
              <Grains
                foods={drawing}
                layout={arrange([Math.max(100, sum)], SMALL, SMALL, false, {
                  pad: 3,
                })}
                width={SMALL}
                height={SMALL}
                lit={null}
              />
            </div>
          )}
        </header>

        <Field
          label={t('الاسم', 'Name')}
          error={tell.name ? t('اكتب اسمها.', 'Write its name.') : undefined}
          className="gm-field-name"
        >
          {({ id, describe, bad }) => (
            <input
              id={id}
              className="gm-input gm-input-name"
              dir="auto"
              value={draft[locale]}
              maxLength={120}
              autoComplete="off"
              autoFocus={!food || air}
              aria-describedby={describe}
              aria-invalid={bad}
              onFocus={(event) =>
                from &&
                draft[locale] === start[locale] &&
                event.currentTarget.select()
              }
              onChange={(event) => set({ [locale]: event.target.value })}
            />
          )}
        </Field>
        {here.length > 0 && (
          <div className="gm-here">
            <span>{t('موجود:', 'Already here:')}</span>
            {here.map((one) => (
              <button
                key={one.id}
                type="button"
                className="gm-link"
                onClick={() => onOpenTwin(one.id)}
              >
                <bdi>{nameOf(one.names, locale)}</bdi>
              </button>
            ))}
          </div>
        )}
        <Field
          label={locale === 'ar' ? 'الاسم بالإنجليزي' : 'Name in Arabic'}
          className="gm-field-other"
        >
          {({ id }) => (
            <input
              id={id}
              className="gm-input"
              dir="auto"
              lang={locale === 'ar' ? 'en' : 'ar'}
              value={draft[locale === 'ar' ? 'en' : 'ar']}
              maxLength={120}
              autoComplete="off"
              placeholder={t('مش لازم', 'Optional')}
              onChange={(event) =>
                set({ [locale === 'ar' ? 'en' : 'ar']: event.target.value })
              }
            />
          )}
        </Field>

        <fieldset className="gm-set" data-bad={tell.state ? '' : undefined}>
          <legend>{t('اتوزنت وهي إيه؟', 'How was it weighed?')}</legend>
          <div className="gm-choices">
            {STATES.map((one) => (
              <button
                key={one.id}
                type="button"
                className="gm-choice"
                aria-pressed={draft.state === one.id}
                aria-describedby={tell.state ? `${formId}-state` : undefined}
                onClick={() => set({ state: one.id })}
              >
                {WAY[one.id] && <MethodIcon method={WAY[one.id]!} />}
                {t(one.ar, one.en)}
              </button>
            ))}
          </div>
          <p className="gm-note" id={`${formId}-state`}>
            {tell.state
              ? t(
                  'اختار واحدة. الفرق بين الني والمطبوخ ممكن يكون الضعفين.',
                  'Choose one. Raw and cooked can differ by more than double.',
                )
              : draft.state
                ? t(
                    STATES.find((one) => one.id === draft.state)!.hintAr,
                    STATES.find((one) => one.id === draft.state)!.hintEn,
                  )
                : ' '}
          </p>
          {weighedOld !== null &&
            weighedNew !== null &&
            weighedOld !== weighedNew && (
              <p className="gm-note" data-warn="">
                {t(
                  'ده بيغيّر الوزن مش القيم. راجع الأرقام على الوزن الجديد.',
                  'This changes what the weight means, not the values. Check the numbers for the new weight.',
                )}
              </p>
            )}
        </fieldset>

        <fieldset className="gm-set">
          <legend>
            <span>{t('القيم لكل', 'Values per')}</span>
            <input
              className="gm-input gm-input-per"
              dir="ltr"
              inputMode="decimal"
              value={draft.per}
              aria-label={t(
                'القيم دي لكل كام',
                'These values are for how much',
              )}
              aria-invalid={tell.per || undefined}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => set({ per: event.target.value })}
            />
            <span
              className="gm-two"
              role="group"
              aria-label={t('الوحدة', 'Unit')}
            >
              {(['g', 'ml'] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  aria-pressed={draft.basis === unit}
                  onClick={() => set({ basis: unit })}
                >
                  {unit === 'g' ? t('جم', 'g') : t('مل', 'ml')}
                </button>
              ))}
            </span>
          </legend>
          <div className="gm-numbers">
            {NUMBERS.map(([key, ar, en]) => (
              <Field
                key={key}
                label={
                  <>
                    {key !== 'kcal' && key !== 'fiber' && (
                      <i data-zone={key} aria-hidden />
                    )}
                    {t(ar, en)}
                  </>
                }
                error={tell[key] ? t('رقم', 'Number') : undefined}
              >
                {({ id, describe, bad }) => (
                  <input
                    id={id}
                    className="gm-input gm-input-number"
                    dir="ltr"
                    inputMode="decimal"
                    autoComplete="off"
                    value={draft.numbers[key]}
                    placeholder={key === 'fiber' ? '—' : '0'}
                    aria-describedby={describe}
                    aria-invalid={
                      bad ||
                      (problems.sum && key !== 'kcal' && key !== 'fiber') ||
                      undefined
                    }
                    onFocus={(event) => event.currentTarget.select()}
                    onChange={(event) =>
                      set({
                        numbers: {
                          ...draft.numbers,
                          [key]: event.target.value,
                        },
                      })
                    }
                  />
                )}
              </Field>
            ))}
          </div>
          <p
            className="gm-note"
            role="status"
            data-warn={problems.sum || gap !== null ? '' : undefined}
          >
            {problems.sum ? (
              t(
                `${grams(sum)} جم جوه 100 ${basis} مش ممكن. راجع الأرقام أو "لكل كام".`,
                `${grams(sum)} g cannot fit in 100 ${basis}. Check the numbers, or what they are per.`,
              )
            ) : gap !== null ? (
              t(
                `الماكروز بتدّي حوالي ${gap} سعر. لو ده المكتوب على العبوة احفظ عادي.`,
                `The macros add up to about ${gap} kcal. If the pack says so, save it as it is.`,
              )
            ) : per !== 100 && values.kcal !== null ? (
              <>
                {t('يعني لكل 100', 'So per 100')} {basis}:{' '}
                <Num>{kcal(values.kcal)}</Num> {t('سعر', 'kcal')}
                {values.protein !== null && (
                  <>
                    {t('، بروتين ', ', protein ')}
                    <Num>{plainNumber(String(values.protein))}</Num>
                  </>
                )}
                {values.carbs !== null && (
                  <>
                    {t('، كارب ', ', carbs ')}
                    <Num>{plainNumber(String(values.carbs))}</Num>
                  </>
                )}
                {values.fat !== null && (
                  <>
                    {t('، دهون ', ', fat ')}
                    <Num>{plainNumber(String(values.fat))}</Num>
                  </>
                )}
              </>
            ) : draft.numbers.fiber.trim() === '' ? (
              t(
                'الألياف لو سبتها فاضية هتتكتب "مش متسجلة"، مش صفر.',
                'Fibre left empty is kept as "not recorded", not as zero.',
              )
            ) : (
              ' '
            )}
          </p>
        </fieldset>

        <fieldset className="gm-set">
          <legend>{t('الناس بتقولها إزاي؟', 'How do people count it?')}</legend>
          <ul className="gm-servings">
            {draft.servings.map((one) => {
              const bad = tell.servings?.[one.key];
              const edit = (patch: Partial<typeof one>) =>
                set({
                  servings: draft.servings.map((it) =>
                    it.key === one.key ? { ...it, ...patch } : it,
                  ),
                });
              return (
                <li key={one.key}>
                  <input
                    className="gm-input"
                    dir="auto"
                    value={one.name}
                    maxLength={120}
                    placeholder={t('رغيف', 'loaf')}
                    aria-label={t('اسم الحصة', 'Serving name')}
                    aria-invalid={bad === 'name' || undefined}
                    onChange={(event) => edit({ name: event.target.value })}
                  />
                  <span className="gm-equals" aria-hidden>
                    =
                  </span>
                  <input
                    className="gm-input gm-input-number"
                    dir="ltr"
                    inputMode="decimal"
                    value={one.weight}
                    placeholder="90"
                    aria-label={t(
                      `${one.name || 'الحصة'} كام ${basis}`,
                      `${one.name || 'Serving'} in ${basis}`,
                    )}
                    aria-invalid={bad === 'weight' || undefined}
                    onChange={(event) => edit({ weight: event.target.value })}
                  />
                  <span>{basis}</span>
                  <button
                    type="button"
                    className="gm-x"
                    aria-label={t(
                      `شيل ${one.name || 'الحصة'}`,
                      `Remove ${one.name || 'serving'}`,
                    )}
                    onClick={() =>
                      set({
                        servings: draft.servings.filter(
                          (it) => it.key !== one.key,
                        ),
                      })
                    }
                  >
                    <X size={16} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="gm-suggest">
            <Btn
              kind="bare"
              disabled={draft.servings.length >= 12}
              onClick={() => {
                const key = crypto.randomUUID();
                set({
                  servings: [
                    ...draft.servings,
                    { key, unitKey: null, name: '', weight: '', other: '' },
                  ],
                });
                window.requestAnimationFrame(() =>
                  form.current
                    ?.querySelector<HTMLInputElement>(
                      '.gm-servings li:last-child input',
                    )
                    ?.focus(),
                );
              }}
            >
              <Plus size={17} aria-hidden />
              {t('حصة، زي رغيف أو معلقة', 'A serving, like a loaf or a spoon')}
            </Btn>
            {per !== 100 &&
              !draft.servings.some((one) => Number(one.weight) === per) && (
                <Btn
                  kind="bare"
                  onClick={() =>
                    set({
                      servings: [
                        ...draft.servings,
                        {
                          key: crypto.randomUUID(),
                          unitKey: null,
                          name: t('حصة', 'serving'),
                          weight: String(per),
                          other: t('serving', 'حصة'),
                        },
                      ],
                    })
                  }
                >
                  <Plus size={17} aria-hidden />
                  {t(
                    `الحصة اللي على العبوة، ${plainNumber(String(per))} ${basis}`,
                    `The pack's serving, ${plainNumber(String(per))} ${basis}`,
                  )}
                </Btn>
              )}
          </div>
        </fieldset>

        <details
          className="gm-more"
          open={food ? undefined : false}
          onToggle={(event) => {
            // What just opened is brought into sight.
            if (event.currentTarget.open)
              event.currentTarget.scrollIntoView({
                block: 'nearest',
                behavior: calm() ? 'auto' : 'smooth',
              });
          }}
        >
          <summary>
            {t('عشان تتلاقى أسهل', 'So it is easier to find')}
            <ChevronDown size={16} aria-hidden />
          </summary>
          <Field label={t('النوع', 'Kind')}>
            {({ id }) => (
              <select
                id={id}
                className="gm-input"
                value={draft.group ?? ''}
                onChange={(event) => set({ group: event.target.value || null })}
              >
                <option value="">{t('من غير', 'None')}</option>
                {GROUPS.map((group) => (
                  <option key={group} value={group}>
                    {t(...KIND[group]!)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t('الماركة', 'Brand')}>
            {({ id }) => (
              <input
                id={id}
                className="gm-input"
                dir="auto"
                maxLength={120}
                value={draft.brand}
                onChange={(event) => set({ brand: event.target.value })}
              />
            )}
          </Field>
          <Field
            label={t('أسامي تانية بتتقال', 'Other names people use')}
            hint={t('افصل بينهم بفصلة.', 'Separate them with commas.')}
          >
            {({ id, describe }) => (
              <textarea
                id={id}
                className="gm-input"
                dir="auto"
                rows={2}
                value={draft.aliases}
                aria-describedby={describe}
                onChange={(event) => set({ aliases: event.target.value })}
              />
            )}
          </Field>
        </details>
      </form>

      {air && (
        <div className="gm-air" ref={box}>
          {size.width > 0 && (
            <Grains
              foods={drawing}
              layout={layout}
              width={size.width}
              height={size.height}
              lit={null}
            />
          )}
        </div>
      )}

      <footer className="gm-save" data-dirty={dirty || undefined}>
        <div className="gm-save-says" role="status">
          {answer && answer.status !== 'ok' ? (
            <p data-warn="">{failure(answer, t)}</p>
          ) : touched ? (
            touched.length ? (
              <p>
                {touched.map((one) => (
                  <span key={one.name} className="gm-change">
                    {one.name} <s>{one.before}</s> <b>{one.after}</b>
                  </span>
                ))}
                <small>
                  {plans > 0
                    ? t(
                        `مستخدمة في ${plans} خطة وقالب، وهيفضلوا زي ما هم. الاختيارات الجديدة هتاخد القيم الجديدة.`,
                        `Used in ${plans} plans and templates; they stay as they are. New choices take the new values.`,
                      )
                    : t(
                        'هتتغير لكل المدربين في الاختيارات الجديدة.',
                        'It changes for every coach, in new choices.',
                      )}
                </small>
              </p>
            ) : (
              <p className="gm-quiet">
                {t('مفيش تغيير لسه', 'Nothing changed yet')}
              </p>
            )
          ) : (
            <p className="gm-quiet">
              {owner
                ? t(
                    'هتظهر لكل المدربين على طول.',
                    'Every coach sees it right away.',
                  )
                : t(
                    'هتظهر لفريقك على طول، ومكتوب جنبها إنها لسه متراجعتش.',
                    'Your team sees it right away, marked as not checked yet.',
                  )}
            </p>
          )}
        </div>
        {answer?.status === 'stale' && onFresh && (
          <Btn
            onClick={() => {
              setSaving(true);
              void onFresh(start, draft).then((ok) => {
                setSaving(false);
                if (!ok) setAnswer({ status: 'unavailable' });
              });
            }}
            disabled={saving}
          >
            {t(
              'هات اللي اتغيّر، وسيب تعديلي',
              'Bring in the change, keep mine',
            )}
          </Btn>
        )}
        {twin && (
          <Btn onClick={() => onOpenTwin(twin.id)}>
            {t('افتح ', 'Open ')}
            <bdi>{nameOf(twin.names, locale)}</bdi>
          </Btn>
        )}
        <button
          type="submit"
          form={formId}
          className="gm-btn"
          data-kind="main"
          disabled={
            saving || answer?.status === 'stale' || (food !== null && !dirty)
          }
          onClick={(event) => {
            if (answer?.status !== 'near') return;
            event.preventDefault();
            void save(true);
          }}
        >
          {saving
            ? t('بنحفظ…', 'Saving…')
            : answer?.status === 'near'
              ? t('أكلة مختلفة، احفظها', 'A different food, save it')
              : food
                ? t('احفظ التعديل', 'Save changes')
                : t('ضيفها', 'Add it')}
        </button>
      </footer>
    </section>
  );
}

function failure(
  answer: Exclude<SaveResult, { status: 'ok' }>,
  t: (ar: string, en: string) => string,
) {
  switch (answer.status) {
    case 'twin':
      return t(
        'موجودة بنفس الاسم ونفس الوزن.',
        'It is already here, with the same name and weighed the same way.',
      );
    case 'near':
      return t(
        'فيه أكلة قريبة منها جدًا في الاسم والسعرات.',
        'There is one very close to it in name and calories.',
      );
    case 'stale':
      return t(
        'حد غيّرها وإنت بتعدّل. اللي كتبته لسه هنا.',
        'Somebody changed it while you were editing. What you wrote is still here.',
      );
    case 'limit':
      return t(
        'وصلت لحد الإضافة النهارده (10 أكلات). اللي كتبته لسه هنا.',
        'You reached today’s limit of 10 new foods. What you wrote is still here.',
      );
    case 'not_permitted':
      return t(
        'مالكش صلاحية تعدّل الأكلة دي.',
        'You are not allowed to change this food.',
      );
    case 'invalid':
      return t(
        'فيه حاجة في الأرقام أو الأسامي مش مقبولة. راجعها.',
        'Something in the numbers or names is not accepted. Check them.',
      );
    default:
      return t(
        'ماتحفظتش. اللي كتبته لسه هنا، جرّب تاني.',
        'It was not saved. What you wrote is still here, try again.',
      );
  }
}

/** Only what really changed, old beside new. */
function changes(
  food: LibraryFood,
  draft: Draft,
  values: Record<Nutrient, number | null>,
  t: (ar: string, en: string) => string,
) {
  const out: { name: string; before: string; after: string }[] = [];
  const none = t('مش متسجلة', 'not recorded');
  for (const [key, ar, en] of NUMBERS) {
    const before = food.per100[key];
    const after = values[key];
    if (
      before !== after &&
      !(after === null && draft.numbers[key].trim() !== '') &&
      (after !== null || key === 'fiber')
    )
      out.push({
        name: t(ar, en),
        before: before === null ? none : plainNumber(String(before)),
        after: after === null ? none : plainNumber(String(after)),
      });
  }
  if (draft.state && draft.state !== food.state) {
    const word = (id: FoodState) => {
      const one = STATES.find((state) => state.id === id)!;
      return t(one.ar, one.en);
    };
    out.push({
      name: t('الوزن', 'Weighed'),
      before: word(food.state),
      after: word(draft.state),
    });
  }
  return out;
}
