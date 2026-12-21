/* Pure parsing of the staff_subscription_state projection (TP-BG-14). No I/O. */
import type { FreezeApplication } from './freeze-service';

export type RenewalOption = {
  offerId: string;
  nameEn: string;
  nameAr: string;
  amountMinor: string;
  currency: string;
  durationDays: number;
};

export type StaffSubscription = {
  subscriptionId: string;
  /** subscription_freeze_operation expected_revision. */
  revision: number;
  /** record_renewal expected_revision. */
  renewalRevision: number;
  activated: boolean;
  status:
    | 'active'
    | 'frozen'
    | 'expired'
    | 'future'
    | 'awaiting_activation'
    | 'refunded';
  baseEndExclusive: string | null;
  effectiveEndExclusive: string | null;
  freezes: FreezeApplication[];
  renewal: RenewalOption | null;
  renewalOptions: RenewalOption[];
};

export type StaffStateResult =
  | { status: 'ok'; subscription: StaffSubscription | null }
  | { status: 'forbidden' | 'unavailable' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = [
  'active',
  'frozen',
  'expired',
  'future',
  'awaiting_activation',
  'refunded',
] as const;

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string =>
  typeof value === 'string' && UUID.test(value);
const isDate = (value: unknown): value is string =>
  typeof value === 'string' && DATE.test(value);
const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

function parseRenewalOption(value: unknown): RenewalOption | null {
  if (
    !isRow(value) ||
    !isId(value.offer_id) ||
    typeof value.name_en !== 'string' ||
    typeof value.name_ar !== 'string' ||
    typeof value.amount_minor !== 'string' ||
    typeof value.currency !== 'string' ||
    !isCount(value.duration_days)
  )
    return null;
  return {
    offerId: value.offer_id,
    nameEn: value.name_en,
    nameAr: value.name_ar,
    amountMinor: value.amount_minor,
    currency: value.currency,
    durationDays: value.duration_days,
  };
}

export function parseStaffSubscriptionState(value: unknown): StaffStateResult {
  const unavailable = { status: 'unavailable' } as const;
  if (!isRow(value)) return unavailable;
  if (value.status === 'not_permitted') return { status: 'forbidden' };
  if (value.status !== 'ok') return unavailable;
  const s = value.subscription;
  if (s === null) return { status: 'ok', subscription: null };
  if (!isRow(s) || !Array.isArray(s.freezes)) return unavailable;
  const status = STATUSES.find((candidate) => candidate === s.status);
  if (
    !status ||
    !isId(s.subscription_id) ||
    !isCount(s.revision) ||
    !isCount(s.renewal_revision) ||
    typeof s.activated !== 'boolean'
  )
    return unavailable;
  const freezes: FreezeApplication[] = [];
  for (const row of s.freezes as unknown[]) {
    if (
      !isRow(row) ||
      !isId(row.id) ||
      !isDate(row.applied_on) ||
      !isCount(row.duration_days)
    )
      return unavailable;
    freezes.push({
      id: row.id,
      applyDate: row.applied_on,
      durationDays: row.duration_days,
      ...(isDate(row.stopped_on) ? { stopDate: row.stopped_on } : {}),
      ...(row.removed === true ? { removed: true } : {}),
    });
  }
  const r = s.renewal;
  let renewal: StaffSubscription['renewal'] = null;
  if (r !== null && r !== undefined) {
    renewal = parseRenewalOption(r);
    if (!renewal) return unavailable;
  }
  const renewalOptions: RenewalOption[] = [];
  if (Array.isArray(s.renewal_options)) {
    for (const item of s.renewal_options as unknown[]) {
      const parsed = parseRenewalOption(item);
      if (!parsed) return unavailable;
      renewalOptions.push(parsed);
    }
  }
  return {
    status: 'ok',
    subscription: {
      subscriptionId: s.subscription_id,
      revision: s.revision,
      renewalRevision: s.renewal_revision,
      activated: s.activated,
      status,
      baseEndExclusive: isDate(s.base_end_exclusive)
        ? s.base_end_exclusive
        : null,
      effectiveEndExclusive: isDate(s.effective_end_exclusive)
        ? s.effective_end_exclusive
        : null,
      freezes,
      renewal,
      renewalOptions,
    },
  };
}
