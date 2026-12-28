import { redirect } from 'next/navigation';
import { EmptyState } from '../../../../components/ui/States';
import {
  RevenueOverview,
  type CommissionPanel,
  type RevenueOverviewData,
} from '../../../../components/revenue/RevenueOverview';
import { packageLabels } from '../../../../components/owner-operations/RevenueDetails';
import {
  ownerContext,
  type OwnerSearch,
} from '../../../../lib/owner-operations/read';
import {
  getPackageCommissionReport,
  getPackageInstallmentReport,
  getPackageMonthlyCollections,
} from '../../../../lib/packages/reporting';
import { byCurrency } from '../../../../lib/revenue/overview';
import type {
  RevCollection,
  RevInstallment,
  RevRefund,
} from '../../../../lib/revenue/overview';
import { createSessionClient } from '../../../../lib/supabase/server';
import { cairoDateAt } from '../../../../lib/time/cairo-calendar';

const MONTH = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
const shift = (month: string, delta: number) => {
  const t =
    Number(month.slice(0, 4)) * 12 + (Number(month.slice(5, 7)) - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
/** Minor units must stay exact as JS integers; anything larger fails the whole reader instead of rounding. */
const safe = (value: string) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new RangeError('amount_out_of_range');
  return n;
};

type Search = OwnerSearch & { fixture?: string | string[] };

/** Workspace owner's Revenue: period-scoped collections canvas + whole-workspace open-balances rail (read-only). */
export default async function RevenuePage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const query = await searchParams;
  const {
    workspace,
    messages: m,
    locale,
    actor,
  } = await ownerContext(query.workspace);
  /* The platform owner's money is on Money. Old links keep their workspace and month. */
  if (actor.role === 'platform_owner') {
    const kept = new URLSearchParams();
    if (workspace) kept.set('workspace', workspace);
    if (typeof query.month === 'string' && MONTH.test(query.month))
      kept.set('month', query.month);
    redirect(kept.size ? `/reports?${kept}` : '/reports');
  }
  if (!workspace)
    return (
      <main className="mx-auto flex w-full max-w-[72rem] flex-col gap-4 px-4 py-6 md:px-6 md:py-8">
        <h1 className="m-0 text-title-1 text-label">{m['wo.revenue']}</h1>
        <EmptyState title={m['wo.noWorkspace']} />
      </main>
    );
  const today = cairoDateAt(new Date());
  const currentMonth = today.slice(0, 7);
  const month =
    typeof query.month === 'string' &&
    MONTH.test(query.month) &&
    query.month <= currentMonth
      ? query.month
      : currentMonth;
  const tab = query.tab === 'reports' ? 'commissions' : 'overview';
  const client = await createSessionClient();
  const [packages, workspaceRow, monthRep, prevRep, instRep, commRep] =
    await Promise.all([
      client
        ?.from('packages')
        .select('id,market,type')
        .eq('workspace_id', workspace),
      client
        ?.from('workspaces')
        .select('name')
        .eq('id', workspace)
        .maybeSingle(),
      getPackageMonthlyCollections(workspace, `${month}-01`),
      getPackageMonthlyCollections(workspace, `${shift(month, -1)}-01`),
      getPackageInstallmentReport(workspace),
      getPackageCommissionReport(workspace, `${month}-01`),
    ]);
  const labels = packageLabels(packages?.data ?? [], locale);
  const pkgLabel = (id: string) => labels.get(id) ?? m['wo.ops.unknownPackage'];

  const mapCollections = (rep: typeof monthRep): RevCollection[] | null => {
    if (rep?.status !== 'ok') return null;
    try {
      return rep.collections.map((row) => ({
        id: row.event_id,
        day: cairoDateAt(row.recorded_at),
        amount: safe(row.amount_minor),
        currency: row.currency,
        pkg: row.package_id,
        client: row.client_name,
        fxReady: row.fx.status === 'ready',
      }));
    } catch {
      return null;
    }
  };
  let collections = mapCollections(monthRep);
  const prevCollections = mapCollections(prevRep);
  let monthRefunds: RevRefund[] = [];
  if (collections && monthRep?.status === 'ok') {
    try {
      monthRefunds = monthRep.refunds.map((row) => ({
        id: row.event_id,
        day: row.effective_on,
        amount: safe(row.amount_minor),
        currency: row.currency,
        pkg: row.package_id,
        client: row.client_name,
      }));
    } catch {
      /* A total that leaves refunds out would claim too much. */
      collections = null;
    }
  }

  let installments: RevInstallment[] | null = null;
  if (instRep?.status === 'ok') {
    try {
      const bySub = new Map<string, typeof instRep.installments>();
      for (const row of instRep.installments) {
        const list = bySub.get(row.subscription_id) ?? [];
        list.push(row);
        bySub.set(row.subscription_id, list);
      }
      installments = instRep.installments
        .filter(
          (row) =>
            row.is_installment_client && BigInt(row.remaining_minor) > 0n,
        )
        .map((row) => {
          const plan = bySub.get(row.subscription_id) ?? [row];
          return {
            id: row.installment_id,
            subscriptionId: row.subscription_id,
            clientId: row.client_id,
            client: row.client_name,
            pkg: row.package_id,
            currency: row.currency,
            seq: row.seq,
            count: plan.length,
            due: row.due_on,
            amount: safe(row.amount_minor),
            remaining: safe(row.remaining_minor),
            plan: plan.reduce((s, r) => s + safe(r.amount_minor), 0),
            planPaid: plan.reduce((s, r) => s + safe(r.paid_minor), 0),
            why: row.due_on ? null : row.seq === 1 ? 'first' : 'activation',
          };
        });
    } catch {
      installments = null;
    }
  }

  let commissions: CommissionPanel[] | null = null;
  if (commRep?.status === 'ok' && collections) {
    const collected = new Map<string, number>();
    for (const row of collections)
      collected.set(
        `${row.pkg}|${row.currency}`,
        (collected.get(`${row.pkg}|${row.currency}`) ?? 0) + row.amount,
      );
    const panels = new Map<string, CommissionPanel>();
    try {
      for (const row of commRep.commissions) {
        const entries = Object.entries(row.original_commission_by_currency);
        for (const [currency, amount] of entries) {
          const panel = panels.get(currency) ?? {
            currency,
            rows: [],
            collected: 0,
            commission: 0,
            converted: 0,
            pending: 0,
          };
          const col = collected.get(`${row.package_id}|${currency}`) ?? 0;
          const commission = safe(amount);
          // The report converts per package, so a converted amount is only attributed when the package has one currency.
          const converted =
            entries.length === 1 && row.converted_egp_minor !== null
              ? safe(row.converted_egp_minor)
              : null;
          panel.rows.push({
            id: row.package_id,
            label: pkgLabel(row.package_id),
            collected: col,
            rate: col > 0 ? Math.round((commission * 1000) / col) / 10 : null,
            commission,
            converted,
            pending: row.pending_event_count,
          });
          panel.collected += col;
          panel.commission += commission;
          panel.converted += converted ?? 0;
          panel.pending += row.pending_event_count;
          panels.set(currency, panel);
        }
      }
      commissions = [...panels.values()].sort((a, b) =>
        byCurrency(a.currency, b.currency),
      );
    } catch {
      commissions = null;
    }
  }

  const currencySet = new Set<string>();
  for (const row of collections ?? []) currencySet.add(row.currency);
  for (const row of prevCollections ?? []) currencySet.add(row.currency);
  for (const row of monthRefunds) currencySet.add(row.currency);
  for (const row of installments ?? []) currencySet.add(row.currency);
  if (currencySet.size === 0)
    for (const row of packages?.data ?? [])
      currencySet.add(row.market === 'International' ? 'USD' : 'EGP');

  let refunds: RevenueOverviewData['refunds'] = monthRefunds;
  let fixture: string | null = null;
  if (
    process.env.NODE_ENV !== 'production' &&
    typeof query.fixture === 'string'
  ) {
    const { applyRevenueFixture } =
      await import('../../../../lib/revenue/dev-fixtures');
    const applied = applyRevenueFixture(query.fixture, {
      month,
      today,
      collections,
      installments,
      currencies: [...currencySet],
    });
    if (applied) {
      fixture = query.fixture;
      collections = applied.collections;
      installments = applied.installments;
      refunds = applied.refunds;
      currencySet.clear();
      for (const c of applied.currencies) currencySet.add(c);
    }
  }
  const currencies = [...currencySet].sort(byCurrency);
  const names: Record<string, string> = {};
  for (const id of new Set([
    ...(collections ?? []).map((r) => r.pkg),
    ...(prevCollections ?? []).map((r) => r.pkg),
    ...(installments ?? []).map((r) => r.pkg),
    ...(commissions ?? []).flatMap((p) => p.rows.map((r) => r.id)),
    ...refunds.map((r) => r.pkg),
  ]))
    names[id] =
      fixture?.length && id.startsWith('fx-') ? id.slice(3) : pkgLabel(id);

  return (
    <RevenueOverview
      locale={locale}
      data={{
        workspaceId: workspace,
        workspaceName:
          (workspaceRow?.data as { name?: string } | null)?.name ?? null,
        tab,
        month,
        today,
        minMonth: shift(currentMonth, -24),
        currencies,
        packages: names,
        collections,
        refunds,
        prevCollections,
        installments,
        commissions,
        fixture,
      }}
    />
  );
}
