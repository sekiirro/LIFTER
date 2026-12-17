'use client';

import { useState } from 'react';
import { getMessages } from '../../../lib/i18n';
import { dirFor, type Locale } from '../../../lib/design/preferences';
import {
  snapshotMapKey,
  type NutritionSnapshotEntry,
} from '../../../lib/plans/nutrition/macros';
import type {
  NutritionItem,
  NutritionQuantityUnit,
} from '../../../lib/plans/nutrition/types';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { normalizeQuantityInput } from './display';
import { entryIdentity, entryNames, entryServingLabels } from './model';

export function NutritionFoodPicker({
  locale,
  foods,
  onAdd,
}: {
  locale: Locale;
  foods: readonly NutritionSnapshotEntry[];
  onAdd: (item: NutritionItem) => boolean;
}) {
  const m = getMessages(locale);
  const [key, setKey] = useState('');
  const [quantity, setQuantity] = useState('');
  const [invalid, setInvalid] = useState(false);
  const options = foods.map((food) => {
    const { foodId, version } = entryIdentity(food);
    const names = entryNames(food);
    const serving = entryServingLabels(food);
    const unit: NutritionQuantityUnit =
      food.kind === 'basis'
        ? { kind: 'basis', value: food.basis }
        : { kind: 'serving', unitKey: food.unitKey };
    return {
      value: snapshotMapKey(foodId, version, unit),
      label: names[locale] || names.en || names.ar || '',
      description:
        unit.kind === 'basis'
          ? unit.value
          : serving?.[locale] || serving?.ar || serving?.en || unit.unitKey,
      foodId,
      version,
      unit,
    };
  });
  const selected = options.find((option) => option.value === key);
  if (!foods.length) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="grid content-start gap-2">
        <strong>{m['catalog.foodKind']}</strong>
        <Select
          label={m['catalog.foodKind']}
          data={options}
          value={key}
          onChange={setKey}
          closeLabel={m['registration.close']}
          dir={dirFor(locale)}
        />
      </div>
      <Field
        label={m['nutritionPlan.quantity']}
        error={invalid ? m['nutritionAlternatives.invalidQuantity'] : undefined}
        inputProps={{
          value: quantity,
          inputMode: 'decimal',
          dir: 'ltr',
          onChange: (event) => setQuantity(event.currentTarget.value),
        }}
      />
      <Button
        variant="secondary"
        disabled={!selected}
        onClick={() => {
          if (!selected) return;
          const success = onAdd({
            id: crypto.randomUUID(),
            foodId: selected.foodId,
            foodVersion: selected.version,
            quantity: {
              value: normalizeQuantityInput(quantity),
              unit: selected.unit,
            },
            note: null,
            alternatives: [],
          });
          setInvalid(!success);
          if (success) {
            setKey('');
            setQuantity('');
          }
        }}
      >
        {m['staff.clientDetails.addFood']}
      </Button>
    </div>
  );
}
