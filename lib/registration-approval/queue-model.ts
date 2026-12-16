/*
 * P09 queue view-model. Pure shaping for the Needs approval list: state -> tab,
 * oldest-first order, age labels, optimistic state overrides after a confirmed
 * server result. No money math here: amounts stay minor-unit strings.
 */
export type QueueState = 'pending' | 'approved' | 'rejected';

export type QueueItem = {
  client_id: string;
  name: string;
  signup_time: string;
  approval_state: string;
  offer_version_label: string;
  price_minor: string;
  currency: string;
};

export const QUEUE_TABS: readonly QueueState[] = [
  'pending',
  'approved',
  'rejected',
];

/** Server state -> tab. Unknown states are not shown (never guessed). */
export function tabOf(state: string): QueueState | null {
  if (state === 'pending-approval') return 'pending';
  if (state === 'approved') return 'approved';
  if (state === 'rejected') return 'rejected';
  return null;
}

export function applyOverrides(
  items: readonly QueueItem[],
  overrides: Readonly<Record<string, string>>,
): QueueItem[] {
  return items.map((item) =>
    overrides[item.client_id]
      ? { ...item, approval_state: overrides[item.client_id]! }
      : item,
  );
}

export function countByTab(
  items: readonly QueueItem[],
): Record<QueueState, number> {
  const counts: Record<QueueState, number> = {
    pending: 0,
    approved: 0,
    rejected: 0,
  };
  for (const item of items) {
    const tab = tabOf(item.approval_state);
    if (tab) counts[tab] += 1;
  }
  return counts;
}

function ms(raw: string): number {
  return Date.parse(raw);
}

/** Oldest signup first (longest waiting at the top); invalid dates sink. */
export function visibleItems(
  items: readonly QueueItem[],
  tab: QueueState,
): QueueItem[] {
  return items
    .filter((item) => tabOf(item.approval_state) === tab)
    .sort((a, b) => {
      const x = ms(a.signup_time);
      const y = ms(b.signup_time);
      if (Number.isNaN(x) && Number.isNaN(y)) return 0;
      if (Number.isNaN(x)) return 1;
      if (Number.isNaN(y)) return -1;
      return x - y;
    });
}

/** Whole minutes since signup, or null when the date is invalid. */
export function waitingMinutes(raw: string, now: number): number | null {
  const t = ms(raw);
  return Number.isNaN(t) ? null : Math.max(0, Math.round((now - t) / 60_000));
}

export type AgeUnit = 'minute' | 'hour' | 'day';

export function ageParts(minutes: number): { value: number; unit: AgeUnit } {
  if (minutes < 60) return { value: minutes, unit: 'minute' };
  const hours = Math.round(minutes / 60);
  if (hours < 24) return { value: hours, unit: 'hour' };
  return { value: Math.round(hours / 24), unit: 'day' };
}

/** Compact duration, Western digits in both locales ("12 min", "3 hr", "2 days"). */
export function formatAge(minutes: number, locale: 'en' | 'ar'): string {
  const { value, unit } = ageParts(minutes);
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', {
    style: 'unit',
    unit,
    unitDisplay: 'narrow',
  }).format(value);
}

/** Interpolates `{name}` style placeholders; unknown placeholders stay visible. */
export function fill(
  template: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}
