import { cookies } from 'next/headers';
import { JourneyHeader } from '../../../../../components/cp/core/JourneyHeader';
import { PendingShowcase } from '../../../../../components/cp/pending/PendingShowcase';
import { PreviewFrame } from '../../../../../components/cp/preview/PreviewFrame';
import { cpCopy } from '../../../../../lib/client-portal/copy';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n';

export const dynamic = 'force-dynamic';

const STATES = [
  'pending',
  'refreshing',
  'budget',
  'approved',
  'redirect-failed',
  'rejected',
  'unavailable',
  'not_permitted',
] as const;
type S = (typeof STATES)[number];

export default async function PendingShowcasePage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; brand?: string }>;
}) {
  const [{ state, brand }, store] = await Promise.all([
    searchParams,
    cookies(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const active: S = (STATES as readonly string[]).includes(state ?? '')
    ? (state as S)
    : 'pending';
  return (
    <PreviewFrame
      title="Client Portal"
      banner={cpCopy(locale)('preview.banner')}
      basePath="/showcase/client/pending"
      states={STATES.map((id) => ({ id, label: id }))}
      active={active}
      brand={brand}
    >
      {/* The real status route wraps the experience in <main>; mirror it. */}
      <main>
        <PendingShowcase
          variant={active}
          locale={locale}
          messages={getMessages(locale)}
          header={<JourneyHeader workspaceName="Iron Temple Gym" />}
        />
      </main>
    </PreviewFrame>
  );
}
