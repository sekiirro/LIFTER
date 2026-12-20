'use client';

import { GripVertical, Plus } from 'lucide-react';
import type { RefObject } from 'react';
import { dirFor, type Locale } from '../../../../lib/design/preferences';
import type { getMessages } from '../../../../lib/i18n';
import {
  displayCalories,
  displayMacroGrams,
  snapshotMapKey,
  type computeDocumentValues,
  type NutritionSnapshotEntry,
  type NutritionSnapshotMap,
} from '../../../../lib/plans/nutrition/macros';
import type { NutritionDocumentV1 } from '../../../../lib/plans/nutrition/schema';
import type {
  NutritionItem,
  NutritionMeal,
} from '../../../../lib/plans/nutrition/types';
import * as Sortable from '../../../lab/Sortable';
import { Button } from '../../../ds/Button';
import { MenuItem } from '../../../ds/Overlays';
import { foodName, unitText } from '../display';
import {
  entryIdentity,
  isAvailable,
  reorderItems,
  replaceItemFood,
  setMealNote,
} from '../model';
import { Empty, RowMenu } from './controls';
import { FoodPicker, unitName, type PickedFood } from './FoodPicker';
import { MacroDeck } from './MacroDeck';
import type { Naming, Removal } from './NutritionLabWorkspace';

type M = ReturnType<typeof getMessages>;

const unitKeyOf = (entry: NutritionSnapshotEntry) =>
  entry.kind === 'serving' ? entry.unitKey : '';

export function MealEditorPanel({
  m,
  locale,
  workspaceId,
  document,
  meal,
  dayKcal,
  values,
  foods,
  snapshotMap,
  drafts,
  invalid,
  picker,
  addFoodRef,
  commit,
  tryCommit,
  clearInvalid,
  onQuantity,
  onPicker,
  onClosePicker,
  onPickFood,
  onFoods,
  onName,
  onRemove,
  onAlternatives,
  requestedItemId,
}: {
  requestedItemId?: string;
  m: M;
  locale: Locale;
  workspaceId: string;
  document: NutritionDocumentV1;
  meal: NutritionMeal | null;
  dayKcal?: string;
  values: ReturnType<typeof computeDocumentValues> | null;
  foods: NutritionSnapshotEntry[];
  snapshotMap: NutritionSnapshotMap;
  drafts: Record<string, string>;
  invalid: Record<string, string>;
  picker: { replace?: string } | null;
  addFoodRef: RefObject<HTMLButtonElement | null>;
  commit: (next: NutritionDocumentV1) => void;
  tryCommit: (next: NutritionDocumentV1) => string | null;
  clearInvalid: (itemId: string) => void;
  onQuantity: (itemId: string, raw: string) => void;
  onPicker: (picker: { replace?: string }) => void;
  onClosePicker: () => void;
  onPickFood: (food: PickedFood) => boolean | string | null;
  onFoods: (found: NutritionSnapshotEntry[]) => void;
  onName: (naming: Naming) => void;
  onRemove: (removal: Removal) => void;
  onAlternatives: (itemId: string) => void;
}) {
  if (!meal)
    return (
      <Empty
        title={m['s92.lab.pickMealTitle']}
        body={m['s92.lab.pickMealBody']}
      />
    );
  const dir = dirFor(locale);
  const mealKcal = Number(values?.meals[meal.id]?.kcal ?? 0);
  const percent = new Intl.NumberFormat(locale, { style: 'percent' });
  const entryOf = (item: NutritionItem) =>
    snapshotMap[
      snapshotMapKey(item.foodId, item.foodVersion, item.quantity.unit)
    ];
  const replacing = picker?.replace
    ? meal.items.find((item) => item.id === picker.replace)
    : undefined;

  function changeUnit(
    item: NutritionItem,
    units: NutritionSnapshotEntry[],
    key: string,
  ) {
    const food = units.find((entry) => unitKeyOf(entry) === key)!;
    const next = replaceItemFood(document, item.id, {
      foodId: item.foodId,
      foodVersion: item.foodVersion,
      quantity:
        food.kind === 'serving'
          ? { value: '1', unit: { kind: 'serving', unitKey: food.unitKey } }
          : { value: '100', unit: { kind: 'basis', value: food.basis } },
    });
    if (!tryCommit(next)) clearInvalid(item.id);
  }

  return (
    <div className="nl-editor nl-with-footer">
      <div className="nl-panel-scroll">
        <MacroDeck
          locale={locale}
          m={m}
          title={meal.name[locale]}
          caption={m['s93.nlab.mealTotals']}
          values={values?.meals[meal.id]}
          dayShare={
            Number(dayKcal) > 0
              ? percent.format(mealKcal / Number(dayKcal))
              : undefined
          }
        />
        {picker ? (
          <FoodPicker
            key={`${meal.id}:${picker.replace ?? ''}`}
            locale={locale}
            m={m}
            workspaceId={workspaceId}
            foods={foods}
            replacing={
              replacing ? foodName(entryOf(replacing), locale) : undefined
            }
            onFoods={onFoods}
            onPick={onPickFood}
            onClose={onClosePicker}
          />
        ) : (
          <>
            <div className="nl-row-head">
              <h3>
                {m['s93.nlab.items']} <small>{meal.items.length}</small>
              </h3>
              <Button
                ref={addFoodRef}
                size="sm"
                variant="tinted"
                onClick={() => onPicker({})}
                data-testid="add-food-toggle"
              >
                <Plus aria-hidden size={14} />
                {m['s93.nlab.addFood']}
              </Button>
            </div>
            {meal.items.length === 0 ? (
              <Empty
                title={m['s92.lab.noFoodsTitle']}
                body={m['s92.lab.noFoodsBody']}
              />
            ) : (
              <div className="nl-table">
                <div className="nl-cols nl-thead" aria-hidden="true">
                  <span />
                  <span>{m['s93.nlab.food']}</span>
                  <span>{m['s93.nlab.portion']}</span>
                  <span>{m['s93.nlab.kcal']}</span>
                  <span data-macro="carbs">{m['s93.nlab.carbs']}</span>
                  <span data-macro="protein">{m['s93.nlab.protein']}</span>
                  <span data-macro="fat">{m['s93.nlab.fat']}</span>
                  <span className="nl-food-share">
                    {m['s100.cl.mealShare']}
                  </span>
                  <span />
                </div>
                <Sortable.Root
                  value={meal.items}
                  getItemValue={(item) => item.id}
                  orientation="vertical"
                  onMove={({ active, over }) => {
                    const to = meal.items.findIndex(
                      (item) => item.id === over?.id,
                    );
                    if (to >= 0)
                      commit(
                        reorderItems(document, meal.id, String(active.id), to),
                      );
                  }}
                >
                  <Sortable.Content asChild>
                    <ul data-testid="food-list">
                      {meal.items.map((item, index) => {
                        const entry = entryOf(item);
                        const available = isAvailable(
                          snapshotMap,
                          item.foodId,
                          item.foodVersion,
                          item.quantity.unit,
                        );
                        const name = available
                          ? foodName(entry, locale)
                          : m['nutritionAlternatives.unavailableFood'];
                        const current =
                          item.quantity.unit.kind === 'serving'
                            ? item.quantity.unit.unitKey
                            : '';
                        /* A serving named like the basis unit is not a second choice. */
                        const units = foods
                          .filter((food) => {
                            const id = entryIdentity(food);
                            return (
                              id.foodId === item.foodId &&
                              id.version === item.foodVersion
                            );
                          })
                          .filter(
                            (unit, _, all) =>
                              unitKeyOf(unit) === current ||
                              !all.some(
                                (other) =>
                                  other !== unit &&
                                  unitName(other, locale, m) ===
                                    unitName(unit, locale, m) &&
                                  (unitKeyOf(other) === current ||
                                    other.kind === 'basis'),
                              ),
                          );
                        const total = available
                          ? values?.items[item.id]
                          : undefined;
                        const error = invalid[item.id];
                        const alternatives = m['s93.nlab.alternatives'].replace(
                          '{n}',
                          String(item.alternatives.length),
                        );
                        const detail = [
                          item.alternatives.length > 0 && alternatives,
                          item.note,
                        ]
                          .filter(Boolean)
                          .join(' · ');
                        return (
                          <Sortable.Item key={item.id} value={item.id} asChild>
                            <li
                              className="nl-cols nl-food"
                              data-testid={`item-${item.id}`}
                              data-requested={
                                item.id === requestedItemId || undefined
                              }
                            >
                              <Sortable.ItemHandle
                                className="nl-handle"
                                aria-label={m['s93.nlab.drag'].replace(
                                  '{name}',
                                  name,
                                )}
                              >
                                <GripVertical aria-hidden size={15} />
                              </Sortable.ItemHandle>
                              <span className="nl-result-text nl-food-name">
                                <strong dir="auto">{name}</strong>
                                {detail && <span dir="auto">{detail}</span>}
                              </span>
                              <span className="nl-portion-cell">
                                <input
                                  className="nl-input"
                                  inputMode="decimal"
                                  dir="ltr"
                                  data-testid={`item-quantity-${item.id}`}
                                  aria-label={`${m['s93.nlab.portion']} — ${name}`}
                                  aria-invalid={error ? true : undefined}
                                  aria-describedby={
                                    error ? `item-err-${item.id}` : undefined
                                  }
                                  value={drafts[item.id] ?? item.quantity.value}
                                  onChange={(event) =>
                                    onQuantity(item.id, event.target.value)
                                  }
                                />
                                {error && (
                                  <span
                                    id={`item-err-${item.id}`}
                                    className="sr-only"
                                    role="alert"
                                  >
                                    {error === 'quantity'
                                      ? m[
                                          'nutritionAlternatives.invalidQuantity'
                                        ]
                                      : m['s92.lab.invalidDraft']}
                                  </span>
                                )}
                                {units.length > 1 ? (
                                  <select
                                    className="nl-unit"
                                    aria-label={`${m['s93.nlab.unit']} — ${name}`}
                                    value={
                                      item.quantity.unit.kind === 'serving'
                                        ? item.quantity.unit.unitKey
                                        : ''
                                    }
                                    onChange={(event) =>
                                      changeUnit(
                                        item,
                                        units,
                                        event.target.value,
                                      )
                                    }
                                  >
                                    {units.map((unit) => (
                                      <option
                                        key={unitKeyOf(unit)}
                                        value={unitKeyOf(unit)}
                                      >
                                        {unitName(unit, locale, m)}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span>
                                    {unitText(
                                      item.quantity.unit,
                                      entry,
                                      locale,
                                      m,
                                    )}
                                  </span>
                                )}
                              </span>
                              <span className="nl-num nl-kcal">
                                <small>{m['s93.nlab.kcal']}</small>
                                {total ? displayCalories(total.kcal) : '—'}
                              </span>
                              {(['carbs', 'protein', 'fat'] as const).map(
                                (field) => (
                                  <span
                                    key={field}
                                    className="nl-num"
                                    data-macro={field}
                                  >
                                    <small>{m[`s93.nlab.${field}`]}</small>
                                    {total
                                      ? displayMacroGrams(total[field])
                                      : '—'}
                                  </span>
                                ),
                              )}
                              <span className="nl-food-share">
                                {total && mealKcal > 0 && (
                                  <>
                                    <i aria-hidden>
                                      <b
                                        style={{
                                          inlineSize: `${(100 * Number(total.kcal)) / mealKcal}%`,
                                        }}
                                      />
                                    </i>
                                    <bdi>
                                      {percent.format(
                                        Number(total.kcal) / mealKcal,
                                      )}
                                    </bdi>
                                  </>
                                )}
                              </span>
                              <RowMenu
                                label={m['s93.nlab.foodOptions'].replace(
                                  '{name}',
                                  name,
                                )}
                                dir={dir}
                              >
                                <MenuItem
                                  onSelect={() =>
                                    onPicker({ replace: item.id })
                                  }
                                >
                                  {m['s93.nlab.replace']}
                                </MenuItem>
                                <MenuItem
                                  onSelect={() =>
                                    onName({ kind: 'food-note', id: item.id })
                                  }
                                >
                                  {m['s93.nlab.foodNote']}
                                </MenuItem>
                                <MenuItem
                                  onSelect={() => onAlternatives(item.id)}
                                >
                                  {alternatives}
                                </MenuItem>
                                <MenuItem
                                  disabled={index === 0}
                                  onSelect={() =>
                                    commit(
                                      reorderItems(
                                        document,
                                        meal.id,
                                        item.id,
                                        index - 1,
                                      ),
                                    )
                                  }
                                >
                                  {m['s93.nlab.moveUp']}
                                </MenuItem>
                                <MenuItem
                                  disabled={index === meal.items.length - 1}
                                  onSelect={() =>
                                    commit(
                                      reorderItems(
                                        document,
                                        meal.id,
                                        item.id,
                                        index + 1,
                                      ),
                                    )
                                  }
                                >
                                  {m['s93.nlab.moveDown']}
                                </MenuItem>
                                <MenuItem
                                  destructive
                                  onSelect={() =>
                                    onRemove({ kind: 'food', id: item.id })
                                  }
                                >
                                  {m['s93.nlab.delete']}
                                </MenuItem>
                              </RowMenu>
                              {error && (
                                <p
                                  className="nl-error nl-row-error"
                                  role="alert"
                                >
                                  {error === 'quantity'
                                    ? m['nutritionAlternatives.invalidQuantity']
                                    : m['s92.lab.validationError'].replace(
                                        '{code}',
                                        error,
                                      )}{' '}
                                  {m['s92.lab.lastSavedValue'].replace(
                                    '{value}',
                                    item.quantity.value,
                                  )}
                                </p>
                              )}
                            </li>
                          </Sortable.Item>
                        );
                      })}
                    </ul>
                  </Sortable.Content>
                </Sortable.Root>
                <div className="nl-cols nl-meal-total">
                  <strong>{m['s93.nlab.mealTotals']}</strong>
                  <span className="nl-num">
                    <small>{m['s93.nlab.kcal']}</small>
                    {displayCalories(values?.meals[meal.id]?.kcal ?? '0')}
                  </span>
                  {(['carbs', 'protein', 'fat'] as const).map((field) => (
                    <span key={field} className="nl-num">
                      <small>{m[`s93.nlab.${field}`]}</small>
                      {displayMacroGrams(
                        values?.meals[meal.id]?.[field] ?? '0',
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
      <details className="nl-fold nl-panel-footer">
        <summary>{m['s93.nlab.notes']}</summary>
        <textarea
          rows={3}
          dir="auto"
          maxLength={2000}
          data-testid={`meal-note-${meal.id}`}
          aria-label={m['s93.nlab.mealNote']}
          value={meal.note ?? ''}
          onChange={(event) =>
            commit(setMealNote(document, meal.id, event.target.value))
          }
        />
      </details>
    </div>
  );
}
