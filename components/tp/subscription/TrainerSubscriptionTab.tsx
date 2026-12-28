/*
 * Live Subscription tab for trainers (T6-1) and Workspace Owners (T6-2). Summary comes from the
 * directory projection; freeze, renewal and recovery bind to staff_subscription_state facts.
 * An action is live only when the server says it is permitted; otherwise it states why.
 */
import { getActor } from '../../../lib/auth/actor';
import { authorize } from '../../../lib/auth/authorize';
import type { ClientDirectoryRow } from '../../../lib/client-directory/directory-v2';
import { statusKey } from '../../../lib/client-directory/table-model';
import type { Locale } from '../../../lib/design/preferences';
import { formatMinorUnits } from '../../../lib/packages/money';
import { loadStaffSubscriptionState } from '../../../lib/subscriptions/staff-state';
import { cairoDateAt } from '../../../lib/time/cairo-calendar';
import { LiveSubscriptionPanel } from './LiveSubscriptionPanel';
import type {
  ActionAvailability,
  SubscriptionModel,
} from './SubscriptionPanel';

const REASONS = {
  en: {
    load: 'The subscription details couldn’t be loaded. Reload the page to try again.',
    none: 'This client has no subscription yet.',
    notActivated: 'Renewal is possible once the subscription is activated.',
    noOffer:
      'This client’s package can’t be renewed right now. Ask the workspace owner.',
    forbidden: 'You don’t have permission for this action.',
  },
  ar: {
    load: 'بيانات الاشتراك ما اتحمّلتش. حدّث الصفحة وجرّب تاني.',
    none: 'العميل ده لسه ملوش اشتراك.',
    notActivated: 'التجديد متاح بعد ما الاشتراك يتفعّل.',
    noOffer: 'باقة العميل دي مش متاحة للتجديد دلوقتي. كلّم صاحب الجيم.',
    forbidden: 'معندكش صلاحية للإجراء ده.',
  },
} as const;

export async function TrainerSubscriptionTab({
  workspaceId,
  clientId,
  locale,
  row,
  statusLabel,
}: {
  audience?: 'trainer' | 'owner';
  workspaceId: string;
  clientId: string;
  locale: Locale;
  row: ClientDirectoryRow | null;
  statusLabel: string;
}) {
  const r = REASONS[locale === 'ar' ? 'ar' : 'en'];
  const [actor, state] = await Promise.all([
    getActor(),
    loadStaffSubscriptionState(workspaceId, clientId),
  ]);
  const can = (capability: string) =>
    Boolean(actor && authorize(actor, capability, workspaceId));
  const facts = state.status === 'ok' ? state.subscription : null;
  const blocked: ActionAvailability = {
    state: 'unavailable',
    reason:
      state.status === 'ok'
        ? r.none
        : state.status === 'forbidden'
          ? r.forbidden
          : r.load,
  };

  let status = row ? statusKey(row.lifecycleState) : 'other';
  // The facts are newer than the directory row after a freeze write.
  if (facts?.status === 'frozen') status = 'frozen';
  else if (facts?.status === 'active' && status === 'frozen') status = 'active';

  const formatRenewal = (opt: NonNullable<typeof facts>['renewal']) =>
    opt
      ? {
          offerId: opt.offerId,
          packageName: locale === 'ar' ? opt.nameAr : opt.nameEn,
          // The formatted amount already carries its currency.
          amount: formatMinorUnits(opt.amountMinor, opt.currency, locale, true),
          currency: '',
          durationDays: opt.durationDays,
          ...(opt.planned ? { planned: true } : {}),
        }
      : null;
  const renewalOptions = (facts?.renewalOptions ?? [])
    .map((opt) => formatRenewal(opt))
    .filter((opt): opt is NonNullable<typeof opt> => opt !== null);

  const model: SubscriptionModel = {
    status,
    statusLabel,
    packageName: row?.packageName ?? null,
    purchasedDays: row?.purchasedDuration ?? null,
    endExclusive:
      facts?.effectiveEndExclusive ??
      (row?.effectiveExpiry ? cairoDateAt(row.effectiveExpiry) : null),
    today: cairoDateAt(new Date()),
    freezes: facts?.freezes ?? null,
    renewal: formatRenewal(facts?.renewal ?? null),
    renewalOptions,
  };

  const freeze: ActionAvailability = !facts
    ? blocked
    : can('manage_freeze')
      ? { state: 'live' }
      : { state: 'unavailable', reason: r.forbidden };
  const renewal: ActionAvailability = !facts
    ? blocked
    : !can('confirm_renewal_payment')
      ? { state: 'unavailable', reason: r.forbidden }
      : facts.renewal || renewalOptions.length > 0
        ? { state: 'live' }
        : {
            state: 'unavailable',
            reason: facts.activated ? r.noOffer : r.notActivated,
          };
  const recovery: ActionAvailability = can('generate_recovery_link')
    ? { state: 'live' }
    : { state: 'unavailable', reason: r.forbidden };

  return (
    <LiveSubscriptionPanel
      model={model}
      availability={{ freeze, renewal, recovery }}
      target={{
        workspaceId,
        clientId,
        subscriptionId: facts?.subscriptionId ?? '',
        revision: facts?.revision ?? 0,
        renewalRevision: facts?.renewalRevision ?? 0,
        offerId: facts?.renewal?.offerId ?? '',
      }}
    />
  );
}
