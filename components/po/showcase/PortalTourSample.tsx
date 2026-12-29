import { Users } from 'lucide-react';
import { TourDay } from '../../home/showcase/TourDay';
import { SalesHomeView } from '../../sales/SalesHomeView';
import { ClientsTable } from '../../clients-table/ClientsTable';
import { RegistrationLinksManager } from '../../registration-links/RegistrationLinksManager';
import { PageHeader } from '../../ds/PageHeader';
import { buttonVariants } from '../../ds/Button';
import { getMessages } from '../../../lib/i18n';
import {
  TOUR_WORKSPACE_ID,
  TOUR_CLIENT_ROWS,
  TOUR_REGISTRATION_LINKS,
  TOUR_REGISTRATION_OFFERS,
} from './portal-tour-fixtures';
import type { Locale } from '../../../lib/design/preferences';
import styles from '../../registration-links/links.module.css';

type Portal = 'wo' | 'sales';
type PageKey = 'home' | 'clients' | 'registration-links';

export function PortalTourSample({
  portal,
  page,
  locale,
}: {
  portal: Portal;
  page: PageKey;
  locale: Locale;
}) {
  const messages = getMessages(locale);
  const workspace = [{ id: TOUR_WORKSPACE_ID, name: 'Demo Studio' }];

  if (portal === 'sales' && page === 'home') {
    return <SalesHomeView role="sales" messages={messages} preview />;
  }
  if (portal === 'wo' && page === 'home') {
    return <TourDay workspace={TOUR_WORKSPACE_ID} />;
  }
  if (page === 'clients') {
    return (
      <main
        className="w-full min-w-0 space-y-4 px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-14"
        data-tour="wo-clients-title"
      >
        <PageHeader
          icon={<Users />}
          title={messages['staff.clientDirectory.title']}
          subtitle={
            <bdi>{locale === 'ar' ? 'استوديو تجريبي' : 'Demo Studio'}</bdi>
          }
          actions={
            <button
              type="button"
              disabled
              className={buttonVariants({ variant: 'filled', size: 'md' })}
            >
              {messages['staff.clientDirectory.add']}
            </button>
          }
        />
        <ClientsTable
          rows={TOUR_CLIENT_ROWS}
          nextCursor={null}
          locale={locale}
          workspaceId={TOUR_WORKSPACE_ID}
          sort={{ field: 'status', direction: 'desc' }}
          initialPreferences={null}
          filterOptions={{ packages: [], trainers: [] }}
          initialTrainerFacets={{
            status: 'ok',
            trainers: [],
            unassignedCount: 0,
          }}
          canAdd={false}
          canReassignTrainer={false}
          preview
        />
      </main>
    );
  }
  if (portal === 'sales' && page === 'registration-links') {
    return (
      <main className={`${styles.surface} pb-24 md:pb-0`}>
        <RegistrationLinksManager
          workspaceId={TOUR_WORKSPACE_ID}
          workspaces={workspace}
          offers={TOUR_REGISTRATION_OFFERS}
          initial={TOUR_REGISTRATION_LINKS}
          canSchedule
          locale={locale}
          canSeeCommission
          preview
          useShellWorkspace
        />
      </main>
    );
  }
  return null;
}
