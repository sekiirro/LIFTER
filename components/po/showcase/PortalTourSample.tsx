import { Users } from 'lucide-react';
import { HomeView } from '../../home/HomeView';
import { SalesHomeView } from '../../sales/SalesHomeView';
import { ClientsTable } from '../../clients-table/ClientsTable';
import { PaymentsBoard } from '../../payments-wo/PaymentsBoard';
import { ReportsBoard } from '../../reports-wo/ReportsBoard';
import { RegistrationLinksManager } from '../../registration-links/RegistrationLinksManager';
import { PageHeader } from '../../ds/PageHeader';
import { buttonVariants } from '../../ds/Button';
import { getMessages } from '../../../lib/i18n';
import {
  TOUR_WORKSPACE_ID,
  TOUR_CLIENT_ROWS,
  TOUR_PAYMENT_ROWS,
  TOUR_REGISTRATION_LINKS,
  TOUR_REGISTRATION_OFFERS,
  TOUR_PAYMENT_ITEMS,
  TOUR_TEAM,
  tourExpiring,
} from './portal-tour-fixtures';
import type { Locale } from '../../../lib/design/preferences';
import styles from '../../registration-links/links.module.css';

type Portal = 'wo' | 'sales';
type PageKey =
  'home' | 'clients' | 'payments' | 'reports' | 'registration-links';

const revenueYears = [
  {
    year: 2026,
    pendingCount: 0,
    months: Array.from({ length: 12 }, (_, index) => ({
      month: `2026-${String(index + 1).padStart(2, '0')}`,
      amountMinor: String((index + 5) * 125_000),
    })),
  },
];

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
    return (
      <HomeView
        firstName={locale === 'ar' ? 'مريم' : 'Mariam'}
        today="2026-12-15"
        attention={{ approvalCount: 2, events: [], partial: false }}
        locale={locale}
        workspace={TOUR_WORKSPACE_ID}
        activeClients={24}
        monthly={{
          amountMinor: '1250000',
          pendingCount: 0,
          hasCollections: true,
        }}
        revenueYears={revenueYears}
        donut={{
          available: true,
          totalMinor: '4250000',
          pendingCount: 0,
          segments: [
            {
              id: 'demo-egypt',
              value: 24,
              label: 'Egypt · Year-round',
              labelAr: 'مصر · سنوي',
            },
          ],
        }}
        team={TOUR_TEAM}
        teamPeriod={{ start: '2026-12-01', end: '2026-12-31' }}
        expiring={tourExpiring()}
        paymentItems={TOUR_PAYMENT_ITEMS}
        canApproveRegistrations={false}
      />
    );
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
  if (portal === 'wo' && page === 'payments') {
    return (
      <PaymentsBoard
        today="2026-12-15"
        rows={TOUR_PAYMENT_ROWS}
        workspaces={workspace}
        workspaceId={TOUR_WORKSPACE_ID}
        initialTab="all"
        locale={locale}
        preview
      />
    );
  }
  if (portal === 'wo' && page === 'reports') {
    return (
      <ReportsBoard
        locale={locale}
        workspaces={workspace}
        data={{
          workspaceId: TOUR_WORKSPACE_ID,
          month: '2026-12',
          today: '2026-12-15',
          reversals: 0,
          packages: { 'demo-package': { market: 'Egypt', type: 'Year-round' } },
          collections: [
            {
              id: 'demo-collection-1',
              clientId: 'demo-client-1',
              clientName: 'Mariam Adel',
              packageId: 'demo-package',
              amountMinor: '125000',
              currency: 'EGP',
              recordedAt: '2026-12-12T12:00:00Z',
              day: 12,
              rate: '1',
              provider: null,
              rateDate: null,
              egpExact: '1250.00',
              commissionMinor: '12500',
              commissionEgpExact: '125.00',
            },
          ],
          commissions: [
            {
              packageId: 'demo-package',
              byCurrency: { EGP: '12500' },
              egpMinor: '12500',
              pending: 0,
            },
          ],
          installments: [
            {
              id: 'demo-installment-1',
              clientId: 'demo-client-1',
              clientName: 'Mariam Adel',
              packageId: 'demo-package',
              seq: 1,
              dueOn: '2026-12-20',
              amountMinor: '125000',
              paidMinor: '0',
              remainingMinor: '125000',
              currency: 'EGP',
              isPlanClient: true,
            },
          ],
        }}
      />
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
