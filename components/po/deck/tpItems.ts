/**
 * A coach's notice as one update of the Deck (T02-C-frame). The approved bell panel draws it; the address is the exact
 * client, check-in or request it is about (finding 7), never a list the person has to search again.
 */
import type { Locale } from '../../../lib/design/preferences';
import type {
  StaffNotice,
  StaffNoticeKind,
} from '../../../lib/progress-coaching/food-replacement/notice-projection';
import type { PriorityItem } from '../../../lib/priorities/contract';
import type { PriorityRow } from '../../../lib/priorities/model';
import { noticeHref, noticeText } from '../../../lib/trainer-portal/notices';
import { tpClientHref } from '../../../lib/trainer-portal/navigation';
import type { TpItem } from './tpPlan';

const KIND: Record<StaffNoticeKind, PriorityItem['kind']> = {
  checkin_due_soon: 'review',
  checkin_overdue: 'review',
  checkin_submitted: 'review',
  plan_due_soon: 'plan',
  plan_overdue: 'plan',
  client_assigned: 'plan',
  food_replacement_open: 'replacement',
  subscription_expiring_t3: 'notice',
  subscription_expiring_t3_short_lead: 'notice',
  subscription_expired: 'notice',
  monthly_quality_reminder: 'plan',
};
type Say = PriorityRow['status'];
/** Notices without a date of their own say what they are, never a deadline they do not have. */
function sayOf(n: StaffNotice, locale: Locale): Say | undefined {
  const ar = locale === 'ar';
  switch (n.kind) {
    case 'subscription_expiring_t3':
    case 'subscription_expiring_t3_short_lead':
      return {
        tone: 'soon',
        icon: 'calc',
        label: n.expiryDate
          ? ar
            ? `بيخلص ${n.expiryDate}`
            : `Ends ${n.expiryDate}`
          : ar
            ? 'بيخلص قريب'
            : 'Ending soon',
      };
    case 'subscription_expired':
      return { tone: 'ended', icon: 'calx', label: ar ? 'خلص' : 'Ended' };
    case 'client_assigned':
      return {
        tone: 'wait',
        icon: 'hour',
        label: ar ? 'عميل جديد' : 'New client',
      };
    case 'monthly_quality_reminder':
      return { tone: 'wait', icon: 'hour', label: ar ? 'تذكير' : 'Reminder' };
    default:
      return undefined;
  }
}

/** The exact place. A notice about one client opens that client's file, in the notice's own gym. */
export function updateHref(n: StaffNotice): string {
  if (n.clientId && !/^(checkin_|food_replacement|plan_)/.test(n.kind))
    return tpClientHref(n.clientId, n.workspaceId, false);
  return noticeHref(n, false);
}

export function toUpdate(
  n: StaffNotice,
  m: Record<string, string>,
  locale: Locale,
): TpItem & { say?: Say; late?: boolean } {
  const kind = KIND[n.kind];
  const dueAt = n.dueAt ?? null;
  return {
    eventKey: n.noticeId,
    kind,
    workspaceId: n.workspaceId,
    workspaceName: '',
    createdAt: n.createdAt,
    quantity: 1,
    href: updateHref(n),
    read: !!n.readAt,
    text: noticeText(m, n),
    say: sayOf(n, locale),
    late: n.kind.endsWith('_overdue'),
    source: {
      key: n.noticeId,
      workspaceId: n.workspaceId,
      kind,
      sourceRef: n.requestId,
      createdAt: n.createdAt,
      dueAt: kind === 'notice' ? null : dueAt,
      readAt: n.readAt,
      readState: n.readAt ? 'read' : 'unread',
      workState: 'open',
      activities: [],
      display: {
        name:
          n.clientName ??
          (n.kind === 'monthly_quality_reminder'
            ? locale === 'ar'
              ? 'شغلي'
              : 'My work'
            : undefined),
      },
    } as PriorityItem,
  };
}
