import { cookies } from 'next/headers';
import { FoodLibrarySkeleton } from '../../../../components/food-library/FoodLibrarySkeleton';
import { nutritionCopy } from '../../../../components/food-library/nutrition-copy';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n';

export default async function Loading() {
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  return (
    <FoodLibrarySkeleton
      locale={locale}
      title={nutritionCopy(locale).templates}
      status={getMessages(locale)['wo.ops.pending']}
      variant="templates"
    />
  );
}
