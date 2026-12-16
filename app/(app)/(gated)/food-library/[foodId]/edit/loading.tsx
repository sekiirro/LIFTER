import { cookies } from 'next/headers';
import { FoodLibrarySkeleton } from '../../../../../../components/food-library/FoodLibrarySkeleton';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../../lib/design/preferences';
import { getMessages } from '../../../../../../lib/i18n/index';

export default async function Loading() {
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  return (
    <FoodLibrarySkeleton
      title={m['s93.food.addTitle']}
      status={m['wo.ops.pending']}
      variant="form"
      locale={locale}
    />
  );
}
