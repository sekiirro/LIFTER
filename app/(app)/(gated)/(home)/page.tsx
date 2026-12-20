import { OwnerHome } from '../../../../components/home/OwnerHome';
import { Suspense } from 'react';
import { HomeSkeleton } from '../../../../components/home/HomeSkeleton';
import { s91HomeAr } from '../../../../lib/i18n/messages/s91-home.ar';
import { s91HomeEn } from '../../../../lib/i18n/messages/s91-home.en';
import { roleHasCapability } from '../../../../lib/auth/capabilities';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireActor } from '../../../../lib/auth/actor';
import { getMessages } from '../../../../lib/i18n/index';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { SalesHomeView } from '../../../../components/sales/SalesHomeView';
import { TrainerToday } from '../../../../components/tp/today/TrainerToday';
import { TodaySkeleton } from '../../../../components/tp/today/TodayStates';
import {
  CommandCenterPage,
  CommandCenterSkeleton,
} from '../../../../components/po/overview/CommandCenterPage';

export default async function HomePage({
  searchParams,
}: {
  searchParams?: Promise<{
    workspace?: string | string[];
    period?: string | string[];
  }>;
} = {}) {
  const actor = await requireActor();
  // P7-2 (D-TODAY-1): clients land on their own Today page.
  if (actor.role === null) redirect('/home');
  const store = await cookies();
  const m = getMessages(parseLocale(store.get(LOCALE_COOKIE)?.value));
  // PO, WO and trainer already expose Forms in their primary navigation (owner
  // sidebar "Forms", trainer Library > Forms); a second raw link on Home is
  // redundant. Any other role holding author_forms gets a styled fallback link.
  const formsInPrimaryNav =
    actor.role === 'platform_owner' ||
    actor.role === 'workspace_owner' ||
    actor.role === 'trainer';
  const staffFormsShortcut =
    roleHasCapability(actor.role, 'author_forms') && !formsInPrimaryNav ? (
      <nav aria-label={m['forms.staffTitle']} className="px-4 pt-4">
        <Link
          href="/forms"
          className="inline-flex min-h-11 items-center rounded-lg px-3 text-body text-label hover:bg-fill-quaternary"
        >
          {m['forms.staffTitle']}
        </Link>
      </nav>
    ) : null;
  // Platform Owner Portal Command center (prompt3 P4-1); WO keeps OwnerHome.
  if (actor.role === 'platform_owner')
    return (
      <>
        {staffFormsShortcut}
        <Suspense
          fallback={
            <CommandCenterSkeleton
              label={
                (parseLocale(store.get(LOCALE_COOKIE)?.value) === 'ar'
                  ? s91HomeAr
                  : s91HomeEn
                ).loadingHome
              }
            />
          }
        >
          <CommandCenterPage query={(await searchParams) ?? {}} />
        </Suspense>
      </>
    );
  if (actor.role === 'workspace_owner')
    return (
      <>
        {staffFormsShortcut}
        <Suspense
          fallback={
            <HomeSkeleton
              label={
                (parseLocale(store.get(LOCALE_COOKIE)?.value) === 'ar'
                  ? s91HomeAr
                  : s91HomeEn
                ).loadingHome
              }
            />
          }
        >
          <OwnerHome actor={actor} query={(await searchParams) ?? {}} />
        </Suspense>
      </>
    );
  // Trainer Portal Today (T4-1). Registration links are not offered to trainers (Decision B).
  if (actor.role === 'trainer') {
    const requested = (await searchParams)?.workspace;
    return (
      <>
        {staffFormsShortcut}
        <Suspense fallback={<TodaySkeleton />}>
          <TrainerToday
            actor={actor}
            requestedWorkspace={
              typeof requested === 'string' ? requested : undefined
            }
          />
        </Suspense>
      </>
    );
  }
  return (
    <>
      {staffFormsShortcut}
      <SalesHomeView role={actor.role} messages={m} />
    </>
  );
}
