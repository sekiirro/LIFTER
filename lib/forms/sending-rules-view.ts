/** Pure view-model helpers for the read-only sending-rules surface (FR-042). No I/O. */
import type { FormsSendingPolicy } from './sending-rules-reader';

export type PolicyTiming = {
  deadlineDays: number;
  recurrence: { intervalDays: number; startsOn: string } | null;
};

const asInt = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value)
    ? value
    : typeof value === 'string' && /^\d+$/.test(value)
      ? Number(value)
      : null;

/** F15 timing JSON: client_deadline_days (1..14, default 3); recurrence_* only for recurring policies. */
export function readPolicyTiming(policy: FormsSendingPolicy): PolicyTiming {
  const timing = policy.timing ?? {};
  const deadline = asInt(timing.client_deadline_days);
  const interval = asInt(timing.recurrence_interval_days);
  const startsOn = timing.recurrence_starts_on;
  return {
    deadlineDays: deadline !== null && deadline >= 1 ? deadline : 3,
    recurrence:
      policy.triggerKind === 'recurring' &&
      interval !== null &&
      interval >= 1 &&
      typeof startsOn === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(startsOn)
        ? { intervalDays: interval, startsOn }
        : null,
  };
}

export const CLIENT_PREVIEW_COUNT = 5;

/** Resolve audience client ids to names; unknown ids keep `name: null` (never invented). */
export function resolveAudienceClients(
  policy: FormsSendingPolicy,
  approved: readonly { id: string; name: string }[],
): { id: string; name: string | null }[] {
  if (policy.audienceKind !== 'specific_clients') return [];
  const byId = new Map(approved.map((client) => [client.id, client.name]));
  return policy.specificClientIds.map((id) => ({
    id,
    name: byId.get(id) ?? null,
  }));
}

export function sortPolicies(
  policies: readonly FormsSendingPolicy[],
  titleOf: (formId: string) => string,
  locale: string,
): FormsSendingPolicy[] {
  return [...policies].sort(
    (a, b) =>
      titleOf(a.formId).localeCompare(titleOf(b.formId), locale) ||
      a.formId.localeCompare(b.formId),
  );
}

/** Unknown (future or fixture) kind tokens are shown humanized, never hidden or mislabelled. */
export function humanizeKind(token: string): string {
  const words = token.replace(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : token;
}
