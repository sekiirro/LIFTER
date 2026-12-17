import type { FormsSendingPolicy } from './sending-rules-reader';

export type DeliveryRuleInput = {
  formId: string;
  versionNumber: number;
  audience: FormsSendingPolicy['audienceKind'];
  trigger: FormsSendingPolicy['triggerKind'];
  clientIds: string[];
  deadlineDays: number;
  intervalDays: number;
  startsOn: string;
};

export const deliveryAudiences = [
  'all_active_clients',
  'new_clients',
  'specific_clients',
] as const;
export const deliveryTriggers = [
  'manual',
  'joining',
  'onboarding',
  'renewal',
  'recurring',
] as const;

export function isCairoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000'))
    return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return (
    Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
  );
}

export function validDeliveryTiming(input: DeliveryRuleInput) {
  return (
    Number.isInteger(input.deadlineDays) &&
    input.deadlineDays >= 1 &&
    input.deadlineDays <= 14 &&
    (input.trigger !== 'recurring' ||
      (Number.isInteger(input.intervalDays) &&
        input.intervalDays >= 1 &&
        input.intervalDays <= 365 &&
        isCairoDate(input.startsOn)))
  );
}

export function projectedCairoDates(
  startsOn: string,
  intervalDays: number,
  now = new Date(),
) {
  if (
    !isCairoDate(startsOn) ||
    !Number.isInteger(intervalDays) ||
    intervalDays < 1 ||
    intervalDays > 365
  )
    return [];
  const day = 86_400_000;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value;
  const today = Date.parse(
    `${part('year')}-${part('month')}-${part('day')}T00:00:00Z`,
  );
  const start = Date.parse(`${startsOn}T00:00:00Z`);
  const interval = day * intervalDays;
  const first =
    start + Math.max(0, Math.ceil((today - start) / interval)) * interval;
  return [0, 1, 2].map((i) =>
    new Date(first + i * interval).toISOString().slice(0, 10),
  );
}
