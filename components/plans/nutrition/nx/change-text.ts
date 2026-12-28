/** One change between two versions, said the way a coach would say it. */
import { foodKey } from '../../../../lib/nutrition-lab/foods';
import type { LabMeal } from '../../../../lib/nutrition-lab/ops';
import type { Change } from '../../../../lib/nutrition-lab/review';
import type { NutritionQuantity } from '../../../../lib/plans/nutrition/types';
import { toArabic } from './commands';
import { unitName } from './foods-ui';
import { nameOf, type Lab } from './store';

type T = (ar: string, en: string) => string;

export function changeText(change: Change, lab: Lab, t: T): string | null {
  const { index, init } = lab.get();
  const locale = init.locale;
  const food = (item: { foodId: string; foodVersion: number }) =>
    nameOf(
      index.byKey.get(foodKey(item.foodId, item.foodVersion))?.names,
      locale,
    ) || t('أكلة', 'a food');
  const meal = (m: LabMeal) => nameOf(m.name, locale);
  const size = (
    item: { foodId: string; foodVersion: number },
    q: NutritionQuantity,
  ) =>
    `${q.value} ${unitName(index.byKey.get(foodKey(item.foodId, item.foodVersion)), q, locale)}`;
  switch (change.kind) {
    case 'added':
      return t(
        `زاد ${food(change.item)} في ${meal(change.meal)}`,
        `Added ${food(change.item)} to ${meal(change.meal)}`,
      );
    case 'removed':
      return t(
        `اتشال ${food(change.item)} من ${meal(change.meal)}`,
        `Removed ${food(change.item)} from ${meal(change.meal)}`,
      );
    case 'amount':
      return t(
        `${food(change.item)}: ${size(change.item, change.from)} بقت ${size(change.item, change.to)}`,
        `${food(change.item)}: ${size(change.item, change.from)} is now ${size(change.item, change.to)}`,
      );
    case 'replaced':
      return t(
        `${food(change.before)} بقت ${food(change.item)}`,
        `${food(change.before)} became ${food(change.item)}`,
      );
    case 'moved':
      return t(
        `${food(change.item)} اتنقلت ${toArabic(meal(change.meal))}`,
        `${food(change.item)} moved to ${meal(change.meal)}`,
      );
    case 'note':
      return t(
        `ملاحظة ${food(change.item)} اتغيرت`,
        `Note on ${food(change.item)} changed`,
      );
    case 'alternatives':
      return t(
        `بدايل ${food(change.item)} اتغيرت`,
        `Alternatives of ${food(change.item)} changed`,
      );
    case 'meal-added':
      return t(
        `وجبة جديدة: ${meal(change.meal)}`,
        `New meal: ${meal(change.meal)}`,
      );
    case 'meal-removed':
      return t(
        `اتشالت وجبة ${meal(change.meal)}`,
        `Removed meal ${meal(change.meal)}`,
      );
    case 'meal-renamed':
      return t(
        `${meal(change.from)} بقت ${meal(change.meal)}`,
        `${meal(change.from)} is now ${meal(change.meal)}`,
      );
    case 'meal-note':
      return t(
        `ملاحظة ${meal(change.meal)} اتغيرت`,
        `Note on ${meal(change.meal)} changed`,
      );
    case 'training-only':
      return change.on
        ? t(
            `${meal(change.meal)} لأيام التمرين بس`,
            `${meal(change.meal)} on training days only`,
          )
        : t(
            `${meal(change.meal)} لكل الأيام`,
            `${meal(change.meal)} on every day`,
          );
    case 'targets':
      return t('الهدف اتغير', 'The target changed');
    case 'plan-note':
      return t('ملاحظة الخطة اتغيرت', 'The plan note changed');
    case 'order':
      return t('الترتيب اتغير', 'The order changed');
    case 'days':
      return t('عدد الأيام اتغير', 'The number of days changed');
    case 'title':
      return t('اسم الخطة اتغير', 'The plan name changed');
  }
}
