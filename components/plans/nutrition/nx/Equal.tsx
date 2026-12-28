'use client';

/*
 * "How much of this equals how much of that", written as it is said: one food, equals, the other. Under them what each
 * one gives stands back to back, so the side that gives more is seen before a number is read.
 */
import { ArrowLeftRight, ChevronDown, Equal, Plus, Search } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Popover } from 'radix-ui';
import { useId, useMemo, useRef, useState } from 'react';
import {
  mainCriterion,
  matchFood,
  suggestFoods,
  type MatchBy,
} from '../../../../lib/nutrition-lab/equivalents';
import { searchFoods } from '../../../../lib/nutrition-lab/search';
import { readAmount } from '../../../../lib/nutrition-lab/text';
import { showGrams, showKcal } from '../../../../lib/nutrition-lab/totals';
import type { LabFood, Macros } from '../../../../lib/nutrition-lab/types';
import { FoodMark } from './FoodMark';
import { Amount, Delta, EstimateMark, unitName } from './foods-ui';
import { Count, Scrub } from './kit';
import { handover, leave } from './move';
import { nameOf, useLab, useLabStore, useT } from './store';
import { matchProblem } from './Swap';
import { together } from './together';
import { Segmented } from './ui';
import { useLate } from '../../../../lib/nutrition-lab/use-late';

const BY: { id: Exclude<MatchBy, 'mix'>; ar: string; en: string }[] = [
  { id: 'protein', ar: 'بروتين', en: 'Protein' },
  { id: 'carbs', ar: 'كارب', en: 'Carbs' },
  { id: 'fat', ar: 'دهون', en: 'Fat' },
  { id: 'kcal', ar: 'سعرات', en: 'kcal' },
];
const at = (food: LabFood, amount: number): Macros => ({
  kcal: (food.per100.kcal * amount) / 100,
  protein: (food.per100.protein * amount) / 100,
  carbs: (food.per100.carbs * amount) / 100,
  fat: (food.per100.fat * amount) / 100,
});

/** A food's name that can be changed: it opens the library right under it and starts writing at once. */
function FoodPick({
  food,
  label,
  empty,
  onPick,
}: {
  food: LabFood | undefined;
  label: string;
  empty: string;
  onPick: (id: string) => void;
}) {
  const lab = useLabStore();
  const t = useT();
  const id = useId();
  const locale = lab.get().init.locale;
  const search = useLab((s) => s.search);
  const context = useLab((s) => s.context);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLUListElement>(null);
  /* It hangs from the equation, so both amounts stay in sight while a food is looked for. */
  const from = useRef<HTMLElement | null>(null);
  /* The place opens at once and the foods follow in the next breath; writing never waits for the list. */
  const asked = useLate(open ? query : null, 30);
  const list = useMemo(
    () =>
      asked === null
        ? []
        : searchFoods(search, asked, context, 16).map((hit) => hit.food),
    [asked, search, context],
  );
  const go = (next: number) => {
    const to = Math.max(0, Math.min(list.length - 1, next));
    setAt(to);
    box.current?.children[to]?.scrollIntoView({ block: 'nearest' });
  };
  const pick = (one: LabFood | undefined) => {
    if (!one) return;
    onPick(one.id);
    setOpen(false);
  };
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setQuery('');
          setAt(0);
        }
      }}
    >
      <Popover.Anchor virtualRef={from as React.RefObject<HTMLElement>} />
      <Popover.Trigger asChild>
        <button
          type="button"
          ref={(node) => {
            from.current = node?.closest('.nx-equation') ?? null;
          }}
          className="nx-eqpick"
          data-empty={!food || undefined}
          aria-label={food ? `${label}: ${nameOf(food.names, locale)}` : label}
        >
          {food ? (
            <FoodMark key={food.id} food={food} size={44} />
          ) : (
            <span className="nx-foodmark" aria-hidden>
              <Plus size={20} strokeWidth={2.2} />
            </span>
          )}
          <span>
            <bdi>{food ? nameOf(food.names, locale) : empty}</bdi>
            <ChevronDown size={14} strokeWidth={2.4} aria-hidden />
          </span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="nx nx-finder"
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          align="start"
          sideOffset={6}
          collisionPadding={12}
          onOpenAutoFocus={(event) => {
            /* The field is reached without the page being scrolled to it. */
            event.preventDefault();
            field.current?.focus({ preventScroll: true });
          }}
        >
          <label className="nx-field-search">
            <Search size={16} aria-hidden />
            <input
              ref={field}
              type="text"
              dir="auto"
              role="combobox"
              aria-expanded
              aria-controls={`${id}l`}
              aria-activedescendant={list[at] ? `${id}${at}` : undefined}
              value={query}
              placeholder={t('اكتب اسم الأكلة', 'Write a food name')}
              aria-label={t('اسم الأكلة', 'Food name')}
              onChange={(event) => {
                setQuery(event.currentTarget.value);
                setAt(0);
                box.current?.scrollTo({ top: 0 });
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  go(at + (event.key === 'ArrowDown' ? 1 : -1));
                }
                if (event.key === 'Enter') {
                  event.preventDefault();
                  pick(list[at]);
                }
              }}
            />
          </label>
          <ul id={`${id}l`} ref={box} role="listbox" aria-label={label}>
            {list.map((one, i) => (
              <li
                key={one.id}
                id={`${id}${i}`}
                role="option"
                aria-selected={i === at}
                onPointerMove={() => i !== at && setAt(i)}
                onClick={() => pick(one)}
              >
                <FoodMark food={one} size={28} />
                <span>
                  <bdi>{nameOf(one.names, locale)}</bdi>
                  <EstimateMark food={one} />
                </span>
                <small>
                  <bdi dir="ltr">{showKcal(one.per100.kcal)}</bdi>
                </small>
              </li>
            ))}
            {!list.length && asked === query && (
              <li className="nx-quiet" data-none="">
                {search.length
                  ? t('مفيش أكلة بالاسم ده.', 'No food by that name.')
                  : t('بنجهز مكتبة الأكل…', 'Getting the library ready…')}
              </li>
            )}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function EqualTool({ wide = false }: { wide?: boolean }) {
  const lab = useLabStore();
  const t = useT();
  const locale = lab.get().init.locale;
  const calc = useLab((s) => s.calc.swap);
  const index = useLab((s) => s.index);
  const context = useLab((s) => s.context);
  const saved = useLab((s) => s.settings.swaps);
  const [by, setBy] = useState<MatchBy | null>(null);
  /* It opens on the food the coach is on, else on the first food of the plan that something can stand in for. */
  const starts = useLab((s) => {
    if (s.calc.swap.from) return s.calc.swap.from;
    const meals = s.doc.meals ?? s.doc.days?.flatMap((day) => day.meals) ?? [];
    const items = meals.flatMap((meal) => meal.items);
    const on = items.find((item) => item.id === s.cursor);
    return on
      ? on.foodId
      : [...new Set(items.map((item) => item.foodId))].slice(0, 8).join();
  });
  const to = calc.to ? index.byId.get(calc.to) : undefined;
  const amount = readAmount(calc.amount) ?? 0;
  /* What a food is for is the natural match. When nothing stands close that way, the next one that has an answer. */
  const { from, basis, near } = useMemo(() => {
    const answers = (food: LabFood) => {
      const main = by ?? mainCriterion(food);
      const find = (match: MatchBy) =>
        amount > 0 && food.per100[match === 'mix' ? 'kcal' : match] > 0
          ? suggestFoods(food, amount, index.list, match, {
              saved: saved[food.id],
              exclude: context.disliked,
              take: 6,
            })
          : [];
      for (const basis of by
        ? [main]
        : [main, ...BY.map((entry) => entry.id)]) {
        const near = find(basis);
        if (near.length) return { from: food, basis, near };
      }
      return { from: food, basis: main, near: [] };
    };
    const foods = (starts?.split(',') ?? [])
      .map((id) => index.byId.get(id))
      .filter((food) => food !== undefined);
    if (!foods[0]) return { from: undefined, basis: by ?? 'protein', near: [] };
    let first: ReturnType<typeof answers> | null = null;
    for (const food of foods) {
      const found = answers(food);
      if (found.near.length) return found;
      first ??= found;
    }
    return first!;
  }, [by, starts, amount, index, saved, context]);
  const match =
    from && to && amount > 0
      ? matchFood(from, amount, to, basis, { allowStateChange: true })
      : null;
  const set = (patch: Partial<typeof calc>) =>
    lab.setCalc({ swap: { ...lab.get().calc.swap, ...patch } });
  const unit = (food: LabFood) =>
    unitName(
      food,
      { value: '1', unit: { kind: 'basis', value: food.basis } },
      locale,
    );
  const answer = match?.amount ?? null;
  const a = from && amount > 0 ? at(from, amount) : null;
  const b = to && answer !== null ? at(to, answer) : null;
  const suggestions = near.length > 0 && (
    <ul className="nx-near" aria-label={t('أكلات قريبة', 'Close foods')}>
      {near.map((row) => (
        <li key={row.food.id}>
          <button
            type="button"
            aria-pressed={to?.id === row.food.id}
            onClick={() => {
              together();
              set({ to: row.food.id });
            }}
          >
            <FoodMark food={row.food} size={34} />
            <span>
              <span>
                <bdi>{nameOf(row.food.names, locale)}</bdi>
                <EstimateMark food={row.food} />
              </span>
              {row.match.delta && (
                <Delta value={row.match.delta.kcal} unit={t('سعرة', 'kcal')} />
              )}
            </span>
            {row.match.quantity && (
              <Amount food={row.food} quantity={row.match.quantity} />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="nx-equal">
      <div className="nx-equal-main">
        <div className="nx-equation">
          <section>
            <FoodPick
              food={from}
              label={t('الأكلة', 'Food')}
              empty={t('اختار أكلة', 'Pick a food')}
              onPick={(id) => {
                together();
                set({
                  from: id,
                  amount: String(index.byId.get(id)?.practical?.typical ?? 100),
                });
                setBy(null);
              }}
            />
            {from ? (
              <Scrub
                size="hero"
                label={t('الكمية', 'Amount')}
                value={amount || null}
                unit={unit(from)}
                step={from.practical?.step ?? 5}
                fine={1}
                digits={1}
                min={1}
                max={5000}
                onValue={(value) => value && set({ amount: String(value) })}
              />
            ) : (
              <p className="nx-equation-n" data-none="">
                —
              </p>
            )}
          </section>
          <button
            type="button"
            className="nx-equal-turn"
            aria-label={t('اعكس', 'Turn round')}
            title={t('اعكس', 'Turn round')}
            disabled={!from || !to || answer === null}
            onClick={() => {
              together();
              set({
                from: calc.to,
                to: from?.id ?? null,
                amount: String(answer),
              });
            }}
          >
            <Equal size={18} strokeWidth={2.6} aria-hidden />
            <ArrowLeftRight size={16} strokeWidth={2.4} aria-hidden />
          </button>
          <section>
            <FoodPick
              food={to}
              label={t('تساوي', 'Equals')}
              empty={t('أي أكلة', 'Any food')}
              onPick={(id) => {
                together();
                set({ to: id });
              }}
            />
            {to && answer !== null ? (
              <p className="nx-equation-n">
                <strong>
                  <bdi dir="ltr">
                    <Count value={answer} show={showGrams} />
                  </bdi>
                </strong>{' '}
                <span>{unit(to)}</span>
              </p>
            ) : (
              <p className="nx-equation-n" data-none="">
                {to && match ? (
                  <small>{matchProblem(match, t)}</small>
                ) : (
                  t('؟', '?')
                )}
              </p>
            )}
            {match?.quantity?.unit.kind === 'serving' && to && (
              <small className="nx-equation-also">
                <Amount food={to} quantity={match.quantity} />
              </small>
            )}
          </section>
        </div>
        <Segmented
          label={t('يتساووا في', 'Equal in')}
          value={basis === 'mix' ? 'kcal' : basis}
          options={BY.map((entry) => ({
            value: entry.id,
            label: t(entry.ar, entry.en),
            disabled: !from || !(from.per100[entry.id] > 0),
          }))}
          onChange={(next) => {
            together();
            setBy(next);
          }}
        />
        {a && (
          <ul className="nx-versus" data-alone={!b || undefined}>
            {BY.map((entry) => {
              const top = Math.max(a[entry.id], b?.[entry.id] ?? 0, 0.001);
              const show = entry.id === 'kcal' ? showKcal : showGrams;
              return (
                <li
                  key={entry.id}
                  data-macro={entry.id}
                  data-same={(basis === entry.id && Boolean(b)) || undefined}
                >
                  <bdi dir="ltr">
                    <Count value={a[entry.id]} show={show} />
                  </bdi>
                  <span aria-hidden>
                    <i style={{ transform: `scaleX(${a[entry.id] / top})` }} />
                  </span>
                  <b>{t(entry.ar, entry.en)}</b>
                  <span aria-hidden>
                    <i
                      style={{
                        transform: `scaleX(${(b?.[entry.id] ?? 0) / top})`,
                      }}
                    />
                  </span>
                  <bdi dir="ltr">
                    {b ? <Count value={b[entry.id]} show={show} /> : ''}
                  </bdi>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <AnimatePresence initial={false} mode="popLayout">
        {wide || !to ? (
          <motion.section
            key="near"
            className="nx-equal-near"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: leave }}
            transition={handover}
          >
            <h5>{t('الأقرب ليها', 'Closest to it')}</h5>
            {suggestions || (
              <p className="nx-quiet">
                {t(
                  'مفيش أكلة قريبة بالشرط ده. اختار أكلة أو غيّر الشرط.',
                  'No close food this way. Pick one or match by something else.',
                )}
              </p>
            )}
          </motion.section>
        ) : (
          <motion.button
            key="more"
            type="button"
            className="nx-link nx-equal-more"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: leave }}
            transition={handover}
            onClick={() => set({ to: null })}
          >
            {t('أكلات تانية قريبة', 'Other close foods')}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
