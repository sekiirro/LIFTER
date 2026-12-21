import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireActor } from '../../../lib/auth/actor';
import { readClientNotices } from '../../../lib/client-access/notices';
import { resolveClientBrand } from '../../../lib/client-portal/brand';
import { formsDirectory } from '../../../lib/client-portal/forms';
import { readPendingIntakeAssignmentId } from '../../../lib/client-portal/intake';
import { readFormAssignments } from '../../../lib/client-portal/reads';
import { unreadCount } from '../../../lib/client-portal/today';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import { BrandScope } from '../../../components/ui/BrandScope';
import { CpRoot } from '../../../components/cp/core/CpRoot';
import { ClientShell } from '../../../components/cp/shell/ClientShell';
import { FormsDirectory } from '../../../components/cp/forms/FormsDirectory';

export const dynamic = 'force-dynamic';

/** P7-6 — forms & check-ins directory (account menu → My forms; check-in reminders). */
export default async function MyFormsPage() {
  const actor = await requireActor();
  if (actor.role !== null) notFound();
  const [store, notices, brand, intakeAssignmentId, assignments] =
    await Promise.all([
      cookies(),
      readClientNotices(),
      resolveClientBrand(),
      readPendingIntakeAssignmentId(),
      readFormAssignments(),
    ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const list = notices.status === 'ok' ? notices.notices : [];
  return (
    <BrandScope
      color={brand.color}
      cornerStyle={brand.cornerStyle}
      backgroundTone={brand.backgroundTone}
    >
      <CpRoot>
        <ClientShell locale={locale} active={null} unread={unreadCount(list)}>
          <FormsDirectory
            locale={locale}
            messages={getMessages(locale)}
            items={formsDirectory({
              intakeAssignmentId,
              notices: list,
              now: new Date(),
              assignments,
            })}
          />
        </ClientShell>
      </CpRoot>
    </BrandScope>
  );
}
