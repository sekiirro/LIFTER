import { describe, expect, it } from 'vitest';
import { isTrainerClosedRoute } from '../../../lib/trainer-portal/route-policy';

describe('trainer route policy (Decisions B and C)', () => {
  it('closes registration links and payments, including sub-routes and trailing slashes', () => {
    for (const path of [
      '/registration-links',
      '/registration-links/',
      '/registration-links?workspace=x',
      '/payments',
      '/payments/0b6f6f4e-8b3c-4e57-9d8f-1a2b3c4d5e6f',
    ])
      expect(isTrainerClosedRoute(path)).toBe(true);
  });
  it('keeps every trainer destination open', () => {
    for (const path of [
      '/',
      '/clients',
      '/clients/abc',
      '/trainer-check-ins',
      '/payments-help',
      '/registration-linksx',
    ])
      expect(isTrainerClosedRoute(path)).toBe(false);
  });
});
