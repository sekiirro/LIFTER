import { describe, expect, it } from 'vitest';
import definition from '../../lib/forms/master-intake-definition.json';
import { budgetFoods } from '../../lib/forms/budget-foods';

describe('budgetFoods', () => {
  it.each(['en', 'ar'] as const)(
    'keeps the low-budget choices and %s labels in order',
    (locale) => {
      const question = definition.questions.find(
        (item) => item.id === 'N08.foods',
      )!;
      const foods = budgetFoods(
        question.choices!,
        question.optionLabels,
        'low',
      );
      expect(foods.map((item) => item.choice)).toEqual([
        'low:cottage-cheese',
        'low:plant-protein',
        'low:eggs',
        'low:baladi-bread',
      ]);
      expect(foods.map((item) => item.label?.[locale])).toEqual(
        question.optionLabels!.slice(0, 4).map((label) => label[locale]),
      );
    },
  );
});
