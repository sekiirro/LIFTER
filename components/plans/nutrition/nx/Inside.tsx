'use client';

/* What a plan holds, looked at from outside: its days, what a day adds up to, and its meals to one scale. */
import { useState, type ReactNode } from 'react';
import { foodKey, type FoodIndex } from '../../../../lib/nutrition-lab/foods';
import { days, type Doc } from '../../../../lib/nutrition-lab/ops';
import {
  computeTotals,
  showGrams,
  showKcal,
  toMacros,
} from '../../../../lib/nutrition-lab/totals';
import type { Macros } from '../../../../lib/nutrition-lab/types';
import { MACROS, SplitBar } from './foods-ui';
import { Roll, useThumb } from './kit';
import { DayRing, type MacroKey } from './Ring';
import { nameOf, useLabStore, useT } from './store';
import { Sky } from './ui';

type Name = { ar: string; en: string };
export type InsideDay = Macros & {
  name: Name | null;
  meals: (Macros & {
    id: string;
    name: Name;
    foods: (Name | null)[];
  })[];
};

/** The same reading of any version of a plan. */
export function insideOf(doc: Doc, index: FoodIndex): InsideDay[] {
  const totals = computeTotals(doc, index);
  const none = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  return days(doc).map((day, i) => ({
    ...(totals.days[i]?.all ?? none),
    name: (day.name as Name | null) ?? null,
    meals: day.meals.map((meal) => ({
      ...toMacros(totals.meals[meal.id]),
      id: meal.id,
      name: meal.name as Name,
      foods: meal.items.map(
        (item) =>
          (index.byKey.get(foodKey(item.foodId, item.foodVersion))
            ?.names as Name) ?? null,
      ),
    })),
  }));
}

/** Until it is read the ring is empty and the numbers are at zero, so what arrives fills them instead of replacing them. */
export function Inside({
  id,
  list,
  start = 0,
  children,
}: {
  id: string;
  list: InsideDay[] | null;
  start?: number;
  /** Between the day and its meals. */
  children?: ReactNode;
}) {
  const t = useT();
  const locale = useLabStore().get().init.locale;
  const [at, setAt] = useState(start);
  const [lens, setLens] = useState<MacroKey | null>(null);
  const [box, thumb] = useThumb<HTMLDivElement>(`${at}:${Boolean(list)}`);
  const day = list?.[Math.min(at, list.length - 1)];
  const macros = {
    kcal: day?.kcal ?? 0,
    protein: day?.protein ?? 0,
    carbs: day?.carbs ?? 0,
    fat: day?.fat ?? 0,
  };
  const most = Math.max(1, ...(day?.meals ?? []).map((meal) => meal.kcal));
  return (
    <>
      {list && list.length > 1 && (
        <div
          ref={box}
          className="nx-pills nx-tpl-days"
          role="tablist"
          aria-label={t('الأيام', 'Days')}
        >
          <span ref={thumb} aria-hidden />
          {list.map((entry, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={i === at}
              data-on={i === at || undefined}
              onClick={() => setAt(i)}
            >
              {/* Many days are numbers, and the open one says its name too. */}
              <bdi>
                {list.length > 4 && i !== at
                  ? i + 1
                  : [
                      list.length > 4 && entry.name && `${i + 1}`,
                      (entry.name && nameOf(entry.name, locale)) ||
                        t(`يوم ${i + 1}`, `Day ${i + 1}`),
                    ]
                      .filter(Boolean)
                      .join(' ')}
              </bdi>
            </button>
          ))}
        </div>
      )}
      <div className="nx-tpl-day">
        <DayRing
          bare
          id={`${id}:${at}:${Boolean(day)}`}
          macros={macros}
          target={null}
          lens={lens}
          onLens={setLens}
          onPin={() => undefined}
          meal={null}
        >
          <p>
            <strong>
              <Roll>{showKcal(macros.kcal)}</Roll>
            </strong>
            <small>{t('سعرة', 'kcal')}</small>
          </p>
        </DayRing>
        <ul>
          {MACROS.map((macro) => (
            <li key={macro.key} data-macro={macro.key}>
              <span>{t(macro.ar, macro.en)}</span>
              <strong>
                <Roll>{showGrams(macros[macro.key])}</Roll>
              </strong>
            </li>
          ))}
        </ul>
      </div>
      {children}
      {!list && (
        <div className="nx-wait" aria-busy="true">
          <i /> <i /> <i />
        </div>
      )}
      <ol className="nx-tpl-meals">
        {day?.meals.map((meal) => (
          <li key={meal.id} data-none={!meal.foods.length || undefined}>
            <Sky name={meal.name} size={28} />
            <b dir="auto">{nameOf(meal.name, locale)}</b>
            {meal.foods.length > 0 ? (
              <strong>
                <bdi dir="ltr">{showKcal(meal.kcal)}</bdi>
              </strong>
            ) : (
              <small>{t('فاضية', 'Empty')}</small>
            )}
            {meal.foods.length > 0 && (
              <SplitBar macros={meal} most={most} lens={lens} />
            )}
            <small>
              {meal.foods
                .map((names) => names && nameOf(names, locale))
                .filter(Boolean)
                .join(t('، ', ', '))}
            </small>
          </li>
        ))}
      </ol>
    </>
  );
}
