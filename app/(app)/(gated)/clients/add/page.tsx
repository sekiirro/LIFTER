import { cookies } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, ChevronRight, Link2, UserRoundPlus } from 'lucide-react';
import { PageHeader } from '../../../../../components/ds/PageHeader';
import { AlertNotification } from '../../../../../components/ui/AlertNotification';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '../../../../../components/ui/Item';
import { EmptyState } from '../../../../../components/ui/States';
import { requireActor } from '../../../../../lib/auth/actor';
import { authorize } from '../../../../../lib/auth/authorize';
import { phoneCountryOptions } from '../../../../../lib/client-accounts/phone';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import { formatMinorUnits } from '../../../../../lib/packages/money';
import { tierLabel } from '../../../../../lib/packages/tier-label';
import { loadRegistrationLinks } from '../../../../../lib/registration-links/read';
import { isUuid } from '../../../../../lib/registration-links/validation';
import { createSessionClient } from '../../../../../lib/supabase/server';
import { ManualClientForm } from '../../../clients/add/ManualClientForm';

export default async function AddClientPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    method?: string | string[];
  }>;
}) {
  const [actor, { workspace, method }, store] = await Promise.all([
    requireActor(),
    searchParams,
    cookies(),
  ]);
  if (
    !isUuid(workspace) ||
    !authorize(actor, 'approve_registration', workspace) ||
    (method !== undefined && method !== 'manual')
  )
    notFound();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const query = new URLSearchParams({ workspace });
  const choice = `/clients/add?${query}`;
  const session = await createSessionClient();
  const scope = await session
    ?.from('workspaces')
    .select('id')
    .eq('id', workspace)
    .maybeSingle();
  if (scope && !scope.error && !scope.data) notFound();
  const data =
    method === 'manual' && scope?.data
      ? await loadRegistrationLinks(actor, workspace)
      : null;
  const rtl = locale === 'ar';
  const Chevron = rtl ? ChevronRight : ChevronLeft;
  return (
    <main
      className="mx-auto grid w-full max-w-2xl min-w-0 gap-6 px-4 pt-6 pb-24 sm:px-6 md:pb-10"
      dir={rtl ? 'rtl' : 'ltr'}
      lang={locale}
      data-add-client-page=""
    >
      <PageHeader
        icon={<UserRoundPlus />}
        title={
          m[
            method
              ? 'staff.clientDirectory.manual'
              : 'staff.clientDirectory.add'
          ]
        }
        subtitle={
          method ? m['staff.clientDirectory.manualHint'] : m['s93.add.subtitle']
        }
        eyebrow={
          <Link
            href={method ? choice : `/clients?${query}`}
            className="inline-flex min-h-11 w-fit items-center gap-1 rounded-lg pe-2 text-subheadline text-blue-text outline-offset-2 hover:text-label focus-visible:outline-2 focus-visible:outline-[var(--ring)]"
          >
            <Chevron className="size-4" aria-hidden />
            {method
              ? m['staff.clientDirectory.add']
              : m['staff.clientDirectory.title']}
          </Link>
        }
      />
      {!scope?.data || (data && data.status !== 'ok') ? (
        <div className="grid justify-items-start gap-3">
          <AlertNotification
            tone="error"
            title={m['registration.unavailable']}
            dismissible={false}
          />
          <Link
            href={method ? `${choice}&method=manual` : choice}
            className="inline-flex min-h-11 items-center text-subheadline text-blue-text underline"
          >
            {m['states.retry']}
          </Link>
        </div>
      ) : !method ? (
        <section className="grid gap-2" aria-labelledby="add-choose">
          <h2 id="add-choose" className="m-0 text-headline text-label">
            {m['s93.add.chooseTitle']}
          </h2>
          <ItemGroup className="border-t border-separator-opaque">
            {[
              {
                href: `${choice}&method=manual`,
                icon: <UserRoundPlus aria-hidden />,
                title: m['staff.clientDirectory.manual'],
                body: m['staff.clientDirectory.manualHint'],
              },
              {
                href: `/registration-links?${query}`,
                icon: <Link2 aria-hidden />,
                title: m['registration.title'],
                body: m['staff.clientDirectory.linkHint'],
              },
            ].map((choiceItem) => (
              <li key={choiceItem.href} className="list-none">
                <Item
                  asChild
                  className="min-h-16 border-0 border-b border-separator-opaque px-0 py-4 hover:bg-fill-quaternary"
                >
                  <Link href={choiceItem.href}>
                    <ItemMedia variant="icon">{choiceItem.icon}</ItemMedia>
                    <ItemContent>
                      <ItemTitle>{choiceItem.title}</ItemTitle>
                      <ItemDescription>{choiceItem.body}</ItemDescription>
                    </ItemContent>
                    <ItemActions>
                      <Chevron
                        className="size-4 rotate-180 text-label-secondary"
                        aria-hidden
                      />
                    </ItemActions>
                  </Link>
                </Item>
              </li>
            ))}
          </ItemGroup>
        </section>
      ) : data?.status === 'ok' && data.offers.length ? (
        <ManualClientForm
          workspaceId={workspace}
          locale={locale}
          countries={phoneCountryOptions(locale)}
          offers={data.offers.map((offer) => ({
            value: offer.id,
            label: `${tierLabel(offer.tier_rank, locale)} · ${offer.duration_days} ${m['registration.days']}`,
            description: formatMinorUnits(
              offer.price_minor,
              offer.currency,
              locale,
            ),
            price: offer.price_minor,
            currency: offer.currency,
          }))}
        />
      ) : (
        <EmptyState title={m['registration.noOffer']} headingLevel="h2" />
      )}
    </main>
  );
}
