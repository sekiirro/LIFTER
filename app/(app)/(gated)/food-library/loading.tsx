import { cookies } from 'next/headers';
import { LibraryLoading } from '../../../../components/food-library/gram/Loading';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';

export default async function Loading() {
  const store = await cookies();
  return (
    <LibraryLoading locale={parseLocale(store.get(LOCALE_COOKIE)?.value)} />
  );
}
