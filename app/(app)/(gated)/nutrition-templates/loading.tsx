import { cookies } from 'next/headers';
import { OpeningTemplates } from '../../../../components/plan-discovery/LiveTemplates';
import { LabSkeleton } from '../../../../components/plans/nutrition/nx/Skeleton';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n';

export default async function Loading() {
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  return (
    <OpeningTemplates>
      <LabSkeleton label={getMessages(locale)['wo.ops.pending']} />
    </OpeningTemplates>
  );
}
