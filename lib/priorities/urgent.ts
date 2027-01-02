/** The last 72 hours before a subscription ends (owner, 2026-12-28). It is worked out when it is shown, never stored. */
export const URGENT_MS = 72 * 3_600_000;
export const isUrgent = (endsAt: string | null | undefined, now: number) => {
  const left = endsAt ? Date.parse(endsAt) - now : NaN;
  return left > 0 && left <= URGENT_MS;
};
