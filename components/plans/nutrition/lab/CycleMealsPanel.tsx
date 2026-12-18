'use client';

import { Check, GripVertical, Plus } from 'lucide-react';
import { dirFor, type Locale } from '../../../../lib/design/preferences';
import type { getMessages } from '../../../../lib/i18n';
import {
  displayCalories,
  displayMacroGrams,
  type computeDocumentValues,
} from '../../../../lib/plans/nutrition/macros';
import {
  NUTRITION_MAX_CYCLES,
  type NutritionDocumentV1,
} from '../../../../lib/plans/nutrition/schema';
import * as Sortable from '../../../lab/Sortable';
import { Button } from '../../../ds/Button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../../../ds/Overlays';
import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import {
  duplicateMeal,
  moveMeal,
  reorderMeals,
  setCycleNote,
  setDayTargets,
  type DaySlot,
} from '../model';
import { Empty, RowMenu } from './controls';
import { MacroBar, MacroDeck } from './MacroDeck';
import { TargetsEditor } from './TargetsEditor';
import type { Naming, Removal } from './NutritionLabWorkspace';

type M = ReturnType<typeof getMessages>;

/** The cycle's own name; seven-day plans also say which day it is. */
export function cycleName(
  m: M,
  locale: Locale,
  document: NutritionDocumentV1,
  slot: DaySlot,
) {
  const name = slot.dayType?.name[locale] ?? '';
  if (document.structure !== 'seven_day') return name;
  const day = m['s92.lab.dayOf'].replace('{n}', String(slot.dayIndex + 1));
  return name ? `${day} · ${name}` : day;
}

export function CycleMealsPanel({
  m,
  locale,
  document,
  slots,
  slot,
  mealId,
  values,
  commit,
  onSelectCycle,
  onSelectMeal,
  onName,
  onRemove,
  onOrderCycles,
}: {
  m: M;
  locale: Locale;
  document: NutritionDocumentV1;
  slots: DaySlot[];
  slot: DaySlot;
  mealId: string | null;
  values: ReturnType<typeof computeDocumentValues> | null;
  commit: (next: NutritionDocumentV1) => void;
  onSelectCycle: (dayIndex: number) => void;
  onSelectMeal: (id: string) => void;
  onName: (naming: Naming) => void;
  onRemove: (removal: Removal) => void;
  onOrderCycles: () => void;
}) {
  const dir = dirFor(locale);
  const [cycleOpen, setCycleOpen] = useState(false);
  const reducedMotion = useReducedMotion();
  const dayLabel = (index: number) =>
    m['s92.lab.dayOf'].replace(
      '{n}',
      new Intl.NumberFormat(locale).format(index + 1),
    );
  const note = document.days?.find(
    (day) => day.dayIndex === slot.dayIndex,
  )?.note;
  const rules = new Intl.PluralRules(locale);
  return (
    <div className="nl-meals nl-with-footer">
      <div className="nl-panel-scroll">
        <div className="nl-cyclebar">
          <Menu dir={dir} open={cycleOpen} onOpenChange={setCycleOpen}>
            <MenuTrigger asChild>
              <Button
                variant="gray"
                className="nl-cycle-trigger"
                data-testid="cycle-select"
              >
                {dayLabel(slot.dayIndex)}
                {/* Great UI Animated Select by Saurabh Sharma (MIT): spring chevron and staggered options. */}
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  aria-hidden
                >
                  <motion.path
                    initial={false}
                    animate={{
                      d: cycleOpen ? 'M 6 6 L 18 18' : 'M 6 10 L 12 16',
                    }}
                    transition={
                      reducedMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 260, damping: 22 }
                    }
                  />
                  <motion.path
                    initial={false}
                    animate={{
                      d: cycleOpen ? 'M 6 18 L 18 6' : 'M 12 16 L 18 10',
                    }}
                    transition={
                      reducedMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 260, damping: 22 }
                    }
                  />
                </svg>
              </Button>
            </MenuTrigger>
            <MenuContent
              asChild
              align="start"
              className="max-h-[min(19rem,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto"
            >
              <motion.div
                initial={
                  reducedMotion ? false : { clipPath: 'inset(0 0 100% 0)' }
                }
                animate={{ clipPath: 'inset(0 0 0% 0)' }}
                transition={
                  reducedMotion
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 220, damping: 28 }
                }
              >
                {slots.map((entry, index) => (
                  <MenuItem
                    key={entry.dayIndex}
                    onSelect={() => onSelectCycle(entry.dayIndex)}
                    aria-current={
                      entry.dayIndex === slot.dayIndex ? 'true' : undefined
                    }
                  >
                    <motion.span
                      className="flex min-w-0 flex-1 items-center justify-between gap-2"
                      initial={
                        reducedMotion
                          ? false
                          : { opacity: 0, y: -8, scale: 0.8 }
                      }
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={
                        reducedMotion
                          ? { duration: 0 }
                          : {
                              type: 'spring',
                              stiffness: 220,
                              damping: 26,
                              delay: Math.min(index, 5) * 0.045,
                            }
                      }
                    >
                      <span>
                        {dayLabel(entry.dayIndex)} ·{' '}
                        <bdi>{entry.dayType?.name[locale]}</bdi>
                        <small className="block opacity-80">
                          {entry.dayType?.trainingDay
                            ? m['nutritionPlan.trainingDay']
                            : m['s92.wl.restDay']}
                        </small>
                      </span>
                      {entry.dayIndex === slot.dayIndex && (
                        <Check size={14} aria-hidden />
                      )}
                    </motion.span>
                  </MenuItem>
                ))}
              </motion.div>
            </MenuContent>
          </Menu>
          <Button
            variant="gray"
            disabled={slots.length >= NUTRITION_MAX_CYCLES}
            onClick={() => onName({ kind: 'cycle' })}
            data-testid="add-cycle"
          >
            <Plus aria-hidden size={15} />
            {m['s93.nlab.addCycle']}
          </Button>
          <RowMenu label={m['s93.nlab.cycleOptions']} dir={dir}>
            <MenuItem onSelect={() => onName({ kind: 'rename-cycle' })}>
              {m['s93.nlab.rename']}
            </MenuItem>
            <MenuItem disabled={slots.length < 2} onSelect={onOrderCycles}>
              {m['s93.nlab.manageCycles']}
            </MenuItem>
            <MenuItem
              destructive
              disabled={slots.length < 2}
              onSelect={() => onRemove({ kind: 'cycle', id: '' })}
            >
              {m['s93.nlab.deleteCycle']}
            </MenuItem>
          </RowMenu>
        </div>
        <MacroDeck
          locale={locale}
          variant="day"
          m={m}
          title={cycleName(m, locale, document, slot)}
          caption={m['s93.nlab.dayTotals']}
          values={values?.days[String(slot.dayIndex)]}
          targets={slot.dayType?.targets ?? null}
          editor={
            <TargetsEditor
              m={m}
              targets={slot.dayType?.targets ?? null}
              onSave={(next) =>
                commit(
                  setDayTargets(document, slot.dayIndex, next, () =>
                    crypto.randomUUID(),
                  ),
                )
              }
            />
          }
        />
        <div className="nl-row-head">
          <h3>
            {m['s93.nlab.meals']} <small>{slot.meals.length}</small>
          </h3>
          <Button
            size="sm"
            variant="plain"
            onClick={() => onName({ kind: 'meal' })}
            data-testid="add-meal"
          >
            <Plus aria-hidden size={14} />
            {m['s93.nlab.addMeal']}
          </Button>
        </div>
        {slot.meals.length === 0 ? (
          <Empty
            title={m['s93.nlab.noMeals']}
            body={m['s93.nlab.noMealsBody']}
          />
        ) : (
          <Sortable.Root
            value={slot.meals}
            getItemValue={(entry) => entry.id}
            orientation="vertical"
            onValueChange={(next) =>
              commit(
                reorderMeals(
                  document,
                  next.map((entry) => entry.id),
                ),
              )
            }
          >
            <Sortable.Content asChild>
              <ol className="nl-meallist" data-testid="meal-list">
                {slot.meals.map((entry, index) => {
                  const name = entry.name[locale];
                  const total = values?.meals[entry.id];
                  const selected = entry.id === mealId;
                  return (
                    <Sortable.Item key={entry.id} value={entry.id} asChild>
                      <li
                        className="nl-meal"
                        data-selected={selected || undefined}
                        data-testid={`meal-${entry.id}`}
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
                        <button
                          type="button"
                          className="nl-meal-main"
                          aria-current={selected ? 'true' : undefined}
                          onClick={() => onSelectMeal(entry.id)}
                        >
                          <strong dir="auto">{name}</strong>
                          <span className="nl-meal-sub">
                            <span>
                              {(
                                m[
                                  `s92.lab.foodsCount.${rules.select(entry.items.length)}`
                                ] ?? m['s92.lab.foodsCount.other']
                              ).replace('{n}', String(entry.items.length))}
                            </span>
                            {total && (
                              <bdi dir="ltr">
                                {m['s93.nlab.protein'].charAt(0)}{' '}
                                {displayMacroGrams(total.protein)} ·{' '}
                                {m['s93.nlab.carbs'].charAt(0)}{' '}
                                {displayMacroGrams(total.carbs)} ·{' '}
                                {m['s93.nlab.fat'].charAt(0)}{' '}
                                {displayMacroGrams(total.fat)}
                              </bdi>
                            )}
                          </span>
                          <MacroBar values={total} thin />
                        </button>
                        {total && (
                          <span className="nl-meal-k">
                            {displayCalories(total.kcal)}
                            <small>{m['s93.nlab.kcal']}</small>
                          </span>
                        )}
                        <RowMenu
                          label={m['s93.nlab.mealOptions'].replace(
                            '{name}',
                            name,
                          )}
                          dir={dir}
                        >
                          <MenuItem
                            onSelect={() =>
                              onName({ kind: 'rename-meal', id: entry.id })
                            }
                          >
                            {m['s93.nlab.rename']}
                          </MenuItem>
                          <MenuItem
                            disabled={index === 0}
                            onSelect={() =>
                              commit(moveMeal(document, entry.id, -1))
                            }
                          >
                            {m['s93.nlab.moveUp']}
                          </MenuItem>
                          <MenuItem
                            disabled={index === slot.meals.length - 1}
                            onSelect={() =>
                              commit(moveMeal(document, entry.id, 1))
                            }
                          >
                            {m['s93.nlab.moveDown']}
                          </MenuItem>
                          <MenuItem
                            onSelect={() =>
                              commit(
                                duplicateMeal(document, entry.id, () =>
                                  crypto.randomUUID(),
                                ),
                              )
                            }
                          >
                            {m['s93.nlab.duplicate']}
                          </MenuItem>
                          <MenuItem
                            destructive
                            onSelect={() =>
                              onRemove({ kind: 'meal', id: entry.id })
                            }
                          >
                            {m['s93.nlab.delete']}
                          </MenuItem>
                        </RowMenu>
                      </li>
                    </Sortable.Item>
                  );
                })}
              </ol>
            </Sortable.Content>
          </Sortable.Root>
        )}
      </div>
      <details className="nl-fold nl-panel-footer">
        <summary>{m['s93.nlab.notes']}</summary>
        <textarea
          rows={3}
          dir="auto"
          maxLength={2000}
          data-testid="cycle-note"
          aria-label={m['s93.nlab.cycleNote']}
          value={note ?? ''}
          onChange={(event) =>
            commit(setCycleNote(document, slot.dayIndex, event.target.value))
          }
        />
      </details>
    </div>
  );
}
