import type { CSSProperties } from 'react';
import { daySlots, entryNames, entryServingLabels } from './model';
import { Bidi } from '../../ui/Bidi';
import { deriveBrand, parseHex } from '../../../lib/design/color';
import { dirFor, type Locale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import type { NutritionExportProjection } from '../../../lib/plans/nutrition/export';
import {
  displayCalories,
  displayMacroGrams,
  snapshotMapKey,
  type MacroSet,
} from '../../../lib/plans/nutrition/macros';
import type { NutritionAlternative } from '../../../lib/plans/nutrition/types';
import styles from './NutritionPrintView.module.css';

export function NutritionPrintView({
  projection,
  locale,
  brand,
}: {
  projection: NutritionExportProjection;
  locale: Locale;
  brand: { name: string; color?: string };
}) {
  const m = getMessages(locale);
  const { document, snapshotMap, computedValues } = projection.content;
  const totals = projection.selectedValues ?? computedValues;
  const headings = [
    m['nutritionAlternatives.kilocalories'],
    m['nutritionAlternatives.protein'],
    m['nutritionAlternatives.carbs'],
    m['nutritionAlternatives.fat'],
  ];
  const branded =
    brand.color && parseHex(brand.color)
      ? deriveBrand(brand.color).light.text
      : null;
  const renderFood = (
    item: Pick<NutritionAlternative, 'foodId' | 'foodVersion' | 'quantity'>,
  ) => {
    const node =
      snapshotMap[
        snapshotMapKey(item.foodId, item.foodVersion, item.quantity.unit)
      ];
    if (!node) return null;
    const name = entryNames(node);
    const labels = entryServingLabels(node);
    const unit =
      item.quantity.unit.kind === 'basis'
        ? item.quantity.unit.value === 'g'
          ? m['nutritionAlternatives.grams']
          : m['nutritionAlternatives.milliliters']
        : labels?.[locale] ||
          labels?.en ||
          labels?.ar ||
          item.quantity.unit.unitKey;
    return (
      <>
        <Bidi>{name[locale] || name.en || name.ar}</Bidi>{' '}
        <Bidi>
          {item.quantity.value} {unit}
        </Bidi>
      </>
    );
  };
  function summary(values?: MacroSet) {
    if (!values) return null;
    const cells = [
      displayCalories(values.kcal),
      displayMacroGrams(values.protein),
      displayMacroGrams(values.carbs),
      displayMacroGrams(values.fat),
    ];
    return (
      <dl className={styles.totals}>
        {headings.map((label, index) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <Bidi dir="ltr">{cells[index]}</Bidi>
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <article
      className={styles.paper}
      dir={dirFor(locale)}
      lang={locale}
      style={
        branded
          ? ({ '--nutrition-print-brand': branded } as CSSProperties)
          : undefined
      }
    >
      <header className={styles.cover}>
        <p className={styles.brand}>
          <Bidi>{brand.name}</Bidi>
        </p>
        <h1>
          <Bidi>
            {document.title?.[locale] ||
              document.title?.en ||
              document.title?.ar ||
              m['staff.clientDetails.nutritionPrint']}
          </Bidi>
        </h1>
        <p>
          {m['templates.version']}{' '}
          <Bidi dir="ltr">{projection.revision.revisionNumber}</Bidi>
        </p>
        {document.notes && (
          <p className={styles.note}>
            <Bidi>{document.notes}</Bidi>
          </p>
        )}
        {summary(totals.totals)}
      </header>
      {daySlots(document).map((day) => (
        <section className={styles.day} key={day.dayIndex}>
          <h2>
            {document.structure === 'cycle' ? (
              <Bidi>{day.dayType?.name[locale]}</Bidi>
            ) : (
              <>
                {m['nutritionPlan.day']}{' '}
                <Bidi dir="ltr">{day.dayIndex + 1}</Bidi>
                {day.dayType && (
                  <>
                    : <Bidi>{day.dayType.name[locale]}</Bidi>
                  </>
                )}
              </>
            )}
          </h2>
          {document.days?.find((entry) => entry.dayIndex === day.dayIndex)
            ?.note && (
            <p className={styles.note}>
              <Bidi>
                {
                  document.days.find((entry) => entry.dayIndex === day.dayIndex)
                    ?.note
                }
              </Bidi>
            </p>
          )}
          {summary(totals.days[String(day.dayIndex)])}
          {day.meals.map((meal) => (
            <section className={styles.meal} key={meal.id}>
              <h3>
                <Bidi>{meal.name[locale] || meal.name.en || meal.name.ar}</Bidi>
              </h3>
              {meal.note && (
                <p className={styles.note}>
                  <Bidi>{meal.note}</Bidi>
                </p>
              )}
              {meal.recipeUrl?.startsWith('https://') && (
                <p className={styles.note}>
                  <a href={meal.recipeUrl}>
                    <Bidi dir="ltr">{meal.recipeUrl}</Bidi>
                  </a>
                </p>
              )}
              <ul className={styles.foods}>
                {meal.items.map((item) => {
                  const selected = item.alternatives.find(
                    (alt) =>
                      alt.id === projection.selectedAlternativeIds[item.id],
                  );
                  return (
                    <li key={item.id}>
                      <strong>{renderFood(selected ?? item)}</strong>
                      {selected && (
                        <p>
                          {m['nutritionAlternatives.original']}:{' '}
                          {renderFood(item)}
                        </p>
                      )}
                      {item.note && (
                        <p className={styles.note}>
                          <Bidi>{item.note}</Bidi>
                        </p>
                      )}
                      {summary(totals.items[item.id])}
                      {item.alternatives.length > 0 && (
                        <ul>
                          {item.alternatives.map((alt) => (
                            <li key={alt.id}>{renderFood(alt)}</li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
              <h4>{m['nutritionPlan.mealTotals']}</h4>
              {summary(totals.meals[meal.id])}
            </section>
          ))}
        </section>
      ))}
    </article>
  );
}
