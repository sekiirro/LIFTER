import {
  copyFor,
  KIND_ICON,
  type Lang,
  type PriorityRow,
  type VKind,
} from '../priorities/model';
import { waitingSince } from './priority-order';
import type { PoPriority } from './priority-types';

export function poPriorityKindLabel(kind: PoPriority['kind'], ar: boolean) {
  return {
    fx_pending: ar ? 'سعر صرف محتاج مراجعة' : 'FX snapshot pending',
    registration: ar
      ? 'تسجيلات مستنية الموافقة'
      : 'Registrations waiting for approval',
    capacity: ar ? 'سعة مساحة وصلت للحد' : 'Workspace capacity at its limit',
    payroll: ar ? 'شهر مرتبات محتاج اعتماد' : 'Payroll month awaiting approval',
    overdue: ar ? 'أقساط متأخرة' : 'Overdue installments',
    smaller: ar ? 'تغيير باقة جه ميعاده' : 'Package changes due',
    release: ar ? 'تحديث مجدول' : 'Scheduled release',
  }[kind];
}

const KINDS = {
  fx_pending: 'review',
  registration: 'approval',
  capacity: 'plan',
  payroll: 'replacement',
  overdue: 'payment',
  smaller: 'plan',
  release: 'exp_soon',
} as const satisfies Record<PoPriority['kind'], VKind>;

/** The bell's groups. It sends the owner to the first item of one. */
export const PRIORITY_GROUPS = {
  fx_pending: 'late',
  registration: 'decide',
  capacity: 'decide',
  payroll: 'decide',
  overdue: 'late',
  smaller: 'decide',
  release: 'subs',
} as const;

export function poPriorityCopy(locale: Lang) {
  const ar = locale === 'ar';
  return {
    ...copyFor(locale),
    g_late: ar ? 'المدفوعات وأسعار الصرف' : 'Payments and exchange rates',
    g_decide: ar ? 'قرارات المنصة' : 'Platform decisions',
    g_subs: ar ? 'التحديثات' : 'Releases',
    gd_late: '',
    gd_decide: '',
    gd_subs: '',
    searchP: ar
      ? 'دوّر على مساحة عمل أو أولوية'
      : 'Search workspaces or priorities',
    searchL: ar ? 'البحث في أولويات المنصة' : 'Search platform priorities',
    e_none_s: ar
      ? 'مفيش أولويات مفتوحة على مستوى المنصة دلوقتي.'
      : 'There are no open platform priorities right now.',
    e_links: ar ? 'مركز القيادة' : 'Command center',
    kc_review: poPriorityKindLabel('fx_pending', ar),
    kc_approval: poPriorityKindLabel('registration', ar),
    kc_plan: poPriorityKindLabel('capacity', ar),
    kc_replacement: poPriorityKindLabel('payroll', ar),
    kc_payment: poPriorityKindLabel('overdue', ar),
    kc_exp_soon: poPriorityKindLabel('release', ar),
  };
}

export function mapPoPrioritiesToRows(
  items: readonly PoPriority[],
  ar: boolean,
): PriorityRow[] {
  const date = new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-US', {
    dateStyle: 'medium',
  });
  return items.map((item) => {
    const title = poPriorityKindLabel(item.kind, ar);
    const kind = KINDS[item.kind];
    const group = PRIORITY_GROUPS[item.kind];
    const since = waitingSince(item);
    const status =
      item.kind === 'overdue'
        ? ar
          ? 'متأخر'
          : 'Overdue'
        : item.kind === 'release'
          ? ar
            ? 'مجدول'
            : 'Scheduled'
          : ar
            ? 'مستني'
            : 'Pending';
    return {
      key: item.eventKey,
      kind,
      group,
      name: item.workspaceName === 'Platform' ? title : item.workspaceName,
      clientId: null,
      href: item.href,
      context: `${title} · ${item.quantity}`,
      trainer: '',
      packageName: '',
      status: {
        tone: group === 'late' ? 'late' : 'wait',
        icon: KIND_ICON[kind],
        label: status,
      },
      // An unknown start is left out, never replaced by another date.
      time: since ? date.format(new Date(since)) : '',
      arrived: Date.parse(item.createdAt),
      hasArrival: true,
      due: null,
      dueDays: null,
      read: item.read,
      readAt: null,
    };
  });
}
