'use client';

import { Apple, Plus, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Locale } from '../../../../../lib/design/preferences';
import type { getMessages } from '../../../../../lib/i18n';
import {
  displayCalories,
  type NutritionSnapshotEntry,
} from '../../../../../lib/plans/nutrition/macros';
import type {
  NutritionItem,
  NutritionQuantityUnit,
} from '../../../../../lib/plans/nutrition/types';
import { normalizeQuantityInput } from '../../display';
import { entryIdentity, entryNames, entryServingLabels } from '../../model';
import { searchNutritionFoods } from '../../nutrition-lab-actions';

type M = ReturnType<typeof getMessages>;
export type PickedFood = Pick<
  NutritionItem,
  'foodId' | 'foodVersion' | 'quantity'
>;

export function unitName(
  entry: NutritionSnapshotEntry,
  locale: Locale,
  m: M,
): string {
  if (entry.kind === 'basis')
    return m[
      entry.basis === 'g'
        ? 'nutritionAlternatives.grams'
        : 'nutritionAlternatives.milliliters'
    ];
  const labels = entryServingLabels(entry);
  return labels?.[locale] || labels?.en || labels?.ar || entry.unitKey;
}

function unitOf(entry: NutritionSnapshotEntry): NutritionQuantityUnit {
  return entry.kind === 'basis'
    ? { kind: 'basis', value: entry.basis }
    : { kind: 'serving', unitKey: entry.unitKey };
}

/**
 * Inline food library: whole-catalog search on the server (Arabic or English),
 * then portion and serving unit before the food is added or swapped in.
 */
export function FoodPicker({
  locale,
  m,
  workspaceId,
  foods,
  replacing,
  onFoods,
  onPick,
  onClose,
}: {
  locale: Locale;
  m: M;
  workspaceId: string;
  foods: readonly NutritionSnapshotEntry[];
  /** Name of the item being replaced, when swapping. */
  replacing?: string;
  onFoods: (found: NutritionSnapshotEntry[]) => void;
  /** Returns true/null when accepted, false for invalid quantity, or an error code. */
  onPick: (food: PickedFood) => boolean | string | null;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<NutritionSnapshotEntry[] | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [chosen, setChosen] = useState<string | null>(null);
  const [unitIndex, setUnitIndex] = useState(0);
  const [quantity, setQuantity] = useState('100');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const portion = useRef<HTMLInputElement>(null);
  const errorId = useId();

  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const text = query.trim();
    let live = true;
    const timer = window.setTimeout(
      async () => {
        setState('busy');
        const result = await searchNutritionFoods(workspaceId, text).catch(
          () => null,
        );
        if (!live) return;
        if (!result) return setState('failed');
        setFound(result);
        onFoods(result);
        setState('idle');
      },
      text ? 250 : 0,
    );
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [query, workspaceId, onFoods]);

  /* One row per food; its basis and named servings are the unit choices. */
  const rows = useMemo(() => {
    const grouped = new Map<string, NutritionSnapshotEntry[]>();
    for (const entry of found ?? (query ? [] : foods)) {
      const { foodId, version } = entryIdentity(entry);
      const key = `${foodId}:${version}`;
      grouped.set(key, [...(grouped.get(key) ?? []), entry]);
    }
    return [...grouped];
  }, [found, foods, query]);

  function choose(key: string) {
    setChosen(key);
    setUnitIndex(0);
    setQuantity('100');
    setErrorCode(null);
    requestAnimationFrame(() => portion.current?.select());
  }

  function confirm(units: NutritionSnapshotEntry[]) {
    const entry = units[unitIndex]!;
    const { foodId, version } = entryIdentity(entry);
    const result = onPick({
      foodId,
      foodVersion: version,
      quantity: {
        value: normalizeQuantityInput(quantity),
        unit: unitOf(entry),
      },
    });
    const code =
      result === true || result === null
        ? null
        : result === false
          ? 'quantity'
          : result;
    setErrorCode(code);
    if (!code) {
      setChosen(null);
      input.current?.focus();
    } else portion.current?.focus();
  }

  const title = replacing
    ? m['s93.nlab.replaceTitle'].replace('{name}', replacing)
    : m['s93.nlab.library'];

  return (
    <section
      className="nl-picker"
      aria-label={title}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onClose();
      }}
    >
      <header className="nl-picker-head">
        <div>
          <h4 dir="auto">{title}</h4>
          <p>{m['s93.nlab.libraryHint']}</p>
        </div>
        <button
          type="button"
          className="nl-icon"
          aria-label={m['s92.lab.closePicker']}
          onClick={onClose}
        >
          <X aria-hidden size={16} />
        </button>
      </header>
      <label className="nl-search">
        <Search aria-hidden size={16} />
        <input
          ref={input}
          type="search"
          dir="auto"
          maxLength={100}
          data-testid="food-search"
          aria-label={m['s92.lab.searchFoods']}
          placeholder={m['s93.nlab.searchPlaceholder']}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setChosen(null);
          }}
        />
      </label>
      <p className="nl-picker-status" role="status">
        {state === 'busy'
          ? m['s93.nlab.searching']
          : state === 'failed'
            ? m['s93.nlab.searchFailed']
            : m['s92.lab.resultsCount'].replace('{n}', String(rows.length))}
      </p>
      {rows.length === 0 && state === 'idle' && found ? (
        <p className="nl-empty">
          {m['s92.lab.noResults'].replace('{q}', query)}
        </p>
      ) : (
        <ul className="nl-results">
          {rows.map(([key, units]) => {
            const base = units[0]!;
            const names = entryNames(base);
            const name = names[locale] || names.en || names.ar || '';
            const kcal =
              base.kind === 'basis' ? base.per100.kcal : base.snapshot.kcal;
            const open = chosen === key;
            return (
              <li key={key} data-open={open || undefined}>
                <span className="nl-food-icon" aria-hidden="true">
                  <Apple size={15} />
                </span>
                <span className="nl-result-text">
                  <strong dir="auto">{name}</strong>
                  <span>
                    {m['s92.lab.per100'].replace(
                      '{unit}',
                      unitName(base, locale, m),
                    )}
                    {' · '}
                    {displayCalories(kcal)} {m['s93.nlab.kcal']}
                  </span>
                </span>
                {!open ? (
                  <button
                    type="button"
                    className="nx-btn"
                    aria-label={`${m['s93.nlab.choose']} ${name}`}
                    onClick={() => choose(key)}
                  >
                    <Plus aria-hidden size={14} />
                    {m['s93.nlab.choose']}
                  </button>
                ) : (
                  <form
                    className="nl-portion"
                    onSubmit={(event) => {
                      event.preventDefault();
                      confirm(units);
                    }}
                  >
                    <input
                      ref={portion}
                      className="nl-input"
                      inputMode="decimal"
                      dir="ltr"
                      data-testid="add-quantity"
                      aria-label={`${m['s93.nlab.portion']} — ${name}`}
                      aria-invalid={errorCode !== null || undefined}
                      aria-describedby={errorCode ? errorId : undefined}
                      value={quantity}
                      onChange={(event) => {
                        setQuantity(event.target.value);
                        setErrorCode(null);
                      }}
                    />
                    <select
                      className="nl-select"
                      aria-label={`${m['s93.nlab.unit']} — ${name}`}
                      value={unitIndex}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        setUnitIndex(next);
                        setQuantity(
                          units[next]!.kind === 'basis' ? '100' : '1',
                        );
                      }}
                    >
                      {units.map((entry, index) => (
                        <option key={index} value={index}>
                          {unitName(entry, locale, m)}
                        </option>
                      ))}
                    </select>
                    <button
                      className="nx-btn"
                      data-kind="primary"
                      type="submit"
                      data-testid="add-food-confirm"
                    >
                      {replacing ? m['s93.nlab.replace'] : m['s92.lab.add']}
                    </button>
                    {errorCode && (
                      <p id={errorId} className="nl-error" role="alert">
                        {errorCode === 'quantity'
                          ? m['nutritionAlternatives.invalidQuantity']
                          : m['s92.lab.invalidDraft']}
                      </p>
                    )}
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
