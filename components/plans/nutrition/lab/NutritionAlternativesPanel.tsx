'use client';

/*
 * AR-1 / S06-03: Apple DS rebuild of the Nutrition Alternatives editor inside the C25 Sheet.
 * Flat grouped list with hairline separators (no nested legacy cards, no legacy stylesheet).
 * Preserves all existing data/actions/validation (3-alternative cap, move up/down, quantity edits,
 * remove via C34 AlertConfirm with focus restoration, add via C42 Select + C41 ActionButton).
 * Western digits in both EN and AR (BIZ-02).
 */
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import { dirFor, type Locale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n';
import {
  computeAlternativeValues,
  computeDocumentValues,
  displayCalories,
  displayMacroGrams,
  snapshotMapKey,
  type NutritionSnapshotEntry,
} from '../../../../lib/plans/nutrition/macros';
import {
  NutritionDocumentError,
  validateNutritionDocument,
  type NutritionAlternative,
  type NutritionDocumentV1,
  type NutritionItem,
  type NutritionSchemaErrorCode,
} from '../../../../lib/plans/nutrition/schema';
import {
  ActionButton,
  type ActionStatus,
} from '../../../client-record/ActionButton';
import { AlertConfirm } from '../../../client-record/AlertConfirm';
import { StatusPill } from '../../../ds/StatusPill';
import { LabSelect } from '../../../workout-planner/LabSelect';
import { foodName, normalizeQuantityInput, unitText } from '../display';
import {
  addAlternative,
  entryIdentity,
  isAvailable,
  moveAlternative,
  removeAlternative,
  setAlternativeQuantity,
  snapshotMapFromEntries,
  unitContextFromEntries,
  unitForEntry,
  type IdFactory,
} from '../model';
import './nutrition-alternatives.css';

export type NutritionAlternativesPanelProps = {
  locale: Locale;
  document: NutritionDocumentV1;
  itemId: string;
  foods: readonly NutritionSnapshotEntry[];
  onDocumentChange?: (next: NutritionDocumentV1) => void;
  disabled?: boolean;
  newId?: IdFactory;
};

type MacroValues = {
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
};

function defaultId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (token) => {
      const random = Math.floor(Math.random() * 16);
      return (token === 'x' ? random : (random & 0x3) | 0x8).toString(16);
    })
  );
}

function itemById(
  document: NutritionDocumentV1,
  itemId: string,
): NutritionItem | null {
  const groups =
    document.structure === 'single_day'
      ? [document.meals ?? []]
      : (document.days ?? []).map((day) => day.meals);
  for (const meals of groups) {
    for (const meal of meals) {
      const item = meal.items.find((entry) => entry.id === itemId);
      if (item) return item;
    }
  }
  return null;
}

export function NutritionAlternativesPanel({
  locale,
  document,
  itemId,
  foods,
  onDocumentChange,
  disabled = false,
  newId = defaultId,
}: NutritionAlternativesPanelProps) {
  const m = getMessages(locale);
  const base = useId();
  const [foodIndex, setFoodIndex] = useState(0);
  const [addQuantity, setAddQuantity] = useState('100');
  const [addError, setAddError] = useState<NutritionSchemaErrorCode | null>(
    null,
  );
  const [addStatus, setAddStatus] = useState<ActionStatus>('idle');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [invalid, setInvalid] = useState<
    Record<string, NutritionSchemaErrorCode>
  >({});
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const addQtyRef = useRef<HTMLInputElement>(null);

  const snapshotMap = useMemo(() => snapshotMapFromEntries(foods), [foods]);
  const context = useMemo(() => unitContextFromEntries(foods), [foods]);
  const values = useMemo(() => {
    let itemValues: MacroValues | null = null;
    let alternativeValues: Record<string, MacroValues> = {};
    try {
      itemValues =
        computeDocumentValues(document, snapshotMap).items[itemId] ?? null;
    } catch {
      itemValues = null;
    }
    try {
      alternativeValues =
        computeAlternativeValues(document, snapshotMap)[itemId] ?? {};
    } catch {
      alternativeValues = {};
    }
    return { item: itemValues, alternatives: alternativeValues };
  }, [document, snapshotMap, itemId]);

  const item = itemById(document, itemId);
  if (!item) return null;

  const entryFor = (reference: {
    foodId: string;
    foodVersion: number;
    quantity: { unit: NutritionItem['quantity']['unit'] };
  }) =>
    snapshotMap[
      snapshotMapKey(
        reference.foodId,
        reference.foodVersion,
        reference.quantity.unit,
      )
    ];

  const originalEntry = entryFor(item);

  function commit(next: NutritionDocumentV1): NutritionSchemaErrorCode | null {
    try {
      validateNutritionDocument(next, context);
    } catch (error) {
      return error instanceof NutritionDocumentError
        ? error.code
        : 'invalid_document';
    }
    onDocumentChange?.(next);
    return null;
  }

  function commitQuantity(alternativeId: string, raw: string) {
    const value = normalizeQuantityInput(raw);
    const next = setAlternativeQuantity(document, itemId, alternativeId, value);
    const code = commit(next);
    if (!code) {
      setDrafts((current) => {
        const copy = { ...current };
        delete copy[alternativeId];
        return copy;
      });
      setInvalid((current) => {
        const copy = { ...current };
        delete copy[alternativeId];
        return copy;
      });
    } else {
      setDrafts((current) => ({ ...current, [alternativeId]: raw }));
      setInvalid((current) => ({ ...current, [alternativeId]: code }));
    }
  }

  function add() {
    const entry = foods[foodIndex];
    if (!item || !entry || item.alternatives.length >= 3) return;
    const identity = entryIdentity(entry);
    const alternative: NutritionAlternative = {
      id: newId(),
      foodId: identity.foodId,
      foodVersion: identity.version,
      quantity: {
        value: normalizeQuantityInput(addQuantity),
        unit: unitForEntry(entry),
      },
    };
    const code = commit(addAlternative(document, itemId, alternative));
    if (!code) {
      setAddQuantity(entry.kind === 'basis' ? '100' : '1');
      setAddError(null);
      setAddStatus('success');
      window.setTimeout(() => setAddStatus('idle'), 900);
    } else {
      setAddError(code);
      setAddStatus('error');
      addQtyRef.current?.focus();
    }
  }

  const atLimit = item.alternatives.length >= 3;
  const removeTarget = item.alternatives.find(
    (entry) => entry.id === pendingRemove,
  );

  function renderMacros(
    valuesForRow: MacroValues | null | undefined,
    testId: string,
  ) {
    if (!valuesForRow) {
      return (
        <p className="na-muted">
          {m['nutritionAlternatives.macrosUnavailable']}
        </p>
      );
    }
    const g = m['nutritionAlternatives.grams'];
    return (
      <dl
        className="na-macros"
        aria-label={m['nutritionAlternatives.calculatedMacros']}
        data-testid={testId}
      >
        <div>
          <dt>{m['nutritionAlternatives.calories']}</dt>
          <dd>
            <bdi dir="ltr">{displayCalories(valuesForRow.kcal)}</bdi>{' '}
            <span>{m['nutritionAlternatives.kilocalories']}</span>
          </dd>
        </div>
        {(
          [
            ['protein', displayMacroGrams(valuesForRow.protein)],
            ['carbs', displayMacroGrams(valuesForRow.carbs)],
            ['fat', displayMacroGrams(valuesForRow.fat)],
          ] as const
        ).map(([field, val]) => (
          <div key={field}>
            <dt>{m[`nutritionAlternatives.${field}`]}</dt>
            <dd>
              <bdi dir="ltr">{val}</bdi> <span>{g}</span>
            </dd>
          </div>
        ))}
      </dl>
    );
  }

  const restoreFocus = () => {
    const target = returnFocusRef.current;
    returnFocusRef.current = null;
    if (target && target.isConnected) {
      requestAnimationFrame(() => target.focus());
    } else {
      requestAnimationFrame(() => addQtyRef.current?.focus());
    }
  };

  return (
    <section
      className="na-root"
      dir={dirFor(locale)}
      data-testid={`alternatives-${itemId}`}
      aria-label={m['nutritionAlternatives.title']}
    >
      <ol
        className="na-list"
        aria-label={m['nutritionAlternatives.unifiedListLabel']}
      >
        <li className="na-row" data-original="true">
          <div className="na-row-head">
            <StatusPill tone="blue">
              {m['nutritionAlternatives.original']}
            </StatusPill>
            <span className="na-food-name" dir="auto">
              {foodName(originalEntry, locale) ||
                m['nutritionAlternatives.unavailableFood']}
            </span>
            <span className="na-qty-static">
              <bdi dir="ltr">{item.quantity.value}</bdi>{' '}
              <span className="na-muted">
                {unitText(item.quantity.unit, originalEntry, locale, m)}
              </span>
            </span>
          </div>
          {originalEntry ? (
            renderMacros(values.item, `macros-original-${itemId}`)
          ) : (
            <p className="na-error">
              {m['nutritionAlternatives.unavailableFood']}
            </p>
          )}
        </li>

        {item.alternatives.map((alternative, index) => {
          const entry = entryFor(alternative);
          const available = isAvailable(
            snapshotMap,
            alternative.foodId,
            alternative.foodVersion,
            alternative.quantity.unit,
          );
          const rowId = `${base}-alt-${alternative.id}`;
          const altName =
            foodName(entry, locale) ||
            m['nutritionAlternatives.unavailableFood'];
          return (
            <li className="na-row" key={alternative.id}>
              <div className="na-row-head">
                <StatusPill tone="gray">
                  <span className="sr-only">
                    {m['nutritionAlternatives.alternative']}{' '}
                  </span>
                  <bdi dir="ltr">{String(index + 1)}</bdi>
                </StatusPill>
                <span className="na-food-name" dir="auto">
                  {altName}
                </span>
                <div
                  className="na-row-actions"
                  role="group"
                  aria-label={m['nutritionAlternatives.actionsLabel']}
                >
                  <button
                    type="button"
                    className="na-icon"
                    disabled={disabled || index === 0}
                    aria-label={`${m['nutritionAlternatives.moveUp']} — ${altName}`}
                    onClick={() =>
                      onDocumentChange?.(
                        moveAlternative(document, itemId, alternative.id, -1),
                      )
                    }
                  >
                    <ArrowUp aria-hidden size={15} />
                  </button>
                  <button
                    type="button"
                    className="na-icon"
                    disabled={
                      disabled || index === item.alternatives.length - 1
                    }
                    aria-label={`${m['nutritionAlternatives.moveDown']} — ${altName}`}
                    onClick={() =>
                      onDocumentChange?.(
                        moveAlternative(document, itemId, alternative.id, 1),
                      )
                    }
                  >
                    <ArrowDown aria-hidden size={15} />
                  </button>
                  <button
                    type="button"
                    className="na-icon na-icon-danger"
                    disabled={disabled}
                    aria-label={`${m['nutritionAlternatives.remove']} — ${altName}`}
                    onClick={(e) => {
                      returnFocusRef.current = e.currentTarget;
                      setPendingRemove(alternative.id);
                    }}
                  >
                    <Trash2 aria-hidden size={15} />
                  </button>
                </div>
              </div>
              <div className="na-qty-row">
                <label className="na-field-inline" htmlFor={`${rowId}-qty`}>
                  <span className="na-muted">
                    {m['nutritionAlternatives.quantity']}
                  </span>
                  <input
                    id={`${rowId}-qty`}
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    className="na-input"
                    value={drafts[alternative.id] ?? alternative.quantity.value}
                    disabled={disabled}
                    aria-invalid={
                      invalid[alternative.id] !== undefined || undefined
                    }
                    aria-describedby={
                      invalid[alternative.id] ? `${rowId}-qty-error` : undefined
                    }
                    onChange={(event) =>
                      commitQuantity(alternative.id, event.target.value)
                    }
                  />
                </label>
                <span className="na-muted">
                  {unitText(alternative.quantity.unit, entry, locale, m)}
                </span>
              </div>
              {invalid[alternative.id] && (
                <p className="na-error" role="alert" id={`${rowId}-qty-error`}>
                  {invalid[alternative.id] === 'quantity'
                    ? m['nutritionAlternatives.invalidQuantity']
                    : m['nutritionAlternatives.errorTitle']}
                </p>
              )}
              {available ? (
                renderMacros(
                  values.alternatives[alternative.id],
                  `macros-${alternative.id}`,
                )
              ) : (
                <p className="na-error">
                  {m['nutritionAlternatives.unavailableFood']}
                </p>
              )}
            </li>
          );
        })}
      </ol>

      {item.alternatives.length === 0 && (
        <p className="na-empty">{m['nutritionAlternatives.empty']}</p>
      )}

      {foods.length > 0 && (
        <form
          className="na-add-form"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <div className="na-add-field">
            <label className="na-label" htmlFor={`${base}-add-food`}>
              {m['nutritionAlternatives.food']}
            </label>
            <LabSelect
              id={`${base}-add-food`}
              locale={locale}
              label={m['nutritionAlternatives.food']}
              value={String(foodIndex)}
              disabled={disabled || atLimit}
              onChange={(selectedValue) => {
                const idx = Number(selectedValue);
                setFoodIndex(idx);
                const nextEntry = foods[idx];
                if (nextEntry) {
                  setAddQuantity(nextEntry.kind === 'basis' ? '100' : '1');
                }
                setAddError(null);
                setAddStatus('idle');
              }}
              options={foods.map((entry, index) => {
                const u = unitForEntry(entry);
                const uLabel = unitText(u, entry, locale, m);
                const labelBase =
                  foodName(entry, locale) || entryIdentity(entry).foodId;
                return {
                  value: String(index),
                  label: `${labelBase} (${uLabel})`,
                };
              })}
            />
          </div>
          <div className="na-add-qty-row">
            <div className="na-add-field na-add-qty">
              <label className="na-label" htmlFor={`${base}-add-quantity`}>
                {m['nutritionAlternatives.quantity']}
              </label>
              <input
                ref={addQtyRef}
                id={`${base}-add-quantity`}
                type="text"
                inputMode="decimal"
                dir="ltr"
                className="na-input na-input-full"
                value={addQuantity}
                disabled={disabled || atLimit}
                aria-invalid={addError !== null || undefined}
                aria-describedby={addError ? `${base}-add-error` : undefined}
                onChange={(event) => {
                  setAddQuantity(event.target.value);
                  setAddError(null);
                  setAddStatus('idle');
                }}
              />
            </div>
            <ActionButton
              type="submit"
              status={addStatus}
              disabled={disabled || atLimit}
              icon={<Plus aria-hidden size={14} />}
              errorLabel={m['nutritionAlternatives.add']}
              successLabel={m['nutritionAlternatives.add']}
              data-testid="add-alternative-submit"
            >
              {m['nutritionAlternatives.add']}
            </ActionButton>
          </div>
          {addError && (
            <p className="na-error" role="alert" id={`${base}-add-error`}>
              {addError === 'quantity'
                ? m['nutritionAlternatives.invalidQuantity']
                : m['nutritionAlternatives.errorTitle']}
            </p>
          )}
          {atLimit && (
            <p className="na-muted">
              {m['nutritionAlternatives.addDisabledLimit']}
            </p>
          )}
        </form>
      )}

      <AlertConfirm
        open={pendingRemove !== null}
        tone="destructive"
        title={m['nutritionAlternatives.removeTitle']}
        description={m['nutritionAlternatives.removeDescription']}
        confirmLabel={m['nutritionAlternatives.removeConfirm']}
        cancelLabel={m['nutritionAlternatives.removeCancel']}
        onCancel={() => {
          setPendingRemove(null);
          restoreFocus();
        }}
        onConfirm={() => {
          const target = removeTarget;
          setPendingRemove(null);
          if (target) {
            onDocumentChange?.(removeAlternative(document, itemId, target.id));
          }
          restoreFocus();
        }}
      />
    </section>
  );
}
