import { cookies } from 'next/headers';
import { nutritionCopy } from '../../../../components/food-library/nutrition-copy';
import { FoodLibrarySkeleton } from '../../../../components/food-library/FoodLibrarySkeleton';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';

/** Reserves the real Food library geometry (header, tabs, search row, rows) inside the persistent shell. */
export default async function Loading() {
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  return (
    <FoodLibrarySkeleton
      title={nutritionCopy(locale).library}
      locale={locale}
      status={m['wo.ops.pending']}
    />
  );
}
