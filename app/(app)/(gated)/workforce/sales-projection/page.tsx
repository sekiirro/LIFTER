import { cookies } from 'next/headers';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';
import { createSessionClient } from '../../../../../lib/supabase/server';
import { readMyAdjustments } from '../../../../../lib/workforce/my-adjustments';
import { ToastProvider } from '../../../../../components/ui/Toast';
import {
  readOwnBasicSalary,
  getDefaultSalesMonth,
  readSalesMonthlyTotal,
} from '../../../../../lib/workforce/sales-projection';
import {
  SalesMonthlyTotalView,
  type SalesProjectionState,
} from '../../../../../components/workforce/SalesMonthlyTotalView';

export default async function SalesMonthlyTotalPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    month?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const messages = getMessages(locale);

  // Authorization check: Only Sales role is permitted to view own monthly projection.
  // PO, WO, Trainer, and non-sales receive the denied state with no existence disclosure.
  if (!actor.role || actor.role !== 'sales') {
    return (
      <ToastProvider dismissLabel={messages['toast.dismiss']}>
        <SalesMonthlyTotalView
          workspaceId=""
          locale={locale}
          month=""
          status="denied"
        />
      </ToastProvider>
    );
  }

  if (actor.activeWorkspaceIds.length === 0) {
    return (
      <ToastProvider dismissLabel={messages['toast.dismiss']}>
        <SalesMonthlyTotalView
          workspaceId=""
          locale={locale}
          month=""
          status="denied"
        />
      </ToastProvider>
    );
  }

  const sp = await searchParams;
  const requestedWs = Array.isArray(sp.workspace)
    ? sp.workspace[0]
    : sp.workspace;
  const workspaceId =
    actor.activeWorkspaceIds.find((id) => id === requestedWs) ??
    actor.activeWorkspaceIds[0]!;

  const requestedMonth = Array.isArray(sp.month) ? sp.month[0] : sp.month;
  const month = requestedMonth || getDefaultSalesMonth();

  const result = await readSalesMonthlyTotal({
    workspaceId,
    month,
  });

  let status: SalesProjectionState = result.status;
  let ownBasicSalary: { amount: string; currency: string } | undefined;
  if (status === 'not_available') {
    const compensation = await readOwnBasicSalary({
      employeeId: actor.userId,
      month: result.month ?? month,
    });
    if (compensation.status === 'denied') status = 'denied';
    else if (compensation.status === 'error') status = 'error';
    else if (compensation.amount && compensation.currency) {
      ownBasicSalary = {
        amount: compensation.amount,
        currency: compensation.currency,
      };
    }
  }

  /* Their own extras and deductions of the month, with the reasons. Points and their reasons are never part of it. */
  const session = status === 'denied' ? null : await createSessionClient();
  const shown = result.month ?? month;
  const adjustments = session
    ? await readMyAdjustments(session, `${shown.slice(0, 7)}-01`)
    : [];

  return (
    <ToastProvider dismissLabel={messages['toast.dismiss']}>
      <SalesMonthlyTotalView
        adjustments={adjustments}
        workspaceId={workspaceId}
        locale={locale}
        month={result.month ?? month}
        status={status}
        total={result.total}
        ownBasicSalary={ownBasicSalary}
      />
    </ToastProvider>
  );
}
