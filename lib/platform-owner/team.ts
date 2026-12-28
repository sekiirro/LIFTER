/** Small things shared by the platform's pages: a person's role, what can go wrong with an account, ids, amounts, initials. */
export type TeamRole = 'workspace_owner' | 'trainer' | 'sales';

export type StaffProvisionError =
  | 'email_taken'
  | 'invalid'
  | 'workspace_missing'
  | 'not_permitted'
  | 'limit_reached'
  | 'last_owner'
  | 'not_found'
  | 'unavailable';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID.test(value);

/** Major-unit string → minor units string, no floating point. */
export function toMinor(amount: string): string {
  const [whole, frac = ''] = amount.trim().split('.');
  return (
    BigInt(whole || '0') * 100n +
    BigInt((frac + '00').slice(0, 2))
  ).toString();
}

export function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => Array.from(part)[0] ?? '')
      .join('')
      .toLocaleUpperCase() || '—'
  );
}
