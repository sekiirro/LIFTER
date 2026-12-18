import 'server-only';
import {
  getPackageCollectionCommissions,
  getPackageCommissionReport,
  getPackageInstallmentReport,
  getPackageMonthlyCollections,
} from '../../lib/packages/reporting';
import type { createSessionClient } from '../../lib/supabase/server';
import type { BoardData } from './ReportsBoard';

type Client = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;

const cairoDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** One workspace, one month. Every record is returned, so views filter the whole set. */
export async function loadOwnerBoard(
  client: Client,
  workspaceId: string,
  month: string,
): Promise<BoardData | null> {
  const [collections, commissions, installments, shares, packages] =
    await Promise.all([
      getPackageMonthlyCollections(workspaceId, `${month}-01`),
      getPackageCommissionReport(workspaceId, `${month}-01`),
      getPackageInstallmentReport(workspaceId),
      getPackageCollectionCommissions(workspaceId, `${month}-01`),
      client
        .from('packages')
        .select('id,market,type')
        .eq('workspace_id', workspaceId),
    ]);
  if (packages.error) return null;
  const commissionById = new Map(
    (shares ?? []).map((row) => [row.event_id, row]),
  );
  return {
    workspaceId,
    month,
    today: cairoDate.format(new Date()),
    packages: Object.fromEntries(
      (packages.data ?? []).map((row) => [
        row.id,
        { market: row.market, type: row.type },
      ]),
    ),
    reversals:
      collections?.status === 'ok'
        ? (collections.accounting_events?.length ?? 0)
        : 0,
    collections:
      collections?.status === 'ok'
        ? collections.collections.map((row) => ({
            id: row.event_id,
            clientId: row.client_id,
            clientName: row.client_name ?? '',
            packageId: row.package_id,
            amountMinor: row.amount_minor,
            currency: row.currency,
            recordedAt: row.recorded_at,
            day: Number(
              cairoDate.format(new Date(row.recorded_at)).slice(8, 10),
            ),
            rate:
              row.currency !== 'EGP' && row.fx.status === 'ready'
                ? (row.fx.rate ?? null)
                : null,
            provider: row.fx.provider ?? null,
            rateDate: row.fx.publication_date ?? null,
            egpExact: row.converted_egp_exact,
            commissionMinor:
              commissionById.get(row.event_id)?.commission_minor ?? null,
            commissionEgpExact:
              commissionById.get(row.event_id)?.converted_egp_exact ?? null,
          }))
        : null,
    commissions:
      commissions?.status === 'ok'
        ? commissions.commissions.map((row) => ({
            packageId: row.package_id,
            byCurrency: row.original_commission_by_currency,
            egpMinor: row.converted_egp_minor,
            pending: row.pending_event_count,
          }))
        : null,
    installments:
      installments?.status === 'ok'
        ? installments.installments.map((row) => ({
            id: row.installment_id,
            clientId: row.client_id,
            clientName: row.client_name ?? '',
            packageId: row.package_id,
            seq: row.seq,
            dueOn: row.due_on,
            amountMinor: row.amount_minor,
            paidMinor: row.paid_minor,
            remainingMinor: row.remaining_minor,
            currency: row.currency,
            isPlanClient: row.is_installment_client,
          }))
        : null,
  };
}
